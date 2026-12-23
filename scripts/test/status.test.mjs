// /status/: which CI runs count, how often GitHub is asked, and the HTML (scripts/lib/status-render.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ago, deployCheck, isActive, latestChecks, nextDelay, overall, renderRepo, requestUrls, runsUrl } from "../lib/status-render.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const NOW = Date.parse("2026-01-01T12:00:00Z");
const run = (o) => ({
    workflow_id: 1, name: "Build", path: ".github/workflows/build.yaml", event: "push", status: "completed", conclusion: "success",
    head_branch: "main", head_sha: "abcdef0123", html_url: "https://github.com/o/r/actions/runs/1",
    created_at: "2026-01-01T10:00:00Z", run_started_at: "2026-01-01T10:00:00Z", updated_at: "2026-01-01T11:00:00Z", ...o,
});

test("status: the newest run of each workflow counts, whatever the order", () => {
    const checks = latestChecks([
        run({ conclusion: "failure", created_at: "2026-01-01T09:00:00Z" }),
        run({}),
        run({ workflow_id: 2, name: "Alpha", status: "in_progress", conclusion: null }),
    ]);
    assert.deepEqual(checks.map((c) => [c.name, c.state]), [["Alpha", "running"], ["Build", "passed"]]);
    assert.equal(checks[0].finishedAt, null);
    assert.ok(isActive(checks));
});

test("status: skipped runs, pull requests, Dependabot and ignored workflows do not count", () => {
    const late = { created_at: "2026-01-01T11:30:00Z" };
    const checks = latestChecks(
        [
            run({}),
            run({ ...late, conclusion: "skipped" }),
            run({ ...late, event: "pull_request", conclusion: "failure" }),
            run({ workflow_id: 3, path: "dynamic/dependabot/dependabot-updates" }),
            run({ workflow_id: 4, path: ".github/workflows/retry.yaml", conclusion: "failure" }),
            run({ workflow_id: 5, name: "Push on main", path: "dynamic/github-code-scanning/codeql" }),
        ],
        { ignore: [".github/workflows/retry.yaml"] },
    );
    assert.deepEqual(checks.map((c) => [c.name, c.state]), [["Build", "passed"], ["CodeQL", "passed"]]);
});

test("status: every outcome that is not a pass is told apart", () => {
    const state = (o) => latestChecks([run(o)])[0].state;
    for (const conclusion of ["failure", "timed_out", "startup_failure", "action_required"]) assert.equal(state({ conclusion }), "failed");
    assert.equal(state({ conclusion: "cancelled" }), "cancelled");
    assert.equal(state({ status: "queued", conclusion: null }), "queued");
});

test("status: the summary never says all passed when something failed, runs or is missing", () => {
    const repo = (...states) => ({ checks: states.map((state) => ({ state })), error: null });
    assert.equal(overall([repo("passed"), repo()]).text, "All checks passed");
    assert.equal(overall([repo("passed", "failed"), repo("running")]).text, "1 check failed, 1 running");
    assert.equal(overall([repo("running", "queued")]).text, "2 checks running");
    assert.equal(overall([repo("passed"), { checks: null, error: "x" }]).state, "cancelled");
    assert.equal(overall([repo("passed"), { checks: null, error: null }]).state, "queued");
});

test("status: asks sooner while something runs, and stays inside GitHub's hourly limit", () => {
    const base = { active: false, remaining: 60, resetAt: NOW + 3600_000, now: NOW, requests: 4 };
    assert.equal(nextDelay(base), 300_000);
    assert.equal(nextDelay({ ...base, remaining: null, resetAt: null, active: true }), 60_000);
    assert.equal(nextDelay({ ...base, remaining: 57, active: true }), 60_000);
    assert.equal(nextDelay({ ...base, remaining: 20, active: true }), 720_000);
    assert.equal(nextDelay({ ...base, remaining: 0 }), 3601_000);
    assert.equal(nextDelay({ ...base, remaining: 0, resetAt: NOW - 1 }), 300_000);
    // Everything running for the whole hour: a page never asks more than 60 times.
    let now = NOW, remaining = 60, asked = 0;
    while (now < base.resetAt) {
        asked += 4; remaining -= 4;
        assert.ok(remaining >= 0);
        now += nextDelay({ ...base, active: true, remaining, now });
    }
    assert.ok(asked <= 60, String(asked));
});

test("status: the site's deployment is a check run of the newest commit, and no report yet is not a pass", () => {
    const config = { repo: "o/r", branch: "main", deploy: "Some Host" };
    assert.deepEqual(requestUrls(config), [runsUrl(config), "https://api.github.com/repos/o/r/commits/main/check-runs?check_name=Some%20Host"]);
    assert.equal(requestUrls({ repo: "o/r" }).length, 1);
    const report = (o) => ({ status: "completed", conclusion: "success", head_sha: "abcdef0123", html_url: "https://github.com/o/r/runs/1", started_at: "2026-01-01T10:00:00Z", completed_at: "2026-01-01T10:00:00Z", ...o });
    const done = deployCheck([report({ conclusion: "failure", started_at: "2026-01-01T09:00:00Z" }), report({})], config);
    assert.deepEqual([done.name, done.state, done.commit], ["Some Host", "passed", "abcdef0"]);
    assert.equal(deployCheck([report({ status: "in_progress", conclusion: null })], config).state, "running");
    const none = deployCheck([], config);
    assert.ok(isActive([none]));
    assert.match(renderRepo({ title: "T", repo: "o/r", checks: [none], error: null }, NOW), /no report for the latest commit yet/);
});

test("status: text and addresses from GitHub cannot add markup", () => {
    const checks = latestChecks([run({ name: "<img src=x onerror=alert(1)>", head_branch: '"><script>', html_url: "javascript:alert(1)", updated_at: '"><b>' })]);
    const html = renderRepo({ title: "T", repo: "o/r", checks, error: null }, NOW);
    assert.doesNotMatch(html, /<(?:img|script|b)\b|javascript:/);
    assert.ok(html.includes('href="https://github.com/o/r/actions"'));
});

test("status: a failed refresh keeps the last checks and says so", () => {
    const html = renderRepo({ title: "T", repo: "o/r", checks: latestChecks([run({})]), error: "Out of date." }, NOW);
    assert.match(html, /Passed/);
    assert.match(html, /1 hour ago/);
    assert.match(html, /Out of date\./);
    assert.equal(ago("2026-01-01T11:59:30Z", NOW), "just now");
});

test("status: the page names every repository for readers without JavaScript", () => {
    const { statusRepos } = JSON.parse(fs.readFileSync(path.join(root, "src/siteConfig.json"), "utf8"));
    const shell = fs.readFileSync(path.join(root, "status/index.html"), "utf8");
    assert.equal(statusRepos.length, 3);
    for (const r of statusRepos) {
        assert.ok(shell.includes(`href="https://github.com/${r.repo}/actions"`), r.repo);
        assert.ok(runsUrl(r).startsWith(`https://api.github.com/repos/${r.repo}/actions/runs?`));
    }
});
