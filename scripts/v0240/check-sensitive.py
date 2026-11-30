"""Check release input, build output and optionally the ZIP without printing secret values."""
import argparse
import base64
import fnmatch
import json
from pathlib import Path, PurePosixPath
import re
import subprocess
import sys
import zipfile

BASE = "64776f72d73f68a769c3e5348851f639821759eb"
ROOT = Path(__file__).resolve().parents[2]
PRIVATE_NAMES = ("*.key", "*.pem", "*.p12", "*.pfx", "*.jks", "*.pkcs12", "*.dump", "*.backup",
                 "*.sql.gz", "*.sql.bz2", "*.sql.xz", ".pgpass", "pgpass.conf",
                 "id_rsa", "id_ecdsa", "id_ed25519", "test-connections.json")
KEY_HEADER = re.compile(rb"-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----")
PG_URL = re.compile(rb"postgres(?:ql)?://[^:/\s'\"@]+:([^@/\s'\"<>]+)@", re.I)
ASSIGNMENT = re.compile(rb"""(?ix)(?<![\w-])["']?(admin_password|postgres_password|app_db_password|
    migration_db_password|pgpassword|password|api_key|client_secret|access_token)["']?\s*[:=]\s*
    (["'])([^"'\r\n]{1,256})\2""")
ENV_SECRET = re.compile(rb"(?im)^[ \t]*(?:export[ \t]+)?(?:ADMIN_PASSWORD|POSTGRES_PASSWORD|MIGRATION_DB_PASSWORD|APP_DB_PASSWORD|PGPASSWORD|API_KEY|CLIENT_SECRET)[ \t]*=[ \t]*([^\s#]+)")
PROVIDER_TOKEN = re.compile(rb"(?<![a-zA-Z0-9])(?:gh[pousr]_[A-Za-z0-9]{30,}|AKIA[0-9A-Z]{16}|sk-(?:proj-)?[A-Za-z0-9_-]{32,})(?![a-zA-Z0-9])")
# Exact (path, field, value) exceptions. Do not exempt a whole fixture, test folder or output.
TEST_LITERALS = {("backend/tests/unit.test.mjs", b"password", b"x")}


def git(*args, data=None):
    return subprocess.run(["git", *args], cwd=ROOT, input=data, capture_output=True, check=True).stdout

def git_paths(data):
    return [s.decode("utf-8") for s in data.split(b"\0") if s]

def tree(rev):
    entries = {}
    for item in git("ls-tree", "-r", "-z", rev).split(b"\0"):
        if item:
            header, name = item.split(b"\t", 1)
            entries[name.decode("utf-8")] = header.split()[2].decode("ascii")
    return entries

def index():
    entries = {}
    for item in git("ls-files", "--stage", "-z").split(b"\0"):
        if item:
            header, name = item.split(b"\t", 1)
            mode, oid, stage = header.split()
            if stage != b"0" or mode not in (b"100644", b"100755"):
                raise ValueError("Unmerged or non-regular index entries")
            entries[name.decode("utf-8")] = oid.decode("ascii")
    return entries

def private_name(path):
    name = PurePosixPath(path.replace("\\", "/")).name.casefold()
    return ((name == ".env" or name.startswith(".env.")) and not name.endswith(".example")
            or any(fnmatch.fnmatchcase(name, p) for p in PRIVATE_NAMES))

def secrets(file):
    if file.resolve().is_relative_to(ROOT):
        raise ValueError("Keep private references outside the checkout")
    text = file.read_text(encoding="utf-8-sig")
    if text.lstrip().startswith("{"):
        record = json.loads(text)
    else:
        record = dict(line.split("=", 1) for line in text.splitlines() if "=" in line and not line.startswith("#"))
    if set(record) == {"admin", "viewer"}:
        values = [record[role]["password"] for role in ("admin", "viewer")]
    else:
        keys = ("pg", "owner", "app") if "pg" in record else ("POSTGRES_PASSWORD", "MIGRATION_DB_PASSWORD", "APP_DB_PASSWORD")
        values = [record.get(k) for k in keys]
    if any(not isinstance(v, str) or len(v) < 12 for v in values) or len(set(values)) != len(values):
        raise ValueError("Private reference requires three independent database credentials")
    return values

def variable(value):
    return value.startswith((b"$", b"{", b"process.env.", b"env."))

