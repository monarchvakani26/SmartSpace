"""Constraint-based furniture recommender.

Every suggestion is checked against explicit planning rules, each carrying a source. Nothing here is
learned from data and no confidence number is invented: the response reports what actually fit.

SOURCES (verify page/clause numbers against your own copies before quoting them in the report):
  ADA   - 2010 ADA Standards for Accessible Design, 403.5.1: clear width of an accessible route is 36 in (3 ft).
  NBC   - National Building Code of India 2016, Part 3: minimum habitable room about 9.5 sq m (102 sq ft), width 2.4 m.
  NEUF  - Neufert, Architects' Data: bed side/foot circulation of roughly 600-900 mm.
  FOOT  - Common planning rule of thumb: furniture footprint about 30-40 percent of floor area (not a code requirement).
"""
from __future__ import annotations

from typing import Any, Dict, List, Optional

RULES: Dict[str, Dict[str, Any]] = {
    "R-WALK": {"source": "ADA 403.5.1", "text": "Keep at least 3 ft (36 in) clear in front of storage and at the foot of the bed."},
    "R-BED-SIDE": {"source": "Neufert, Architects' Data", "text": "Leave about 2 ft (600 mm) clear beside the bed (both sides for a double bed)."},
    "R-FOOTPRINT": {"source": "Planning rule of thumb (FOOT)", "text": "Optional furniture is only added while total footprint stays under about 35% of floor area; essentials are limited by clearance rules instead."},
    "R-MIN-ROOM": {"source": "NBC 2016 Part 3", "text": "A habitable room is at least about 9.5 sq m (102 sq ft) and 2.4 m (7.9 ft) wide."},
}
FOOTPRINT_LIMIT = 0.35
WALK_FT = 3.0
SIDE_FT = 2.0

# name, category, width ft, depth ft  (dimensions match frontend/src/services/api.ts catalog)
CATALOG = {
    "King Size Bed": ("Beds", 6, 6.5), "Queen Size Bed": ("Beds", 5, 6.5), "Single Bed": ("Beds", 3.5, 6.5),
    "3 Door Wardrobe": ("Wardrobes", 6, 2), "2 Door Wardrobe": ("Wardrobes", 4, 2), "Sliding Wardrobe": ("Wardrobes", 5, 2),
    "3 Seater Sofa": ("Sofas", 6.5, 3), "2 Seater Sofa": ("Sofas", 4.5, 2.8), "L-Shape Sofa": ("Sofas", 8, 5),
    "Bed Side Table": ("Tables", 1.5, 1.5), "TV Unit with Storage": ("Tables", 6, 1.5), "Coffee Table": ("Tables", 3.5, 2),
    "Study Desk": ("Tables", 4, 2), "Accent Floor Rug": ("Decor", 6, 4), "Floor Lamp": ("Decor", 1.2, 1.2),
    "Potted Plant": ("Decor", 1.2, 1.2), "Standard Door": ("Doors", 3, 0.5), "Room Window": ("Windows", 4, 0.5),
}

# Each slot lists variants from most to least generous; `optional` slots are dropped on ECONOMY budgets.
BUDGET_START = {"ECONOMY": 2, "MEDIUM": 1, "LUXURY": 0}
ROOM_SLOTS: Dict[str, List[Dict[str, Any]]] = {
    "BEDROOM": [
        {"role": "bed", "variants": ["King Size Bed", "Queen Size Bed", "Single Bed"]},
        {"role": "storage", "variants": ["3 Door Wardrobe", "Sliding Wardrobe", "2 Door Wardrobe"]},
        {"role": "nightstand", "variants": ["Bed Side Table"]},
        {"role": "media", "variants": ["TV Unit with Storage"], "optional": True},
        {"role": "lighting", "variants": ["Floor Lamp"], "optional": True, "luxury_only": True},
    ],
    "LIVING_ROOM": [
        {"role": "seating", "variants": ["L-Shape Sofa", "3 Seater Sofa", "2 Seater Sofa"]},
        {"role": "table", "variants": ["Coffee Table"]},
        {"role": "media", "variants": ["TV Unit with Storage"]},
        {"role": "rug", "variants": ["Accent Floor Rug"], "optional": True},
        {"role": "greenery", "variants": ["Potted Plant"], "optional": True, "luxury_only": True},
    ],
    "OFFICE": [
        {"role": "work surface", "variants": ["Study Desk"]},
        {"role": "storage", "variants": ["Sliding Wardrobe", "2 Door Wardrobe"]},
        {"role": "guest seating", "variants": ["2 Seater Sofa"], "optional": True},
    ],
    "KITCHEN": [
        {"role": "prep surface", "variants": ["Study Desk"]},
        {"role": "tall storage", "variants": ["2 Door Wardrobe"]},
    ],
}
ROOM_SLOTS["MASTER_BEDROOM"] = ROOM_SLOTS["BEDROOM"]
ROOM_SLOTS["FULL_HOME"] = ROOM_SLOTS["LIVING_ROOM"]

