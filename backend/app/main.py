import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes_predict import router as predict_router
from app.services.crown_segmentation import segmentation_service
from app.services.detector import detector_service

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Initializing tree crown detection model…")
    try:
        detector_service.initialize()
        logger.info("Detection model ready.")
    except Exception as exc:
        logger.error("Detection model initialization failed: %s", exc)

    # SAM is lazily initialised on the first segmentation request.
    # If the checkpoint already exists, pre-load it now so the first
    # request does not pay the loading cost.
    if (
        (Path(__file__).parent.parent / "models" / "sam_vit_b_01ec64.pth").exists()
    ):
        logger.info("SAM checkpoint found — pre-loading segmentation model…")
        try:
            segmentation_service.lazy_initialize()
        except Exception as exc:
            logger.warning("SAM pre-load skipped: %s", exc)

    yield
    logger.info("Shutting down.")


app = FastAPI(
    title="TreeCrown AI",
    description=(
        "AI-based individual tree crown detection from orthomosaic imagery. "
        "Powered by DeepForest with a modular backend designed for GeoAI workflows."
    ),
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://localhost:3000",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(predict_router, prefix="/api", tags=["Detection"])


@app.get("/health", tags=["Health"])
async def health():
    return {
        "status": "ok",
        "model_ready": detector_service.is_ready,
        "segmentation_ready": segmentation_service.is_ready,
    }
