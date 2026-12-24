"""Regenerate frontend/public/ward_scores.json from the live scorer.

Every ward is scored through backend/python/ml_bridge.py with the same proposal
the Evaluate page starts from (PlanContext DEFAULT_INPUTS), so a ward's row here
matches what Evaluate reports for that ward with default inputs. Scores for a
different proposal will differ; that is expected, because flood and impact
depend on the proposal's built-up area and materials.

The script writes only if all 41 wards score. A partial table would quietly
hide wards on the maps, so any failure stops the run and leaves the old file.

Usage (from repo root):
    python3 ml_pipeline/data/regenerate_ward_scores.py
"""
import json
import os
import subprocess
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
BRIDGE = REPO / "backend" / "python" / "ml_bridge.py"
OUT = REPO / "frontend" / "public" / "ward_scores.json"

# Must match DEFAULT_INPUTS in frontend/src/state/PlanContext.tsx.
DEFAULT_PROPOSAL = {
    "mode": "score",
    "builtUpAreaSqm": 2000,
    "plotAreaSqm": 4000,
    "materials": [
        {"name": "cement_opc", "quantityKg": 180_000},
        {"name": "steel_reinforcement", "quantityKg": 95_000},
        {"name": "brick_clay", "quantityKg": 210_000},
        {"name": "river_sand", "quantityKg": 140_000},
        {"name": "concrete_ready_mix", "quantityKg": 600_000},
    ],
    "epoch": 2024,
}


def score_ward(ward: int) -> dict:
    env = dict(os.environ)
    env.pop("PMC_DEMO_WARDS", None)  # score every ward the reference layers cover
    payload = dict(DEFAULT_PROPOSAL, ward=ward)
    proc = subprocess.run(
        [sys.executable, str(BRIDGE)],
        input=json.dumps(payload), capture_output=True, text=True, env=env, timeout=900,
    )
    if proc.returncode != 0:
        raise RuntimeError(f"ward {ward}: {proc.stderr.strip().splitlines()[-1:]}")
    return json.loads(proc.stdout)


def to_row(result: dict) -> dict:
    score = result["score"]
    factors = score["factors"]
    indicators = result["indicators"]

    def factor(name):
        return (factors.get(name) or {}).get("score")

    green = factors.get("green") or {}
    return {
        "impact": score["impact_score"],
        "climate": score["climate_score"],
        "risk_band": score["risk_band"],
        "evidence_status": score["evidence_status"],
        "flood": factor("flood"),
        "heat": factor("heat"),
        "green": factor("green"),
        "carbon": factor("carbon"),
        # The scorer withholds the green score (None) when tree census coverage is
        # incomplete, so a present score means it was census-backed.
        "green_verified": green.get("score") is not None,
        "built_pct": _round(indicators.get("impervious_pct")),
        "veg_pct": _round(indicators.get("vegetation_pct")),
        "night_lst": _round(indicators.get("lst_night_mean_c")),
    }


def _round(value):
    return None if value is None else round(float(value), 2)


def main() -> None:
    rows, failures = {}, []
    for ward in range(1, 42):
        try:
            rows[str(ward)] = to_row(score_ward(ward))
            print(f"ward {ward:2d} ok", file=sys.stderr)
        except Exception as error:  # noqa: BLE001
            failures.append(str(error))
    if failures:
        print("Not written. Failures:\n  " + "\n  ".join(failures), file=sys.stderr)
        raise SystemExit(1)
    OUT.write_text(json.dumps(rows, indent=1) + "\n")
    print(f"wrote {len(rows)} wards to {OUT.relative_to(REPO)}", file=sys.stderr)


if __name__ == "__main__":
    main()
