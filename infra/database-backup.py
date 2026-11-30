"""Back up one PostgreSQL database, or restore a verified dump into a new database."""
import argparse
import hashlib
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile

def name(value):
    if not re.fullmatch(r"[a-z][a-z0-9_]{0,62}", value):
        raise argparse.ArgumentTypeError("Use a lowercase database or role identifier")
    return value

def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--compose", action="store_true", help="Use PostgreSQL tools inside the db service")
    parser.add_argument("--bin-dir", type=Path, help="Local PostgreSQL bin directory (otherwise use PATH)")
    operations = parser.add_subparsers(dest="operation", required=True)
    backup = operations.add_parser("backup")
    backup.add_argument("archive", type=Path)
    backup.add_argument("--database", type=name, default="animal_catcher")
    restore = operations.add_parser("restore")
    restore.add_argument("archive", type=Path)
    restore.add_argument("--new-database", type=name, required=True)
    restore.add_argument("--owner", type=name, default="ac_owner")
    args = parser.parse_args()
    if args.compose and args.bin_dir:
        parser.error("Choose either Compose or local PostgreSQL tools")

    def run(tool, *options, **kwargs):
        if args.compose:
            # The password stays inside the database container's environment.
            command = ["docker", "compose", "exec", "-T", "db", "sh", "-ec",
                       'export PGPASSWORD="$POSTGRES_PASSWORD" PGUSER="$POSTGRES_USER"; exec "$@"',
                       "pg-client", tool, *options]
        else:
            binary = args.bin_dir / (tool + (".exe" if os.name == "nt" else "")) if args.bin_dir else tool
            command = [binary, *options]
        return subprocess.run(command, check=True, **kwargs)

    archive = args.archive.resolve()
    seal = Path(str(archive) + ".sha256")
    if args.operation == "backup":
        if archive.exists() or seal.exists():
            raise ValueError("Backup output already exists")
        archive.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=archive.parent) as temp:
            temp_dump = Path(temp) / "backup"
            with temp_dump.open("xb") as output:
                run("pg_dump", "--no-password", "--format=custom", "--no-owner", "--no-acl",
                    "--dbname", args.database, stdout=output)
            with temp_dump.open("rb") as stream:
                run("pg_restore", "--list", stdin=stream, stdout=subprocess.DEVNULL)
            checksum = digest(temp_dump)
            temp_seal = Path(temp) / "checksum"
            temp_seal.write_text(checksum + "  " + archive.name + "\n", encoding="utf-8")
            # Hard links atomically publish the finished files without replacing an older backup.
            os.link(temp_dump, archive)
            try:
                os.link(temp_seal, seal)
            except OSError:
                archive.unlink()
                raise
        print("Backup verified:", archive.name, checksum)
    else:
        expected = seal.read_text(encoding="utf-8").split(maxsplit=1)[0]
        if not re.fullmatch(r"[a-f0-9]{64}", expected) or digest(archive) != expected:
            raise ValueError("SHA-256 mismatch; target database was not created")
        with archive.open("rb") as source:
            run("pg_restore", "--list", stdin=source, stdout=subprocess.DEVNULL)
        target = args.new_database
        # createdb fails if target exists; existing databases are never cleared.
        run("createdb", "--no-password", "--template", "template0", "--owner", args.owner, target)
        run("psql", "--no-password", "-Xq", "--set=ON_ERROR_STOP=1", "-d", target, "-c",
            f"REVOKE ALL ON DATABASE {target} FROM PUBLIC")
        with archive.open("rb") as source:
            run("pg_restore", "--no-password", "--exit-on-error", "--single-transaction", "--no-acl",
                "--no-owner", "--role", args.owner, "--dbname", target, stdin=source)
        grants = (Path(__file__).parent / "postgres" / "runtime-grants.sql").read_text(encoding="utf-8")
        run("psql", "--no-password", "-Xq", "--set=ON_ERROR_STOP=1", "-d", target,
            input=(f"BEGIN; SET ROLE {args.owner};\n" + grants + f"\nGRANT CONNECT ON DATABASE {target} TO ac_api; COMMIT;").encode())
        print("Restored into fresh database:", target)

if __name__ == "__main__":
    try:
        main()
    except (ValueError, IndexError, OSError, subprocess.CalledProcessError) as error:
        print("Database operation failed:", error, file=sys.stderr)
        sys.exit(1)

