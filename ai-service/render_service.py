"""
AI Photorealistic Interior Render Service

Converts a Three.js geometric 3D reference render (plus optional depth map and
structured design metadata) into a photorealistic interior visualization using
verified image-to-image / structural-conditioning APIs configured via backend
environment variables.

Never fabricates images or exposes API keys to the frontend.
"""

from __future__ import annotations

import base64
import json
import os
from typing import Any, Dict, List, Optional, Tuple
try:
    import httpx
except ImportError:  # pragma: no cover - installed in Docker / venv via requirements.txt
    httpx = None  # type: ignore[assignment]


SUPPORTED_STYLES = {
    "MODERN": "Modern Contemporary interior design with clean architectural lines, natural oak/walnut surfaces, warm neutral textiles, and subtle indirect cove lighting",
    "MINIMALIST": "Minimalist Scandinavian interior design with uncluttered surfaces, pale timber, soft matte finishes, linen upholstery, and abundant diffused daylight",
    "LUXURY": "Warm Luxury interior design with rich walnut millwork, brushed brass accents, tailored upholstery, layered warm architectural lighting, and high-end stone/wood detailing",
    "CLASSIC": "Classic Warm Timber interior design with timeless wood joinery, rich grain textures, soft cream plaster walls, and balanced warm ambiance",
    "JAPANDI": "Japandi interior design blending Japanese warmth and Scandinavian minimalism, natural matte wood, organic cotton/linen fabrics, and serene soft shadows",
}

LIGHTING_DESCRIPTIONS = {
    "daylight": "bright natural morning daylight streaming from windows with crisp soft contact shadows and balanced exposure",
    "evening": "warm golden-hour / evening interior ambiance with 2700K architectural cove and bedside accent lighting and rich soft shadows",
    "studio": "balanced architectural photography studio lighting with soft diffused fill, crisp material highlights, and natural ambient occlusion",
}

CAMERA_DESCRIPTIONS = {
    "corner": "wide-angle architectural corner perspective shot (24mm full-frame lens, natural vertical lines)",
    "eye": "eye-level interior walkthrough photograph (35mm architectural lens, natural human perspective)",
    "front": "straight-on architectural elevation photograph",
    "iso": "elevated three-quarter architectural overview photograph",
    "top": "overhead top-down architectural floor-plan visualization",
}


def detect_provider() -> Tuple[Optional[str], Dict[str, Any]]:
    """Inspect backend environment variables to determine the configured AI render provider."""
    explicit = (os.getenv("AI_RENDER_PROVIDER") or "").strip().lower()
    xai_key = (os.getenv("XAI_API_KEY") or "").strip()
    stability_key = (os.getenv("STABILITY_API_KEY") or "").strip()
    gemini_key = (os.getenv("GEMINI_API_KEY") or "").strip()
    openai_key = (os.getenv("OPENAI_API_KEY") or "").strip()

    available = {
        "xai": bool(xai_key),
        "stability": bool(stability_key),
        "gemini": bool(gemini_key),
        "openai": bool(openai_key),
    }

    if explicit in available and available[explicit]:
        return explicit, available
    if explicit and explicit in available and not available[explicit]:
        return None, {**available, "requested_unconfigured": explicit}

    for candidate in ("stability", "xai", "gemini", "openai"):
        if available[candidate]:
            return candidate, available

    return None, available


def get_render_service_status() -> Dict[str, Any]:
    provider, available = detect_provider()
    model_map = {
        "xai": os.getenv("XAI_IMAGE_MODEL", "grok-imagine-image-2.0"),
        "stability": "stability-v2beta-control-structure",
        "gemini": os.getenv("GEMINI_IMAGE_MODEL", "gemini-2.5-flash-image"),
        "openai": os.getenv("OPENAI_IMAGE_MODEL", "gpt-image-1"),
    }
    return {
        "configured": provider is not None,
        "provider": provider,
        "model": model_map.get(provider) if provider else None,
        "requires_internet": True,
        "supports_structural_conditioning": provider is not None,
        "available_providers": available,
        "message": (
            f"AI photorealistic render configured via {provider} ({model_map[provider]})."
            if provider
            else "External AI image-to-image API key not configured. Set XAI_API_KEY, STABILITY_API_KEY, GEMINI_API_KEY, or OPENAI_API_KEY in backend environment."
        ),
    }


