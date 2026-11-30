"""Build and verify a self-contained release from a committed checkout (Python 3.10+).

Example (Windows PowerShell, from the repository root):
  python scripts/difficulty-v2/package.py --source . --output .. --baseline e1a462c --smoke

The final ZIP contains the project at its root. The adjacent verification directory
contains real command logs, including diagnostics if publishing fails.
"""

import argparse
from copy import copy
from datetime import datetime, timezone
import hashlib
from io import BytesIO
import json
import os
import re
from pathlib import Path
import shutil
import stat
import subprocess
import tempfile
import time
import unicodedata
import zipfile


MANIFEST = "MANIFEST.sha256"
HISTORY = "git-history"
RESERVED = {"con", "aux", "prn", "nul", "conin$", "conout$"}
RESERVED.update(prefix + digit for prefix in ("com", "lpt") for digit in "123456789¹²³")
BUFFER = 1024 * 1024


def require(condition, message):
    if not condition:
        raise ValueError(message)


def git(root, *args):
    return subprocess.check_output(["git", "-C", str(root), *map(str, args)])


def sha256(stream):
    digest = hashlib.sha256()
    while chunk := stream.read(BUFFER):
        digest.update(chunk)
    return digest.hexdigest()


def file_sha(path):
    with path.open("rb") as stream:
        return sha256(stream)


def utc_now():
    return datetime.now(timezone.utc).isoformat()


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def safe_parts(name):
    # Validate the original name before joining with a filesystem path.
    parts = name.split("/")
    for part in parts:
        invalid_char = any(ord(c) < 32 or c in r'<>:"\|?*' for c in part)
        require(part and part not in (".", "..") and not invalid_char and not part.endswith((" ", ".")),
                f"Unsafe archive path: {name!r}")
        require(part.casefold() != ".git" and part.split(".")[0].rstrip().casefold() not in RESERVED,
                f"Reserved path: {name!r}")
    return parts


def unique_names(infos):
    """Reject aliases, non-regular entries and file/directory collisions before extraction."""
    files, nodes, explicit = {}, {}, set()
    for info in infos:
        name = info.orig_filename
        require(name == info.filename, f"Name was truncated: {name!r}")
        directory = info.is_dir()
        if directory:
            name = name[:-1]
        parts = safe_parts(name)
        require(name not in explicit, f"Duplicate entry: {name!r}")
        explicit.add(name)
        mode = stat.S_IFMT(info.external_attr >> 16)
        require(mode in (0, stat.S_IFDIR if directory else stat.S_IFREG)
                and not (info.flag_bits & 1), f"Unsupported ZIP entry: {name!r}")
        for i in range(len(parts)):
            prefix = "/".join(parts[:i + 1])
            canonical = unicodedata.normalize("NFC", prefix).casefold()
            node = (prefix, directory or i < len(parts) - 1)
            require(nodes.setdefault(canonical, node) == node, f"Conflicting path: {prefix!r}")
        if not directory:
            files[name] = info
    return files


def regular_tree(directory):
    def check(path):
        status = path.lstat()
        require(not path.is_symlink() and not getattr(status, "st_file_attributes", 0) & 0x400,
                f"Refusing link or reparse point: {path}")
        return status.st_mode

    require(stat.S_ISDIR(check(directory)), f"Expected a directory: {directory}")
    result = {}
    for folder, dirs, files in os.walk(directory):
        for name in dirs:
            require(stat.S_ISDIR(check(Path(folder) / name)), f"Non-directory entry: {name}")
        for name in files:
            path = Path(folder) / name
            require(stat.S_ISREG(check(path)), f"Non-regular file: {path}")
            relative = path.relative_to(directory).as_posix()
            safe_parts(relative)
            result[relative] = path
    return result


