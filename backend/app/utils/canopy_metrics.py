"""canopy_metrics.py — Pure functions for crown geometry, canopy cover, and
biomass estimation.

All functions are stateless and side-effect-free.  They consume raw detection
dicts (xmin/ymin/xmax/ymax/score/label) produced by detector.py and return
enriched dicts and a summary object.  The detection pipeline is never touched.

Biomass proxy formula (crown-area allometric approximation):

    equivalent_crown_diameter_m = 2 × sqrt(crown_area_m² / π)
    estimated_biomass_kg  = a × (equivalent_crown_diameter_m ^ b)
                            default a = 8,  b = 2.3
    estimated_carbon_kg   = biomass × 0.47
    estimated_co2_kg      = carbon  × 3.67

DISCLAIMER
Biomass and carbon values are rough crown-based estimates derived from
orthomosaic detections.  They are not field-validated measurements and
should be used only for exploratory analysis.
"""

from __future__ import annotations

import math
from typing import Optional


# ── Geometry helpers ───────────────────────────────────────────────────────────

def _shoelace_area(polygon: list[list[float]]) -> float:
    """Return the absolute area enclosed by *polygon* (Shoelace formula).

    ``polygon`` is a list of [x, y] pairs in pixel space.  The polygon
    does not need to be closed (the wrap-around term is handled internally).
    """
    n = len(polygon)
    if n < 3:
        return 0.0
    area = 0.0
    for i in range(n):
        x0, y0 = polygon[i]
        x1, y1 = polygon[(i + 1) % n]
        area += x0 * y1 - x1 * y0
    return abs(area) / 2.0

BIOMASS_A_DEFAULT = 8.0
BIOMASS_B_DEFAULT = 2.3

DISCLAIMER = (
    "Biomass and carbon values are rough crown-based estimates derived from "
    "orthomosaic detections. They are not field-validated measurements and "
    "should be used only for exploratory analysis."
)


# ── Per-tree crown geometry ────────────────────────────────────────────────────

def crown_geometry(
    det: dict,
    gsd_m_per_px: Optional[float] = None,
    biomass_a: float = BIOMASS_A_DEFAULT,
    biomass_b: float = BIOMASS_B_DEFAULT,
) -> dict:
    """Compute crown geometry fields for a single bounding-box detection.

    Args:
        det:          dict containing at minimum xmin, ymin, xmax, ymax.
        gsd_m_per_px: ground sampling distance (metres per pixel). When
                      provided, real-world dimensions and biomass proxies are
                      included.
        biomass_a:    allometric coefficient  (default 8).
        biomass_b:    allometric exponent     (default 2.3).

    Returns:
        dict of new geometry fields to merge into the detection dict.
    """
    w_px = det["xmax"] - det["xmin"]
    h_px = det["ymax"] - det["ymin"]
    diam_px  = (w_px + h_px) / 2.0

    # Prefer SAM polygon area (Shoelace) over the cruder bbox rectangle area.
    polygon  = det.get("polygon")
    area_px  = _shoelace_area(polygon) if polygon else (w_px * h_px)

    result: dict = {
        "crown_width_px":    round(w_px,    2),
        "crown_height_px":   round(h_px,    2),
        "crown_diameter_px": round(diam_px, 2),
        "crown_area_px":     round(area_px, 2),
    }

    if gsd_m_per_px and gsd_m_per_px > 0:
        w_m    = w_px  * gsd_m_per_px
        h_m    = h_px  * gsd_m_per_px
        area_m = area_px * (gsd_m_per_px ** 2)

        # Equivalent crown diameter from circle-equivalent area (more accurate
        # than the simple mean of width and height for irregular crowns).
        eq_diam_m = 2.0 * math.sqrt(area_m / math.pi)

        biomass_kg = biomass_a * (eq_diam_m ** biomass_b)
        carbon_kg  = biomass_kg * 0.47
        co2_kg     = carbon_kg  * 3.67

        result["crown_width_m"]                = round(w_m,        3)
        result["crown_height_m"]               = round(h_m,        3)
        result["crown_area_m2"]                = round(area_m,     3)
        result["crown_diameter_m"]             = round((w_m + h_m) / 2.0, 3)
        result["equivalent_crown_diameter_m"]  = round(eq_diam_m,  3)
        result["biomass_estimate_kg"]          = round(biomass_kg, 3)
        result["carbon_estimate_kg"]           = round(carbon_kg,  3)
        result["co2_estimate_kg"]              = round(co2_kg,     3)

    return result


