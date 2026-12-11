"""Check an RC2 player build against the archived RC1 manifests and freshly replayed proofs.

From the repository root: python scripts/v101/verify-rescue-release.py RC1_REPORT_DIR RC2_REPORT_DIR
"""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def digest(data):
    return hashlib.sha256(data).hexdigest()


def save_json(path, obj):
    path.write_bytes(json.dumps(obj, ensure_ascii=False, indent=2).encode("utf-8"))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("baseline", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    archive = read_json(args.baseline / "protection.json")
    archived_levels = archive["orderedLevels"]
    levels = read_json(Path("wechat-minigame/generated/runtime-campaign.json"))
    replay = read_json(args.output / "proofs/final-levels.json")
    assert len(levels) == len(archived_levels) == len(replay["rows"]) == 125
    checks = []
    for number, (level, prior, path) in enumerate(zip(levels, archived_levels, replay["rows"]), 1):
        content = digest(json.dumps(level, sort_keys=True, separators=(",", ":")).encode())
        assert number == prior["order"] == path["order"]
        assert level["levelId"] == path["levelId"] == prior["level"]
        assert level["animalId"] == path["animalId"] == prior["animal"]
        assert content == prior["candidate"]
        assert path["proofPassed"] and path["fingerprint"] == level["fingerprint"]
        assert path["proofSha256"] == prior["proof"] and path["pixels"] == path["capacity"]
        assert path["slots"] == 5 and not path["tools"] and path["rescues"] == 0
        checks.append({"order":number, "levelId":level["levelId"], "animalId":level["animalId"],
                       "rc1":prior["candidate"], "rc2":content, "proof":path["proofSha256"],
                       "moves":path["pathLength"]})
    protected = []
    for row in archive["protected"]:
        current = digest(Path(row["file"]).read_bytes())
        assert current == row["candidate"], row["file"]
        protected.append({"file":row["file"], "rc1":row["candidate"], "rc2":current})
    protected_dirs = archive["verifiedGitPaths"]
    subprocess.run(["git", "diff", "--quiet", "v1.0.1-rc.1", "--", *protected_dirs], check=True)
    dist = Path("wechat-minigame/dist")
    runtime = {p.relative_to(dist).as_posix():digest(p.read_bytes())
               for p in sorted(dist.rglob("*")) if p.is_file()}
    rc1_runtime = read_json(args.baseline / "runtime-sha256.json")
    assert runtime.keys() == rc1_runtime.keys()
    difference = sorted(k for k in runtime if runtime[k] != rc1_runtime[k])
    assert difference == ["game.js"], difference
    project = read_json(dist / "project.config.json")
    assert project["compileType"] == "game" and project["appid"]
    save_json(args.output / "runtime-sha256.json", runtime)
    save_json(args.output / "protection.json", {
        "baselineTag":"v1.0.1-rc.1", "protectedPaths":protected_dirs, "protectedFiles":protected,
        "orderedLevels":checks, "replayed":replay["proofsPassed"], "capacityChecks":replay["capacityPass"],
        "moves":sum(r["moves"] for r in checks), "changedRuntimeFiles":difference,
        "totalRuntimeFiles":len(runtime), "rc1GameSha256":rc1_runtime["game.js"], "rc2GameSha256":runtime["game.js"]})
    print(f"{len(checks)} levels, {len(protected)} protected hashes, {len(runtime)} production files; changed {difference}")


if __name__ == "__main__":
    main()
