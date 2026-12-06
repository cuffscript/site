#!/usr/bin/env node
// Regenerates src/generated/ from a CuffScript engine checkout: engine-meta.json, engine-docs.json and
// reference/ (the engine's docs/reference pages and changelog, see scripts/lib/engine-reference.mjs).
//
//   node scripts/sync-engine.mjs [engine-dir] [--cuffc path] [--build] [--check] [--clone[=ref]]
//
//   engine-dir   a checkout of the engine repo (default: $CUFFSCRIPT_ENGINE, ../cuffscript, ../cuffscript-main)
//   --clone[=ref] shallow-clone the engine from GitHub instead (needs git + network)
//   --cuffc      a built cuffc to verify against (default: <engine-dir>/cuffc if it exists)
//   --build      run `make` in the engine dir first, to get a cuffc to verify against
//   --check      don't write; exit 1 if the committed file is out of date (for CI)

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { extractEngineMeta, verifyAgainstBinary, describeDiff } from "./lib/engine-meta.mjs";
import { extractEngineDocs, describeDocsDiff } from "./lib/engine-docs.mjs";
import { extractEngineReference, describeReferenceDiff, readGeneratedReference, writeGeneratedReference } from "./lib/engine-reference.mjs";
import { engineCandidates } from "./lib/engine-dir.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outFile = path.join(root, "src/generated/engine-meta.json");
const docsFile = path.join(root, "src/generated/engine-docs.json");
const referenceDir = path.join(root, "src/generated/reference");
const siteConfig = JSON.parse(fs.readFileSync(path.join(root, "src/siteConfig.json"), "utf8"));

const args = process.argv.slice(2);
const flag = (name) => args.some((a) => a === name || a.startsWith(`${name}=`));
const value = (name) => {
    const i = args.findIndex((a) => a === name || a.startsWith(`${name}=`));
    if (i === -1) return undefined;
    const a = args[i];
    return a.includes("=") ? a.slice(a.indexOf("=") + 1) : args[i + 1];
};
const positional = args.filter((a, i) => !a.startsWith("--") && !(args[i - 1] === "--cuffc"))[0];

function fail(msg) {
    console.error(`sync-engine: ${msg}`);
    process.exit(1);
}

function resolveEngineDir() {
    if (flag("--clone")) {
        const ref = value("--clone");
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cuffscript-engine-"));
        const cloneArgs = ["clone", "--depth", "1", ...(ref ? ["--branch", ref] : []), `https://github.com/${siteConfig.repo}.git`, tmp];
        console.log(`cloning ${siteConfig.repo}${ref ? `@${ref}` : ""} ...`);
        const r = spawnSync("git", cloneArgs, { stdio: "inherit" });
        if (r.status !== 0) fail("git clone failed");
        return tmp;
    }
    const candidates = engineCandidates(root, positional);
    const found = candidates.find((c) => fs.existsSync(path.join(c, "engine")));
    if (!found) {
        fail(
            "no engine checkout found. Pass one explicitly:\n" +
                "    node scripts/sync-engine.mjs ../cuffscript\n" +
                "  or clone it automatically:\n" +
                "    node scripts/sync-engine.mjs --clone",
        );
    }
    return found;
}

const engineDir = path.resolve(resolveEngineDir());

if (flag("--build")) {
    console.log("building cuffc (make) ...");
    const r = spawnSync("make", [], { cwd: engineDir, stdio: "inherit" });
    if (r.status !== 0) fail("make failed — pass --cuffc <path> instead, or omit --build to skip verification");
}

let cuffc = value("--cuffc");
if (!cuffc) for (const n of ["cuffc", "cuffc.exe"]) if (fs.existsSync(path.join(engineDir, n))) cuffc = path.join(engineDir, n);

let meta;
try {
    meta = extractEngineMeta(engineDir);
} catch (err) {
    fail(err.message);
}

