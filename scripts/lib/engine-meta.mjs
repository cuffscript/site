// Extracts everything the site needs to know about the CuffScript engine from the
// engine's own source, so that nothing has to be copied by hand when it changes:
// keywords, built-in library functions, error codes.
//
// Source scraping alone can silently miss things (e.g. MathDLC.h registers
// `math_sin` through a helper lambda, not `reg["math_sin"] = ...`), so when a
// built `cuffc` is available every function is also checked against the real binary.

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawnCuffc } from "./cuffc.mjs";
import { formatErrorTag, findErrorTag } from "./errorTag.mjs";

function readText(file) {
    return fs.readFileSync(file, "utf8").replace(/\r\n?/g, "\n");
}

function walk(dir, ext, out = []) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full, ext, out);
        else if (entry.name.endsWith(ext)) out.push(full);
    }
    return out;
}

/** Index just past the closing quote of the string/char literal that starts at `i`. */
function skipLiteral(src, i) {
    const quote = src[i];
    let j = i + 1;
    while (j < src.length && src[j] !== quote) j += src[j] === "\\" ? 2 : 1;
    return j + 1;
}

/** Source with C++ line and block comments removed (string and char literals are left intact). */
function stripComments(src) {
    let out = "";
    let i = 0;
    while (i < src.length) {
        const ch = src[i];
        if (ch === '"' || ch === "'") {
            const end = skipLiteral(src, i);
            out += src.slice(i, end);
            i = end;
        } else if (ch === "/" && src[i + 1] === "/") {
            const nl = src.indexOf("\n", i);
            i = nl === -1 ? src.length : nl;
        } else if (ch === "/" && src[i + 1] === "*") {
            const close = src.indexOf("*/", i + 2);
            i = close === -1 ? src.length : close + 2;
        } else {
            out += ch;
            i++;
        }
    }
    return out;
}

/** Text between the first "{" at/after `from` and its matching "}" (string/char/comment aware). */
function braceBody(src, from) {
    const open = src.indexOf("{", from);
    if (open === -1) throw new Error("no opening brace");
    let depth = 0;
    for (let i = open; i < src.length; i++) {
        const ch = src[i];
        if (ch === '"' || ch === "'") {
            i = skipLiteral(src, i) - 1;
        } else if (ch === "/" && src[i + 1] === "/") {
            i = src.indexOf("\n", i);
            if (i === -1) break;
        } else if (ch === "/" && src[i + 1] === "*") {
            i = src.indexOf("*/", i) + 1;
        } else if (ch === "{") depth++;
        else if (ch === "}" && --depth === 0) return src.slice(open, i + 1);
    }
    throw new Error("unbalanced braces");
}

const unique = (a) => [...new Set(a)];

class EngineSource {
    constructor(dir) {
        this.dir = dir;
        this.engine = path.join(dir, "engine");
        if (!fs.existsSync(this.engine)) throw new Error(`not a CuffScript engine checkout (no engine/ directory): ${dir}`);
        this.files = walk(this.engine, ".h").map((f) => ({ file: f, text: readText(f) }));
    }

    find(re, what) {
        for (const f of this.files) {
            const m = re.exec(f.text);
            if (m) return { ...f, match: m };
        }
        throw new Error(`could not find ${what} in ${this.engine} — the engine layout may have changed; update scripts/lib/engine-meta.mjs`);
    }

    /**
     * Bodies of every `void register<Suffix>DLC(...) { ... }` definition (not forward declarations).
     * There can be several: NetworkDLC.h has one per `#ifdef CUFF_DISABLE_NETWORK` branch.
     */
    registerBodies(suffix) {
        const re = new RegExp(`void\\s+register${suffix}DLC\\s*\\([^)]*\\)\\s*\\{`, "g");
        const bodies = this.files.flatMap((f) => [...f.text.matchAll(re)].map((m) => braceBody(f.text, m.index)));
        if (bodies.length === 0) throw new Error(`could not find register${suffix}DLC() in ${this.engine} — the engine layout may have changed; update scripts/lib/engine-meta.mjs`);
        return bodies;
    }
}