def build_photorealistic_prompt(
    metadata: Dict[str, Any],
    style: str = "MODERN",
    lighting: str = "daylight",
    camera_angle: str = "corner",
) -> str:
    """Build a geometry-preserving architectural photography prompt from structured 2D/3D layout metadata."""
    room_name = metadata.get("roomName") or "Master Bedroom"
    room_type = (metadata.get("roomType") or "BEDROOM").replace("_", " ").title()
    length_ft = metadata.get("lengthFt", 12)
    width_ft = metadata.get("widthFt", 10)
    height_ft = metadata.get("heightFt", 9)
    wall_finish = metadata.get("wallFinish") or "smooth architectural matte plaster walls with timber baseboards"
    floor_finish = metadata.get("floorFinish") or "warm natural oak timber plank flooring"
    items: List[Dict[str, Any]] = metadata.get("items") or []

    style_key = (style or "MODERN").upper()
    style_desc = SUPPORTED_STYLES.get(style_key, SUPPORTED_STYLES["MODERN"])
    lighting_desc = LIGHTING_DESCRIPTIONS.get((lighting or "daylight").lower(), LIGHTING_DESCRIPTIONS["daylight"])
    camera_desc = CAMERA_DESCRIPTIONS.get((camera_angle or "corner").lower(), CAMERA_DESCRIPTIONS["corner"])

    item_lines: List[str] = []
    for idx, item in enumerate(items, start=1):
        name = item.get("name", "Furniture")
        cat = item.get("category", "General")
        w = item.get("widthFt", 3)
        d = item.get("heightFt", 2)
        h = item.get("verticalHeightFt", 2.5)
        x = item.get("x", 0)
        y = item.get("y", 0)
        rot = item.get("rotation", 0)
        custom = item.get("customizations") or {}
        spec_parts = [
            custom.get("materialName"),
            custom.get("finishName"),
            custom.get("colorName") or custom.get("colorHex"),
            custom.get("hardwareName"),
        ]
        spec = ", ".join([str(p) for p in spec_parts if p])
        spec_text = f" [{spec}]" if spec else ""
        item_lines.append(
            f"{idx}. {name} ({cat}) — {w}ft W x {d}ft D x {h}ft H at plan coordinates ({x}ft, {y}ft), rotation {rot} deg{spec_text}"
        )

    furniture_block = "\n".join(item_lines) if item_lines else "Empty room shell with no placed furniture."

    return (
        f"Photorealistic architectural interior photograph of a {room_type} ({room_name}), "
        f"exact room dimensions {length_ft} ft length x {width_ft} ft width x {height_ft} ft ceiling height. "
        f"Camera: {camera_desc}. Lighting: {lighting_desc}. Style: {style_desc}. "
        f"Surfaces: {wall_finish}; {floor_finish}. "
        f"Strictly preserve the exact spatial geometry, perspective, furniture count ({len(items)} items), "
        f"relative positions, proportions, colors, and door/window placements shown in the provided 3D reference image"
        f"{' and depth map' if metadata.get('hasDepthMap') else ''}. "
        f"Render realistic wood grain, woven fabrics, tactile wall plaster, glass reflections, soft contact shadows, "
        f"and global illumination like an Architectural Digest photograph of a completed interior project. "
        f"Do NOT add extra major furniture, remove existing pieces, or alter the layout.\n"
        f"Structured furniture inventory:\n{furniture_block}"
    )


async def _call_stability_structure(
    api_key: str,
    image_bytes: bytes,
    depth_bytes: Optional[bytes],
    prompt: str,
    timeout_s: float,
) -> Dict[str, Any]:
    """
    Calls Stability AI v2beta Structure Control (/v2beta/stable-image/control/structure).
    Uses the depth map when available (or the 3D render image) as structural conditioning.
    """
    url = "https://api.stability.ai/v2beta/stable-image/control/structure"
    conditioning_bytes = depth_bytes or image_bytes
    control_strength = os.getenv("STABILITY_CONTROL_STRENGTH", "0.78")

    headers = {
        "Authorization": f"Bearer {api_key}",
        "Accept": "application/json",
    }
    files = {
        "image": ("structure_reference.png", conditioning_bytes, "image/png"),
    }
    data = {
        "prompt": prompt[:9500],
        "negative_prompt": "blurry, distorted geometry, floating furniture, extra beds, extra wardrobes, low quality, cartoon, wireframe, CAD text, watermark",
        "control_strength": str(control_strength),
        "style_preset": "photorealistic",
        "output_format": "png",
    }

    async with httpx.AsyncClient(timeout=timeout_s) as client:
        resp = await client.post(url, headers=headers, files=files, data=data)

    if resp.status_code >= 400:
        raise RuntimeError(f"Stability AI API error ({resp.status_code}): {resp.text[:400]}")

    payload = resp.json()
    b64 = payload.get("image")
    if not b64:
        raise RuntimeError("Stability AI response did not contain an image payload")

    return {
        "image_base64": b64,
        "mime_type": "image/png",
        "provider": "stability",
        "model": "stable-image-control-structure",
        "structural_conditioning": "depth_map" if depth_bytes else "3d_reference_image",
        "seed": payload.get("seed"),
    }


