"""Scan the working tree and every reachable revision, including annotated tags."""

import re
import subprocess
from pathlib import Path

RULES = [
    ("co-", "authored-by"),
    ("co", "dex"),
    ("chat", "gpt"),
    ("as", "tra"),
    ("clau", "de"),
    ("ai-", "assisted"),
    ("ai ", "generated"),
    ("generated ", "with"),
    ("built ", "with ai"),
    ("llm-", "generated"),
]
PATTERN = re.compile(b"|".join(re.escape((a + b).encode()) for a, b in RULES), re.IGNORECASE)


def git(*args):
    return subprocess.check_output(["git", *args])


def audit():
    files = [f for f in git("ls-files", "-z").split(b"\0") if f]
    revisions = git("rev-list", "--all").splitlines()
    if (
        not files
        or not revisions
        or git("rev-parse", "--is-shallow-repository").strip() != b"false"
    ):
        raise SystemExit("Full history and tracked files required")
    failures = []

    def check(label, data):
        if PATTERN.search(data):
            failures.append(label)

    for filename in files:
        path = Path(filename.decode())
        check(path, filename + b"\n" + path.read_bytes())
    check("commit metadata", git("log", "--all", "--format=%H %an <%ae> %B"))
    check("tag metadata", git("for-each-ref", "--format=%(refname) %(contents)", "refs/tags"))
    # Check every historical blob once, even if a later commit removed it.
    objects = git("rev-list", "--objects", "--all")
    check("historical paths", objects)
    ids = [line.split(b" ", 1)[0] for line in objects.splitlines()]
    batch = subprocess.check_output(["git", "cat-file", "--batch"], input=b"\n".join(ids) + b"\n")
    offset = 0
    while offset < len(batch):
        end = batch.index(b"\n", offset)
        oid, kind, size = batch[offset:end].split()
        offset = end + 1 + int(size)
        if kind in (b"blob", b"commit", b"tag"):
            check(oid.decode(), batch[end + 1 : offset])
        offset += 1
    if failures:
        raise SystemExit(f"Audit failed in {failures}")
    print(
        f"PASS: 0 violations across {len(files)} tracked files and full Git history ({len(revisions)} commits, all refs and tags)"
    )


if __name__ == "__main__":
    audit()