if (cuffc) {
    const problems = verifyAgainstBinary(meta, path.resolve(cuffc));
    if (problems.length) {
        console.error("The extracted metadata disagrees with the real cuffc binary:");
        for (const p of problems) console.error(`  - ${p}`);
        fail("refusing to write unverified metadata (fix scripts/lib/engine-meta.mjs or the engine)");
    }
    const fnCount = Object.values(meta.dlc).reduce((n, d) => n + d.functions.length, 0);
    console.log(`verified against ${path.basename(cuffc)}: ${Object.keys(meta.dlc).length} libraries, ${fnCount} functions all exist`);
} else {
    console.warn("warning: no cuffc binary found — function names are NOT verified against the real engine.\n         Build it (make) and pass --cuffc, or use --build.");
}

// What the engine's documentation says about errors and limits (the site's error page and limits table).
let docs = null;
if (cuffc) {
    try {
        docs = extractEngineDocs(engineDir, meta.errorCodes, path.resolve(cuffc));
    } catch (err) {
        fail(err.message);
    }
    console.log(`read errors.md and limits.md: ${docs.errors.length} errors (${docs.errors.filter((e) => e.report).length} with a report from cuffc), ${docs.limits.length} limits`);
} else {
    console.warn("warning: no cuffc binary found — the error page needs the real report of each example, so engine-docs.json is NOT updated.");
}
// The engine's reference pages and changelog: /reference/ and /changelog/ on the site.
let reference = null;
if (cuffc) {
    try {
        reference = extractEngineReference(engineDir, meta, siteConfig, path.resolve(cuffc));
    } catch (err) {
        fail(err.message);
    }
    const c = reference.index.counts;
    console.log(`read docs/reference and the changelog: ${c.pages} pages, ${c.examples} examples run (${c.outputs} outputs compared), ${reference.index.changelog.length} releases`);
    if (reference.warnings.length) {
        console.warn(`warning: ${reference.warnings.length} thing(s) in the engine's docs could not be linked exactly (the pages are still written):`);
        for (const w of reference.warnings) console.warn(`  - ${w}`);
    }
} else {
    console.warn("warning: no cuffc binary found — the reference examples must run before they are shown, so src/generated/reference/ is NOT updated.");
}
const prevReference = readGeneratedReference(referenceDir);
const referenceDiff = reference ? describeReferenceDiff(prevReference, reference) : [];

const nextDocs = docs ? `${JSON.stringify(docs, null, 2)}\n` : null;
const prevDocs = fs.existsSync(docsFile) ? fs.readFileSync(docsFile, "utf8") : null;
const docsDiff = nextDocs ? describeDocsDiff(prevDocs ? JSON.parse(prevDocs) : null, docs) : [];

const next = `${JSON.stringify(meta, null, 2)}\n`;
const prev = fs.existsSync(outFile) ? fs.readFileSync(outFile, "utf8") : null;
const diff = prev ? describeDiff(JSON.parse(prev), meta) : ["(no previous file)"];

if (flag("--check")) {
    if (prev === next && (nextDocs === null || prevDocs === nextDocs) && referenceDiff.length === 0) {
        console.log(`src/generated/ is up to date with engine ${meta.engineVersion}`);
        process.exit(0);
    }
    console.error("src/generated/ is OUT OF DATE relative to the engine:");
    for (const l of [...diff, ...docsDiff, ...referenceDiff]) console.error(`  ${l}`);
    console.error("Run: node scripts/sync-engine.mjs <engine-dir>   then review content/ for anything affected.");
    process.exit(1);
}

fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, next);
if (nextDocs !== null) {
    fs.writeFileSync(docsFile, nextDocs);
    if (prevDocs !== nextDocs) {
        console.log(`wrote ${path.relative(root, docsFile)}`);
        for (const l of docsDiff.slice(0, 30)) console.log(`  ${l}`);
        if (docsDiff.length > 30) console.log(`  ... and ${docsDiff.length - 30} more`);
    }
}
if (reference && referenceDiff.length) {
    writeGeneratedReference(referenceDir, reference);
    console.log(`wrote ${path.relative(root, referenceDir)}/`);
    for (const l of referenceDiff.slice(0, 30)) console.log(`  ${l}`);
    if (referenceDiff.length > 30) console.log(`  ... and ${referenceDiff.length - 30} more`);
}
console.log(prev === next ? `engine-meta.json unchanged (engine ${meta.engineVersion})` : `wrote ${path.relative(root, outFile)} (engine ${meta.engineVersion})`);
if (prev !== next) for (const l of diff) console.log(`  ${l}`);