def run_logged(args, cwd, logdir, label, report):
    path = logdir / (label + ".log")
    started = time.monotonic()
    print(f"{label} -> {path}", flush=True)
    with path.open("wb") as output:
        result = subprocess.run(list(map(str, args)), cwd=cwd, stdout=output, stderr=subprocess.STDOUT)
    row = {"command": list(map(str, args)), "log": path.name, "exitCode": result.returncode,
           "seconds": round(time.monotonic() - started, 3)}
    report["commands"].append(row)
    require(not result.returncode, f"{label} exited {result.returncode}; see {path}")


def collect_history(root, folder, head, base, logs, report, temp):
    folder.mkdir()
    bundle = folder / "project.bundle"
    # Include full ancestry and all local branches and tags; HEAD also supports detached checkouts.
    git(root, "bundle", "create", bundle, "--branches", "--tags", "HEAD")
    run_logged(["git", "bundle", "verify", bundle], root, logs, "bundle-verify", report)
    restored = temp / "restored.git"
    run_logged(["git", "clone", "--bare", bundle, restored], temp, logs, "bundle-clone", report)
    require(git(restored, "rev-parse", "HEAD").decode().strip() == head, "Restored HEAD differs")
    branch = git(root, "branch", "--show-current").decode().strip()
    require(branch and git(restored, "rev-parse", "refs/heads/" + branch).decode().strip() == head,
            "The restored release branch does not point to the packaged commit")
    run_logged(["git", "fsck", "--full", "--no-reflogs"], restored, logs, "bundle-fsck", report)
    (folder / "commits.txt").write_bytes(git(root, "log", head, "--format=%H%x09%aI%x09%an%x09%s"))
    (folder / "changes.txt").write_bytes(git(root, "-c", "core.quotePath=false", "diff",
                                             "--name-status", "-M", base, head))
    (folder / "refs.txt").write_bytes(git(root, "bundle", "list-heads", bundle))
    write_json(folder / "source.json", {"baseline": base, "commit": head,
               "restore": f"git clone --branch {branch} git-history/project.bundle restored-project",
               "history": "All local branches and tags, plus release HEAD"})


def add_file(archive, name, stream, timestamp):
    info = zipfile.ZipInfo(name, timestamp)
    info.create_system = 3
    info.external_attr = (stat.S_IFREG | 0o644) << 16
    info.compress_type = zipfile.ZIP_STORED if name.endswith((".png", ".bundle", ".zip")) else zipfile.ZIP_DEFLATED
    digest = hashlib.sha256()
    with archive.open(info, "w", force_zip64=True) as target:
        while chunk := stream.read(BUFFER):
            target.write(chunk)
            digest.update(chunk)
    return digest.hexdigest()


def production_files(root):
    artifacts = {"dist/" + name: path for name, path in regular_tree(root / "dist").items()}
    require({"dist/index.html", "dist/editor/index.html", "dist/game/index.html"} <= artifacts.keys(),
            "Incomplete client production build")
    if (root / "backend/package.json").is_file():
        for area, entry in [("admin", "index.html"), ("backend", "server.js")]:
            files = regular_tree(root / area / "dist")
            require(entry in files, f"Incomplete {area} production build")
            artifacts.update({f"{area}/dist/{name}": path for name, path in files.items()})
    if (root / "vite.player.config.ts").is_file():
        files = regular_tree(root / "player-dist")
        require({"index.html", "player-sw.js", "content/current.json", "media/home.mp3"} <= files.keys(),
                "Missing offline player shell, local release or audio")
        public_path = re.compile(r"(?:assets/[^/]+\.(?:js|css)|content/releases/[1-9][0-9]*/manifest\.json|"
                                 r"content/levels/[a-f0-9]{64}\.json|content/assets/[a-f0-9]{64}\.png)")
        require(all(name in {"_headers", "index.html", "player-sw.js", "content/current.json", "media/home.mp3"}
                    or public_path.fullmatch(name) for name in files),
                "Unexpected file in the standalone player distribution")
        artifacts.update({"player-dist/" + name: path for name, path in files.items()})
    return artifacts


