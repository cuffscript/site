#!/usr/bin/env node
// Verifies that the site's content still works with a given CuffScript engine.
//
//   node scripts/check-engine.mjs [--cuffc path] [--engine dir] [--remote[=ref]] [--verbose] [--root site-dir]
//
// --remote checks against the engine on GitHub (its main branch, or the given branch or tag) instead of a
// checkout on this computer: it is cloned into a temporary folder, built with `make`, and deleted afterwards.
//
// Checks (any failure => exit code 1):
//   1. every ```cuff code block in content/**/*.md runs the way its fence says it should
//   2. every IDE example in src/examples runs cleanly
//   3. every library function mentioned in the content (math_*, str_*, ...) exists
//   4. src/engine/webPolicy.json only blocks libraries that exist
//   5. (with --engine) src/generated/ is still up to date: engine-meta.json, engine-docs.json and the
//      reference pages (whose examples are run again with this cuffc)
//
// How a code block is judged is set in its fence info string:
//   ```cuff                  must run with exit code 0 and print nothing to stderr
//   ```cuff error=DivisionByZero   must fail with that error (an error name, or a tag like E4-006)
//   ```cuff fragment         incomplete snippet (needs surrounding code) - not executed
//   ```cuff skip             not executed (e.g. it would touch the network)
//
// A ```output block placed right after a ```cuff block states what it must print;
// the checker compares it with the real stdout. This catches the quiet failures an
// exit code cannot: a snippet that "works" but prints nothing (or the wrong thing).

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnCuffc } from "./lib/cuffc.mjs";
import { extractCodeBlocks, parseFrontmatter } from "./lib/markdown.mjs";
import { extractEngineMeta, describeDiff } from "./lib/engine-meta.mjs";
import { extractEngineDocs, describeDocsDiff } from "./lib/engine-docs.mjs";
import { extractEngineReference, describeReferenceDiff, readGeneratedReference } from "./lib/engine-reference.mjs";
import { findErrorTag, errorTagNumber } from "./lib/errorTag.mjs";
import { buildEngine, cloneEngine, engineCandidates as findEngineCandidates } from "./lib/engine-dir.mjs";
import { releaseUrls } from "./lib/content.mjs";

const args = process.argv.slice(2);
// --root lets tests point the checker at a deliberately broken copy of the site.
const rootArg = args.includes("--root") ? args[args.indexOf("--root") + 1] : undefined;
const root = path.resolve(rootArg ?? path.join(path.dirname(fileURLToPath(import.meta.url)), ".."));
const verbose = args.includes("--verbose");
const opt = (name) => {
    const i = args.indexOf(name);
    return i === -1 ? undefined : args[i + 1];
};

const remoteArg = args.find((a) => a === "--remote" || a.startsWith("--remote="));

/** The engine on GitHub, cloned and built in a temporary folder that is deleted when this script ends. */
function buildRemoteEngine() {
    const stop = (msg) => {
        console.error(`check-engine: ${msg}`);
        process.exit(2);
    };
    if (opt("--engine") || opt("--cuffc")) stop("--remote brings its own engine: leave out --engine and --cuffc");
    const { repo, branch } = JSON.parse(fs.readFileSync(path.join(root, "src/siteConfig.json"), "utf8"));
    const ref = remoteArg.slice("--remote=".length) || branch;
    console.log(`cloning ${repo}@${ref} ...`);
    const dir = cloneEngine(`https://github.com/${repo}.git`, ref) ?? stop("git clone failed (no network, or no such branch or tag?)");
    process.on("exit", () => {
        try {
            fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
        } catch (err) {
            console.error(`check-engine: could not delete ${dir}: ${err.message}`);
        }
    });
    process.on("SIGINT", () => process.exit(130));
    console.log("building cuffc (make), which takes a while ...");
    if (!buildEngine(dir)) stop("make failed. --remote needs `make` and a C++17 compiler");
    return dir;
}
const remoteEngine = remoteArg ? buildRemoteEngine() : undefined;

// Where the engine lives: --remote, --engine, $CUFFSCRIPT_ENGINE, or a sibling folder (same rule as sync-engine.mjs).
const engineCandidates = remoteEngine ? [remoteEngine] : findEngineCandidates(root, opt("--engine"));

