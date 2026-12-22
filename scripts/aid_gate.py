#!/usr/bin/env python3
import json
import os
import sys

ALLOWED = {"OWNER", "MEMBER", "COLLABORATOR"}


def flag(rest, name):
    return name in rest


def opt(rest, name, default=None):
    if name in rest:
        i = rest.index(name)
        if i + 1 < len(rest):
            return rest[i + 1]
    return default


def first_line(body):
    for raw in (body or "").splitlines():
        line = raw.strip()
        if line:
            return line
    return ""


def allowed_author(association):
    return (association or "").strip().upper() in ALLOWED


def record_path(root):
    aid = os.path.join(root, ".aid")
    if os.path.isdir(aid):
        return os.path.join(aid, "gate-inbox.jsonl")
    vmodel = os.path.join(root, ".vmodel")
    if os.path.isdir(vmodel):
        return os.path.join(vmodel, "gate-inbox.jsonl")
    return os.path.join(root, "gate-inbox.jsonl")


def append_record(root, row):
    path = record_path(root)
    folder = os.path.dirname(path)
    if folder:
        os.makedirs(folder, exist_ok=True)
    with open(path, "a", encoding="utf-8") as f:
        f.write(json.dumps(row, sort_keys=True) + "\n")
    return path


def apply_comment(root, issue, body, association, author=None):
    if not allowed_author(association):
        return {
            "ignored": True,
            "moved": False,
            "reason": "stranger",
            "issue": issue,
            "author": author,
            "association": association,
        }
    line = first_line(body)
    if not line.startswith("/gate-"):
        return {
            "ignored": True,
            "moved": False,
            "reason": "not a gate",
            "issue": issue,
        }
    row = {
        "issue": issue,
        "author": author,
        "association": (association or "").upper(),
        "body": body,
        "token": line.split()[0],
    }
    path = append_record(root, row)
    return {
        "ignored": False,
        "moved": False,
        "recorded": True,
        "issue": issue,
        "path": path,
        "token": row["token"],
    }


def main(argv):
    rest = argv[1:]
    root = opt(rest, "--root") or os.getcwd()
    issue = opt(rest, "--issue")
    body = opt(rest, "--body") or ""
    association = opt(rest, "--association") or os.environ.get("AID_AUTHOR_ASSOCIATION") or ""
    author = opt(rest, "--author") or os.environ.get("AID_COMMENT_AUTHOR") or ""
    if not issue:
        print(json.dumps({"error": "issue number required"}))
        return 2
    out = apply_comment(root, issue, body, association, author=author)
    print(json.dumps(out, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
