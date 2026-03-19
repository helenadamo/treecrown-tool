"""Temporary file management for uploaded imagery."""

import os
import tempfile
import uuid
from pathlib import Path

_TEMP_DIR = Path(tempfile.gettempdir()) / "treecrown_uploads"
_TEMP_DIR.mkdir(parents=True, exist_ok=True)

_CONTENT_TYPE_EXT: dict[str, str] = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/tiff": ".tif",
    "image/geotiff": ".tif",
    "application/octet-stream": ".tif",  # Fallback for TIFF from some clients.
}


def is_tiff_by_magic(contents: bytes) -> bool:
    """Return True if bytes start with a TIFF magic number (II or MM)."""
    return contents[:2] in (b"II", b"MM")


def sniff_content_type(contents: bytes, declared: str) -> str:
    """Return the best-guess MIME type, correcting misidentified TIFFs."""
    if declared in ("application/octet-stream", ""):
        if is_tiff_by_magic(contents):
            return "image/tiff"
    return declared


def save_temp_image(contents: bytes, content_type: str) -> str:
    """Write raw bytes to a uniquely named temp file and return its path."""
    ct = sniff_content_type(contents, content_type)
    ext = _CONTENT_TYPE_EXT.get(ct, ".jpg")
    path = _TEMP_DIR / f"{uuid.uuid4()}{ext}"
    path.write_bytes(contents)
    return str(path)


def cleanup_temp_file(path: str) -> None:
    """Delete a temp file, silently ignoring errors."""
    try:
        os.unlink(path)
    except OSError:
        pass
