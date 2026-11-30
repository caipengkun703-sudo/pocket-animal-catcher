"""Run relational and backup/restore acceptance in uniquely named, disposable PostgreSQL databases."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import secrets
import subprocess
import sys
import tempfile
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[1]
FIXTURE = """
INSERT INTO admins(username,password_hash,role) VALUES ('db_fixture','fixture-disabled','viewer');
UPDATE admins SET enabled=false;
INSERT INTO admin_sessions SELECT repeat('b',64),id,now()+interval '1 hour',now() FROM admins;
INSERT INTO admin_login_limits VALUES (repeat('a',64),1,now());
INSERT INTO admin_audit_logs(admin_id,action,request_id) SELECT id,'fixture','db-acceptance' FROM admins;
INSERT INTO players DEFAULT VALUES;
INSERT INTO animal_categories(id,name) VALUES ('qa-cat','Category');
INSERT INTO animals(id,category_id,display_number,name) VALUES ('qa-animal','qa-cat',10001,'Fixture');
INSERT INTO official_levels(id,animal_id,name,sort_order) VALUES ('qa-stable','qa-animal','Fixture',1);
INSERT INTO level_versions(level_id,version,animal_id,level_data,proof,data_sha256)
VALUES ('qa-stable',1,'qa-animal','{"fixture":true}','[]',repeat('0',64));
INSERT INTO publication_records(level_id,version,published_by) SELECT 'qa-stable',1,id FROM admins;
INSERT INTO challenge_sessions(player_id,level_id,version,state,ended_at) SELECT id,'qa-stable',1,'won',now() FROM players;
INSERT INTO player_completions(player_id,level_id,version,challenge_id)
SELECT player_id,level_id,version,id FROM challenge_sessions;
INSERT INTO player_collections(player_id,animal_id,origin_level_id,origin_version,origin_challenge_id)
SELECT player_id,'qa-animal',level_id,version,id FROM challenge_sessions;
INSERT INTO player_energy(player_id,amount,restore_from) SELECT id,3,now() FROM players;
INSERT INTO tool_inventory SELECT id,'undo',2 FROM players;
INSERT INTO ad_reward_transactions(id,player_id,challenge_id,scene,provider)
SELECT gen_random_uuid(),player_id,id,'undo','qa-simulation' FROM challenge_sessions;
INSERT INTO sign_ins(player_id,business_day,cycle_day) SELECT id,current_date,1 FROM players;
INSERT INTO collection_reward_claims(player_id,category_id,milestone) SELECT id,'qa-cat',5 FROM players;
INSERT INTO operation_configs(config_key,revision,value,updated_by) SELECT 'fixture',1,'{}',id FROM admins;
INSERT INTO player_events(id,player_id,challenge_id,level_id,version,event_name,occurred_at)
SELECT gen_random_uuid(),player_id,id,level_id,version,'fixture',now() FROM challenge_sessions;
UPDATE official_levels SET sort_order=99 WHERE id='qa-stable';
"""

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bin-dir", type=Path)
    parser.add_argument("--report", type=Path)
    args = parser.parse_args()
    migrations = ["001_foundation.sql", "002_content_releases.sql"]
    report = {"postgres": None, "checks": [], "fixture": "isolated synthetic relational rows"}
    def run(command, **opts):
        return subprocess.run(command, capture_output=True, text=True, encoding="utf8", errors="replace", **opts)
    def pg(tool, *options, **opts):
        path = args.bin_dir / (tool + (".exe" if os.name == "nt" else "")) if args.bin_dir else tool
        return run([path, *options], **opts)
    def ok(label, condition):
        if not condition:
            raise RuntimeError(label)
        report["checks"].append(label)
    def sql(db, code, expected_error=None, runtime=False):
        env = os.environ.copy()
        if runtime:
            env.update(PGUSER="ac_api", PGPASSWORD=env["APP_DB_PASSWORD"])
        result = pg("psql", "-XAt", "--no-password", "--set=ON_ERROR_STOP=1", "--set=VERBOSITY=verbose", "-d", db,
                    env=env, input=code)
        if expected_error:
            return result.returncode != 0 and expected_error in result.stderr
        if result.returncode:
            raise RuntimeError(result.stderr.splitlines()[0])
        return result.stdout.strip()
    def owner_environment(db):
        host = os.getenv("PGHOST","127.0.0.1")
        port = int(os.getenv("PGPORT","5432"))
        password = quote(os.environ["MIGRATION_DB_PASSWORD"],safe="")
        return dict(os.environ, DATABASE_URL=f"postgresql://ac_owner:{password}@{host}:{port}/{db}")
    def migrate(db):
        p = run(["node", "dist/migrate.js"],cwd=ROOT/"backend",env=owner_environment(db))
        p.check_returncode()
        return json.loads(p.stdout)
    def table_digest(db):
        result = {}
        tables = sql(db, "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename").splitlines()
        for table in tables:
            rows = sql(db, f'SELECT to_jsonb(t)::text FROM "{table}" t ORDER BY to_jsonb(t)::text').encode()
            result[table] = hashlib.sha256(rows).hexdigest()
            if not rows:
                raise RuntimeError("Fixture unexpectedly empty: " + table)
        return result
    tag = secrets.token_hex(7)
    source, restored, corrupt_target = ["ac_qa_"+tag+suffix for suffix in ("_src","_restore","_bad")]
    created = []
    backup = [sys.executable, str(ROOT/"infra/database-backup.py")]
    if args.bin_dir:
        backup.extend(["--bin-dir", str(args.bin_dir)])
    try:
        report["postgres"] = sql("postgres", "SHOW server_version")
        pg("createdb", "--no-password", "--template", "template0", "--owner", "ac_owner", source).check_returncode()
        created.append(source)
        ok("first migration applied", migrate(source)["applied"] == migrations)
        ok("migration repeat is idempotent", not migrate(source)["applied"])
        perms = run(["node",str(ROOT/"infra/postgres/grant-runtime.cjs")],cwd=ROOT/"backend",env=owner_environment(source))
        perms.check_returncode()
        # Populate the publication tables with the verified original collection.
        # The small relational fixture below covers player and administrative records.
        with tempfile.TemporaryDirectory(prefix="ac-fixture-assets-") as asset_dir:
            seeded = run(["node", "dist/seed-content.js"], cwd=ROOT/"backend",
                         env=dict(owner_environment(source), ASSET_DIR=asset_dir))
            seeded.check_returncode()
        sql(source, "BEGIN; SET ROLE ac_owner;\n"+FIXTURE+"\nCOMMIT;")
        ok("stable references survive reorder", sql(source, "SELECT count(*) FROM player_collections c JOIN official_levels l ON c.origin_level_id=l.id AND l.sort_order=99") == "1")
        cases = [
            ("duplicate animal collection", "INSERT INTO player_collections SELECT * FROM player_collections", "23505"),
            ("duplicate player-level completion", "INSERT INTO player_completions SELECT * FROM player_completions", "23505"),
            ("duplicate sign-in", "INSERT INTO sign_ins SELECT * FROM sign_ins", "23505"),
            ("duplicate milestone", "INSERT INTO collection_reward_claims SELECT * FROM collection_reward_claims", "23505"),
            ("duplicate ad award", "INSERT INTO ad_reward_transactions SELECT * FROM ad_reward_transactions", "23505"),
            ("negative inventory", "UPDATE tool_inventory SET quantity=-1", "23514"),
            ("negative energy", "UPDATE player_energy SET amount=-1", "23514"),
            ("unknown tool", "UPDATE tool_inventory SET tool_id='unregistered'", "23514"),
            ("missing version", "UPDATE publication_records SET version=7", "23503"),
            ("unrelated animal unlock", "INSERT INTO animals(id,category_id,display_number,name) VALUES ('other','qa-cat',10002,'Other'); UPDATE player_collections SET animal_id='other'", "23503"),
            ("mismatched session owner", "INSERT INTO players DEFAULT VALUES; UPDATE player_completions SET player_id=(SELECT id FROM players WHERE id NOT IN (SELECT player_id FROM challenge_sessions) LIMIT 1)", "23503"),
            ("terminal session without end time", "UPDATE challenge_sessions SET ended_at=NULL", "23514")
        ]
        for label, query, code in cases:
            ok(label, sql(source, "BEGIN; "+query+"; COMMIT;", expected_error=code))
        ok("runtime cannot change admin credentials", sql(source,"UPDATE admins SET password_hash='forbidden'",expected_error="42501",runtime=True))
        ok("runtime cannot remove audit", sql(source,"DELETE FROM admin_audit_logs",expected_error="42501",runtime=True))
        ok("runtime can verify migration", sql(source,"SELECT count(*) FROM schema_migrations",runtime=True)==str(len(migrations)))
        before = table_digest(source)
        with tempfile.TemporaryDirectory() as tmp:
            dump = Path(tmp)/"qa.dump"
            result = run(backup+["backup",str(dump),"--database",source])
            result.check_returncode()
            ok("refuse overwriting an existing backup",run(backup+["backup",str(dump),"--database",source]).returncode!=0)
            with dump.open("rb") as stream:
                report["archiveSHA256"] = hashlib.file_digest(stream, "sha256").hexdigest()
            report["archiveBytes"] = dump.stat().st_size
            result = run(backup+["restore",str(dump),"--new-database",restored])
            result.check_returncode()
            created.append(restored)
            after = table_digest(restored)
            ok("all original and publication table contents including receipts survived",before == after and len(after)==28)
            ok("restored sequence position matches",sql(source, "SELECT last_value,is_called FROM admin_audit_logs_id_seq") == sql(restored,"SELECT last_value,is_called FROM admin_audit_logs_id_seq"))
            ok("restored migration fingerprint valid",not migrate(restored)["applied"])
            ok("restored API role can read schema",sql(restored,"SELECT count(*) FROM schema_migrations",runtime=True)==str(len(migrations)))
            ok("existing database protected on restore",run(backup+["restore",str(dump),"--new-database",source]).returncode!=0 and table_digest(source)==before)
            with dump.open("ab") as stream:
                stream.write(b"damaged")
            bad = run(backup+["restore",str(dump),"--new-database",corrupt_target])
            ok("corrupt backup rejected before creating a database",bad.returncode!=0 and "SHA-256 mismatch" in bad.stderr
               and sql("postgres",f"SELECT count(*) FROM pg_database WHERE datname='{corrupt_target}'")=="0")
        report["recordsSHA256ByTable"] = after
    finally:
        for db in reversed(created):
            pg("dropdb","--no-password",db).check_returncode()
    report["passed"] = len(report["checks"])
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(json.dumps(report,indent=2)+"\n",encoding="utf-8")
    print(f'{report["passed"]} database checks passed on PostgreSQL {report["postgres"]}')

if __name__ == "__main__":
    main()

