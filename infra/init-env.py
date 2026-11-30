"""Create a local Compose environment without printing or overwriting credentials."""
import os
from pathlib import Path
import secrets

root = Path(__file__).resolve().parents[1]
template = (root / ".env.example").read_text(encoding="utf-8")
keys = {"POSTGRES_PASSWORD", "MIGRATION_DB_PASSWORD", "APP_DB_PASSWORD"}
lines = []
for line in template.splitlines():
    key = line.partition("=")[0]
    lines.append(key + "=" + secrets.token_hex(32) if key in keys else line)
try:
    descriptor = os.open(root / ".env", os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
except FileExistsError:
    raise SystemExit(".env already exists. Existing credentials are preserved.")
with os.fdopen(descriptor, "w", encoding="utf-8", newline="\n") as handle:
    handle.write("\n".join(lines) + "\n")
print("Created local .env with independent database credentials.")

