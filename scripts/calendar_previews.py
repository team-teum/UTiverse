"""Bounded, optional preview metadata from an already qualified official notice."""

import base64
import io
import re
from urllib.parse import urljoin, urlsplit

from calendar_sources import open_public

MAX_IMAGE_BYTES = 1_250_000
MAX_THUMBNAIL_BYTES = 8_000
MAX_EXCERPT = 360
# Skip the whole excerpt, not just the apparent contact string.
CONTACT = re.compile(r"@|https?://|www\.|[0-9][0-9 ()-]{6,}[0-9]|(?:문의|연락처|신청 링크)\s*[:：]", re.I)


def excerpt(value):
    if not isinstance(value, str) or any(c in value for c in "<>"):
        return None
    text = " ".join(value.split())
    if not text or not text.isprintable():
        return None
    if len(text) > MAX_EXCERPT:
        # Only publish complete opening sentences; don't invent or rewrite a summary.
        suffix = " …"
        window = text[:MAX_EXCERPT - len(suffix) + 1]
        boundaries = list(re.finditer(r"[.!?。！？](?=\s)", window))
        if not boundaries:
            return None
        text = text[:boundaries[-1].end()] + suffix
    return text if not CONTACT.search(text) else None


def image_url(notice, value):
    if (not isinstance(value, str) or not value or value.startswith("///")
            or any(c.isspace() or c == "\\" for c in value)):
        return None
    try:
        target = urlsplit(urljoin(notice, value))
        if (target.scheme != "https" or target.netloc != urlsplit(notice).netloc
                or target.query or target.fragment
                or not re.search(r"\.(?:jpe?g|png|webp)$", target.path, re.I)):
            return None
    except ValueError:
        return None
    return target.geturl()


def raster_thumbnail(data):
    from PIL import Image, ImageOps

    try:
        with Image.open(io.BytesIO(data), formats=("JPEG", "PNG", "WEBP")) as src:
            max_pixels = 24_000_000 if src.format == "JPEG" else 12_000_000
            if (getattr(src, "is_animated", False) or min(src.size) < 64
                    or src.width * src.height > max_pixels):
                return None
            if src.format == "JPEG":
                src.draft("RGB", (640, 640))
            src = ImageOps.exif_transpose(src)
            src.thumbnail((320, 320))
            rgb = Image.new("RGB", src.size, "#17132b")
            rgba = src.convert("RGBA")
            rgb.paste(rgba, mask=rgba.getchannel("A"))
            for limit in (320, 224, 160):
                rgb.thumbnail((limit, limit))
                encoded = io.BytesIO()
                rgb.save(encoded, "WEBP", quality=72, method=6)
                result = encoded.getvalue()
                if len(result) <= MAX_THUMBNAIL_BYTES:
                    return base64.b64encode(result).decode("ascii")
    except (OSError, ValueError, Image.DecompressionBombError):
        return None
    return None


def fetch_thumbnail(url):
    with open_public(url) as response:
        if response.headers.get_content_type() not in {"image/jpeg", "image/png", "image/webp"}:
            return None
        if any(flag in response.headers.get("X-Robots-Tag", "").lower()
               for flag in ("noimageindex", "noarchive", "noindex", "none")):
            return None
        length = response.headers.get("Content-Length", "")
        if length.isascii() and length.isdecimal() and int(length) > MAX_IMAGE_BYTES:
            return None
        data = response.read(MAX_IMAGE_BYTES + 1)
    return raster_thumbnail(data) if len(data) <= MAX_IMAGE_BYTES else None
