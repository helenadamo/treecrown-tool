"""Tree crown detection service using DeepForest v2."""

import logging
from typing import Any

import numpy as np
import pandas as pd
import torch
from PIL import Image
from torchvision.ops import batched_nms

logger = logging.getLogger(__name__)


# Image loading

def _load_as_rgb_array(image_path: str) -> tuple[np.ndarray, int, int]:
    """Open any supported image and return a float32 RGB numpy array + dims.

    Handles JPEG, PNG, GeoTIFF (8/16/32-bit, greyscale, RGBA, multi-band).
    """
    img = Image.open(image_path)

    if img.mode in ("I", "F", "I;16"):
        arr = np.array(img, dtype=np.float32)
        arr = (arr - arr.min()) / (arr.ptp() + 1e-6) * 255
        img = Image.fromarray(arr.astype(np.uint8)).convert("RGB")
    elif img.mode == "P":
        img = img.convert("RGB")
    elif img.mode == "RGBA":
        bg = Image.new("RGB", img.size, (255, 255, 255))
        bg.paste(img, mask=img.split()[3])
        img = bg
    elif img.mode != "RGB":
        img = img.convert("RGB")

    w, h = img.size
    return np.array(img, dtype="float32"), w, h


# NMS merge across scales

def _merge_predictions(dfs: list[pd.DataFrame], iou_threshold: float) -> pd.DataFrame:
    """Concatenate predictions from multiple scales and apply global NMS.

    Uses torchvision's batched_nms (GPU-accelerated when available, fast on
    CPU). All classes are merged into a single label ('Tree') since
    DeepForest v2 is a single-class detector.
    """
    combined = pd.concat([df for df in dfs if df is not None and not df.empty],
                         ignore_index=True)
    if combined.empty:
        return combined

    boxes = torch.tensor(
        combined[["xmin", "ymin", "xmax", "ymax"]].values,
        dtype=torch.float32,
    )
    scores = torch.tensor(combined["score"].values, dtype=torch.float32)
    # All same class — class index 0.
    labels = torch.zeros(len(combined), dtype=torch.long)

    keep = batched_nms(boxes, scores, labels, iou_threshold)
    return combined.iloc[keep.numpy()].reset_index(drop=True)


# Service class

class DetectorService:
    """Singleton service that holds the loaded model and exposes `predict`."""

    def __init__(self) -> None:
        self._model: Any = None
        self._is_ready: bool = False

    @property
    def is_ready(self) -> bool:
        return self._is_ready

    def initialize(self) -> None:
        """Load the pretrained DeepForest v2 model from HuggingFace."""
        import ssl  # noqa: PLC0415

        _original = ssl._create_default_https_context  # noqa: SLF001
        try:
            ssl._create_default_https_context = ssl._create_unverified_context  # noqa: SLF001
            from deepforest import main as deepforest_main  # noqa: PLC0415

            model = deepforest_main.deepforest()
            model.load_model(model_name="weecology/deepforest-tree", revision="main")
            self._model = model
            self._is_ready = True
            logger.info("DeepForest v2 pretrained model loaded successfully.")
        except ImportError as exc:
            raise RuntimeError(
                "DeepForest is not installed. Run: pip install 'deepforest>=2.1.0'"
            ) from exc
        except Exception as exc:
            raise RuntimeError(f"Failed to load DeepForest model: {exc}") from exc
        finally:
            ssl._create_default_https_context = _original  # noqa: SLF001

    def _run_tile_scale(
        self,
        image_array: np.ndarray,
        patch_size: int,
        patch_overlap: float,
        iou_threshold: float,
    ) -> pd.DataFrame | None:
        """Run predict_tile at a single patch size and return the raw DataFrame."""
        try:
            return self._model.predict_tile(
                image=image_array,
                patch_size=patch_size,
                patch_overlap=patch_overlap,
                iou_threshold=iou_threshold,
            )
        except Exception as exc:
            logger.warning("predict_tile at patch_size=%d failed: %s", patch_size, exc)
            return None

    def predict(
        self,
        image_path: str,
        score_thresh: float = 0.1,
        patch_size: int = 400,
        patch_overlap: float = 0.5,
        iou_threshold: float = 0.15,
        multi_scale: bool = True,
    ) -> dict:
        """Run multi-scale tiled inference on an image.

        When multi_scale=True (default), inference is run at patch_size/2,
        patch_size, and patch_size*2. Results from all scales are merged with
        a single global NMS pass. This catches crowns regardless of whether
        they are large or small relative to the NEON training scale.

        When multi_scale=False, only the given patch_size is used (faster).
        """
        if not self._is_ready:
            raise RuntimeError("Model not initialized. Call initialize() first.")

        image_array, image_width, image_height = _load_as_rgb_array(image_path)

        # Drive the PyTorch RetinaNet score gate.
        self._model.model.score_thresh = max(score_thresh, 0.01)

        if multi_scale:
            scales = sorted({
                max(100, patch_size // 2),
                patch_size,
                min(1600, patch_size * 2),
            })
        else:
            scales = [patch_size]

        logger.info(
            "Inference | %dx%d img | scales=%s | overlap=%.2f | score=%.2f | multi=%s",
            image_width, image_height, scales, patch_overlap, score_thresh, multi_scale,
        )

        raw_dfs: list[pd.DataFrame] = []
        for scale in scales:
            df = self._run_tile_scale(image_array, scale, patch_overlap, iou_threshold)
            if df is not None and not df.empty:
                raw_dfs.append(df)
                logger.info("  scale=%dpx → %d raw detections", scale, len(df))

        if raw_dfs:
            if len(raw_dfs) == 1:
                merged = raw_dfs[0].reset_index(drop=True)
            else:
                merged = _merge_predictions(raw_dfs, iou_threshold)
        else:
            merged = pd.DataFrame()

        detections: list[dict] = []
        if not merged.empty:
            for _, row in merged.iterrows():
                detections.append({
                    "xmin": float(row["xmin"]),
                    "ymin": float(row["ymin"]),
                    "xmax": float(row["xmax"]),
                    "ymax": float(row["ymax"]),
                    "score": float(row["score"]),
                    "label": str(row.get("label", "Tree")),
                })

        logger.info("  final detections after merge+NMS: %d", len(detections))

        return {
            "detections": detections,
            "image_width": image_width,
            "image_height": image_height,
            "model": "DeepForest v2 (weecology/deepforest-tree)",
            "score_thresh": score_thresh,
            "used_tiling": True,
            "patch_size": patch_size,
        }


detector_service = DetectorService()