def build_zip(root, temp, archive_path, head, base, logs, report):
    require(not git(root, "status", "--porcelain", "--untracked-files=normal"),
            "Commit the intended files and use a clean checkout before packaging")
    source_zip = temp / "source.zip"
    git(root, "archive", "--format=zip", "--output=" + str(source_zip), head)
    tracked = {entry.decode("utf-8") for entry in git(root, "ls-tree", "-rz", "--name-only", head).split(b"\0") if entry}
    history = temp / HISTORY
    collect_history(root, history, head, base, logs, report, temp)
    dist = production_files(root)
    extras = dict(dist)
    extras.update({f"{HISTORY}/{name}": path for name, path in regular_tree(history).items()})
    require(not (set(extras) & tracked) and MANIFEST not in tracked, "Release metadata conflicts with tracked paths")
    seconds = int(git(root, "show", "-s", "--format=%ct", head))
    timestamp = datetime.fromtimestamp(seconds, timezone.utc).timetuple()[:6]
    hashes = {}
    with zipfile.ZipFile(source_zip) as source, zipfile.ZipFile(archive_path, "x", allowZip64=True) as out:
        entries = unique_names(source.infolist())
        require(set(entries) == tracked, "git archive and committed tree differ")
        # Source ZipInfo preserves executable modes from the committed tree.
        for name in sorted(entries):
            with source.open(entries[name]) as stream:
                digest = hashlib.sha256()
                with out.open(copy(entries[name]), "w", force_zip64=True) as target:
                    while chunk := stream.read(BUFFER):
                        target.write(chunk)
                        digest.update(chunk)
                hashes[name] = digest.hexdigest()
        for name, path in sorted(extras.items()):
            with path.open("rb") as stream:
                hashes[name] = add_file(out, name, stream, timestamp)
        manifest = "".join(f"{hashes[name]}  {name}\n" for name in sorted(hashes))
        add_file(out, MANIFEST, BytesIO(manifest.encode("utf-8")), timestamp)
    report.update({"trackedFiles": len(entries), "productionFiles": len(dist),
                   "gitBundleSHA256": hashes[f"{HISTORY}/project.bundle"]})
    return hashes


def verify_zip(path, hashes, extracted):
    with zipfile.ZipFile(path) as archive:
        entries = unique_names(archive.infolist())
        require(set(entries) == set(hashes) | {MANIFEST}, "Archive member set changed")
        manifest = archive.read(entries[MANIFEST]).decode("utf-8")
        expected = "".join(f"{hashes[name]}  {name}\n" for name in sorted(hashes))
        require(manifest == expected, "Manifest contents differ")
        for name, info in entries.items():
            with archive.open(info) as stream:
                if extracted is None:
                    actual = sha256(stream)
                else:
                    target = extracted.joinpath(*safe_parts(name))
                    target.parent.mkdir(parents=True, exist_ok=True)
                    with target.open("xb") as output:
                        shutil.copyfileobj(stream, output, BUFFER)
                    actual = file_sha(target)
            if name != MANIFEST:
                require(actual == hashes[name], f"SHA-256 differs: {name}")


