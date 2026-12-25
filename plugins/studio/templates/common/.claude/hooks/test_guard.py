#!/usr/bin/env python3
"""PreToolUse hook (Edit|Write|MultiEdit): ask before Claude edits a test that already exists on main.

New tests, and tests first written on this branch, pass freely, so TDD isn't slowed. Editing a test
that main already has is how a check gets weakened to make code pass, so the person decides.
Unattended runs can't answer an ask, so Claude Code denies the edit there.

Installed by the studio overlay; tests live in the studio plugin (hooks/test_test_guard.py).
"""
import json
import os
import re
import subprocess
import sys

TEST_DIRS = {"tests", "test", "__tests__", "e2e", ".maestro"}
TEST_FILE = re.compile(r"(\.(test|spec)\.[^/]+$)|(Test\.php$)|(Tests?\.swift$)|(^test_[^/]+\.py$)|(_test\.[^/]+$)")
BASE_REFS = ("main", "origin/main", "master", "origin/master")


def is_test_path(path):
    parts = path.replace("\\", "/").split("/")
    return any(p in TEST_DIRS for p in parts[:-1]) or bool(TEST_FILE.search(parts[-1]))


def git(cwd, *args):
    return subprocess.run(["git", "-C", cwd, *args], capture_output=True, text=True)


def existing_dir(path):
    d = os.path.dirname(os.path.abspath(path))
    while d and not os.path.isdir(d):
        parent = os.path.dirname(d)
        if parent == d:
            return None
        d = parent
    return d


def main():
    try:
        data = json.load(sys.stdin)
    except ValueError:
        return 0
    path = (data.get("tool_input") or {}).get("file_path") or ""
    if not path or not is_test_path(path):
        return 0
    if not os.path.isabs(path):
        path = os.path.join(data.get("cwd") or os.getcwd(), path)
    start = existing_dir(path)
    if not start:
        return 0
    top = git(start, "rev-parse", "--show-toplevel")
    if top.returncode != 0:
        return 0
    root = top.stdout.strip()
    rel = os.path.relpath(os.path.realpath(path), os.path.realpath(root))
    for ref in BASE_REFS:
        if git(root, "rev-parse", "--verify", "--quiet", ref + "^{commit}").returncode == 0:
            base = ref
            break
    else:
        return 0
    if git(root, "cat-file", "-e", f"{base}:{rel}").returncode != 0:
        return 0
    reason = (
        f"{rel} is an existing test on {base}. Studio rule: a test that looks wrong is reported, "
        "never edited to make code pass. Approve only if changing this test is the intent of the task."
    )
    print(json.dumps({"hookSpecificOutput": {
        "hookEventName": "PreToolUse",
        "permissionDecision": "ask",
        "permissionDecisionReason": reason,
    }}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
