"""Optional read-only verification. Python 3.9+ standard library."""
from pathlib import Path
from hashlib import sha256
import sys


def verify(root):
    lines = (root/'SHA256SUMS.txt').read_text('utf8').splitlines()
    seen = set()
    for line in lines:
        expected,name = line.split('  ',1)
        file = (root/name).resolve()
        if not file.is_relative_to(root) or name in seen or not file.is_file():
            raise ValueError('Missing or invalid file: '+name)
        if expected != sha256(file.read_bytes()).hexdigest():
            raise ValueError('SHA-256 mismatch: '+name)
        seen.add(name)
    if not seen:
        raise ValueError('Empty manifest')
    return len(seen)


if __name__ == '__main__':
    print('SHA-256 OK',verify(Path(__file__).resolve().parent),'files')
