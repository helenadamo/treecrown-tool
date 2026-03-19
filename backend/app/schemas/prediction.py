from __future__ import annotations

from typing import Optional

from pydantic import BaseModel, Field


class Detection(BaseModel):
    # ── Core bounding box ─────────────────────────────────────────────────────
    xmin:  float = Field(..., description="Left edge of bounding box (pixels)")
    ymin:  float = Field(..., description="Top edge of bounding box (pixels)")
    xmax:  float = Field(..., description="Right edge of bounding box (pixels)")
    ymax:  float = Field(..., description="Bottom edge of bounding box (pixels)")
    score: float = Field(..., ge=0.0, le=1.0, description="Detection confidence [0–1]")
    label: str   = Field(default="Tree", description="Class label")

    # ── SAM crown polygon (Stage 2) — None when segmentation not requested ────
    polygon: Optional[list[list[float]]] = Field(
        None,
        description=(
            "Crown boundary polygon as [[x,y], …] image-pixel coordinates. "
            "Present only when use_segmentation=True was requested and SAM "
            "succeeded for this detection."
        ),
    )

    # ── Crown geometry — pixel space (always present after enrichment) ────────
    crown_width_px:    Optional[float] = Field(None, description="Bounding-box width (px)")
    crown_height_px:   Optional[float] = Field(None, description="Bounding-box height (px)")
    crown_diameter_px: Optional[float] = Field(None, description="Mean of width and height (px)")
    crown_area_px:     Optional[float] = Field(None, description="width × height (px²)")

    # ── Crown geometry — real-world (only when GSD is provided) ──────────────
    crown_width_m:               Optional[float] = Field(None, description="Bounding-box width (m)")
    crown_height_m:              Optional[float] = Field(None, description="Bounding-box height (m)")
    crown_diameter_m:            Optional[float] = Field(None, description="Mean of width and height (m)")
    crown_area_m2:               Optional[float] = Field(None, description="Crown footprint area (m²)")
    equivalent_crown_diameter_m: Optional[float] = Field(
        None,
        description="Circle-equivalent diameter: 2×√(area_m²/π) — used in biomass proxy",
    )

    # ── Biomass proxies — approximate estimates, labelled accordingly ─────────
    biomass_estimate_kg: Optional[float] = Field(
        None,
        description="Proxy above-ground biomass estimate (kg) — rough approximation only",
    )
    carbon_estimate_kg:  Optional[float] = Field(
        None,
        description="Proxy carbon stock estimate (kg) = biomass × 0.47 — rough approximation only",
    )
    co2_estimate_kg:     Optional[float] = Field(
        None,
        description="Proxy CO₂ equivalent (kg) = carbon × 3.67 — rough approximation only",
    )


class CanopySummary(BaseModel):
    """Image-level canopy and biomass aggregate metrics."""

    tree_count:                int
    average_crown_diameter_px: float
    total_canopy_area_px:      float
    canopy_cover_percentage:   float   = Field(..., description="Total crown area ÷ image area × 100 (%)")

    # Real-world aggregates — only present when GSD is provided
    average_crown_diameter_m:             Optional[float] = None
    average_equivalent_crown_diameter_m:  Optional[float] = None
    total_canopy_area_m2:                 Optional[float] = None
    disclaimer:                           Optional[str]   = None

    # Biomass aggregates — rough proxy estimates
    total_estimated_biomass_kg: Optional[float] = Field(
        None, description="Sum of per-tree biomass proxies (kg) — rough approximation only"
    )
    total_estimated_carbon_kg:  Optional[float] = Field(
        None, description="Sum of per-tree carbon proxies (kg) — rough approximation only"
    )
    total_estimated_co2_kg:     Optional[float] = Field(
        None, description="Sum of per-tree CO₂ equivalents (kg) — rough approximation only"
    )


class PredictionResponse(BaseModel):
    detections:    list[Detection]
    image_width:   int
    image_height:  int
    model:         str
    score_thresh:  float
    used_tiling:   bool
    patch_size:    Optional[int]          = None
    gsd_m_per_px:  Optional[float]        = Field(None, description="Ground sampling distance used (m/px)")
    canopy_summary: Optional[CanopySummary] = None
    segmentation_used: bool = Field(
        default=False,
        description=(
            "True when SAM segmentation was requested, the model was ready, "
            "and at least one polygon was generated."
        ),
    )
    segmentation_error: Optional[str] = Field(
        default=None,
        description=(
            "Set when use_segmentation=True but SAM failed: 'not_ready' or "
            "'all_failed'. Enables UI to explain why ellipses are shown."
        ),
    )
    debug_sam: Optional[dict] = Field(
        default=None,
        description=(
            "Present when debug_sam=True: mask_non_empty, polygon_vertices, "
            "used_ellipse_fallback, mask_path, cleaned_mask_path, overlay_path."
        ),
    )
    timing_ms: Optional[dict] = Field(
        default=None,
        description=(
            "Processing times in milliseconds: detection_ms, segmentation_ms, total_ms. "
            "Enables UI to show elapsed time and estimates."
        ),
    )