# ── Image-level canopy summary ─────────────────────────────────────────────────

def canopy_summary(
    detections: list[dict],
    image_width: int,
    image_height: int,
    gsd_m_per_px: Optional[float] = None,
) -> dict:
    """Return aggregate canopy and biomass metrics across all detections.

    Args:
        detections:   list of enriched detection dicts (already have crown_* keys).
        image_width:  image width in pixels.
        image_height: image height in pixels.
        gsd_m_per_px: optional ground sampling distance in metres per pixel.

    Returns:
        dict of image-level summary fields ready for JSON serialisation.
    """
    n = len(detections)
    if n == 0:
        return _empty_summary(gsd_m_per_px)

    total_area_px = sum(d["crown_area_px"] for d in detections)
    avg_diam_px   = sum(d["crown_diameter_px"] for d in detections) / n
    image_area_px = image_width * image_height
    cover_pct     = (total_area_px / image_area_px * 100) if image_area_px > 0 else 0.0

    summary: dict = {
        "tree_count":                n,
        "average_crown_diameter_px": round(avg_diam_px,   2),
        "total_canopy_area_px":      round(total_area_px, 2),
        "canopy_cover_percentage":   round(cover_pct,     3),
    }

    if gsd_m_per_px and gsd_m_per_px > 0:
        total_area_m2 = sum(d.get("crown_area_m2",      0.0) for d in detections)
        avg_diam_m    = sum(d.get("crown_diameter_m",   0.0) for d in detections) / n
        avg_eq_diam_m = sum(d.get("equivalent_crown_diameter_m", 0.0) for d in detections) / n
        total_biomass = sum(d.get("biomass_estimate_kg", 0.0) for d in detections)
        total_carbon  = sum(d.get("carbon_estimate_kg",  0.0) for d in detections)
        total_co2     = sum(d.get("co2_estimate_kg",     0.0) for d in detections)

        summary["average_crown_diameter_m"]           = round(avg_diam_m,    3)
        summary["average_equivalent_crown_diameter_m"] = round(avg_eq_diam_m, 3)
        summary["total_canopy_area_m2"]               = round(total_area_m2, 2)
        summary["total_estimated_biomass_kg"]         = round(total_biomass, 2)
        summary["total_estimated_carbon_kg"]          = round(total_carbon,  2)
        summary["total_estimated_co2_kg"]             = round(total_co2,     2)
        summary["disclaimer"]                         = DISCLAIMER

    return summary


# ── Enrichment helper (single entry point for the route) ─────────────────────

def enrich_detections(
    detections: list[dict],
    image_width: int,
    image_height: int,
    gsd_m_per_px: Optional[float] = None,
    biomass_a: float = BIOMASS_A_DEFAULT,
    biomass_b: float = BIOMASS_B_DEFAULT,
) -> tuple[list[dict], dict]:
    """Enrich each detection with geometry fields and compute the canopy summary.

    This is the single entry point called by the route handler after inference.
    It does not touch the detector or anything in the detection pipeline.

    Returns:
        (enriched_detections, canopy_summary_dict)
    """
    enriched = [
        {**det, **crown_geometry(det, gsd_m_per_px, biomass_a, biomass_b)}
        for det in detections
    ]
    summary = canopy_summary(enriched, image_width, image_height, gsd_m_per_px)
    return enriched, summary


# ── Internal ──────────────────────────────────────────────────────────────────

def _empty_summary(gsd_m_per_px: Optional[float]) -> dict:
    base: dict = {
        "tree_count":                0,
        "average_crown_diameter_px": 0.0,
        "total_canopy_area_px":      0.0,
        "canopy_cover_percentage":   0.0,
    }
    if gsd_m_per_px and gsd_m_per_px > 0:
        base["average_crown_diameter_m"]            = 0.0
        base["average_equivalent_crown_diameter_m"] = 0.0
        base["total_canopy_area_m2"]                = 0.0
        base["total_estimated_biomass_kg"]          = 0.0
        base["total_estimated_carbon_kg"]           = 0.0
        base["total_estimated_co2_kg"]              = 0.0
        base["disclaimer"]                          = DISCLAIMER
    return base
