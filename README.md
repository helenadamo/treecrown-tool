# TreeCrown.

Individual tree crown detection from orthomosaic imagery. DeepForest v2 for detection; optional SAM (Segment Anything) for crown polygon extraction.

---

## Features

- **Two-stage pipeline** — DeepForest RetinaNet → optional SAM ViT-B segmentation. Bboxes become polygons when SAM is enabled.
- **Multi-scale tiled inference** — 3 scales (patch/2, patch, patch×2) merged with `batched_nms`; handles variable GSD.
- **SAM** — Adaptive bbox padding (5%/10%/15% by crown size), box+point prompts, multimask scoring, morphological cleanup, quality filters. Uses CUDA when available.
- **Export** — JSON, GeoJSON (bbox or crown polygons), Crown Map. GSD yields real-world metrics and biomass proxies.
- **UI** — Confidence slider, zoom/pan canvas, timing display (detection + SAM + total).

---

## Architecture

```
tree-detect/
├── backend/   FastAPI · DeepForest · SAM
│   ├── app/api/routes_predict.py      # POST /api/predict
│   ├── app/services/detector.py       # predict_tile × scales + NMS
│   ├── app/services/crown_segmentation.py  # SAM box+point, multimask, cleanup
│   └── app/schemas/prediction.py
└── frontend/  React · Vite · Canvas
    └── src/components/   StatusBar, ImageViewer, DetectionSettings, SummaryPanel
```

| Component | Stack |
|-----------|-------|
| Detection | DeepForest v2 (`weecology/deepforest-tree`), `predict_tile`, `torchvision.batched_nms` |
| Segmentation | `segment-anything` ViT-B, `SamPredictor`, CUDA if available |
| Backend | FastAPI, Pydantic |
| Frontend | React, Vite, Canvas API |

---

## Run

```bash
# Backend
cd backend && python -m venv .venv && .venv\Scripts\activate  # or source .venv/bin/activate
pip install -r requirements.txt && python run.py   # → :8000

# Frontend
cd frontend && npm install && npm run dev          # → :5173
```

DeepForest (~200 MB) and SAM (~375 MB) download on first use.

---

## API

**`POST /api/predict`** — multipart form.

| Param | Default | Notes |
|-------|---------|-------|
| `score_thresh` | 0.08 | Min confidence |
| `patch_size` | 400 | Base tile px |
| `patch_overlap` | 0.5 | 0–0.75 |
| `iou_threshold` | 0.10 | NMS IoU |
| `multi_scale` | true | 3 scales |
| `use_segmentation` | false | SAM polygons |
| `gsd_m_per_px` | — | Real-world metrics |
| `debug_sam` | false | Single-detection SAM debug |

**Response** includes `timing_ms`: `{ detection_ms, segmentation_ms, total_ms }`.

---

## Tips

| Scenario | Settings |
|----------|----------|
| Drone 50–80 m | patch 200, multi-scale on |
| Drone 100–150 m | patch 400, threshold 10% |
| Dense canopy | overlap 0.55–0.60 |
| Fast run (no polygons) | `use_segmentation=false` |

SAM adds ~5–20 s depending on crown count and GPU. Debug mode (`debug_sam=true`) writes raw mask, cleaned mask, and overlay to `backend/debug_output/`.

---

## Limitations

- Trained on NEON temperate/coniferous (eastern US). Quality may vary on tropical/boreal/urban.
- Coordinates are image pixels; georeference via GeoTIFF/world file for GIS.
- Large images (>50 MB) scale inference time linearly.

---

## License

MIT. DeepForest weights: [weecology/DeepForest](https://github.com/weecology/DeepForest).
