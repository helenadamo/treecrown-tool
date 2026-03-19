"""SAM-based tree crown segmentation service."""

from __future__ import annotations

import logging
import math
import ssl
import urllib.request
from pathlib import Path
from typing import Optional

import cv2
import numpy as np
from PIL import Image

logger = logging.getLogger(__name__)

# Checkpoint config

SAM_CHECKPOINT_URL  = (
    "https://dl.fbaipublicfiles.com/segment_anything/sam_vit_b_01ec64.pth"
)
SAM_MODEL_TYPE      = "vit_b"
SAM_CHECKPOINT_DIR  = Path(__file__).parent.parent.parent / "models"
SAM_CHECKPOINT_PATH = SAM_CHECKPOINT_DIR / "sam_vit_b_01ec64.pth"
DEBUG_OUTPUT_DIR   = Path(__file__).parent.parent.parent / "debug_output"

BBOX_PADDING_DEFAULT = 0.15   # fallback when adaptive not used

# Adaptive padding: small crowns 5%, medium 10%, large 15%
PADDING_SMALL  = 0.05   # bbox area < 2500 px²
PADDING_MEDIUM = 0.10   # 2500–10000 px²
PADDING_LARGE  = 0.15   # > 10000 px²
AREA_SMALL_MAX = 2500
AREA_MEDIUM_MAX = 10000

# Quality filter thresholds (relative to bbox)
AREA_MIN_RATIO = 0.15   # mask area / bbox area
AREA_MAX_RATIO = 3.5    # mask area / bbox area
CENTROID_MAX_DIST_RATIO = 0.6   # max centroid offset / bbox diagonal
COMPACTNESS_MIN = 0.15  # 4π*area/perim² — reject very elongated

# Checkpoint download

def _ensure_checkpoint() -> None:
    """Download SAM ViT-B checkpoint if not already present."""
    SAM_CHECKPOINT_DIR.mkdir(parents=True, exist_ok=True)
    if SAM_CHECKPOINT_PATH.exists():
        logger.info("SAM checkpoint found at %s", SAM_CHECKPOINT_PATH)
        return

    logger.info(
        "SAM checkpoint not found — downloading ViT-B (~375 MB) to %s …",
        SAM_CHECKPOINT_PATH,
    )

    ssl_ctx = ssl._create_unverified_context()  # noqa: SLF001

    def _progress(count: int, block: int, total: int) -> None:
        if total > 0 and count % 200 == 0:
            pct = min(count * block / total * 100, 100)
            logger.info("  SAM download: %.0f%%", pct)

    # urllib does not natively accept an ssl context in urlretrieve;
    # patch the default context temporarily (same approach as detector.py).
    _orig = ssl._create_default_https_context  # noqa: SLF001
    try:
        ssl._create_default_https_context = ssl._create_unverified_context  # noqa: SLF001
        urllib.request.urlretrieve(
            SAM_CHECKPOINT_URL,
            SAM_CHECKPOINT_PATH,
            reporthook=_progress,
        )
    finally:
        ssl._create_default_https_context = _orig  # noqa: SLF001

    logger.info("SAM checkpoint download complete.")


# Helpers

def _adaptive_padding(det: dict) -> float:
    """Return padding fraction: small 5%, medium 10%, large 15%."""
    area = (det["xmax"] - det["xmin"]) * (det["ymax"] - det["ymin"])
    if area < AREA_SMALL_MAX:
        return PADDING_SMALL
    if area < AREA_MEDIUM_MAX:
        return PADDING_MEDIUM
    return PADDING_LARGE


def _mask_centroid(mask: np.ndarray) -> tuple[float, float]:
    """Return (cx, cy) of mask foreground."""
    ys, xs = np.where(mask > 0)
    if len(xs) == 0:
        return 0.0, 0.0
    return float(np.mean(xs)), float(np.mean(ys))