/** reg["name"] = ...   plus   helper("name", ...) for lambdas that assign reg[<variable>]   plus a table of {"name", function} pairs. */
function functionNames(rawBody) {
    const body = stripComments(rawBody); // a commented-out registration is not a function
    const names = new Set([...body.matchAll(/reg\["([A-Za-z_]\w*)"\]\s*=/g)].map((m) => m[1]));
    // DLC:hardware and the bit functions of DLC:math register from a table of {"name", function} pairs (a library function is always library_verb)
    for (const m of body.matchAll(/\{\s*"([A-Za-z][A-Za-z0-9]*_\w+)"\s*,\s*&?[A-Za-z_][\w:]*\s*\}/g)) names.add(m[1]);
    // the formulas of DLC:math, since 8.0.0: rows of {"name", {[](const double *a) { ... }, count}, "problem"}
    for (const m of body.matchAll(/\{\s*"([A-Za-z][A-Za-z0-9]*_\w+)"\s*,\s*\{\s*\[/g)) names.add(m[1]);
    for (const lm of body.matchAll(/auto\s+(\w+)\s*=\s*\[[^\]]*\]\s*\(/g)) {
        const helper = lm[1];
        const lambdaBody = braceBody(body, lm.index + lm[0].length);
        if (/reg\[\s*[A-Za-z_]\w*\s*\]\s*=/.test(lambdaBody)) {
            for (const call of body.matchAll(new RegExp(`\\b${helper}\\(\\s*"([A-Za-z_]\\w*)"`, "g"))) names.add(call[1]);
        }
    }
    return [...names];
}

/** [word, token name] of every reserved word: the rows of keywordMap(), or the X(NAME, "word") list that 7.0.1 makes them from. */
function reservedWords(src) {
    const kw = src.find(/keywordMap\s*\(\s*\)\s*\{/, "keywordMap()");
    const body = braceBody(kw.text, kw.match.index);
    const list = /\b(CUFF_\w+)\s*\(\s*CUFF_\w+\s*\)/.exec(body)?.[1];
    if (!list) return [...body.matchAll(/\{\s*"([^"]+)"\s*,\s*TokenType::([A-Z_]+)\s*\}/g)].map((m) => [m[1], m[2]]);
    // The macro goes on for as long as its lines end in a backslash.
    const macro = src.find(new RegExp(`#define\\s+${list}\\(X\\)(?:[^\\n]*\\\\\\n)*[^\\n]*`), `the list ${list}`).match[0];
    return [...macro.matchAll(/\bX\(\s*([A-Z_]+)\s*,\s*"([^"]+)"\s*\)/g)].map((m) => [m[2], m[1]]);
}

export function extractEngineMeta(engineDir) {
    const src = new EngineSource(engineDir);

    const pkgPath = path.join(engineDir, "npm", "package.json");
    const engineVersion = fs.existsSync(pkgPath) ? JSON.parse(readText(pkgPath)).version : "unknown";

    const entries = reservedWords(src);
    if (entries.length < 10) throw new Error("keyword map looks empty — the lexer layout may have changed");
    // 6.11.1 renamed the tokens TRUE and FALSE to KW_TRUE and KW_FALSE; both spellings are read.
    const isToken = (t, names) => names.includes(t.replace(/^KW_/, ""));
    const literals = entries.filter(([, t]) => isToken(t, ["TRUE", "FALSE", "EMPTY"])).map(([w]) => w);
    const keywords = entries.filter(([, t]) => !isToken(t, ["TRUE", "FALSE"])).map(([w]) => w);

    // Type names are not reserved words: they come from the table behind `set <type> name`.
    const typeFn = src.find(/builtinTypeFromName\s*\([^)]*\)\s*\{/, "builtinTypeFromName()");
    const typeBody = braceBody(typeFn.text, typeFn.match.index);
    const types = [...typeBody.matchAll(/\{\s*"(\w+)"\s*,\s*TypeKind::\w+\s*\}/g)].map((m) => m[1]).filter((w) => !literals.includes(w));
    if (types.length === 0) throw new Error("no type names found in builtinTypeFromName() — the parser layout may have changed");

    // ---- DLC libraries: order and names come from the table behind `use DLC:name`.
    // A row looks like {"math", [](NativeTable &reg, ...) { registerMathDLC(reg); }}
    const table = src.find(/dlcTable\s*\(\s*\)\s*\{/, "dlcTable()");
    const tableBody = braceBody(table.text, table.match.index);
    const rows = [...tableBody.matchAll(/\{\s*"(\w+)"\s*,[^;]*?\bregister(\w+)DLC\s*\(/g)].map((m) => ({ name: m[1], suffix: m[2] }));
    if (rows.length === 0) throw new Error("no DLC libraries found in dlcTable()");

    const dlc = {};
    for (const { name, suffix } of rows) dlc[name] = { functions: unique(src.registerBodies(suffix).flatMap(functionNames)) };

    const core = src.find(/void\s+registerBuiltins\s*\([^)]*\)\s*\{/, "registerBuiltins()");
    const coreBody = braceBody(core.text, core.match.index);
    const coreBuiltins = functionNames(coreBody);
    for (const m of coreBody.matchAll(/\bregister(\w+)DLC\s*\(\s*reg\s*\)/g)) {
        const lib = rows.find((r) => r.suffix === m[1])?.name;
        if (lib) coreBuiltins.push(...dlc[lib].functions);
    }

    const ec = src.find(/enum\s+class\s+ErrorCode\s*\{/, "enum class ErrorCode");
    const ecBody = braceBody(ec.text, ec.match.index);
    const errorCodes = [...ecBody.matchAll(/\b([A-Z]\w*)\s*=\s*(\d{4})\b/g)].map((m) => ({ code: formatErrorTag(Number(m[2])), name: m[1] }));
    if (errorCodes.length === 0) throw new Error("no error codes found");

    return {
        $comment: "Generated by scripts/sync-engine.mjs from the engine source. Do not edit by hand.",
        engineVersion,
        keywords,
        types,
        literals,
        coreBuiltins: unique(coreBuiltins),
        dlc,
        errorCodes,
    };
}

function runCuffc(cuffc, script) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cuff-probe-"));
    try {
        const file = path.join(dir, "probe.cuff");
        fs.writeFileSync(file, script);
        const r = spawnCuffc(cuffc, ["--timeout", "5000", file], { cwd: dir, encoding: "utf8" });
        return { code: r.status, stderr: r.stderr ?? "", stdout: r.stdout ?? "" };
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

/**
 * Calls every function with no arguments. Argument-count validation happens before
 * any side effect, so this is safe even for file_* / network_*; an "undefined
 * function" error (E4002) is the only verdict that means "does not exist".
 * Returns a list of human-readable problems (empty = metadata matches the binary).
 *
 * With `previous`, the metadata of the last sync, a function that is no longer found in the source
 * but still exists in the binary is a problem too: it is registered in a way this file cannot read.
 */
export function verifyAgainstBinary(meta, cuffc, previous = null) {
    const problems = [];
    const tagOf = (name) => meta.errorCodes.find((e) => e.name === name)?.code;
    const undefinedFn = tagOf("UndefinedFunction");
    const unknownDlc = tagOf("UnknownDLC");
    if (!undefinedFn || !unknownDlc) return [`the engine has no error named ${!undefinedFn ? "UndefinedFunction" : "UnknownDLC"}, which the probes rely on (update verifyAgainstBinary)`];

    const control = findErrorTag(runCuffc(cuffc, "nonexistent_function_for_probe()\n").stderr);
    if (control !== undefinedFn) problems.push(`probe control failed: expected ${undefinedFn} for an unknown function, got ${control ?? "no error"}`);

    for (const [name, info] of Object.entries(meta.dlc)) {
        const use = runCuffc(cuffc, `use DLC:${name}\n`);
        if (use.code !== 0) problems.push(`DLC:${name} is not accepted by ${path.basename(cuffc)} (${findErrorTag(use.stderr) ?? use.stderr.trim()})`);
        for (const fn of info.functions) {
            const r = runCuffc(cuffc, `use DLC:${name}\n${fn}()\n`);
            if (findErrorTag(r.stderr) === undefinedFn) problems.push(`${name}: ${fn}() is not a function in the binary (undefined function)`);
        }
    }
    for (const [name, info] of Object.entries(previous?.dlc ?? {})) {
        if (!meta.dlc[name]) continue;
        for (const fn of info.functions.filter((f) => !meta.dlc[name].functions.includes(f))) {
            const tag = findErrorTag(runCuffc(cuffc, `use DLC:${name}\n${fn}()\n`).stderr);
            if (tag !== undefinedFn) problems.push(`${name}: ${fn}() is in the binary, but was not found in the source (functionNames() cannot read how it is registered)`);
        }
    }
    for (const fn of meta.coreBuiltins) {
        if (findErrorTag(runCuffc(cuffc, `${fn}()\n`).stderr) === undefinedFn) problems.push(`core: ${fn}() is not available without a DLC`);
    }
    const unknown = runCuffc(cuffc, "use DLC:definitely_not_a_library\n");
    if (findErrorTag(unknown.stderr) !== unknownDlc) problems.push(`probe control failed: unknown DLC did not raise ${unknownDlc}`);
    return problems;
}

export function describeDiff(oldMeta, newMeta) {
    const lines = [];
    const delta = (label, a, b) => {
        const A = new Set(a ?? []);
        const B = new Set(b ?? []);
        const added = [...B].filter((x) => !A.has(x));
        const removed = [...A].filter((x) => !B.has(x));
        if (added.length) lines.push(`${label}: + ${added.join(", ")}`);
        if (removed.length) lines.push(`${label}: - ${removed.join(", ")}`);
    };
    if (oldMeta.engineVersion !== newMeta.engineVersion) lines.push(`engine version: ${oldMeta.engineVersion} -> ${newMeta.engineVersion}`);
    delta("keywords", oldMeta.keywords, newMeta.keywords);
    delta("types", oldMeta.types, newMeta.types);
    delta("literals", oldMeta.literals, newMeta.literals);
    delta("core builtins", oldMeta.coreBuiltins, newMeta.coreBuiltins);
    delta("DLC libraries", Object.keys(oldMeta.dlc ?? {}), Object.keys(newMeta.dlc ?? {}));
    for (const name of unique([...Object.keys(oldMeta.dlc ?? {}), ...Object.keys(newMeta.dlc ?? {})])) {
        delta(`DLC:${name}`, oldMeta.dlc?.[name]?.functions, newMeta.dlc?.[name]?.functions);
    }
    delta("error codes", (oldMeta.errorCodes ?? []).map((e) => `${e.code}=${e.name}`), (newMeta.errorCodes ?? []).map((e) => `${e.code}=${e.name}`));
    return lines;
}