def rules(data, path):
    if KEY_HEADER.search(data):
        yield "private-key-material"
    if data.startswith(b"PGDMP") or b"-- PostgreSQL database dump" in data[:512]:
        yield "postgres-dump"
    if b"\x00" in data[:4096]:
        return
    if PROVIDER_TOKEN.search(data):
        yield "provider-token"
    if any(not variable(m[1]) for m in PG_URL.finditer(data)):
        yield "database-url-with-literal-password"
    for m in ASSIGNMENT.finditer(data):
        field, value = m[1].lower(), m[3]
        if path=="infra/postgres/roles.sql" and field==b"password" and value in (b"owner_pw",b"app_pw") and m[0] == b"PASSWORD :" + m[2] + value + m[2]:
            continue  # psql quoted variable interpolated from the container environment.
        if (path, field, value) in TEST_LITERALS or variable(value):
            continue
        # A JS/JSON schema explicitly describes the type, e.g. password: {type:'string'}.
        # HTML serializations such as type="password" do not match 'password='.
        yield "literal-credential-assignment"
        break
    if any(not variable(m[1].strip(b"'\x22")) and m[1].strip(b"'\x22") for m in ENV_SECRET.finditer(data)):
        yield "nonempty-secret-env-setting"

def use_ignore_policies(source, report):
    git_probes = [f"admin/probe{p[1:]}" if p.startswith("*") else f"admin/{p}" for p in PRIVATE_NAMES]
    git_probes += [".env", "admin/.env.local", "backend/.env.test"]
    # Test the exact archived/staged gitignore with Git's matcher in an isolated temporary directory.
    import tempfile
    with tempfile.TemporaryDirectory() as folder:
        subprocess.run(["git","init","--quiet",folder],check=True,capture_output=True)
        (Path(folder)/".gitignore").write_bytes(source(".gitignore"))
        match = subprocess.run(["git","check-ignore","--no-index","-z","--stdin"],cwd=folder,
                               input=b"\0".join(s.encode() for s in git_probes)+b"\0",capture_output=True)
        if set(git_paths(match.stdout)) != set(git_probes):
            raise ValueError("Git exclusion-policy probe failed")
    patterns = [s.strip() for s in source(".dockerignore").decode().splitlines() if s.strip() and not s.startswith("#")]
    required = {"**/.env*"} | {"**/"+s for s in PRIVATE_NAMES}
    last_exception = max((i for i,s in enumerate(patterns) if s.startswith("!")),default=-1)
    if not required <= set(patterns[last_exception+1:]):
        raise ValueError("Docker final exclusions incomplete")
    report["gitIgnoreProbes"] = len(git_probes)
    report["dockerFinalExclusions"] = len(required)