def _mask_compactness(mask: np.ndarray) -> float:
    """4π*area/perimeter². Circle=1, elongated<1."""
    mask_u8 = (mask > 0).astype(np.uint8) * 255
    contours, _ = cv2.findContours(mask_u8, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not contours:
        return 0.0
    c = max(contours, key=cv2.contourArea)
    area = cv2.contourArea(c)
    perim = cv2.arcLength(c, closed=True)
    if perim < 1e-6:
        return 0.0
    return 4 * math.pi * area / (perim * perim)


def _score_mask(
    mask: np.ndarray,
    sam_score: float,
    det: dict,
) -> float:
    """Higher is better. Combines SAM confidence, area plausibility, centroid, compactness."""
    bbox_area = (det["xmax"] - det["xmin"]) * (det["ymax"] - det["ymin"])
    mask_area = int((mask > 0).sum())
    if mask_area < 4:
        return -1e9

    # Area plausibility: prefer mask area 0.3–2× bbox
    area_ratio = mask_area / max(bbox_area, 1)
    if area_ratio < AREA_MIN_RATIO or area_ratio > AREA_MAX_RATIO:
        return -1e9
    area_score = 1.0 - abs(area_ratio - 0.8) / 2.0  # peak near 0.8

    # Centroid closeness
    cx, cy = _mask_centroid(mask)
    det_cx = (det["xmin"] + det["xmax"]) / 2
    det_cy = (det["ymin"] + det["ymax"]) / 2
    diag = math.hypot(det["xmax"] - det["xmin"], det["ymax"] - det["ymin"])
    dist = math.hypot(cx - det_cx, cy - det_cy)
    centroid_score = max(0, 1.0 - dist / max(diag * CENTROID_MAX_DIST_RATIO, 1))

    # Compactness
    comp = _mask_compactness(mask)
    compact_score = comp if comp >= COMPACTNESS_MIN else -0.5

    return sam_score * 0.4 + area_score * 0.3 + centroid_score * 0.2 + compact_score * 0.1


# Mask post-processing

def _clean_mask(mask: np.ndarray) -> np.ndarray:
    """Light closing, remove tiny holes, remove tiny blobs, keep main region."""
    mask_u8 = (mask > 0).astype(np.uint8) * 255
    if mask_u8.sum() < 4:
        return mask_u8

    # Light morphological closing (3x3)
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    mask_u8 = cv2.morphologyEx(mask_u8, cv2.MORPH_CLOSE, kernel)

    # Connected components — keep largest, drop tiny blobs
    n_labels, labels, stats, _ = cv2.connectedComponentsWithStats(mask_u8)
    if n_labels <= 1:
        return mask_u8
    total_fg = int((mask_u8 > 0).sum())
    min_blob_area = max(20, total_fg * 0.02)
    clean = np.zeros_like(mask_u8)
    for i in range(1, n_labels):
        if stats[i, cv2.CC_STAT_AREA] >= min_blob_area:
            clean[labels == i] = 255
    if clean.sum() == 0:
        largest = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
        clean = ((labels == largest).astype(np.uint8)) * 255

    # Remove tiny holes: draw filled contour of largest region
    contours, _ = cv2.findContours(clean, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if contours:
        largest_c = max(contours, key=cv2.contourArea)
        clean = np.zeros_like(clean)
        cv2.drawContours(clean, [largest_c], -1, 255, -1)
    return clean


def _mask_to_polygon(
    mask: np.ndarray,
    simplify_eps: float = 0.25,
) -> Optional[list[list[float]]]:
    """Convert cleaned mask to polygon. Gentler simplification, keep natural edges."""
    mask_u8 = (mask > 0).astype(np.uint8) * 255
    if mask_u8.sum() < 4:
        return None

    contours, _ = cv2.findContours(mask_u8, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not contours:
        return None

    contour = max(contours, key=cv2.contourArea)
    if cv2.contourArea(contour) < 2.0:
        return None

    # Gentler Douglas-Peucker — keep more natural crown edges
    perimeter = cv2.arcLength(contour, closed=True)
    epsilon = max(0.3, simplify_eps * perimeter / max(len(contour), 1))
    simplified = cv2.approxPolyDP(contour, epsilon, closed=True)

    if len(simplified) < 3:
        return contour.reshape(-1, 2).tolist()

    # Slight corner smoothing: moving average on vertices (optional, minimal)
    pts = simplified.reshape(-1, 2).astype(np.float32)
    n = len(pts)
    if n >= 5:
        smoothed = np.zeros_like(pts)
        for i in range(n):
            i0 = (i - 1) % n
            i1 = i
            i2 = (i + 1) % n
            smoothed[i] = 0.25 * pts[i0] + 0.5 * pts[i1] + 0.25 * pts[i2]
        pts = smoothed
    return pts.tolist()


def _quality_filter(
    polygon: list[list[float]],
    mask: np.ndarray,
    det: dict,
) -> bool:
    """Return False if mask/polygon should be rejected."""
    bbox_area = (det["xmax"] - det["xmin"]) * (det["ymax"] - det["ymin"])
    mask_area = int((mask > 0).sum())

    area_ratio = mask_area / max(bbox_area, 1)
    if area_ratio < AREA_MIN_RATIO or area_ratio > AREA_MAX_RATIO:
        return False

    cx, cy = _mask_centroid(mask)
    det_cx = (det["xmin"] + det["xmax"]) / 2
    det_cy = (det["ymin"] + det["ymax"]) / 2
    diag = math.hypot(det["xmax"] - det["xmin"], det["ymax"] - det["ymin"])
    dist = math.hypot(cx - det_cx, cy - det_cy)
    if dist > diag * CENTROID_MAX_DIST_RATIO:
        return False

    comp = _mask_compactness(mask)
    if comp < COMPACTNESS_MIN and comp > 0:
        return False

    return True


# Service class

class SegmentationService:
    """Lazy-initialised SAM-based crown segmentation service.

    Initialisation is deferred until the first request that asks for
    segmentation, so server startup is not slowed by model loading.
    """

    def __init__(self) -> None:
        self._predictor = None
        self._is_ready  = False
        self._tried     = False   # prevents repeated failing attempts

    @property
    def is_ready(self) -> bool:
        return self._is_ready

    def lazy_initialize(self) -> None:
        """Download checkpoint (if absent) and load SAM ViT-B.

        Safe to call multiple times — subsequent calls are no-ops.
        """
        if self._tried:
            return
        self._tried = True

        try:
            _ensure_checkpoint()
        except Exception as exc:
            logger.error("SAM checkpoint download failed: %s", exc)
            return

        try:
            import torch  # noqa: PLC0415
            from segment_anything import SamPredictor, sam_model_registry  # noqa: PLC0415

            device = "cuda" if torch.cuda.is_available() else "cpu"
            sam = sam_model_registry[SAM_MODEL_TYPE](
                checkpoint=str(SAM_CHECKPOINT_PATH)
            )
            sam.to(device=device)
            self._predictor = SamPredictor(sam)
            self._is_ready  = True
            logger.info("SAM ViT-B segmentation model loaded on %s.", device)
        except ImportError:
            logger.warning(
                "segment-anything is not installed. "
                "Run:  pip install segment-anything  to enable crown segmentation."
            )
        except Exception as exc:
            logger.error("SAM model load failed: %s", exc)

    # Public inference

    def segment_detections(
        self,
        image_path:   str,
        detections:   list[dict],
        bbox_padding: float = BBOX_PADDING_DEFAULT,
    ) -> list[dict]:
        """Run SAM segmentation for every detected bounding box.

        The image embedding (the expensive step) is computed ONCE for the
        full image and then reused for every bbox prompt.

        Args:
            image_path:   Filesystem path to the input image.
            detections:   Detections from the DeepForest stage (unchanged).
            bbox_padding: Fractional expansion added to each bbox before
                          passing it as a SAM prompt.

        Returns:
            A new list of detection dicts with a ``polygon`` key added.
            ``polygon`` is either a list of [x, y] pairs (image pixel
            coordinates) or ``None`` if segmentation failed for that tree.
        """
        if not self._is_ready or not detections:
            return [{**d, "polygon": None} for d in detections]

        # Load image as RGB numpy array.
        img = Image.open(image_path)
        if img.mode != "RGB":
            img = img.convert("RGB")
        img_np = np.array(img)
        h_img, w_img = img_np.shape[:2]

        # Compute image embedding ONCE — this is the costly step.
        logger.info(
            "SAM: computing embedding for %d×%d image …", w_img, h_img
        )
        self._predictor.set_image(img_np)
        logger.info(
            "SAM: embedding ready — running %d bbox prompts …", len(detections)
        )

        enriched: list[dict] = []
        for det in detections:
            polygon = self._segment_one(det, w_img, h_img, bbox_padding)
            enriched.append({**det, "polygon": polygon})

        n_ok = sum(1 for d in enriched if d["polygon"] is not None)
        logger.info("SAM: %d / %d crowns segmented successfully.", n_ok, len(detections))
        return enriched

    # Private helpers

    def _segment_one(
        self,
        det:     dict,
        w_img:   int,
        h_img:   int,
        padding: float,
    ) -> Optional[list[list[float]]]:
        """Run box+point prompts, multimask, score, clean, filter, polygon."""
        try:
            # Adaptive padding
            pad = _adaptive_padding(det)
            bw = det["xmax"] - det["xmin"]
            bh = det["ymax"] - det["ymin"]
            px = bw * pad
            py = bh * pad

            x1 = max(0,     det["xmin"] - px)
            y1 = max(0,     det["ymin"] - py)
            x2 = min(w_img, det["xmax"] + px)
            y2 = min(h_img, det["ymax"] + py)

            input_box = np.array([x1, y1, x2, y2], dtype=np.float32)
            # Bbox center as positive point prompt
            point_coords = np.array([[(det["xmin"] + det["xmax"]) / 2, (det["ymin"] + det["ymax"]) / 2]], dtype=np.float32)
            point_labels = np.array([1], dtype=np.int32)  # 1 = foreground

            masks, scores, _ = self._predictor.predict(
                point_coords=point_coords,
                point_labels=point_labels,
                box=input_box,
                multimask_output=True,
            )

            # Score each mask, pick best
            best_idx = 0
            best_score = -1e9
            for i in range(len(masks)):
                sc = _score_mask(masks[i].astype(np.uint8), float(scores[i]), det)
                if sc > best_score:
                    best_score = sc
                    best_idx = i
            mask = masks[best_idx].astype(np.uint8)

            if best_score <= -1e8:
                return None

            clean = _clean_mask(mask)
            polygon = _mask_to_polygon(clean)
            if polygon is None:
                return None
            if not _quality_filter(polygon, clean, det):
                return None
            return polygon

        except Exception as exc:  # noqa: BLE001
            logger.debug("SAM failed for one detection: %s", exc)
            return None

    def segment_single_debug(
        self,
        image_path:   str,
        det:         dict,
        det_index:   int = 0,
        bbox_padding: float = BBOX_PADDING_DEFAULT,
    ) -> tuple[Optional[list[list[float]]], dict]:
        """Run SAM on a single detection for debugging. Saves raw mask, cleaned mask, polygon overlay."""
        debug_info: dict = {
            "mask_non_empty": False,
            "polygon_vertices": 0,
            "used_ellipse_fallback": True,
            "mask_saved": False,
            "overlay_saved": False,
            "mask_path": None,
            "cleaned_mask_path": None,
            "overlay_path": None,
        }
        if not self._is_ready:
            logger.info("[DEBUG SAM] SAM not ready — ellipse fallback")
            return None, debug_info

        img = Image.open(image_path)
        if img.mode != "RGB":
            img = img.convert("RGB")
        img_np = np.array(img)
        h_img, w_img = img_np.shape[:2]

        self._predictor.set_image(img_np)

        pad = _adaptive_padding(det)
        bw = det["xmax"] - det["xmin"]
        bh = det["ymax"] - det["ymin"]
        px, py = bw * pad, bh * pad
        x1 = max(0, det["xmin"] - px)
        y1 = max(0, det["ymin"] - py)
        x2 = min(w_img, det["xmax"] + px)
        y2 = min(h_img, det["ymax"] + py)
        input_box = np.array([x1, y1, x2, y2], dtype=np.float32)
        point_coords = np.array([[(det["xmin"] + det["xmax"]) / 2, (det["ymin"] + det["ymax"]) / 2]], dtype=np.float32)
        point_labels = np.array([1], dtype=np.int32)

        try:
            masks, scores, _ = self._predictor.predict(
                point_coords=point_coords,
                point_labels=point_labels,
                box=input_box,
                multimask_output=True,
            )
            best_idx = 0
            best_score = -1e9
            for i in range(len(masks)):
                sc = _score_mask(masks[i].astype(np.uint8), float(scores[i]), det)
                if sc > best_score:
                    best_score = sc
                    best_idx = i
            raw_mask = masks[best_idx].astype(np.uint8)
        except Exception as exc:
            logger.info("[DEBUG SAM] SAM predict failed: %s — ellipse fallback", exc)
            return None, debug_info

        mask_non_empty = int(raw_mask.sum()) > 0
        debug_info["mask_non_empty"] = mask_non_empty
        logger.info("[DEBUG SAM] SAM returned mask: non_empty=%s (pixel_sum=%d)", mask_non_empty, int(raw_mask.sum()))

        cleaned_mask = _clean_mask(raw_mask)
        polygon = _mask_to_polygon(cleaned_mask)
        if polygon is not None and _quality_filter(polygon, cleaned_mask, det):
            debug_info["polygon_vertices"] = len(polygon)
            debug_info["used_ellipse_fallback"] = False
            logger.info("[DEBUG SAM] Polygon extracted: %d vertices — using polygon", len(polygon))
        else:
            polygon = None
            logger.info("[DEBUG SAM] Polygon extraction failed or rejected by quality filter — using ellipse fallback")

        DEBUG_OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
        try:
            # 1. Raw SAM mask
            raw_path = DEBUG_OUTPUT_DIR / f"sam_raw_{det_index}.png"
            Image.fromarray((raw_mask * 255).astype(np.uint8)).save(raw_path)
            debug_info["mask_saved"] = True
            debug_info["mask_path"] = str(raw_path)

            # 2. Cleaned mask
            clean_path = DEBUG_OUTPUT_DIR / f"sam_cleaned_{det_index}.png"
            Image.fromarray(cleaned_mask).save(clean_path)
            debug_info["cleaned_mask_path"] = str(clean_path)

            # 3. Final polygon overlay (cyan = cleaned mask, magenta = polygon outline if present)
            overlay = img_np.copy()
            cyan = np.array([0, 255, 255], dtype=np.uint8)
            alpha = 0.45
            overlay[cleaned_mask > 0] = (overlay[cleaned_mask > 0] * (1 - alpha) + cyan * alpha).astype(np.uint8)
            if polygon and len(polygon) >= 3:
                pts = np.array(polygon, dtype=np.int32)
                cv2.polylines(overlay, [pts], True, (255, 0, 255), 2)
            overlay_path = DEBUG_OUTPUT_DIR / f"sam_overlay_{det_index}.png"
            Image.fromarray(overlay).save(overlay_path)
            debug_info["overlay_saved"] = True
            debug_info["overlay_path"] = str(overlay_path)
            logger.info("[DEBUG SAM] Debug images: raw=%s cleaned=%s overlay=%s", raw_path, clean_path, overlay_path)
        except Exception as exc:
            logger.warning("[DEBUG SAM] Failed to save debug images: %s", exc)

        return polygon, debug_info


segmentation_service = SegmentationService()
