#!/usr/bin/env python3
"""Tests for session_notes.py: python3 hooks/test_session_notes.py"""
import json
import os
import subprocess
import sys
import tempfile
import unittest

SCRIPT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "session_notes.py")
PLAN, WRAP = "mcp__ccd_turn__update_plan", "mcp__ccd_turn__wrap_up"


def line(at, branch, name, call, **over):
    row = {"type": "assistant", "message": {"content": [{"type": "tool_use", "name": name, "input": call}]}}
    row.update({"timestamp": at, "gitBranch": branch, **over})
    return json.dumps(row, ensure_ascii=False)


def items(*steps):
    return {"items": [{"content": t, "status": s} for t, s in steps]}


class SessionNotes(unittest.TestCase):
    def run_on(self, *lines, seen=0, session="aa-1"):
        with tempfile.TemporaryDirectory() as config:
            os.makedirs(os.path.join(config, "projects", "-w-prep-log"))
            text = "\n".join(lines)
            with open(os.path.join(config, "projects", "-w-prep-log", "aa-1.jsonl"), "w") as f:
                f.write(text)
            size = len(text.encode()) if seen == "all" else seen
            run = subprocess.run([sys.executable, "-I", SCRIPT, config, f"{session}:{size}"], capture_output=True, text=True, check=True)
            return json.loads(run.stdout)

    def test_which_tickets_and_when(self):
        got = self.run_on(
            line("T1", "main", "Bash", {}), line("T2", "48-a", "Bash", {}), line("T3", "48-a", "Bash", {}), line("T4", "49-b", "Bash", {})
        )["aa-1"]
        self.assertEqual(got["tickets"], [{"number": 48, "from": "T2", "to": "T3"}, {"number": 49, "from": "T4", "to": "T4"}])

    def test_the_todo_list_follows_every_kind_of_update(self):
        plan = line("T1", "48-a", PLAN, items(("One", "in_progress"), ("Two", "pending"), ("Three", "pending"), ("Four", "pending")))
        two = self.run_on(plan, line("T2", "48-a", PLAN, {"advance": True}))["aa-1"]
        self.assertEqual((two["step"], two["done"], two["steps"]), ("Two", 1, 4))
        four = self.run_on(plan, line("T2", "48-a", PLAN, {"done": [1, 2, 3], "start": 4}))["aa-1"]
        self.assertEqual((four["step"], four["done"]), ("Four", 3))
        ended = self.run_on(plan, line("T2", "48-a", WRAP, {"recap": "Done."}))["aa-1"]
        self.assertEqual((ended["step"], ended["done"]), (None, 4))

    def test_reports_keep_their_words_time_and_ticket(self):
        got = self.run_on(line("T1", "48-a", WRAP, {"recap": "Issue #48 is “built”."}), line("T2", "main", WRAP, {"recap": "All merged."}))["aa-1"]
        self.assertEqual(
            got["reports"], [{"at": "T1", "ticket": 48, "text": "Issue #48 is “built”."}, {"at": "T2", "ticket": None, "text": "All merged."}]
        )

    def test_what_it_is_doing_skips_calls_that_say_nothing(self):
        got = self.run_on(line("T1", "main", "Edit", {"file_path": "/w/app/Goal.php"}), line("T2", "main", "ToolSearch", {"query": "x"}))["aa-1"]
        self.assertEqual(got["doing"], "Editing Goal.php")

    def test_helpers_and_broken_lines_are_left_out(self):
        helper = line("T1", "main", WRAP, {"recap": "A helper's."}, isSidechain=True)
        got = self.run_on(helper, '{"type":"assistant","message":{"content":[{"type":"tool_use","na', '"tool_use"', line("T2", "main", WRAP, {"recap": "Mine."}))["aa-1"]
        self.assertEqual([r["text"] for r in got["reports"]], ["Mine."])

    def test_a_transcript_that_has_not_grown_is_not_read_again(self):
        self.assertEqual(self.run_on(line("T1", "48-a", "Bash", {}), seen="all"), {})

    def test_a_session_id_cannot_name_another_file(self):
        self.assertEqual(self.run_on(line("T1", "48-a", "Bash", {}), session="../-w-prep-log/aa-1"), {})
        self.assertEqual(self.run_on(line("T1", "48-a", "Bash", {}), session="*"), {})


if __name__ == "__main__":
    unittest.main()
