"""Recreate only the explicitly named local QA Compose stack and verify both named volumes."""
import argparse
import datetime
import hashlib
import json
from pathlib import Path
import re
import subprocess
import time
import urllib.error
import urllib.request


def require(ok, reason):
    if not ok:
        raise RuntimeError(reason)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")


def utc():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--project", required=True, help="Existing isolated acceptance Compose project name")
    parser.add_argument("--browser-result", required=True, type=Path, help="Real admin browser's result.json")
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--recreate-qa-containers", action="store_true", required=True)
    args = parser.parse_args()
    root = Path.cwd().resolve()
    require((root / "compose.yaml").is_file(), "Run at the QA checkout root")
    require(re.fullmatch(r"[a-z0-9][a-z0-9_-]*", args.project), "Invalid project name")
    evidence = json.loads(args.browser_result.read_text(encoding="utf-8-sig"))
    upload_release = int(evidence["published"]["releaseId"])
    upload_sha = evidence["published"]["assetSha256"]
    require(re.fullmatch("[0-9a-f]{64}", upload_sha), "Invalid browser evidence asset digest")
    require(evidence["restored"]["releaseId"] == 1 and upload_release != 1, "QA browser did not record a rollback to R1")
    def run(*args):
        return subprocess.run(args, check=True, capture_output=True, text=True, timeout=600).stdout.strip()
    def compose(*args):
        return run("docker", "compose", "--project-directory", str(root), "-f", str(root/"compose.yaml"),
                   "-p", args_project, *args)
    args_project = args.project
    def inspect(container, template):
        return run("docker", "inspect", "--format", template, container)
    def containers():
        rows = {}
        for service in ("db", "backend", "admin", "player", "migrate", "seed"):
            identity = compose("ps", "-a", "-q", service)
            require(bool(re.fullmatch("[0-9a-f]{12,64}", identity)), f"Expected one existing QA {service} container")
            project = inspect(identity, '{{index .Config.Labels "com.docker.compose.project"}}')
            directory = inspect(identity, '{{index .Config.Labels "com.docker.compose.project.working_dir"}}')
            require(project == args_project and Path(directory).resolve() == root, f"Refusing mismatched target {service}")
            rows[service] = identity
        return rows
    def mounts(ids):
        result = {}
        for service, dest in (("db", "/var/lib/postgresql/data"), ("backend", "/var/lib/animal-catcher/assets")):
            mounted = json.loads(inspect(ids[service], "{{json .Mounts}}"))
            volume, = [m for m in mounted if m["Destination"] == dest and m["Type"] == "volume"]
            owner = run("docker", "volume", "inspect", "-f", '{{index .Labels "com.docker.compose.project"}}', volume["Name"])
            require(owner == args_project, "Named volume belongs to another project")
            result[service] = volume["Name"]
        return result

    def query(sql):
        out = compose("exec", "-T", "db", "psql", "-X", "-U", "postgres", "-d", "animal_catcher",
                      "-Atq", "-v", "ON_ERROR_STOP=1", "-c", sql)
        return [json.loads(line) for line in out.splitlines()]

    def table_fingerprints():
        tables = query("SELECT to_json(tablename) FROM pg_tables WHERE schemaname='public' ORDER BY tablename")
        require(tables and all(re.fullmatch("[a-z_]+", t) for t in tables), "Unexpected database table name")
        # Fixed-size per-row hashes include every column, counting duplicates and ignoring row order.
        selects = [
            f"""SELECT json_build_object('table','{t}','rows',count(*),'sha256',
            encode(sha256(convert_to(COALESCE(string_agg(h,'' ORDER BY h),''),'UTF8')),'hex')) FROM
            (SELECT encode(sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') h FROM "{t}" r) d"""
            for t in tables]
        return sorted(query(" UNION ALL ".join(selects)), key=lambda item: item["table"])

    def disk():
        js = """
          const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
          const dir=process.env.ASSET_DIR;
          const stats=fs.readdirSync(dir,{withFileTypes:true}).map(f=>{
            if(!f.isFile() || !/^[a-f0-9]{64}\\.png$/.test(f.name)) throw Error('Unexpected volume entry: '+f.name);
            const bytes=fs.readFileSync(path.join(dir,f.name));
            const sha256=crypto.createHash('sha256').update(bytes).digest('hex');
            if(f.name!==sha256+'.png') throw Error('Asset digest mismatch: '+f.name);
            return {sha256,bytes:bytes.length};
          });
          process.stdout.write(JSON.stringify(stats));
        """
        files = json.loads(compose("exec", "-T", "backend", "node", "-e", js))
        return sorted(files, key=lambda item: item["sha256"])

    def capture():
        tables = table_fingerprints()
        counts = {t["table"]: t["rows"] for t in tables}
        require(counts["official_levels"] == 100 and counts["animals"] == 100 and counts["animal_categories"] == 4,
                "Unexpected 100 Challenges V2 catalog counts")
        require(counts["animal_versions"] > 100 and counts["level_versions"] > 100 and counts["content_seed_runs"] == 1,
                "Browser-generated version history is missing")
        working = query("""SELECT json_build_object('levelId',id,'version',draft_version,'enabled',enabled,
                        'sortOrder',sort_order) FROM official_levels ORDER BY id""")
        history = query("""SELECT json_build_object('releaseId',id,'sha256',sha256,'revision',revision,
                        'levels',jsonb_array_length(manifest->'levels'),'animals',jsonb_array_length(manifest->'animals'),
                        'assets',jsonb_array_length(manifest->'assets')) FROM release_snapshots ORDER BY id""")
        pointer, = query("SELECT json_build_object('releaseId',active_id,'draftRevision',draft_revision) FROM release_head")
        require(pointer["releaseId"] == 1 and len(history) >= 2, "Unexpected active release or absent history")
        upload_versions = query("""SELECT json_build_object('animalId',animal_id,'version',version) FROM animal_versions
                        WHERE assets->>'collection'='%s' ORDER BY animal_id,version""" % upload_sha)
        require(upload_versions, "Browser-uploaded image missing from historical animal versions")
        files = disk()
        registered = query("SELECT json_build_object('sha256',sha256,'bytes',bytes) FROM asset_blobs ORDER BY sha256")
        require(files == registered, "QA volume file index differs from database")
        require(len(files) >= 501 and any(f["sha256"] == upload_sha for f in files), "Expected original assets and new QA upload")
        bind, port = compose("port", "admin", "8080").rsplit(":", 1)
        host = "127.0.0.1" if bind in ("0.0.0.0", "[::]") else bind
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        def read(route):
            url = f"http://{host}:{int(port)}/api/{route}"
            with opener.open(url, timeout=30) as response:
                return response.read()
        current = json.loads(read("public/current"))["data"]
        require(current == {"releaseId":1, "sha256":evidence["startingRelease"]["sha256"]}, "Published R1 pointer mismatch")
        for release in history:
            reply = json.loads(read("public/releases/" + str(release["releaseId"])))["data"]
            require(reply["sha256"] == release["sha256"] == digest(canonical(reply["manifest"])), "History manifest digest mismatch")
        route = f"public/releases/{upload_release}/assets/{upload_sha}"
        require(digest(read(route)) == upload_sha, "Historical public PNG digest mismatch")
        try:
            read("public/releases/1/assets/" + upload_sha)
        except urllib.error.HTTPError as error:
            require(error.code == 404, "Unexpected R1 response for later upload")
        else:
            raise RuntimeError("R1 exposes a later release's upload")
        return {"tables": tables, "workingLevels": working, "releaseHistory": history, "pointer": pointer,
                "publicCurrent": current, "files": files, "historicalUploadVersions": upload_versions}

    start = utc()
    ids_before = containers()
    volumes_before = mounts(ids_before)
    before = capture()
    then = time.monotonic()
    compose("up", "-d", "--force-recreate", "--no-build", "--pull", "never", "--wait", "--wait-timeout", "240",
            "db", "migrate", "seed", "backend", "admin", "player")
    elapsed = round(time.monotonic() - then, 3)
    ids_after = containers()
    require(all(ids_before[k] != v for k, v in ids_after.items()), "Some service containers were not recreated")
    volumes_after = mounts(ids_after)
    require(volumes_before == volumes_after, "Named volumes changed")
    after = capture()
    for key in before:
        require(before[key] == after[key], f"Recreation changed {key}")
    report = {"passed": True, "startedUTC": start, "finishedUTC": utc(), "project": args_project,
              "checkout": str(root), "composeVersion": compose("version", "--short"), "dockerServer": run("docker","version","--format","{{.Server.Version}}"),
              "recreationSeconds": elapsed, "volumeNamesBefore": volumes_before, "volumeNamesAfter": volumes_after,
              "oldContainers": ids_before, "newContainers": ids_after,
              "assetCount": len(after["files"]), "everyPngMatchesFilenameAndRegistry": True,
              "historicalUpload": {"releaseId":upload_release,"sha256":upload_sha,"fetchedByHttpBeforeAndAfter": True,
                                   "absentFromR1":True,"animalVersions":after["historicalUploadVersions"]},
              "hashesBefore": {k:digest(canonical(v)) for k,v in before.items()},
              "hashesAfter": {k:digest(canonical(v)) for k,v in after.items()},
              "postgresTables": after["tables"], "draftLevelVersions": after["workingLevels"], "releaseHistory": after["releaseHistory"],
              "pointer": after["pointer"], "publicCurrent": after["publicCurrent"], "pngFiles": after["files"]}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"PASS. {len(after['tables'])} tables, {len(after['files'])} PNGs and {len(after['releaseHistory'])} releases preserved, current R1")


if __name__ == "__main__":
    main()
