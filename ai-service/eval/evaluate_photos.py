"""Evaluate photo -> plan against hand-labeled photos.

Usage (from ai-service/):
    python eval/evaluate_photos.py eval/photos eval/photos/labels.json

labels.json maps an image file name to what you can see and measured with a tape:
    {"bedroom1.jpg": {"objects": ["King Size Bed", "3 Door Wardrobe"], "room_length_ft": 12, "room_width_ft": 10,
                      "reference_width_ft": 3.0}}
`reference_width_ft` is optional (width of a visible door). Use 10+ photos from different rooms, not stock images
of the same room. Report precision/recall and the mean absolute room-size error with the photo count.
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from scene_vision import analyze_photo  # noqa: E402


def main(folder: str, labels_path: str) -> None:
    labels = json.loads(Path(labels_path).read_text(encoding="utf8"))
    tp = fp = fn = 0
    errors_l, errors_w = [], []
    for name, truth in labels.items():
        result = analyze_photo((Path(folder) / name).read_bytes(), truth.get("reference_width_ft"))
        predicted = [o["name"] for o in result["detected_objects"]]
        expected = list(truth["objects"])
        matched = 0
        for item in predicted:
            if item in expected:
                expected.remove(item)
                matched += 1
        tp += matched
        fp += len(predicted) - matched
        fn += len(expected)
        if result["room_length_ft"] and "room_length_ft" in truth:
            errors_l.append(abs(result["room_length_ft"] - truth["room_length_ft"]))
        if result["room_width_ft"] and "room_width_ft" in truth:
            errors_w.append(abs(result["room_width_ft"] - truth["room_width_ft"]))
        print(f"{name}: predicted={predicted} missed={expected}")
    precision = tp / (tp + fp) if tp + fp else 0.0
    recall = tp / (tp + fn) if tp + fn else 0.0
    print(f"\nPhotos: {len(labels)}  precision={precision:.2f}  recall={recall:.2f}")
    if errors_l:
        print(f"Mean abs room length error: {sum(errors_l) / len(errors_l):.1f} ft (n={len(errors_l)})")
    if errors_w:
        print(f"Mean abs room width error: {sum(errors_w) / len(errors_w):.1f} ft (n={len(errors_w)})")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    main(sys.argv[1], sys.argv[2])
