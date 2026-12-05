"""Write scripts/hand_picked.json in its usual layout: one genre per line. Used by the scripts that edit it."""
import json
from pathlib import Path

PATH = Path(__file__).resolve().parent / "hand_picked.json"


def load():
    return json.loads(PATH.read_text(encoding="utf-8"))


def save(h):
    line = lambda v: json.dumps(v, ensure_ascii=False, separators=(",", ":"))
    parts = []
    for key in ("add", "drop"):
        rows = ",\n".join(f"  {json.dumps(k, ensure_ascii=False)}: {line(v)}" for k, v in h[key].items())
        parts.append(f" {json.dumps(key)}: {{\n{rows}\n }}")
    for key in [k for k in h if k not in ("add", "drop")]:
        if isinstance(h[key], dict):  # "song": one artist per line
            rows = ",\n".join(f"  {json.dumps(k, ensure_ascii=False)}: {line(v)}" for k, v in sorted(h[key].items(), key=lambda kv: kv[0].lower()))
            parts.append(f" {json.dumps(key, ensure_ascii=False)}: {{\n{rows}\n }}")
        else:
            parts.append(f" {json.dumps(key, ensure_ascii=False)}: {json.dumps(h[key], ensure_ascii=False)}")
    PATH.write_text("{\n" + ",\n".join(parts) + "\n}", encoding="utf-8", newline="\n")
