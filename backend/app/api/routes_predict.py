import logging
import time
from typing import Optional

from fastapi import APIRouter, File, Form, HTTPException, UploadFile

from app.schemas.prediction import CanopySummary, PredictionResponse
from app.services.crown_segmentation import segmentation_service
from app.services.detector import detector_service
from app.utils.canopy_metrics import enrich_detections
from app.utils.image_io import cleanup_temp_file, save_temp_image

logger = logging.getLogger(__name__)

router = APIRouter()

ALLOWED_CONTENT_TYPES = {
    "image/jpeg",
    "image/png",
    "image/tiff",
    "image/geotiff",
    "application/octet-stream",
}
MAX_FILE_SIZE_MB = 100


@router.post("/predict", response_model=PredictionResponse)
async def predict(
    file: UploadFile = File(...),
    score_thresh: float = Form(default=0.08, ge=0.03, le=1.0),
    patch_size: int = Form(default=400, ge=100, le=2000),
    patch_overlap: float = Form(default=0.5, ge=0.0, le=0.75),
    iou_threshold: float = Form(default=0.10, ge=0.05, le=1.0),
    multi_scale: bool = Form(default=True),
    gsd_m_per_px: Optional[float] = Form(
        default=None,
        ge=0.0,
        description=(
            "Ground sampling distance (metres per pixel). "
            "When provided, real-world crown dimensions and biomass proxies are computed."
        ),
    ),
    use_segmentation: bool = Form(
        default=False,
        description=(
            "When True, runs SAM Stage-2 segmentation on each detected bounding box "
            "to produce precise crown polygons. Requires the segment-anything package "
            "and the SAM ViT-B checkpoint (~375 MB, downloaded automatically on first use). "
            "Adds significant processing time (~5–20 s depending on tree count and hardware)."
        ),
    ),
    debug_sam: bool = Form(
        default=False,
        description="When True, runs SAM on a single detection only, saves mask/overlay to debug_output/, logs and returns debug info.",
    ),
    debug_detection_index: int = Form(
        default=0,
        ge=0,
        description="Which detection index to run SAM on when debug_sam=True (0-based).",
    ),
):
    """Run tree crown detection on an uploaded image.

    Uses multi-scale tiled inference by default: patch_size/2, patch_size,
    and patch_size*2 are all run and merged with a global NMS pass. This
    ensures crowns at any pixel scale are detected.
    """
    if file.content_type not in ALLOWED_CONTENT_TYPES and not (
        file.filename or ""
    ).lower().endswith((".tif", ".tiff")):
        raise HTTPException(
            status_code=422,
            detail=(
                f"Unsupported file type '{file.content_type}'. "
                "Accepted formats: JPEG, PNG, GeoTIFF."
            ),
        )

    contents = await file.read()
    size_mb = len(contents) / (1024 * 1024)

    if size_mb > MAX_FILE_SIZE_MB:
        raise HTTPException(
            status_code=413,
            detail=f"File size {size_mb:.1f} MB exceeds the {MAX_FILE_SIZE_MB} MB limit.",
        )

    if not detector_service.is_ready:
        raise HTTPException(
            status_code=503,
            detail="Detection model is not ready. The server may still be initializing.",
        )

    temp_path = save_temp_image(contents, file.content_type)
    try:
        t0 = time.perf_counter()
        result = detector_service.predict(
            temp_path,
            score_thresh=score_thresh,
            patch_size=patch_size,
            patch_overlap=patch_overlap,
            iou_threshold=iou_threshold,
            multi_scale=multi_scale,
        )
        t_detection = time.perf_counter() - t0

        raw_dets = result["detections"]

        # Stage 2: SAM crown segmentation (optional)
        seg_used = False
        seg_error: Optional[str] = None
        debug_sam_info: Optional[dict] = None
        t_segmentation = 0.0

        if debug_sam and raw_dets:
            # Debug mode: run SAM on single detection only, save mask/overlay, log.
            idx = min(debug_detection_index, len(raw_dets) - 1)
            segmentation_service.lazy_initialize()
            t_seg_start = time.perf_counter()
            polygon, debug_sam_info = segmentation_service.segment_single_debug(
                temp_path, raw_dets[idx], det_index=idx
            )
            t_segmentation = time.perf_counter() - t_seg_start
            raw_dets = [
                {**d, "polygon": polygon if i == idx else None}
                for i, d in enumerate(raw_dets)
            ]
            seg_used = polygon is not None
        elif use_segmentation:
            segmentation_service.lazy_initialize()
            if segmentation_service.is_ready:
                n = len(raw_dets)
                if n > 100:
                    logger.info(
                        "SAM: running on %d detections — this may take 2–5 min, please wait.",
                        n,
                    )
                t_seg_start = time.perf_counter()
                raw_dets = segmentation_service.segment_detections(
                    temp_path, raw_dets
                )
                t_segmentation = time.perf_counter() - t_seg_start
                seg_used = any(d.get("polygon") is not None for d in raw_dets)
                if not seg_used and raw_dets:
                    seg_error = "all_failed"
            else:
                seg_error = "not_ready"
                logger.warning(
                    "Segmentation requested but SAM not ready "
                    "(check logs for download/install errors)."
                )

        # Post-processing: crown geometry + canopy/biomass metrics
        # Polygon area (Shoelace) is preferred over bbox area when available.
        enriched_dets, summary = enrich_detections(
            raw_dets,
            result["image_width"],
            result["image_height"],
            gsd_m_per_px=gsd_m_per_px or None,
        )
        result["detections"]         = enriched_dets
        result["canopy_summary"]     = summary
        result["gsd_m_per_px"]      = gsd_m_per_px
        result["segmentation_used"]  = seg_used
        result["segmentation_error"] = seg_error
        result["debug_sam"]          = debug_sam_info

        t_total = time.perf_counter() - t0
        result["timing_ms"] = {
            "detection_ms": round(t_detection * 1000),
            "segmentation_ms": round(t_segmentation * 1000),
            "total_ms": round(t_total * 1000),
        }

        logger.info(
            "Done: %d detections | seg=%s | multi=%s patch=%dpx overlap=%.2f "
            "thresh=%.2f | gsd=%s | %.1f MB | '%s' | detection=%.1fs seg=%.1fs total=%.1fs",
            len(result["detections"]),
            seg_used,
            multi_scale,
            patch_size,
            patch_overlap,
            score_thresh,
            f"{gsd_m_per_px} m/px" if gsd_m_per_px else "none",
            size_mb,
            file.filename,
            t_detection,
            t_segmentation,
            t_total,
        )
        return result
    except RuntimeError as exc:
        logger.error("Inference error: %s", exc)
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    finally:
        cleanup_temp_file(temp_path)