async def _call_gemini_image_edit(
    api_key: str,
    image_bytes: bytes,
    depth_bytes: Optional[bytes],
    prompt: str,
    timeout_s: float,
) -> Dict[str, Any]:
    """
    Calls Google Gemini generateContent with multimodal reference image (+ optional depth map)
    and responseModalities=['TEXT', 'IMAGE'].
    """
    model = os.getenv("GEMINI_IMAGE_MODEL", "gemini-2.5-flash-image").strip()
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"

    parts: List[Dict[str, Any]] = [
        {"text": prompt},
        {
            "inlineData": {
                "mimeType": "image/png",
                "data": base64.b64encode(image_bytes).decode("ascii"),
            }
        },
    ]
    if depth_bytes:
        parts.append({"text": "Depth map of the exact 3D scene for strict spatial geometry and occlusion alignment:"})
        parts.append(
            {
                "inlineData": {
                    "mimeType": "image/png",
                    "data": base64.b64encode(depth_bytes).decode("ascii"),
                }
            }
        )

    body = {
        "contents": [{"parts": parts}],
        "generationConfig": {
            "responseModalities": ["TEXT", "IMAGE"],
        },
    }

    async with httpx.AsyncClient(timeout=timeout_s) as client:
        resp = await client.post(
            url,
            headers={"x-goog-api-key": api_key, "Content-Type": "application/json"},
            json=body,
        )

    if resp.status_code >= 400:
        raise RuntimeError(f"Gemini Image API error ({resp.status_code}): {resp.text[:400]}")

    payload = resp.json()
    for candidate in payload.get("candidates", []):
        for part in candidate.get("content", {}).get("parts", []):
            inline = part.get("inlineData") or part.get("inline_data")
            if inline and inline.get("data"):
                return {
                    "image_base64": inline["data"],
                    "mime_type": inline.get("mimeType") or inline.get("mime_type") or "image/png",
                    "provider": "gemini",
                    "model": model,
                    "structural_conditioning": "3d_reference_and_depth_map" if depth_bytes else "3d_reference_image",
                }

    raise RuntimeError("Gemini API returned no image output in candidates")


async def _call_openai_image_edit(
    api_key: str,
    image_bytes: bytes,
    depth_bytes: Optional[bytes],
    prompt: str,
    timeout_s: float,
) -> Dict[str, Any]:
    """
    Calls OpenAI POST /v1/images/edits with gpt-image-1 and multipart reference image(s).
    """
    model = os.getenv("OPENAI_IMAGE_MODEL", "gpt-image-1").strip()
    url = "https://api.openai.com/v1/images/edits"

    files: List[Tuple[str, Tuple[str, bytes, str]]] = [
        ("image[]", ("reference_3d.png", image_bytes, "image/png")),
    ]
    if depth_bytes:
        files.append(("image[]", ("depth_map.png", depth_bytes, "image/png")))

    data = {
        "model": model,
        "prompt": prompt[:30000],
        "size": os.getenv("OPENAI_IMAGE_SIZE", "1536x1024"),
        "quality": os.getenv("OPENAI_IMAGE_QUALITY", "high"),
    }

    async with httpx.AsyncClient(timeout=timeout_s) as client:
        resp = await client.post(
            url,
            headers={"Authorization": f"Bearer {api_key}"},
            files=files,
            data=data,
        )

    if resp.status_code >= 400:
        raise RuntimeError(f"OpenAI Images Edits API error ({resp.status_code}): {resp.text[:400]}")

    payload = resp.json()
    first = (payload.get("data") or [{}])[0]
    if first.get("b64_json"):
        return {
            "image_base64": first["b64_json"],
            "mime_type": "image/png",
            "provider": "openai",
            "model": model,
            "structural_conditioning": "3d_reference_and_depth_map" if depth_bytes else "3d_reference_image",
        }

    if first.get("url"):
        async with httpx.AsyncClient(timeout=30.0) as dl_client:
            img_resp = await dl_client.get(first["url"])
            img_resp.raise_for_status()
            return {
                "image_base64": base64.b64encode(img_resp.content).decode("ascii"),
                "mime_type": "image/png",
                "provider": "openai",
                "model": model,
                "structural_conditioning": "3d_reference_and_depth_map" if depth_bytes else "3d_reference_image",
            }

    raise RuntimeError("OpenAI response did not contain image data")