PALETTES = {  # style presets are design convention, not learned
    "MODERN": ("#0F1629", "#E2D4C3", "#A67C52", ["Plywood 18mm", "Matte Laminate", "Sunmica Walnut"]),
    "MINIMALIST": ("#F4F1EA", "#D9D3C7", "#8A8F7A", ["Plywood 18mm", "Matte Laminate", "Pale Oak Veneer"]),
    "CLASSIC": ("#5C4033", "#E2D4C3", "#A67C52", ["Teak Veneer", "Plywood 18mm", "Polished Brass Fittings"]),
    "BOHO": ("#7A4E2D", "#EAD9BD", "#B5651D", ["Cane Webbing", "Plywood 18mm", "Jute Textiles"]),
    "JAPANDI": ("#3B3A36", "#E8E2D6", "#9C8B6E", ["Ash Veneer", "Plywood 18mm", "Linen Textiles"]),
}


def _fits(name: str, role: str, placed_area: float, length: float, width: float, enforce_footprint: bool) -> Optional[str]:
    """Return None if the item passes every rule, otherwise the reason it was rejected."""
    cat, w, d = CATALOG[name]
    short, long_ = min(length, width), max(length, width)
    if enforce_footprint and placed_area + w * d > FOOTPRINT_LIMIT * length * width:
        return f"would push furniture past {FOOTPRINT_LIMIT:.0%} of the {length * width:.0f} sq ft floor (R-FOOTPRINT)"
    if cat == "Beds":
        sides = 2 if w >= 5 else 1
        if short < w + sides * SIDE_FT:
            return f"needs {w + sides * SIDE_FT:.1f} ft of width for {sides} clear side(s); room is {short:.1f} ft (R-BED-SIDE)"
        if long_ < d + WALK_FT:
            return f"needs {d + WALK_FT:.1f} ft of length incl. foot clearance; room is {long_:.1f} ft (R-WALK)"
    if cat == "Wardrobes" and short < d + WALK_FT:
        return f"needs {d + WALK_FT:.1f} ft depth incl. 3 ft access; room is {short:.1f} ft (R-WALK)"
    return None


def recommend(room_type: str, length_ft: float, width_ft: float, budget_tier: str = "MEDIUM", style: str = "MODERN") -> Dict[str, Any]:
    room = (room_type or "BEDROOM").upper()
    budget = (budget_tier or "MEDIUM").upper()
    budget = "MEDIUM" if budget not in BUDGET_START else budget
    slots = ROOM_SLOTS.get(room, ROOM_SLOTS["BEDROOM"])
    area = length_ft * width_ft
    warnings: List[str] = []
    if area < 102 or min(length_ft, width_ft) < 7.9:
        warnings.append(f"Room is {length_ft:g} x {width_ft:g} ft ({area:.0f} sq ft), below the NBC minimum habitable room (R-MIN-ROOM); expect a reduced item list.")

    suggested: List[Dict[str, Any]] = []
    skipped: List[Dict[str, str]] = []
    placed_area = 0.0
    required_total = required_placed = 0
    anchor_placed = False

    for slot in slots:
        optional = bool(slot.get("optional"))
        if not optional:
            required_total += 1
        if optional and budget == "ECONOMY":
            skipped.append({"role": slot["role"], "reason": "optional item skipped for an ECONOMY budget"})
            continue
        if optional and not anchor_placed:
            skipped.append({"role": slot["role"], "reason": "skipped: the anchor piece for this room did not fit"})
            continue
        if slot.get("luxury_only") and budget != "LUXURY":
            skipped.append({"role": slot["role"], "reason": "luxury-only item"})
            continue
        variants = slot["variants"]
        start = min(BUDGET_START[budget], len(variants) - 1)
        last_reason = "no variant fits"
        for name in variants[start:] + variants[:start][::-1]:
            reason = _fits(name, slot["role"], placed_area, length_ft, width_ft, enforce_footprint=optional)
            if reason is None:
                cat, w, d = CATALOG[name]
                placed_area += w * d
                if slot is slots[0]:
                    anchor_placed = True
                if not optional:
                    required_placed += 1
                suggested.append({"category": cat, "name": name, "reason": f"{slot['role'].capitalize()}: {w:g} x {d:g} ft, passes footprint/clearance rules for a {length_ft:g} x {width_ft:g} ft room"})
                break
            last_reason = f"{name} {reason}"
        else:
            skipped.append({"role": slot["role"], "reason": last_reason})

    suggested.append({"category": "Doors", "name": "Standard Door", "reason": "Entry opening; kept on a wall with 3 ft clear approach (R-WALK)"})
    if area >= 100:
        suggested.append({"category": "Windows", "name": "Room Window", "reason": "Daylight opening on the opposite wall"})

    primary, secondary, accent, materials = PALETTES.get((style or "MODERN").upper(), PALETTES["MODERN"])
    return {
        "room_type": room_type,
        "style_preference": style,
        "recommended_palette": {"primary": primary, "secondary": secondary, "accent": accent, "materials": materials},
        "suggested_items": suggested,
        "fit": {
            "required_placed": required_placed, "required_total": required_total,
            "footprint_percent": round(placed_area / area * 100, 1) if area else 0.0,
            "footprint_limit_percent": int(FOOTPRINT_LIMIT * 100),
        },
        "skipped": skipped,
        "warnings": warnings,
        "rules_applied": {rid: RULES[rid] for rid in RULES},
        "method": "constraint-rules",
    }