def self_test():
    header = b"-----BEGIN "+b"OPENSSH PRIVATE KEY-----"
    assert "private-key-material" in rules(header, "key.txt")
    assert "postgres-dump" in rules(b"PG"+b"DMP\x01", "snapshot.txt")
    assert "database-url-with-literal-password" in rules(b"postgres://user:" + b"demo@localhost/db","test.txt")
    assert not list(rules(b"postgres://user:" + b"${APP_DB_PASSWORD}@db/db","compose.yaml"))
    assert "literal-credential-assignment" in rules(b"password"+b":'test-value'","a.ts")
    assert not list(rules(b"password"+b":'x'", "backend/tests/unit.test.mjs"))
    assert "literal-credential-assignment" in rules(b"password"+b":'x'", "backend/src/accounts.ts")
    assert private_name("a/.env.dev") and not private_name(".env.example") and private_name("db.BACKUP")

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--secret-file",type=Path,action="append",required=True, help="External private JSON or dotenv; repeat for other test deployments")
    parser.add_argument("--scope",choices=["worktree","index","head"],default="worktree")
    parser.add_argument("--archive",type=Path, help="Additionally inspect the final distribution ZIP")
    parser.add_argument("--baseline",default=BASE)
    parser.add_argument("--report",type=Path)
    args = parser.parse_args()
    self_test()
    values = {value for path in args.secret_file for value in secrets(path)}
    patterns = set()
    for value in values:
        raw = value.encode()
        patterns.update([raw,value.encode("utf-16-le"),value.encode("utf-16-be"),base64.b64encode(raw),base64.urlsafe_b64encode(raw)])
    report = {"baseline":args.baseline,"scope":args.scope,"privateDatabaseCredentialsChecked":len(values),
              "sourceFiles":0,"newOrChangedFiles":0,"buildFiles":0,"archiveMembers":0,
              "checked": ["private file paths", "exact reference values in UTF-8/UTF-16LE/UTF-16BE/base64",
                          "private keys, database dumps, credential URLs, literal password assignments, provider-token signatures"],
              "fixtureExceptions":["backend/tests/unit.test.mjs only: one-character invalid request value in parameter-validation cases"],
              "findings":[]}
    baseline = tree(args.baseline)
    current = tree("HEAD") if args.scope=="head" else index()
    changed = {p for p in current if baseline.get(p)!=current[p]}
    if args.scope == "worktree":
        changed.update(git_paths(git("diff",args.baseline,"--diff-filter=ACMRT","--name-only","-z")))
        new = git_paths(git("ls-files","--others","--exclude-standard","-z"))
        changed.update(new)
        current.update(dict.fromkeys(new))
        current = {p:o for p,o in current.items() if (ROOT/p).is_file()}
    def finding(path, what):
        for value in values:
            path=path.replace(value, "[redacted]")
        item = {"path":path,"reason":what}
        if item not in report["findings"]:
            report["findings"].append(item)
    def check(path,data,policy):
        if private_name(path):
            finding(path,"private-filename")
        if any(v in data or v in path.encode("utf8") for v in patterns):
            finding(path,"matched-private-reference")
        if policy:
            for what in rules(data,path):
                finding(path,what)

    # Index/HEAD scans read the actual committed Git blobs, including binary assets.
    process = subprocess.Popen(["git","cat-file","--batch"],cwd=ROOT,stdin=subprocess.PIPE,stdout=subprocess.PIPE)
    def blob(oid):
        process.stdin.write(oid.encode("ascii")+b"\n")
        process.stdin.flush()
        header = process.stdout.readline().split()
        if len(header)!=3 or header[1]!=b"blob":
            raise ValueError("Expected regular Git blob")
        data=process.stdout.read(int(header[2]))
        if process.stdout.read(1)!=b"\n":
            raise ValueError("Invalid Git blob framing")
        return data
    def source(path):
        return (ROOT/path).read_bytes() if args.scope=="worktree" else blob(current[path])
    try:
        git("merge-base","--is-ancestor",args.baseline,"HEAD")
        # The bundled release branch may contain credentials removed before its tip.
        history = git("rev-list",args.baseline+"..HEAD").decode("ascii").splitlines()
        visited = set()
        for commit in history:
            check("git-history/commit-"+commit,git("cat-file","commit",commit),True)
            for path,oid in tree(commit).items():
                if baseline.get(path)!=oid and (path,oid) not in visited:
                    check(path,blob(oid),True)
                    visited.add((path,oid))
        report["releaseCommitsScanned"]=len(history)
        report["historicalChangedBlobs"]=len(visited)
        use_ignore_policies(source,report)
        for path in sorted(current):
            check(path,source(path),path in changed)
            report["sourceFiles"]+=1
            report["newOrChangedFiles"]+=int(path in changed)
    finally:
        process.stdin.close()
        process.stdout.close()
        process.wait()
    for group in ("dist","backend/dist","admin/dist","player-dist"):
        folder = ROOT/group
        if not folder.is_dir():
            raise ValueError("Missing production build directory: "+group)
        for file in sorted(folder.rglob("*")):
            if file.is_file():
                path=file.relative_to(ROOT).as_posix()
                check(path,file.read_bytes(),group!="dist")
                report["buildFiles"]+=1
    if args.archive:
        with zipfile.ZipFile(args.archive) as zipped:
            metadata=json.loads(zipped.read("git-history/source.json"))
            if metadata["commit"]!=git("rev-parse","HEAD").decode().strip() or metadata["baseline"]!=git("rev-parse",args.baseline).decode().strip():
                raise ValueError("Archive does not correspond to the checked release commit")
            for info in zipped.infolist():
                if not info.is_dir():
                    path=info.filename
                    own = path in changed or (path not in baseline and not path.startswith(("dist/", "git-history/")))
                    check(path,zipped.read(info),own)
                    report["archiveMembers"]+=1
    report["passed"]=not report["findings"]
    if args.report:
        args.report.parent.mkdir(parents=True,exist_ok=True)
        args.report.write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n",encoding="utf8")
    print(json.dumps({key:report[key] for key in ("sourceFiles","newOrChangedFiles","buildFiles","archiveMembers","passed","findings")},ensure_ascii=False))
    return 0 if report["passed"] else 1

if __name__=="__main__":
    try:
        sys.exit(main())
    except Exception as exc:
        # Never echo a source line, the private path, a secret value or external subprocess arguments.
        print("Sensitive-content verification could not complete ("+type(exc).__name__+").",file=sys.stderr)
        sys.exit(2)

