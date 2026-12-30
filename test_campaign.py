import json
from pathlib import Path
from physics import simulate_level


def main():
    campaign_dir = Path("campaign")
    if not campaign_dir.exists():
        print("No ./campaign directory found.")
        return

    levels = sorted(campaign_dir.rglob("*.json"))
    passed, failed, skipped = 0, 0, 0

    print(f"{'STATUS':<8} {'STEPS':<6} {'BOUNCES':<8} {'MIN_DIST':<10} LEVEL")
    print("-" * 78)

    for lvl_path in levels:
        data = json.loads(lvl_path.read_text(encoding="utf-8"))
        ref = data.get("reference_solution")
        if ref is None:
            skipped += 1
            print(f"{'SKIP':<8} {'-':<6} {'-':<8} {'-':<10} {lvl_path.as_posix()} (no reference_solution)")
            continue

        res = simulate_level(data, player_nodes=ref)
        if res["scored"]:
            passed += 1
            status = "PASS"
        else:
            failed += 1
            status = "FAIL"

        print(f"{status:<8} {res['steps']:<6} {res['bounces']:<8} {res['min_dist']:<10.1f} {lvl_path.as_posix()}")

    print("-" * 78)
    print(f"Summary: {passed} PASS | {failed} FAIL | {skipped} SKIP (total {len(levels)})")


if __name__ == "__main__":
    main()
