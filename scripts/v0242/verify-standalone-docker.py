"""Read-only verification of the running static-only Compose stack on a development machine."""
import argparse
import hashlib
import json
import subprocess
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import ProxyHandler, build_opener
from datetime import datetime, timezone

def command(*args):
    return subprocess.check_output(list(args), text=True, encoding="utf-8").strip()

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--origin", default="http://127.0.0.1:8081")
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    compose = ["docker", "compose", "-f", "compose.standalone.yaml"]
    assert command(*compose, "config", "--services").splitlines() == ["player"]
    container = command(*compose, "ps", "-q", "player")
    assert container and command("docker","inspect","-f","{{.State.Health.Status}}",container) == "healthy"
    services = {}
    for service in ["backend","db"]:
        live = command("docker", "ps", "-q", "--filter", "label=com.docker.compose.service="+service)
        if live:
            raise SystemExit("This QA needs the game backend and database stopped: " + service)
        services[service] = "stopped"

    http = build_opener(ProxyHandler({}))
    def get(path):
        with http.open(args.origin+path, timeout=15) as r:
            assert r.status == 200
            return r.read()
    shell = get("/play/").decode("utf-8")
    assert "homeBgm" in shell and 'src="./media/home.mp3"' in shell
    pointer = json.loads(get("/play/content/current.json"))
    doc = json.loads(get(f"/play/content/releases/{pointer['releaseId']}/manifest.json"))
    def canonical(obj):
        return json.dumps(obj,sort_keys=True,ensure_ascii=False,separators=(",",":")).encode()
    def digest(data):
        return hashlib.sha256(data).hexdigest()
    manifest = doc["manifest"]
    assert digest(canonical(manifest)) == doc["sha256"] == pointer["sha256"]
    assert len(manifest["levels"]) == len(manifest["animals"]) == 100
    assert len(manifest["assets"]) == (200 if manifest.get("assetProfile") == "player-gallery-v1" else 500)
    for row in manifest["levels"]:
        level = json.loads(get("/play/content/levels/"+row["sha256"]+".json"))
        assert digest(canonical(level)) == row["sha256"] and level["id"] == row["levelId"]
        assert "referenceSolution" not in level and "proof" not in level
    for item in manifest["assets"]:
        png = get("/play/content/assets/"+item["sha256"]+".png")
        assert digest(png)==item["sha256"] and len(png)==item["bytes"]
    denied = {}
    for path in ["/api/public/current","/api/admin/content","/editor/","/levels/index.json","/play/expert100-v2/release.json"]:
        try:
            get(path)
        except HTTPError as error:
            assert error.code == 404
            denied[path]=404
        else:
            raise ValueError("Unexpected route: "+path)
    report={"timeUTC":datetime.now(timezone.utc).isoformat(),"origin":args.origin,"docker":command("docker","version","--format","{{.Server.Version}}"),
        "compose":command(*compose,"version","--short"),"service":"player","healthy":True,"container":container,
        "otherServices":services,"envFilePresent":Path(".env").exists(),"publicManifest":pointer,"levels":len(manifest["levels"]),
        "animals":len(manifest["animals"]),"pngs":len(manifest["assets"]),"notServed":denied,"passed":True}
    args.output.parent.mkdir(parents=True,exist_ok=True)
    args.output.write_text(json.dumps(report,indent=2,ensure_ascii=False)+"\n",encoding="utf-8")
    print(json.dumps(report,ensure_ascii=False))

if __name__=="__main__":
    main()