async def _call_xai_image_edit(
    api_key: str,
    image_bytes: bytes,
    depth_bytes: Optional[bytes],
    prompt: str,
    timeout_s: float,
) -> Dict[str, Any]:
    """
    Calls xAI Grok Image Edits endpoint (POST https://api.x.ai/v1/images/edits)
    using grok-imagine-image-2.0 with the 3D color reference image (+ optional depth map).
    """
    model = os.getenv("XAI_IMAGE_MODEL", "grok-imagine-image-2.0").strip()
    url = "https://api.x.ai/v1/images/edits"

    images: List[Dict[str, str]] = [
        {
            "type": "image_url",
            "url": f"data:image/png;base64,{base64.b64encode(image_bytes).decode('ascii')}",
        }
    ]
    if depth_bytes:
        images.append(
            {
                "type": "image_url",
                "url": f"data:image/png;base64,{base64.b64encode(depth_bytes).decode('ascii')}",
            }
        )

    body: Dict[str, Any] = {
        "model": model,
        "prompt": prompt,
        "images": images,
        "resolution": os.getenv("XAI_IMAGE_RESOLUTION", "1k"),
        "quality": os.getenv("XAI_IMAGE_QUALITY", "medium"),
        "response_format": "b64_json",
        "n": 1,
    }

    async with httpx.AsyncClient(timeout=timeout_s) as client:
        resp = await client.post(
            url,
            headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
            json=body,
        )

    if resp.status_code >= 400:
        raise RuntimeError(f"xAI Grok API error ({resp.status_code}): {resp.text[:400]}")

    payload = resp.json()
    first = (payload.get("data") or [{}])[0]
    if first.get("b64_json"):
        return {
            "image_base64": first["b64_json"],
            "mime_type": "image/png",
            "provider": "xai",
            "model": model,
            "structural_conditioning": "3d_reference_and_depth_map" if depth_bytes else "3d_reference_image",
        }

    if first.get("url"):
        async with httpx.AsyncClient(timeout=30.0) as dl_client:
            img_resp = await dl_client.get(first["url"])
            img_resp.raise_for_status()
            return {
                "image_base64": base64.b64encode(img_resp.content).decode("ascii"),
                "mime_type": "image/png",
                "provider": "xai",
                "model": model,
                "structural_conditioning": "3d_reference_and_depth_map" if depth_bytes else "3d_reference_image",
            }

    raise RuntimeError("xAI Grok response did not contain image data")


async def generate_photorealistic_render(
    reference_image_bytes: bytes,
    depth_map_bytes: Optional[bytes],
    design_metadata_raw: str,
    style: str = "MODERN",
    lighting: str = "daylight",
    camera_angle: str = "corner",
) -> Dict[str, Any]:
    """Validate inputs, build structural prompt, and dispatch to the configured AI provider."""
    if httpx is None:
        raise RuntimeError("httpx package is required in ai-service environment (pip install -r requirements.txt).")
    provider, _ = detect_provider()
    if provider is None:
        raise PermissionError(
            "No external image-to-image API key configured on the AI service. "
            "Set XAI_API_KEY, STABILITY_API_KEY, GEMINI_API_KEY, or OPENAI_API_KEY in your backend .env file."
        )

    try:
        metadata = json.loads(design_metadata_raw) if design_metadata_raw else {}
    except json.JSONDecodeError as exc:
        raise ValueError(f"Invalid design_metadata JSON: {exc}") from exc

    metadata["hasDepthMap"] = bool(depth_map_bytes)
    prompt = build_photorealistic_prompt(metadata, style=style, lighting=lighting, camera_angle=camera_angle)
    timeout_s = float(os.getenv("AI_RENDER_TIMEOUT_SECONDS", "90"))

    if provider == "xai":
        result = await _call_xai_image_edit(
            os.environ["XAI_API_KEY"].strip(),
            reference_image_bytes,
            depth_map_bytes,
            prompt,
            timeout_s,
        )
    elif provider == "stability":
        result = await _call_stability_structure(
            os.environ["STABILITY_API_KEY"].strip(),
            reference_image_bytes,
            depth_map_bytes,
            prompt,
            timeout_s,
        )
    elif provider == "gemini":
        result = await _call_gemini_image_edit(
            os.environ["GEMINI_API_KEY"].strip(),
            reference_image_bytes,
            depth_map_bytes,
            prompt,
            timeout_s,
        )
    elif provider == "openai":
        result = await _call_openai_image_edit(
            os.environ["OPENAI_API_KEY"].strip(),
            reference_image_bytes,
            depth_map_bytes,
            prompt,
            timeout_s,
        )
    else:
        raise RuntimeError(f"Unsupported provider: {provider}")

    return {
        "status": "generated",
        "is_ai_generated": True,
        "style": style,
        "lighting": lighting,
        "camera_angle": camera_angle,
        "prompt_used": prompt,
        "item_count": len(metadata.get("items") or []),
        **result,
    }