function findCuffc() {
    const candidates = [...(remoteEngine ? [] : [opt("--cuffc"), process.env.CUFFC]), ...engineCandidates.flatMap((d) => [path.join(d, "cuffc"), path.join(d, "cuffc.exe")])].filter(Boolean);
    return candidates.map((c) => path.resolve(c)).find((c) => fs.existsSync(c));
}

const cuffc = findCuffc();
if (!cuffc) {
    console.error(
        "check-engine: no cuffc binary found. Build the engine (make) and point at it:\n" +
            "    node scripts/check-engine.mjs --cuffc ../cuffscript/cuffc\n" +
            "  (or set CUFFC=/path/to/cuffc)\n" +
            "Without an engine on this computer, check against the one on GitHub:\n" +
            "    node scripts/check-engine.mjs --remote",
    );
    process.exit(2);
}

// What to run when src/generated/ is behind this engine. The clone of --remote is gone by then.
const syncCommand = (dir) => `node scripts/sync-engine.mjs ${remoteArg ? `${remoteArg.replace("--remote", "--clone")} --build` : dir}`;

const failures = [];
const counts = { run: 0, skipped: 0, outputs: 0, examples: 0, names: 0 };
const fail = (where, msg) => failures.push(`${where}\n      ${msg.replace(/\n/g, "\n      ")}`);

const meta = JSON.parse(fs.readFileSync(path.join(root, "src/generated/engine-meta.json"), "utf8"));
// The report header plus the message that the engine writes beside the ^ marks.
const firstLine = (s) => {
    const lines = s.trim().split("\n");
    const message = lines.map((l) => /^\s*\|\s*\^+ (.*)$/.exec(l)?.[1]).find(Boolean);
    return ((lines[0] ?? "") + (message ? `: ${message}` : "")).slice(0, 200);
};

// cuffc.exe ends its lines with CRLF on Windows; every check below reads "\n" lines.
const lf = (s) => (s ?? "").replace(/\r\n?/g, "\n");

function runScript(file, cwd) {
    const r = spawnCuffc(cuffc, ["--timeout", "8000", file], { cwd, encoding: "utf8", input: "", timeout: 20000 });
    return { code: r.status, stdout: lf(r.stdout), stderr: lf(r.stderr), timedOut: r.error?.code === "ETIMEDOUT" };
}

/** `error=` in a fence is an error name (DivisionByZero, survives renumbering) or a tag (E4-006). */
function expectedTag(value) {
    const byName = meta.errorCodes.find((e) => e.name === value)?.code;
    return byName ?? (Number.isNaN(errorTagNumber(value)) ? undefined : value);
}

function listMarkdown(dir, out = []) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) listMarkdown(full, out);
        else if (e.name.endsWith(".md") && e.name !== "README.md") out.push(full);
    }
    return out.sort();
}

const mdFiles = listMarkdown(path.join(root, "content"));

const normalize = (t) => t.replace(/\r\n?/g, "\n").trimEnd();

for (const file of mdFiles) {
    const rel = path.relative(root, file);
    const blocks = extractCodeBlocks(fs.readFileSync(file, "utf8"), rel);
    blocks.forEach((block, idx) => {
        if (block.lang !== "cuff") return;
        const where = `${rel}:${block.line}`;
        if (block.flags.has("skip") || block.flags.has("fragment")) {
            counts.skipped++;
            return;
        }
        // The ```output block documenting this snippet's result, if it directly follows
        // (at most one blank line between the two fences).
        const next = blocks[idx + 1];
        const documented = next && next.lang === "output" && next.fenceLine - block.endLine <= 2 ? next : undefined;

        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cuff-check-"));
        try {
            const script = path.join(tmp, "snippet.cuff");
            fs.writeFileSync(script, `${block.code}\n`);
            const r = runScript(script, tmp);
            counts.run++;
            const named = block.attrs.error;
            const expected = named ? expectedTag(named) : undefined;
            if (r.timedOut) fail(where, "timed out");
            else if (named && !expected) fail(where, `error=${named} is neither an engine error name nor a tag (use e.g. error=DivisionByZero)`);
            else if (expected) {
                if (r.code === 0) fail(where, `expected ${expected} but the snippet ran successfully (fence says error=${named})`);
                else if (findErrorTag(r.stderr) !== expected) fail(where, `expected ${expected}, got ${findErrorTag(r.stderr) ?? "no error code"}: ${firstLine(r.stderr)}`);
            } else if (r.code !== 0) {
                fail(where, `exited ${r.code}: ${firstLine(r.stderr)}\n(if this snippet is intentionally partial or erroring, mark its fence: \`\`\`cuff fragment  |  \`\`\`cuff error=ErrorName)`);
            } else if (documented) {
                counts.outputs++;
                if (normalize(r.stdout) !== normalize(documented.code)) {
                    fail(where, `printed something different from the \`\`\`output block at line ${documented.fenceLine}:\n  documented: ${JSON.stringify(normalize(documented.code))}\n  actual:     ${JSON.stringify(normalize(r.stdout))}`);
                }
            }
            if (verbose) console.log(`  ${r.code === 0 ? "ok " : "ERR"} ${where}${documented ? "  (+output)" : ""}`);
        } finally {
            fs.rmSync(tmp, { recursive: true, force: true });
        }
    });
}