def smoke(folder, hashes, logs, report):
    npm = shutil.which("npm.cmd" if os.name == "nt" else "npm")
    require(npm, "npm is not on PATH")
    # Compare fresh output with the archive, including files that a compiler no longer emits.
    for relative in ("dist", "admin/dist", "backend/dist", "player-dist"):
        artifact = (folder / relative).resolve()
        require(folder.resolve() in artifact.parents, "Expected unpacked release path")
        if artifact.is_dir():
            backup = folder.parent / ("shipped-" + relative.replace("/", "-"))
            artifact.rename(backup)
    for label, args in [("npm-ci", ["ci"]), ("npm-test", ["test"]), ("npm-build", ["run", "build"]),
                        ("npm-verify-protected", ["run", "verify:protected"])]:
        run_logged([npm, *args], folder, logs, label, report)
    if (folder / "backend/package.json").exists():
        for label, cwd, args in [("api-install", folder / "backend", ["ci"]),
                                 ("api-test", folder / "backend", ["test"]),
                                 ("admin-build", folder, ["run", "admin:build"])]:
            run_logged([npm, *args], cwd, logs, label, report)
    if (folder / "vite.player.config.ts").exists():
        run_logged([npm, "run", "player:build"], folder, logs, "player-build", report)
    rebuilt = {name: file_sha(path) for name, path in production_files(folder).items()}
    shipped = {k: v for k, v in hashes.items() if k.startswith(("dist/", "admin/dist/", "backend/dist/", "player-dist/"))}
    mismatch = sorted(k for k in rebuilt.keys() | shipped.keys() if rebuilt.get(k) != shipped.get(k))
    write_json(logs / "rebuilt-dist.json", {"files": len(rebuilt), "mismatches": mismatch})
    require(not mismatch, f"Rebuilt dist differs in {len(mismatch)} files; see rebuilt-dist.json")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=Path(__file__).resolve().parents[2])
    parser.add_argument("--output", type=Path, required=True, help="Output directory outside the source checkout")
    parser.add_argument("--name", default="animal-catcher-100-challenges-difficulty-v2.zip")
    parser.add_argument("--baseline", default="e1a462c", help="Ancestor commit used for the changed-file list")
    parser.add_argument("--smoke", action="store_true", help="Extract, install, test, rebuild and verify protected files")
    args = parser.parse_args()
    root, output = args.source.resolve(), args.output.resolve()
    require(Path(git(root, "rev-parse", "--show-toplevel").decode().strip()).resolve() == root, "Expected repository root")
    safe_parts(args.name)
    require("/" not in args.name and args.name.lower().endswith(".zip"), "Expected a single .zip filename")
    require(output != root and root not in output.parents, "Choose an output directory outside the checkout")
    output.mkdir(parents=True, exist_ok=True)
    final = output / args.name
    seal = final.with_suffix(".sha256")
    logs = final.with_suffix(".validation")
    require(not any(p.exists() for p in (final, seal, logs)), "Output already exists; choose a new output path/name")
    logs.mkdir()
    report = {"started": utc_now(), "smokeRequested": args.smoke, "commands": [], "verified": False}
    try:
        head = git(root, "rev-parse", "--verify", "HEAD^{commit}").decode().strip()
        base = git(root, "rev-parse", "--verify", "--end-of-options", args.baseline + "^{commit}").decode().strip()
        git(root, "merge-base", "--is-ancestor", base, head)
        report.update({"sourceCommit": head, "baselineCommit": base})
        # The ZIP temp file shares a filesystem with its destination for the final rename.
        with tempfile.TemporaryDirectory(prefix="ac-zip-", dir=output) as staging:
            staged = Path(staging) / "package.zip"
            with tempfile.TemporaryDirectory(prefix="acv2-") as workspace:
                temp = Path(workspace)
                hashes = build_zip(root, temp, staged, head, base, logs, report)
                extracted = temp / "unpacked" if args.smoke else None
                verify_zip(staged, hashes, extracted)
                report.update({"hashedFiles": len(hashes), "allMemberCRCsChecked": True})
                if args.smoke:
                    smoke(extracted, hashes, logs, report)
            digest = file_sha(staged)
            report.update({"archive": final.name, "bytes": staged.stat().st_size, "sha256": digest})
            staged.rename(final)
            seal.write_text(f"{digest}  {final.name}\n", encoding="utf-8")
            report["verified"] = True
    except Exception as exc:
        report["error"] = str(exc)
        raise
    finally:
        report["finished"] = utc_now()
        write_json(logs / "result.json", report)
        print(logs / "result.json", flush=True)


if __name__ == "__main__":
    main()
