import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

/** Where the engine checkout may live, best guess first: an explicit path, $CUFFSCRIPT_ENGINE, then a sibling folder. */
export function engineCandidates(root, explicit) {
    return [explicit, process.env.CUFFSCRIPT_ENGINE, path.join(root, "../cuffscript"), path.join(root, "../cuffscript-main")].filter(Boolean);
}

/** Clones the engine (its newest commit only) into a new temporary folder and returns that, or null when git fails. */
export function cloneEngine(url, ref) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cuffscript-engine-"));
    const r = spawnSync("git", ["clone", "--depth", "1", ...(ref ? [`--branch=${ref}`] : []), "--", url, dir], { stdio: "inherit" });
    if (r.status === 0) return dir;
    fs.rmSync(dir, { recursive: true, force: true });
    return null;
}

/** Builds cuffc in an engine checkout, with the engine's own makefile for this system. Returns whether it worked. */
export function buildEngine(dir) {
    const windows = process.platform === "win32" && fs.existsSync(path.join(dir, "Makefile.win"));
    return spawnSync("make", windows ? ["-f", "Makefile.win"] : [], { cwd: dir, stdio: "inherit" }).status === 0;
}
