"""Tests for the project test guard (templates/common/.claude/hooks/test_guard.py).

Run: python3 hooks/test_test_guard.py
"""
import json
import os
import subprocess
import sys
import tempfile
import unittest

GUARD = os.path.join(os.path.dirname(__file__), "..", "templates", "common", ".claude", "hooks", "test_guard.py")


def run_guard(file_path, cwd):
    payload = json.dumps({"tool_name": "Edit", "cwd": cwd, "tool_input": {"file_path": file_path}})
    out = subprocess.run([sys.executable, "-I", GUARD], input=payload, capture_output=True, text=True)
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)["hookSpecificOutput"]["permissionDecision"] if out.stdout.strip() else "allow"


class TestGuard(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.repo = self.tmp.name
        g = lambda *a: subprocess.run(["git", "-C", self.repo, *a], check=True, capture_output=True)
        self.g = g
        g("init", "-q", "-b", "main")
        g("config", "user.email", "t@example.com")
        g("config", "user.name", "t")
        for rel in ("tests/Feature/LoginTest.php", "src/app.ts", "src/app.test.ts", "src/__tests__/a.tsx"):
            self.write(rel)
        g("add", "-A")
        g("commit", "-qm", "base")
        g("checkout", "-qb", "12-feature")

    def tearDown(self):
        self.tmp.cleanup()

    def write(self, rel):
        p = os.path.join(self.repo, rel)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        open(p, "w").write("x\n")
        return p

    def p(self, rel):
        return os.path.join(self.repo, rel)

    def test_asks_for_existing_tests_on_main(self):
        for rel in ("tests/Feature/LoginTest.php", "src/app.test.ts", "src/__tests__/a.tsx"):
            self.assertEqual(run_guard(self.p(rel), self.repo), "ask", rel)

    def test_allows_new_test_files(self):
        self.assertEqual(run_guard(self.p("tests/Feature/NewTest.php"), self.repo), "allow")
        self.assertEqual(run_guard(self.p("brand/new/dir/x.spec.ts"), self.repo), "allow")

    def test_allows_tests_first_written_on_this_branch(self):
        self.write("tests/Unit/BranchTest.php")
        self.g("add", "-A")
        self.g("commit", "-qm", "branch test")
        self.assertEqual(run_guard(self.p("tests/Unit/BranchTest.php"), self.repo), "allow")

    def test_allows_non_test_code(self):
        self.assertEqual(run_guard(self.p("src/app.ts"), self.repo), "allow")
        self.assertEqual(run_guard(self.p("src/contest.ts"), self.repo), "allow")

    def test_knows_swift_test_names(self):
        for rel in ("RepLogTests/ParserTests.swift", "RepLogUITests/RepLogUITestsLaunchTests.swift", "Core/ParserTest.swift", "RepLog/Contests.swift"):
            self.write(rel)
        self.g("add", "-A")
        self.g("commit", "-qm", "swift")
        self.g("branch", "-f", "main")
        self.assertEqual(run_guard(self.p("RepLogTests/ParserTests.swift"), self.repo), "ask")
        self.assertEqual(run_guard(self.p("RepLogUITests/RepLogUITestsLaunchTests.swift"), self.repo), "ask")
        self.assertEqual(run_guard(self.p("Core/ParserTest.swift"), self.repo), "ask")
        self.assertEqual(run_guard(self.p("RepLog/Contests.swift"), self.repo), "allow")

    def test_relative_path_uses_cwd(self):
        self.assertEqual(run_guard("tests/Feature/LoginTest.php", self.repo), "ask")

    def test_allows_outside_git_and_without_main(self):
        with tempfile.TemporaryDirectory() as d:
            self.assertEqual(run_guard(os.path.join(d, "tests", "x_test.py"), d), "allow")
        self.g("branch", "-m", "main", "trunk")
        self.assertEqual(run_guard(self.p("tests/Feature/LoginTest.php"), self.repo), "allow")

    def test_bad_input_is_ignored(self):
        out = subprocess.run([sys.executable, "-I", GUARD], input="not json", capture_output=True, text=True)
        self.assertEqual((out.returncode, out.stdout), (0, ""))


if __name__ == "__main__":
    unittest.main(verbosity=1)
