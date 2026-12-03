"""Photo -> approximate editable plan using a pretrained segmentation model.

Pipeline
  1. SegFormer-B0 fine-tuned on ADE20K (150 classes) segments the photo.
  2. The floor mask gives the room extent; furniture masks give object extents.
  3. Pixels are converted to floor-plane feet with a pinhole camera model that assumes zero camera pitch,
     a known camera height and field of view (see CAMERA_* constants). Object width comes from the mask;
     object depth is not visible in one photo, so it comes from the catalog default for that class.

What this is NOT: exact reconstruction. One photo cannot recover hidden geometry, and the metric scale is only
as good as the assumed camera height/FOV. A user-supplied reference length (a visible door, for example) rescales
everything when provided. Every object carries a real per-object confidence: the mean softmax probability of its
class inside its mask.

Optional dependencies: torch, transformers, pillow. Import failures are reported by `vision_available()` so the
service can fall back to the heuristic scene.
"""
from __future__ import annotations

import io
import math
import os
from typing import Any, Dict, List, Optional, Tuple

SEGMENTER_ID = os.getenv("SEGMENTER_MODEL", "nvidia/segformer-b0-finetuned-ade-512-512")
CAMERA_HEIGHT_FT = float(os.getenv("CAMERA_HEIGHT_FT", "4.5"))   # handheld, roughly chest height
CAMERA_HFOV_DEG = float(os.getenv("CAMERA_HFOV_DEG", "65"))      # typical phone main camera
MIN_AREA_FRACTION = 0.004                                         # ignore blobs under 0.4% of the image

# ADE20K label substring -> (catalog name, category, default width, default depth, height, label for the UI)
CLASS_MAP: List[Tuple[str, Tuple[str, str, float, float, float]]] = [
    ("bed", ("King Size Bed", "Beds", 6.0, 6.5, 1.5)),
    ("sofa", ("3 Seater Sofa", "Sofas", 6.5, 3.0, 3.0)),
    ("wardrobe", ("3 Door Wardrobe", "Wardrobes", 6.0, 2.0, 7.0)),
    ("cabinet", ("2 Door Wardrobe", "Wardrobes", 4.0, 2.0, 7.0)),
    ("desk", ("Study Desk", "Tables", 4.0, 2.0, 2.5)),
    ("coffee table", ("Coffee Table", "Tables", 3.5, 2.0, 1.5)),
    ("table", ("Coffee Table", "Tables", 3.5, 2.0, 1.5)),
    ("armchair", ("Chair", "Sofas", 2.5, 2.5, 3.0)),
    ("chair", ("Chair", "Sofas", 1.6, 1.6, 3.0)),
    ("plant", ("Potted Plant", "Decor", 1.2, 1.2, 3.0)),
    ("television", ("TV Unit with Storage", "Tables", 6.0, 1.5, 2.0)),
    ("rug", ("Accent Floor Rug", "Decor", 6.0, 4.0, 0.1)),
]
_model: Dict[str, Any] = {}


def vision_available() -> Tuple[bool, str]:
    try:
        import torch  # noqa: F401
        import transformers  # noqa: F401
        import PIL  # noqa: F401
        return True, "ok"
    except Exception as exc:  # pragma: no cover - depends on environment
        return False, f"{type(exc).__name__}: {exc}"


def _load():
    if "model" not in _model:
        from transformers import SegformerForSemanticSegmentation, SegformerImageProcessor
        _model["processor"] = SegformerImageProcessor.from_pretrained(SEGMENTER_ID)
        _model["model"] = SegformerForSemanticSegmentation.from_pretrained(SEGMENTER_ID).eval()
        _model["labels"] = {int(k): v for k, v in _model["model"].config.id2label.items()}
    return _model["processor"], _model["model"], _model["labels"]


