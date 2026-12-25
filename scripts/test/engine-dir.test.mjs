import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { cloneEngine } from "../lib/engine-dir.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

test("clones a branch into a new folder, and leaves nothing behind when it cannot", () => {
    const origin = fs.mkdtempSync(path.join(os.tmpdir(), "site-origin-"));
    const git = (...args) => assert.equal(spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args], { cwd: origin }).status, 0);
    const made = [];
    try {
        git("init", "-q", "-b", "trunk");
        fs.writeFileSync(path.join(origin, "VERSION.txt"), "1");
        git("add", ".");
        git("commit", "-q", "-m", "x");
        const dir = cloneEngine(origin, "trunk");
        made.push(dir);
        assert.equal(fs.readFileSync(path.join(dir, "VERSION.txt"), "utf8"), "1");
        assert.equal(cloneEngine(origin, "missing"), null);
    } finally {
        for (const d of [origin, ...made]) fs.rmSync(d, { recursive: true, force: true });
    }
});

test("--remote does not go with an engine of one's own", () => {
    const r = spawnSync(process.execPath, [path.join(root, "scripts/check-engine.mjs"), "--remote", "--engine", "x"], { encoding: "utf8" });
    assert.equal(r.status, 2);
    assert.match(r.stderr, /leave out --engine and --cuffc/);
});