const exDir = path.join(root, "src/examples");
for (const name of fs.readdirSync(exDir).filter((n) => /^\d+_/.test(n)).sort()) {
    const full = path.join(exDir, name);
    const isDir = fs.statSync(full).isDirectory();
    const entry = isDir ? path.join(full, "main.cuff") : full;
    if (!fs.existsSync(entry)) {
        fail(`src/examples/${name}`, "multi-file example has no main.cuff");
        continue;
    }
    const r = runScript(entry, path.dirname(entry));
    counts.examples++;
    if (r.timedOut) fail(`src/examples/${name}`, "timed out");
    else if (r.code !== 0) fail(`src/examples/${name}`, `exited ${r.code}: ${firstLine(r.stderr)}`);
    if (verbose) console.log(`  ${r.code === 0 ? "ok " : "ERR"} src/examples/${name}`);
}

const known = new Set([...Object.values(meta.dlc).flatMap((d) => d.functions), ...meta.coreBuiltins]);
// A prefix counts as "a library prefix" when at least two functions share it (math_, str_, list_ ...).
const prefixCount = {};
for (const fn of known) {
    const p = fn.includes("_") ? fn.slice(0, fn.indexOf("_")) : null;
    if (p) prefixCount[p] = (prefixCount[p] ?? 0) + 1;
}
const prefixes = Object.keys(prefixCount).filter((p) => prefixCount[p] >= 2);
const nameRe = new RegExp(`(?<![\\w])(?:${prefixes.join("|")})_[a-z0-9_]+(?![\\w])`, "g");
// A library function is also a method of its value, without the library prefix (`text.upper()`, `255.to_base(16)`).
for (const [lib, d] of Object.entries(meta.dlc)) {
    for (const fn of d.functions) if (fn.startsWith(`${lib}_`)) known.add(fn.slice(lib.length + 1));
}

for (const file of mdFiles) {
    const rel = path.relative(root, file);
    const { body, bodyLine } = parseFrontmatter(fs.readFileSync(file, "utf8"), rel);
    body.split("\n").forEach((line, i) => {
        for (const m of line.matchAll(nameRe)) {
            counts.names++;
            if (!known.has(m[0])) fail(`${rel}:${bodyLine + i}`, `"${m[0]}" looks like a library function but the engine has no such function (renamed or removed?)`);
        }
    });
}

const policy = JSON.parse(fs.readFileSync(path.join(root, "src/engine/webPolicy.json"), "utf8"));
for (const name of Object.keys(policy.blockedDlcs ?? {})) {
    if (!(name in meta.dlc)) fail("src/engine/webPolicy.json", `blocks DLC "${name}", which the engine does not have (typo, or the library was removed)`);
}