def _segment(image):
    """Return (class_map HxW int array, softmax probs CxHxW float array) at the image's own resolution."""
    import torch
    processor, model, _ = _load()
    inputs = processor(images=image, return_tensors="pt")
    with torch.no_grad():
        logits = model(**inputs).logits  # 1 x C x h x w
    up = torch.nn.functional.interpolate(logits, size=image.size[::-1], mode="bilinear", align_corners=False)
    probs = up.softmax(dim=1)[0]
    return probs.argmax(dim=0).numpy(), probs.numpy()


def _components(mask):
    """Connected components of a boolean mask via a simple flood fill on a downsampled grid. Returns list of (ys, xs)."""
    import numpy as np
    from collections import deque
    h, w = mask.shape
    step = max(1, min(h, w) // 160)
    small = mask[::step, ::step]
    seen = np.zeros_like(small, dtype=bool)
    out = []
    for sy in range(small.shape[0]):
        for sx in range(small.shape[1]):
            if not small[sy, sx] or seen[sy, sx]:
                continue
            queue, pts = deque([(sy, sx)]), []
            seen[sy, sx] = True
            while queue:
                cy, cx = queue.popleft()
                pts.append((cy, cx))
                for ny, nx in ((cy + 1, cx), (cy - 1, cx), (cy, cx + 1), (cy, cx - 1)):
                    if 0 <= ny < small.shape[0] and 0 <= nx < small.shape[1] and small[ny, nx] and not seen[ny, nx]:
                        seen[ny, nx] = True
                        queue.append((ny, nx))
            arr = np.array(pts)
            out.append((arr[:, 0] * step, arr[:, 1] * step))
    return out


class Camera:
    def __init__(self, width_px: int, height_px: int, height_ft: float, hfov_deg: float):
        self.cx, self.cy = width_px / 2.0, height_px / 2.0
        self.f = (width_px / 2.0) / math.tan(math.radians(hfov_deg) / 2.0)
        self.h = height_ft

    def floor_point(self, u: float, v: float) -> Optional[Tuple[float, float]]:
        """Pixel (u, v) on the floor -> (lateral_ft, forward_ft). None at/above the horizon."""
        if v <= self.cy + 2:
            return None
        forward = self.f * self.h / (v - self.cy)
        return (u - self.cx) * forward / self.f, forward


def analyze_photo(image_bytes: bytes, reference_width_ft: Optional[float] = None, room_hint: str = "BEDROOM") -> Dict[str, Any]:
    import numpy as np
    from PIL import Image

    image = Image.open(io.BytesIO(image_bytes)).convert("RGB")
    if max(image.size) > 1024:
        image.thumbnail((1024, 1024))
    width_px, height_px = image.size
    classes, probs = _segment(image)
    _, _, labels = _load()
    cam = Camera(width_px, height_px, CAMERA_HEIGHT_FT, CAMERA_HFOV_DEG)
    area_px = width_px * height_px

    floor_ids = [i for i, name in labels.items() if name.split(",")[0].strip() in ("floor", "rug")]
    floor_mask = np.isin(classes, floor_ids)
    notes: List[str] = []

    # Room extent from the floor mask: far edge of the floor gives depth, its width there gives lateral extent.
    room_length_ft = room_width_ft = None
    ys, xs = np.nonzero(floor_mask)
    if len(ys) > area_px * 0.02:
        far_v = float(np.percentile(ys, 2))
        far = cam.floor_point(width_px / 2.0, far_v)
        row = floor_mask[int(far_v) : int(far_v) + 6, :]
        cols = np.nonzero(row.any(axis=0))[0]
        if far and len(cols):
            left, right = cam.floor_point(float(cols.min()), far_v), cam.floor_point(float(cols.max()), far_v)
            if left and right:
                room_length_ft = abs(right[0] - left[0])  # lateral extent -> plan x (length)
                room_width_ft = far[1]                    # forward depth  -> plan y (width)
    else:
        notes.append("Floor not clearly visible; room size could not be measured from the photo.")

    objects: List[Dict[str, Any]] = []
    ref_scale = 1.0
    door_ids = [i for i, n in labels.items() if n.split(",")[0].strip() == "door"]
    if reference_width_ft and door_ids:
        door_mask = np.isin(classes, door_ids)
        comps = [c for c in _components(door_mask) if len(c[0]) >= 4]
        if comps:
            ys_d, xs_d = max(comps, key=lambda c: len(c[0]))
            door = cam.floor_point(float(xs_d.min()), float(ys_d.max())), cam.floor_point(float(xs_d.max()), float(ys_d.max()))
            if door[0] and door[1] and abs(door[1][0] - door[0][0]) > 0.5:
                ref_scale = reference_width_ft / abs(door[1][0] - door[0][0])
                notes.append(f"Scale calibrated from the detected door ({reference_width_ft:g} ft reference).")
    if ref_scale == 1.0:
        notes.append(f"Scale assumes camera height {CAMERA_HEIGHT_FT:g} ft and {CAMERA_HFOV_DEG:g} deg field of view.")

    for class_id, label in labels.items():
        key = label.split(",")[0].strip().lower()
        spec = next((s for k, s in CLASS_MAP if key == k or key.startswith(k)), None)
        if spec is None:
            continue
        mask = classes == class_id
        if mask.sum() < area_px * MIN_AREA_FRACTION:
            continue
        for cys, cxs in _components(mask):
            if len(cys) * (max(1, min(height_px, width_px) // 160)) ** 2 < area_px * MIN_AREA_FRACTION:
                continue
            bottom_v = float(cys.max())
            left_pt = cam.floor_point(float(cxs.min()), bottom_v)
            right_pt = cam.floor_point(float(cxs.max()), bottom_v)
            if not left_pt or not right_pt:
                continue  # object extends to the horizon line; cannot place on the floor
            name, category, def_w, def_d, vert = spec
            measured_w = abs(right_pt[0] - left_pt[0]) * ref_scale
            width_ft = round(min(max(measured_w, def_w * 0.5), def_w * 2.0), 1)  # clamp to a plausible range for the class
            front_forward = left_pt[1] * ref_scale
            conf = float(probs[class_id][mask].mean())
            objects.append({
                "id": f"det-{len(objects)}", "name": name, "category": category,
                "_lateral": (left_pt[0] + right_pt[0]) / 2.0 * ref_scale, "_front": front_forward,
                "widthFt": width_ft, "heightFt": def_d, "verticalHeightFt": vert,
                "confidence": round(conf, 2), "approximate": True, "source_label": label,
            })

    # Convert camera-relative coordinates to plan coordinates (x lateral from the left wall, y from the far wall).
    plan_len = round((room_length_ft or 0) * ref_scale, 1) or None
    plan_wid = round((room_width_ft or 0) * ref_scale, 1) or None
    for obj in objects:
        lateral, front = obj.pop("_lateral"), obj.pop("_front")
        obj["x"] = round(max(0.0, lateral + (plan_len or 0) / 2.0 - obj["widthFt"] / 2.0), 2)
        obj["y"] = round(max(0.0, (plan_wid or 0) - front - obj["heightFt"] / 2.0), 2)
        if plan_len:
            obj["x"] = round(min(obj["x"], max(0.0, plan_len - obj["widthFt"])), 2)
        if plan_wid:
            obj["y"] = round(min(obj["y"], max(0.0, plan_wid - obj["heightFt"])), 2)

    return {
        "status": "segmented",
        "approximate": True,
        "reference_width_ft": reference_width_ft,
        "room_length_ft": plan_len, "room_width_ft": plan_wid,
        "stages": {
            "upload": "complete", "segmentation": f"{SEGMENTER_ID} (ADE20K)", "depth": "floor-plane geometry (no learned depth)",
            "reconstruction": "approximate_footprints",
        },
        "detected_objects": objects,
        "message": "Footprints measured from a single photo with a pretrained segmenter. Widths come from masks; depths are catalog defaults. " + " ".join(notes),
    }
