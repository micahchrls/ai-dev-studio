#!/usr/bin/env python3
"""What each Claude Code session wrote about its own work, for the factory view.

Usage: session_notes.py <claude config dir> <session id>:<transcript size last seen>...

Prints {session id: notes} as JSON, leaving out sessions whose transcript hasn't grown.
Reads the transcripts Claude Code keeps on this machine (<config>/projects/*/<id>.jsonl)
and changes nothing. Their format is not documented: anything unexpected is left out.
"""
import glob
import json
import os
import re
import sys

# Matched on raw bytes: parsing every line of a 30 MB transcript would take seconds.
STAMP = re.compile(rb'"timestamp":\s*"([^"]+)"')
TICKET_BRANCH = re.compile(rb'"gitBranch":\s*"(\d+)-[^"]*"')
MAX_REPORTS = 12


def tool_calls(line):
    """(name, input) of each tool call on a transcript line."""
    try:
        row = json.loads(line)
        content = row["message"]["content"]
    except (ValueError, KeyError, TypeError):
        return None, []
    if row.get("type") != "assistant" or row.get("isSidechain") or not isinstance(content, list):
        return None, []
    calls = [(c.get("name", ""), c.get("input") or {}) for c in content if isinstance(c, dict) and c.get("type") == "tool_use"]
    return row, calls


def follow_plan(steps, call):
    """The to-do list after one update_plan call: a whole new list, or moves on the old one."""
    if isinstance(call.get("items"), list):
        return [{"text": str(i.get("content", "")), "status": i.get("status")} for i in call["items"] if isinstance(i, dict)]
    steps = [dict(s) for s in steps]
    for n in call.get("done") or []:
        if isinstance(n, int) and 0 < n <= len(steps):
            steps[n - 1]["status"] = "completed"
    if call.get("advance"):
        for s in steps:
            if s["status"] == "in_progress":
                s["status"] = "completed"
        waiting = next((s for s in steps if s["status"] == "pending"), None)
        if waiting:
            waiting["status"] = "in_progress"
    start = call.get("start")
    if isinstance(start, int) and 0 < start <= len(steps):
        for s in steps:
            if s["status"] == "in_progress":
                s["status"] = "completed"
        steps[start - 1]["status"] = "in_progress"
    return steps


def doing(name, call):
    """The latest tool call in a few words, or None for one that says nothing."""
    if name == "Bash":
        return call.get("description")
    path = call.get("file_path")
    if name in ("Edit", "Write", "Read") and isinstance(path, str):
        return {"Edit": "Editing ", "Write": "Writing ", "Read": "Reading "}[name] + os.path.basename(path)
    return {"WebSearch": "Searching the web", "Agent": "Working with a helper", "AskUserQuestion": "Asking you a question"}.get(name)


def notes(data):
    tickets = {}
    steps, reports, latest = [], [], None
    for line in data.split(b"\n"):
        branch, stamp = TICKET_BRANCH.search(line), STAMP.search(line)
        if branch and stamp:
            n, at = branch[1].decode(), stamp[1].decode()
            tickets[n] = [tickets.get(n, [at])[0], at]
        if b'"tool_use"' not in line:
            continue
        row, calls = tool_calls(line)
        for name, call in calls:
            if name.endswith("__update_plan"):
                steps = follow_plan(steps, call)
            elif name.endswith("__wrap_up"):
                steps = [{**s, "status": "completed"} for s in steps]
                if isinstance(call.get("recap"), str):
                    reports.append({"at": row.get("timestamp", ""), "ticket": int(branch[1]) if branch else None, "text": call["recap"]})
            else:
                latest = doing(name, call) or latest
    return {
        "size": len(data),
        "step": next((s["text"] for s in steps if s["status"] == "in_progress"), None),
        "done": sum(s["status"] == "completed" for s in steps),
        "steps": len(steps),
        "doing": latest,
        "tickets": [{"number": int(n), "from": a, "to": b} for n, (a, b) in tickets.items()],
        "reports": reports[-MAX_REPORTS:],
    }


def main(config, wanted):
    out = {}
    for item in wanted:
        session, _, size = item.partition(":")
        if not re.fullmatch(r"[0-9a-fA-F-]+", session):
            continue
        paths = glob.glob(os.path.join(glob.escape(config), "projects", "*", session + ".jsonl"))
        try:
            if not paths or os.path.getsize(paths[0]) == int(size or 0):
                continue
            with open(paths[0], "rb") as f:
                out[session] = notes(f.read())
        except (OSError, ValueError):
            continue
    json.dump(out, sys.stdout, ensure_ascii=False)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2:])