const engineDir = opt("--engine") ?? [...engineCandidates, path.dirname(cuffc)].find((d) => fs.existsSync(path.join(d, "engine")));
let metaStatus = "not checked (no engine source found; pass --engine <dir>)";
if (engineDir && fs.existsSync(path.join(engineDir, "engine"))) {
    try {
        const fresh = extractEngineMeta(engineDir);
        const diff = describeDiff(meta, fresh);
        if (diff.length) {
            fail("src/generated/engine-meta.json", `out of date relative to the engine at ${engineDir}:\n${diff.map((d) => `  ${d}`).join("\n")}\nrun: ${syncCommand(engineDir)}`);
            metaStatus = "OUT OF DATE";
        } else metaStatus = `up to date (engine ${fresh.engineVersion})`;

        // The error page and the limits table come from the engine's documentation.
        const docsFile = path.join(root, "src/generated/engine-docs.json");
        if (!fs.existsSync(docsFile)) {
            fail("src/generated/engine-docs.json", `missing; run: ${syncCommand(engineDir)}`);
        } else {
            const freshDocs = extractEngineDocs(engineDir, fresh.errorCodes, cuffc);
            const docsDiff = describeDocsDiff(JSON.parse(fs.readFileSync(docsFile, "utf8")), freshDocs);
            if (docsDiff.length) {
                fail("src/generated/engine-docs.json", `out of date relative to the engine's docs at ${engineDir}:\n${docsDiff.slice(0, 20).map((d) => `  ${d}`).join("\n")}\nrun: ${syncCommand(engineDir)}`);
                metaStatus += ", engine-docs.json OUT OF DATE";
            }
        }

        // The reference pages come from the engine's docs/reference.
        const siteConfig = JSON.parse(fs.readFileSync(path.join(root, "src/siteConfig.json"), "utf8"));
        const freshReference = extractEngineReference(engineDir, fresh, siteConfig, cuffc);
        const referenceDiff = describeReferenceDiff(readGeneratedReference(path.join(root, "src/generated/reference")), freshReference);
        if (referenceDiff.length) {
            fail("src/generated/reference/", `out of date relative to the engine's docs at ${engineDir}:\n${referenceDiff.slice(0, 20).map((d) => `  ${d}`).join("\n")}\nrun: ${syncCommand(engineDir)}`);
            metaStatus += ", reference/ OUT OF DATE";
        } else {
            metaStatus += `, reference up to date (${freshReference.index.counts.examples} examples run)`;
        }
    } catch (err) {
        fail("engine metadata", `could not read the engine source: ${err.message}`);
    }
}

console.log(`cuffc: ${cuffc}`);
console.log(`code blocks run: ${counts.run} (${counts.outputs} with output compared)   skipped (fragment/skip): ${counts.skipped}   examples run: ${counts.examples}   library names checked: ${counts.names}`);
// The /brand/ page shows the logo files from the engine's assets/ folder by name: they must still be there.
if (engineDir && fs.existsSync(path.join(engineDir, "engine"))) {
    const { brandFiles } = await import("./lib/brand.mjs");
    const missing = brandFiles().filter((f) => !fs.existsSync(path.join(engineDir, "assets", f)));
    if (missing.length) fail("scripts/lib/brand.mjs", `names logo files that the engine's assets/ no longer has: ${missing.join(", ")}`);
}

console.log(`engine metadata: ${metaStatus}`);

// The IDE runs the npm package, not the engine source: say so when the two differ.
let wasmVersion;
try {
    wasmVersion = JSON.parse(fs.readFileSync(path.join(root, "node_modules/cuffscript-wasm/package.json"), "utf8")).version;
} catch {
    /* not installed: nothing to compare */
}
if (wasmVersion && wasmVersion !== meta.engineVersion) {
    console.log(`note: the IDE runs the npm package cuffscript-wasm ${wasmVersion}, but the engine source is ${meta.engineVersion}.\n      Publish the engine to npm, then run: npm update cuffscript-wasm`);
}
// The download page links to the release of this engine version: say so when that release has no installer yet.
// A note, not a failure: the site is often synced before the engine's release is published, and CI may be offline.
{
    const siteConfig = JSON.parse(fs.readFileSync(path.join(root, "src/siteConfig.json"), "utf8"));
    const { installerUrl } = releaseUrls(siteConfig, meta.engineVersion);
    try {
        const res = await fetch(installerUrl, { method: "HEAD", redirect: "follow", signal: AbortSignal.timeout(10000) });
        if (!res.ok) {
            console.log(`note: the download page links to ${installerUrl},\n      which answers ${res.status}. Publish the v${meta.engineVersion} release with its installer.`);
        }
    } catch {
        console.log(`note: could not check the installer link (${installerUrl}); no network?`);
    }
}
if (failures.length) {
    console.error(`\n${failures.length} problem(s):\n`);
    for (const f of failures) console.error(`  ✘ ${f}\n`);
    process.exit(1);
}
console.log("\nAll good: the content works with this engine.");
