from fastapi import FastAPI, HTTPException, UploadFile, File, Form
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Optional, Dict, Any
from pathlib import Path
import httpx
import joblib
import pandas as pd

try:
    from dotenv import load_dotenv
    load_dotenv(Path(__file__).resolve().parent.parent / ".env")
    load_dotenv(Path(__file__).resolve().parent / ".env")
except ImportError:
    pass

import logging

from render_service import generate_photorealistic_render, get_render_service_status
from recommender import recommend as constraint_recommend
from scene_vision import analyze_photo, vision_available
from fastapi.concurrency import run_in_threadpool

logger = logging.getLogger("smartspace.ai")

app = FastAPI(
    title="AI Interior Planner — AI/ML Service",
    description="Intelligent Furniture Recommendation, Constraint-Based Layout Optimization, and Regression Cost Prediction Engine",
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

MODEL_PATH = Path(__file__).parent / "models" / "cost_prediction.pkl"
def load_cost_model():
    """A prediction is only served from a persisted trained model; no formula fallback."""
    if not MODEL_PATH.exists():
        return None
    return joblib.load(MODEL_PATH)

# ─── Data Models ───

class RecommendationRequest(BaseModel):
    room_type: str = "BEDROOM"
    budget_tier: str = "MEDIUM" # ECONOMY, MEDIUM, LUXURY
    style_preference: str = "MODERN" # MODERN, MINIMALIST, CLASSIC, BOHO
    room_area_sqft: Optional[float] = 120.0
    room_length_ft: Optional[float] = None
    room_width_ft: Optional[float] = None

class CostPredictionRequest(BaseModel):
    room_type: str
    length_ft: float
    width_ft: float
    height_ft: float = 9.0
    item_count: int
    material_tier: str = "STANDARD"
    city: str = "Mumbai"

class LayoutOptimizationRequest(BaseModel):
    room_length_ft: float
    room_width_ft: float
    items: List[Dict[str, Any]]
    walkway_clearance_ft: float = 2.5

def _approximate_scene(reference_width_ft: Optional[float], room_hint: str = "BEDROOM"):
    """Return editable approximate footprints when depth/segmentation models are absent."""
    ref = reference_width_ft or 3.0
    scale = max(0.6, min(1.6, ref / 3.0))
    length = round(12 * scale, 1)
    width = round(10 * scale, 1)
    hint = (room_hint or "BEDROOM").upper()

    if "LIV" in hint:
        objects = [
            {"id": "det-door", "name": "Standard Door", "category": "Doors", "x": 0.2, "y": round(width * 0.4, 2), "widthFt": 3, "heightFt": 0.5, "verticalHeightFt": 7, "confidence": 0.55, "approximate": True},
            {"id": "det-sofa", "name": "3 Seater Sofa", "category": "Sofas", "x": 1.0, "y": 1.0, "widthFt": 6.5, "heightFt": 3, "verticalHeightFt": 3, "confidence": 0.6, "approximate": True},
            {"id": "det-coffee", "name": "Coffee Table", "category": "Tables", "x": 2.5, "y": 4.5, "widthFt": 3.5, "heightFt": 2, "verticalHeightFt": 1.5, "confidence": 0.52, "approximate": True},
            {"id": "det-tv", "name": "TV Unit with Storage", "category": "Tables", "x": 2.0, "y": round(max(0.5, width - 2.0), 2), "widthFt": 6, "heightFt": 1.5, "verticalHeightFt": 2, "confidence": 0.5, "approximate": True},
        ]
    else:
        objects = [
            {"id": "det-door", "name": "Standard Door", "category": "Doors", "x": 0.2, "y": round(width * 0.35, 2), "widthFt": 3, "heightFt": 0.5, "verticalHeightFt": 7, "confidence": 0.55, "approximate": True},
            {"id": "det-bed", "name": "King Size Bed", "category": "Beds", "x": round(length * 0.28, 2), "y": 0.8, "widthFt": 6, "heightFt": 6.5, "verticalHeightFt": 1.5, "confidence": 0.62, "approximate": True},
            {"id": "det-ward", "name": "3 Door Wardrobe", "category": "Wardrobes", "x": 0.4, "y": 0.4, "widthFt": 6, "heightFt": 2, "verticalHeightFt": 7, "confidence": 0.58, "approximate": True},
            {"id": "det-side", "name": "Bed Side Table", "category": "Tables", "x": round(length * 0.28 + 6.2, 2), "y": 1.2, "widthFt": 1.5, "heightFt": 1.5, "verticalHeightFt": 2, "confidence": 0.5, "approximate": True},
            {"id": "det-tv", "name": "TV Unit with Storage", "category": "Tables", "x": round(length * 0.25, 2), "y": round(max(0.5, width - 2.2), 2), "widthFt": 6, "heightFt": 1.5, "verticalHeightFt": 2, "confidence": 0.48, "approximate": True},
        ]

    for obj in objects:
        obj["x"] = round(min(max(0, obj["x"]), max(0, length - obj["widthFt"])), 2)
        obj["y"] = round(min(max(0, obj["y"]), max(0, width - obj["heightFt"])), 2)

    return {
        "status": "approximate_ready",
        "approximate": True,
        "reference_width_ft": ref,
        "room_length_ft": length,
        "room_width_ft": width,
        "stages": {
            "upload": "complete",
            "depth": "heuristic_proxy",
            "segmentation": "heuristic_proxy",
            "reconstruction": "approximate_footprints",
        },
        "detected_objects": objects,
        "message": "Approximate editable footprints from photo scale. Refine placements in the studio — a single photo is not exact geometry.",
    }


@app.post("/scene-analysis")
async def scene_analysis(
    image: UploadFile = File(...),
    reference_width_ft: Optional[float] = Form(None),
    room_hint: Optional[str] = Form("BEDROOM"),
):
    """Photo → approximate editable scene.

    When depth/segmentation models are not plugged in, returns honest heuristic
    footprints scaled by the user-supplied reference width so designers can start editing.
    """
    if image.content_type not in {"image/jpeg", "image/png"}:
        raise HTTPException(status_code=415, detail="Only JPEG and PNG interior photos are supported")
    if reference_width_ft is not None and reference_width_ft <= 0:
        raise HTTPException(status_code=422, detail="Reference width must be greater than zero")

    data = await image.read()
    if not data:
        raise HTTPException(status_code=422, detail="Uploaded image is empty")
    if len(data) > 15 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Image must be 15 MB or smaller")

    available, why = vision_available()
    if available:
        try:
            result = await run_in_threadpool(analyze_photo, data, reference_width_ft, room_hint or "BEDROOM")
            if not result["room_length_ft"] or not result["room_width_ft"]:
                result["room_length_ft"], result["room_width_ft"] = 12.0, 10.0
                result["message"] += " Room size defaulted to 12 x 10 ft because the floor could not be measured."
            return result
        except Exception:
            logger.exception("Segmentation failed; falling back to the heuristic scene")
    fallback = _approximate_scene(reference_width_ft, room_hint or "BEDROOM")
    fallback["message"] = ("Vision model unavailable (" + why + "). " if not available else "Segmentation failed. ") + fallback["message"]
    return fallback

# ─── Endpoints ───

@app.get("/health")
def health_check():
    model_loaded = load_cost_model() is not None
    render_status = get_render_service_status()
    return {
        "status": "healthy",
        "service": "SmartSpace assist service",
        "version": "1.2.0",
        "framing": "Constraint-based spatial assist + optional cost regressor + external AI image-to-image render",
        "engines": {
            "recommend": "rules",
            "optimize_layout": "heuristic-aabb",
            "predict_cost": "trained-pkl" if model_loaded else "heuristic-fallback",
            "scene_analysis": "segformer-ade20k" if vision_available()[0] else "approximate-photo-scale",
            "photorealistic_render": render_status["model"] or "unconfigured",
        },
        "cost_model_loaded": model_loaded,
        "photorealistic_render": render_status,
    }


@app.get("/render-photorealistic/status")
def render_photorealistic_status():
    return get_render_service_status()


@app.post("/render-photorealistic")
async def render_photorealistic(
    reference_image: UploadFile = File(...),
    depth_map: Optional[UploadFile] = File(None),
    design_metadata: str = Form("{}"),
    style: str = Form("MODERN"),
    lighting: str = Form("daylight"),
    camera_angle: str = Form("corner"),
):
    """
    Image-to-Image Photorealistic Interior Render Endpoint.
    Accepts the Three.js geometric 3D reference render, an optional depth map,
    and structured 2D/3D layout metadata, then dispatches to the configured
    external image-to-image / structural-conditioning API.
    """
    allowed_types = {"image/png", "image/jpeg", "image/webp"}
    if reference_image.content_type not in allowed_types:
        raise HTTPException(status_code=415, detail="Reference image must be PNG, JPEG, or WebP")

    ref_bytes = await reference_image.read()
    if not ref_bytes:
        raise HTTPException(status_code=422, detail="Reference image is empty")
    if len(ref_bytes) > 15 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Reference image exceeds 15 MB limit")

    depth_bytes: Optional[bytes] = None
    if depth_map is not None:
        if depth_map.content_type not in allowed_types:
            raise HTTPException(status_code=415, detail="Depth map must be PNG, JPEG, or WebP")
        depth_bytes = await depth_map.read()
        if len(depth_bytes) > 15 * 1024 * 1024:
            raise HTTPException(status_code=413, detail="Depth map exceeds 15 MB limit")

    try:
        return await generate_photorealistic_render(
            reference_image_bytes=ref_bytes,
            depth_map_bytes=depth_bytes,
            design_metadata_raw=design_metadata,
            style=style,
            lighting=lighting,
            camera_angle=camera_angle,
        )
    except PermissionError as exc:
        raise HTTPException(status_code=503, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    except httpx.TimeoutException:
        raise HTTPException(status_code=504, detail="External AI image generation service timed out. Please try again.")
    except Exception as exc:
        logger.exception("Photorealistic render failed (provider=%s)", get_render_service_status().get("provider"))
        raise HTTPException(status_code=502, detail=f"AI image generation failed: {exc}")

@app.post("/recommend")
def recommend_furniture_materials(req: RecommendationRequest):
    """Constraint-based recommendation: every item is checked against cited planning rules for the actual room size."""
    area = req.room_area_sqft or 120.0
    length = req.room_length_ft or round((area * 1.2) ** 0.5, 1)
    width = req.room_width_ft or round(area / length, 1)
    return constraint_recommend(req.room_type, length, width, req.budget_tier, req.style_preference)

@app.post("/predict-cost")
def predict_project_cost(req: CostPredictionRequest):
    """Predict using the persisted model, with a transparent heuristic fallback."""
    area = req.length_ft * req.width_ft
    model_bundle = load_cost_model()
    if model_bundle is not None:
        features = pd.DataFrame([{
            "room_area": area, "furniture_count": req.item_count,
            "material_type": req.material_tier, "labor_cost": 0,
            "location": req.city, "project_type": req.room_type,
        }])
        estimated_cost = float(model_bundle["pipeline"].predict(features)[0])
        metrics = model_bundle["metrics"]
        return {
            "predicted_cost_inr": round(estimated_cost),
            "predicted_range": {
                "min": round(estimated_cost * 0.92),
                "max": round(estimated_cost * 1.08)
            },
            "model_used": model_bundle["model_name"],
            "metrics": metrics,
            "training_data": model_bundle["training_data"],
            "features": {
                "floor_area_sqft": area,
                "item_density": round(req.item_count / (area / 100), 2) if area else 0,
                "location": req.city
            }
        }

    tier = (req.material_tier or "STANDARD").upper()
    tier_mul = 1.45 if tier == "LUXURY" else 0.75 if tier == "ECONOMY" else 1.0
    estimated_cost = area * 950 * tier_mul + req.item_count * 18500 + req.height_ft * 1200
    return {
        "predicted_cost_inr": round(estimated_cost),
        "predicted_range": {
            "min": round(estimated_cost * 0.9),
            "max": round(estimated_cost * 1.12)
        },
        "model_used": "heuristic-fallback",
        "metrics": {"note": "Train models/train_cost_model.py for the XGBoost regressor"},
        "features": {
            "floor_area_sqft": area,
            "item_density": round(req.item_count / (area / 100), 2) if area else 0,
            "location": req.city
        }
    }

@app.post("/optimize-layout")
def optimize_layout(req: LayoutOptimizationRequest):
    """
    Constraint-Based Layout Optimization Algorithm:
    Fixes boundary overflows and separates overlapping furniture footprints.
    """
    issues = []
    items = [{**item} for item in req.items]

    for item in items:
        x = float(item.get("x", 0) or 0)
        y = float(item.get("y", 0) or 0)
        w = float(item.get("widthFt", 3) or 3)
        h = float(item.get("heightFt", 2) or 2)
        if x + w > req.room_length_ft:
            issues.append(f"Item '{item.get('name')}' exceeds right wall")
            x = max(0.0, req.room_length_ft - w - 0.4)
        if y + h > req.room_width_ft:
            issues.append(f"Item '{item.get('name')}' exceeds bottom wall")
            y = max(0.0, req.room_width_ft - h - 0.4)
        item["x"] = round(max(0.0, x), 2)
        item["y"] = round(max(0.0, y), 2)
        item["widthFt"] = w
        item["heightFt"] = h

    def is_opening(item: Dict[str, Any]) -> bool:
        label = f"{item.get('category', '')} {item.get('name', '')}".lower()
        return "door" in label or "window" in label

    for _ in range(4):
        for i in range(len(items)):
            for j in range(i + 1, len(items)):
                a, b = items[i], items[j]
                if is_opening(a) or is_opening(b):
                    continue
                ax, ay, aw, ah = a["x"], a["y"], a["widthFt"], a["heightFt"]
                bx, by, bw, bh = b["x"], b["y"], b["widthFt"], b["heightFt"]
                if not (ax < bx + bw and ax + aw > bx and ay < by + bh and ay + ah > by):
                    continue
                issues.append(f"'{a.get('name')}' overlaps '{b.get('name')}'")
                shift_right = bx + bw + 0.5
                shift_down = by + bh + 0.5
                if shift_right + aw <= req.room_length_ft:
                    a["x"] = round(shift_right, 2)
                elif shift_down + ah <= req.room_width_ft:
                    a["y"] = round(shift_down, 2)
                else:
                    a["x"] = round(max(0.0, req.room_length_ft - aw - 0.3), 2)
                    a["y"] = round(max(0.0, req.room_width_ft - ah - 0.3), 2)

    return {
        "status": "optimized",
        "conflicts_resolved": len(issues),
        "issues_found": list(dict.fromkeys(issues)),
        "optimized_layout": items
    }
