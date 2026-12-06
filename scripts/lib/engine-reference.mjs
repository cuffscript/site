// Reads the engine's reference documentation and its changelog, so the site's /reference/ and
// /changelog/ pages are the engine's own words and never have to be retyped or kept in step by hand.
//
//   docs/reference/**/*.md       one site page each, at /reference/<path>/ (a folder's README.md is the
//                                folder's page), except errors.md: that is the site's /errors/ page already
//   docs/README.md               the order of the pages, their names and a one-line summary of each
//   docs/reference/functions.md  which page describes each function
//   docs/CHANGELOG.md            /changelog/
//
// What is done to the text, and why the result can be trusted:
//   - Links are rewritten to where the target lives on this site (another reference page, the error
//     page, the changelog) or to the file on GitHub. Every anchor is checked against the ids that the
//     site's own renderer gives the target page, and every file against the engine checkout.
//   - Each function gets an anchor on the table row that describes it, so a link can land on the row.
//   - Every example that the engine's own docs check runs (a ```cuff block followed by ```output, or
//     marked `error E4-025` or `run`) is run with the real cuffc. Output that differs stops the sync: a
//     page that shows the wrong output would be worse than none. The examples that pass are marked
//     `try`, which gives them a Run / Open in IDE bar on the site.
//   - The notes meant for the engine's maintainers ("This table is generated ...") are dropped.
// What does not make a page wrong (a link to a heading that no longer exists) is returned as a warning.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { githubSlug, plainText, renderMarkdown, replaceOutsideCodeSpans } from "./markdown.mjs";
import { spawnCuffc } from "./cuffc.mjs";

const posix = path.posix;
export const REFERENCE_DIR = "docs/reference";
const DOCS_INDEX = "docs/README.md";
const FUNCTION_INDEX = "docs/reference/functions.md";
const CHANGELOG = "docs/CHANGELOG.md";
const ERRORS = "docs/reference/errors.md";

/**
 * The sidebar group of each page. Library pages are always "Libraries"; a page the engine adds later
 * lands in "More" until it is named here, so nothing has to change for it to appear.
 */
const GROUPS = {
    language: "Language",
    classes: "Language",
    grammar: "Language",
    patterns: "Language",
    builtins: "Functions",
    functions: "Functions",
    cuffc: "Tools",
    cuffsh: "Tools",
    "cpp-api": "Tools",
};
export const GROUP_ORDER = ["Language", "Functions", "Libraries", "Tools", "More"];

const readText = (file) => fs.readFileSync(file, "utf8").replace(/\r\n?/g, "\n");

/** "docs/reference/dlc/math.md" -> "dlc/math"; "docs/reference/dlc/README.md" -> "dlc". */
export function slugOfDoc(rel) {
    const inside = rel.slice(REFERENCE_DIR.length + 1).replace(/\.md$/, "");
    if (inside === "README") return "";
    return inside.replace(/\/README$/, "");
}

export const referenceUrl = (slug) => (slug ? `/reference/${slug}/` : "/reference/");

/** The id of a release on /changelog/: "v6.6.0". */
export const releaseId = (version) => `v${version}`;

function walkMarkdown(engineDir, rel, out = []) {
    for (const entry of fs.readdirSync(path.join(engineDir, rel), { withFileTypes: true })) {
        const child = posix.join(rel, entry.name);
        if (entry.isDirectory()) walkMarkdown(engineDir, child, out);
        else if (entry.name.endsWith(".md")) out.push(child);
    }
    return out;
}

/** Calls fn(line, index) on every line outside fenced code blocks; fence lines and code stay as they are. */
function mapOutsideFences(text, fn) {
    let fence = null;
    return text
        .split("\n")
        .map((line, index) => {
            const m = /^ {0,3}(`{3,}|~{3,})/.exec(line);
            if (m) {
                const marker = m[1];
                if (!fence) fence = marker;
                else if (marker[0] === fence[0] && marker.length >= fence.length && line.trim() === marker) fence = null;
                return line;
            }
            return fence ? line : fn(line, index);
        })
        .join("\n");
}

/** The notes for the engine's maintainers: generated-region markers and "This table is generated ..." lines. */
export function dropMaintainerNotes(text) {
    const kept = mapOutsideFences(text, (line) =>
        /^<!--\s*(BEGIN|END) GENERATED\b.*-->\s*$/.test(line) || /^_This [^_]*\bis generated\b.*_\s*$/.test(line) ? "\u0000" : line,
    );
    return kept
        .split("\n")
        .filter((l) => l !== "\u0000")
        .join("\n")
        .replace(/\n{3,}/g, "\n\n");
}

/** Cells of a markdown table row: pipes inside code spans and `\|` do not split. */
function tableCells(line) {
    let s = line.trim();
    if (s.startsWith("|")) s = s.slice(1);
    if (s.endsWith("|") && !s.endsWith("\\|")) s = s.slice(0, -1);
    const cells = [];
    let cur = "";
    for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        if (ch === "\\" && s[i + 1] === "|") {
            cur += "\\|";
            i++;
        } else if (ch === "`") {
            let n = 0;
            while (s[i + n] === "`") n++;
            const close = s.indexOf("`".repeat(n), i + n);
            if (close === -1) {
                cur += "`".repeat(n);
                i += n - 1;
            } else {
                cur += s.slice(i, close + n);
                i = close + n - 1;
            }
        } else if (ch === "|") {
            cells.push(cur.trim());
            cur = "";
        } else cur += ch;
    }
    cells.push(cur.trim());
    return cells;
}

const isTableSeparator = (line) => /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(line) && line.includes("-");

/** Every table outside code: { header: cells, rows: [{ index, cells }] } with line indexes into `lines`. */
function tablesOf(text) {
    const lines = text.split("\n");
    const inFence = [];
    mapOutsideFences(text, (_l, i) => {
        inFence[i] = false;
        return _l;
    });
    const tables = [];
    for (let i = 0; i + 1 < lines.length; i++) {
        if (inFence[i] !== false || !lines[i].trim().startsWith("|") || !isTableSeparator(lines[i + 1])) continue;
        const table = { header: tableCells(lines[i]), rows: [] };
        let j = i + 2;
        while (j < lines.length && inFence[j] === false && lines[j].trim().startsWith("|")) {
            table.rows.push({ index: j, cells: tableCells(lines[j]) });
            j++;
        }
        tables.push(table);
        i = j - 1;
    }
    return { lines, tables };
}

/** Code spans in a piece of inline markdown, in order. */
const codeSpans = (md) => [...md.matchAll(/(`+)([\s\S]*?[^`])\1(?!`)/g)].map((m) => m[2].trim());

/** "math_round(x [, digits])" or "math_pi" -> the function name, when it is one. */
function functionNameOf(span, known) {
    const m = /^([A-Za-z_]\w*)\s*(?:\(.*)?$/.exec(span);
    return m && known.has(m[1]) ? m[1] : null;
}

/** Links in docs/README.md that point into docs/reference/: label, summary (the row's last cell), target. */
function readDocsIndex(engineDir) {
    const file = path.join(engineDir, DOCS_INDEX);
    if (!fs.existsSync(file)) return [];
    const out = [];
    for (const line of readText(file).split("\n")) {
        if (!line.trim().startsWith("|")) continue;
        const cells = tableCells(line);
        const links = [...(cells[0] ?? "").matchAll(/\[([^\]]+)\]\(([^)\s#]+)\)/g)];
        // A row that names two pages describes both together: each page then speaks for itself.
        const summary = cells.length > 1 && links.length === 1 ? cells[cells.length - 1] : "";
        for (const m of links) {
            const target = posix.normalize(posix.join("docs", m[2]));
            if (target.startsWith(`${REFERENCE_DIR}/`)) out.push({ label: m[1], summary, target });
        }
    }
    return out;
}

/** Links from a folder's README.md to the pages of that folder, in order (the libraries table). */
function readFolderIndex(text, readmeRel) {
    const dir = posix.dirname(readmeRel);
    const out = [];
    mapOutsideFences(text, (line) => {
        for (const m of line.matchAll(/\[([^\]]+)\]\(([^)\s#]+\.md)\)/g)) {
            const target = posix.normalize(posix.join(dir, m[2]));
            if (posix.dirname(target) === dir) out.push({ label: m[1], target });
        }
        return line;
    });
    return out;
}

/** The text of the first "# " heading outside code. */
function firstHeading(text) {
    let found;
    mapOutsideFences(text, (line) => {
        const m = /^#\s+(.+?)\s*$/.exec(line);
        if (m && found === undefined) found = m[1];
        return line;
    });
    return found;
}

/** The first sentence of the first paragraph, as plain text (a page's summary when docs/README.md has none). */
function firstSentence(text) {
    const paragraphs = [];
    let current = [];
    mapOutsideFences(text, (line) => {
        if (line.trim() === "" || /^(#|\||-|\d+\.|>|<)/.test(line.trim())) {
            if (current.length) paragraphs.push(current.join(" "));
            current = [];
        } else current.push(line.trim());
        return line;
    });
    if (current.length) paragraphs.push(current.join(" "));
    const para = plainText(paragraphs[0] ?? "");
    const m = /^(.{8,}?[.!?])(?:\s|$)/.exec(para);
    return (m ? m[1] : para).slice(0, 220);
}

const capitalize = (s) => s.replace(/^[a-z]/, (c) => c.toUpperCase());

/** What a version heading of the changelog looks like: "## v6.6.0 - 2026-12-04". */
const RELEASE_RE = /^##\s+v?(\d+\.\d+\.\d+(?:[-+][\w.]+)?)(?:\s+[-–—]\s+(.+?))?\s*$/;

/**
 * Splits a changelog into its releases, newest first as written. Within a release the "## Description"
 * heading is dropped, any other "## " heading becomes "### ", and the "---" between releases goes.
 */
export function parseChangelog(text) {
    const lines = text.replace(/\r\n?/g, "\n").split("\n");
    const intro = [];
    const releases = [];
    let current = null;
    let fence = null;
    for (const line of lines) {
        const fm = /^ {0,3}(`{3,}|~{3,})/.exec(line);
        if (fm) fence = fence ? (line.trim() === fence ? null : fence) : fm[1];
        const rm = fence ? null : RELEASE_RE.exec(line);
        if (rm) {
            current = { version: rm[1], date: rm[2] ?? "", heading: line.replace(/^##\s+/, "").trim(), lines: [] };
            releases.push(current);
            continue;
        }
        if (!current) {
            if (!/^#\s/.test(line)) intro.push(line);
            continue;
        }
        if (!fence && /^##\s+Description\s*$/i.test(line)) continue;
        current.lines.push(!fence && /^##\s/.test(line) ? `#${line}` : line);
    }
    const trim = (ls) => {
        const out = [...ls];
        while (out.length && (out[0].trim() === "" || out[0].trim() === "---")) out.shift();
        while (out.length && (out[out.length - 1].trim() === "" || out[out.length - 1].trim() === "---")) out.pop();
        return out.join("\n");
    };
    return {
        intro: trim(intro),
        releases: releases.map((r) => ({ version: r.version, date: r.date, heading: r.heading, body: trim(r.lines) })),
    };
}

/** A changelog written back in the form parseChangelog reads, with a canonical heading per release. */
function formatChangelog({ intro, releases }) {
    const parts = intro ? [intro] : [];
    for (const r of releases) parts.push(`## v${r.version}${r.date ? ` - ${r.date}` : ""}\n\n${r.body}`);
    return `${parts.join("\n\n")}\n`;
}

/** Runs one documentation example with the real cuffc, the way the engine's tools/docs.py runs it. */
function runExample(cuffc, code) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cuff-ref-"));
    try {
        fs.writeFileSync(path.join(dir, "main.cuff"), code.endsWith("\n") ? code : `${code}\n`);
        const r = spawnCuffc(cuffc, ["--no-network", "main.cuff"], { cwd: dir, encoding: "utf8", input: "", timeout: 30000 });
        const norm = (s) => (s ?? "").replace(/\r\n?/g, "\n");
        return { status: r.status, stdout: norm(r.stdout), stderr: norm(r.stderr), timedOut: r.error?.code === "ETIMEDOUT" };
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

const firstLineOf = (s) => s.trim().split("\n")[0] ?? "";

/**
 * The fenced blocks the engine's tools/docs.py sees: a fence at the start of a line, its info string,
 * its body (with the final line feed), where it starts and ends in the text, and its line number.
 */
export function fencedBlocks(text) {
    return [...text.matchAll(/^```([^\n]*)\n([\s\S]*?)^```[ \t]*$/gm)].map((m) => ({
        words: m[1].trim().split(/\s+/).filter(Boolean),
        body: m[2],
        start: m.index,
        end: m.index + m[0].length,
        line: text.slice(0, m.index).split("\n").length,
    }));
}

/**
 * Runs the examples of one page that the engine's docs check runs, by the same rules: a ```cuff block
 * directly followed by an ```output block must print exactly that, `cuff error E4-025` must stop with
 * that code, and `cuff run` must succeed. Returns the page with the examples that pass marked `try`,
 * and the problems (each "file:line: what").
 */
function checkExamples(text, rel, cuffc, counts) {
    const blocks = fencedBlocks(text);
    const problems = [];
    const tryLines = new Set();
    blocks.forEach((block, i) => {
        if (block.words[0] !== "cuff") return;
        const next = blocks[i + 1];
        const adjacent = next !== undefined && next.words[0] === "output" && text.slice(block.end, next.start).trim() === "";
        const expectError = block.words[1] === "error";
        if (!adjacent && !expectError && block.words[1] !== "run") return;
        const where = `${rel}:${block.line}`;
        const r = runExample(cuffc, block.body);
        counts.examples++;
        if (r.timedOut) problems.push(`${where}: the example timed out`);
        else if (expectError) {
            const code = block.words[2] ?? "";
            if (r.status === 0 || !r.stderr.includes(`[${code}]`)) {
                problems.push(`${where}: the example should fail with ${code} but ${r.status === 0 ? "it succeeded" : `failed with: ${firstLineOf(r.stderr)}`}`);
            } else tryLines.add(block.line);
        } else if (r.status !== 0) problems.push(`${where}: the example failed: ${firstLineOf(r.stderr) || `exit code ${r.status}`}`);
        else if (adjacent) {
            counts.outputs++;
            const expected = next.body.replace(/\n+$/, "");
            const actual = r.stdout.replace(/\n+$/, "");
            if (actual !== expected) problems.push(`${where}: the example prints something else\n  documented: ${JSON.stringify(expected)}\n  cuffc:      ${JSON.stringify(actual)}`);
            else tryLines.add(block.line);
        } else tryLines.add(block.line);
    });
    const marked = text
        .split("\n")
        .map((line, i) => (tryLines.has(i + 1) ? `${line.trimEnd()} try` : line))
        .join("\n");
    return { text: marked, problems };
}

/** Every id="..." in rendered HTML: the anchors a link may point at. */
export const idsOf = (html) => new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&")));

/** The page as the site renders it, to learn its ids (the same options content.mjs uses). */
const renderForIds = (text, file) => renderMarkdown(text, { file, vars: false, autoIds: true }).html;

/**
 * engineDir: a checkout of the engine. meta: its engine-meta.json (functions, libraries, error codes).
 * site: src/siteConfig.json (where links to other files of the repository go). cuffc: a built cuffc.
 * Returns { index, files, warnings }: index is src/generated/reference/index.json, files maps a path under
 * src/generated/reference/ to its text.
 */
export function extractEngineReference(engineDir, meta, site, cuffc) {
    if (!cuffc) throw new Error("a built cuffc is needed to run the examples of the reference");
    if (!fs.existsSync(path.join(engineDir, REFERENCE_DIR))) throw new Error(`no ${REFERENCE_DIR} in ${engineDir}`);
    const warnings = [];
    const githubUrl = `https://github.com/${site.repo}`;

    // ---- which pages, in which order, called what
    const docs = walkMarkdown(engineDir, REFERENCE_DIR).filter((rel) => rel !== ERRORS);
    for (const rel of docs.filter((r) => slugOfDoc(r) === "")) warnings.push(`${rel}: a README.md at the top of ${REFERENCE_DIR} has no place on the site; it is left out`);
    const pageDocs = docs.filter((r) => slugOfDoc(r) !== "");
    const raw = new Map(pageDocs.map((rel) => [rel, dropMaintainerNotes(readText(path.join(engineDir, rel)))]));

    const order = [];
    const named = new Map();
    const add = (rel, label, summary) => {
        if (!raw.has(rel)) return;
        if (!named.has(rel)) named.set(rel, { label, summary });
        if (order.includes(rel)) return;
        order.push(rel);
        // A folder's README lists the pages of the folder: they follow it, in its order.
        if (rel.endsWith("/README.md")) for (const child of readFolderIndex(raw.get(rel), rel)) add(child.target, child.label, "");
    };
    for (const entry of readDocsIndex(engineDir)) add(entry.target, capitalize(entry.label), entry.summary);
    for (const rel of [...raw.keys()].sort()) add(rel, null, "");

    // ---- which page describes each function
    const known = new Set([...meta.coreBuiltins, ...Object.values(meta.dlc).flatMap((d) => d.functions)]);
    const libraryOf = new Map();
    for (const [lib, d] of Object.entries(meta.dlc)) for (const fn of d.functions) if (!libraryOf.has(fn) && !meta.coreBuiltins.includes(fn)) libraryOf.set(fn, lib);
    const homes = new Map();
    const methods = new Map();
    if (raw.has(FUNCTION_INDEX)) {
        for (const t of tablesOf(raw.get(FUNCTION_INDEX)).tables) {
            for (const row of t.rows) {
                const m = /^\[`([A-Za-z_]\w*)`\]\(([^)\s#]+)/.exec(row.cells[0] ?? "");
                if (!m || !known.has(m[1])) continue;
                homes.set(m[1], posix.normalize(posix.join(posix.dirname(FUNCTION_INDEX), m[2])));
                const method = codeSpans(row.cells[row.cells.length - 1] ?? "")[0];
                if (method) methods.set(m[1], method);
            }
        }
    }
    for (const fn of known) {
        if (homes.has(fn) && raw.has(homes.get(fn))) continue;
        const lib = libraryOf.get(fn);
        const guess = lib ? `${REFERENCE_DIR}/dlc/${lib}.md` : `${REFERENCE_DIR}/builtins.md`;
        if (raw.has(guess)) homes.set(fn, guess);
        else homes.delete(fn);
    }

    // ---- an anchor on the row that describes each function (a "Function" table first, then any table)
    const anchored = new Map();
    for (const rel of order) {
        const mine = new Set([...homes].filter(([, home]) => home === rel).map(([fn]) => fn));
        if (mine.size === 0) continue;
        const { lines, tables } = tablesOf(raw.get(rel));
        const inserts = new Map();
        for (const pass of [(t) => /^function/i.test(plainText(t.header[0] ?? "")), () => true]) {
            for (const t of tables.filter(pass)) {
                for (const row of t.rows) {
                    for (const span of codeSpans(row.cells[0] ?? "")) {
                        const fn = functionNameOf(span, mine);
                        if (!fn || anchored.has(fn)) continue;
                        anchored.set(fn, rel);
                        inserts.set(row.index, [...(inserts.get(row.index) ?? []), fn]);
                    }
                }
            }
        }
        for (const [index, fns] of inserts) lines[index] = lines[index].replace(/^(\s*\|\s*)/, `$1${fns.map((fn) => `<a id="${fn}"></a>`).join("")}`);
        raw.set(rel, lines.join("\n"));
        for (const fn of mine) if (!anchored.has(fn)) warnings.push(`${rel}: no table row describes ${fn}(), so links to it land on the top of the page`);
    }
    for (const fn of known) if (!homes.has(fn)) warnings.push(`${fn}() is not described on any reference page`);

    // ---- the ids each page will have on the site, to check links against
    const ids = new Map([...raw].map(([rel, text]) => [rel, idsOf(renderForIds(text, rel))]));
    const changelogPath = path.join(engineDir, CHANGELOG);
    const changelog = fs.existsSync(changelogPath) ? parseChangelog(readText(changelogPath)) : { intro: "", releases: [] };
    const releaseBySlug = new Map(changelog.releases.map((r) => [githubSlug(r.heading), r.version]));
    const errorCodes = new Set(meta.errorCodes.map((e) => e.code));

    /**
     * Where a link written in `fromRel` should point on this site; warns about what cannot be right.
     * `release`: the changelog release the link is in. History is not rewritten, so such a link warns
     * about nothing, and a file that is gone since is linked as it was in that release's tag.
     */
    const resolveLink = (target, fromRel, where, release) => {
        const warn = (msg) => {
            if (!release) warnings.push(`${where}: ${msg}`);
        };
        if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("/")) return target;
        const hashAt = target.indexOf("#");
        const filePart = hashAt === -1 ? target : target.slice(0, hashAt);
        const anchor = hashAt === -1 ? "" : target.slice(hashAt + 1);
        const rel = filePart ? posix.normalize(posix.join(posix.dirname(fromRel), filePart)).replace(/\/$/, "") : fromRel;
        if (rel.startsWith("..")) {
            warn(`links to ${target}, outside the repository`);
            return target;
        }
        if (raw.has(rel)) {
            if (anchor && !ids.get(rel).has(anchor)) warn(`links to ${target}, but that page has no heading or anchor "${anchor}"`);
            const base = rel === fromRel && !filePart ? "" : referenceUrl(slugOfDoc(rel));
            return `${base}${anchor ? `#${anchor}` : ""}`;
        }
        if (rel === ERRORS) {
            const code = anchor.toUpperCase();
            if (/^E\d+-\d{3}$/.test(code)) {
                if (!errorCodes.has(code)) warn(`links to error ${code}, which the engine does not have`);
                return `/errors/#${code}`;
            }
            return "/errors/";
        }
        if (rel === CHANGELOG) {
            if (!anchor) return "/changelog/";
            const version = releaseBySlug.get(anchor);
            if (!version) warn(`links to ${target}, but the changelog has no release "${anchor}"`);
            return version ? `/changelog/#${releaseId(version)}` : "/changelog/";
        }
        const full = path.join(engineDir, rel);
        if (!fs.existsSync(full)) {
            warn(`links to ${target}, which does not exist`);
            return `${githubUrl}/blob/${release ? releaseId(release) : site.branch}/${rel}${anchor ? `#${anchor}` : ""}`;
        }
        const kind = fs.statSync(full).isDirectory() ? "tree" : "blob";
        return `${githubUrl}/${kind}/${site.branch}/${rel}${anchor ? `#${anchor}` : ""}`;
    };

    /** Rewrites the links of a document (outside code); a link to a function's page lands on its row. */
    const rewrite = (text, rel, release) =>
        mapOutsideFences(text, (line, index) => {
            const where = `${rel}:${index + 1}`;
            const withRows = line.replace(/\[`([A-Za-z_]\w*)`\]\(([^)\s#]+)\)/g, (all, fn, target) => {
                const dest = posix.normalize(posix.join(posix.dirname(rel), target));
                return anchored.get(fn) === dest ? `[\`${fn}\`](${target}#${fn})` : all;
            });
            return replaceOutsideCodeSpans(withRows, (part) =>
                part.replace(/\]\(([^)\s]+)((?:\s+"[^"]*")?)\)/g, (_all, target, title) => `](${resolveLink(target, rel, where, release)}${title})`),
            );
        });

    // ---- run the examples, then write everything out
    const counts = { pages: 0, examples: 0, outputs: 0 };
    const problems = [];
    const files = {};
    const pages = [];
    for (const rel of order) {
        const checked = checkExamples(raw.get(rel), rel, cuffc, counts);
        problems.push(...checked.problems);
        const slug = slugOfDoc(rel);
        const text = rewrite(checked.text, rel);
        files[`${slug}.md`] = `${text.replace(/\n+$/, "")}\n`;
        const h1 = firstHeading(text) ?? slug;
        const library = slug.startsWith("dlc/") && meta.dlc[slug.slice(4)] ? slug.slice(4) : null;
        const given = named.get(rel);
        pages.push({
            slug,
            source: rel,
            group: slug === "dlc" || slug.startsWith("dlc/") ? "Libraries" : (GROUPS[slug] ?? "More"),
            label: given?.label ?? plainText(h1),
            title: h1,
            summary: given?.summary || firstSentence(text),
            library,
        });
        counts.pages++;
    }
    if (problems.length) {
        throw new Error(`the reference examples do not do what the docs say (${problems.length}):\n  ${problems.join("\n  ")}`);
    }

    const releases = changelog.releases.map((r) => ({ ...r, body: rewrite(r.body, CHANGELOG, r.version) }));
    files["changelog.md"] = formatChangelog({ intro: rewrite(changelog.intro, CHANGELOG), releases });

    const functions = {};
    for (const fn of [...known].sort()) {
        const home = homes.get(fn);
        if (!home) continue;
        functions[fn] = { page: slugOfDoc(home), anchor: anchored.get(fn) === home ? fn : null, library: libraryOf.get(fn) ?? null, method: methods.get(fn) ?? null };
    }

    return {
        index: {
            $comment: "Generated by scripts/sync-engine.mjs from the engine's docs/reference and docs/CHANGELOG.md. Do not edit by hand.",
            engineVersion: meta.engineVersion,
            pages,
            functions,
            changelog: releases.map((r) => ({ version: r.version, date: r.date })),
            counts,
            warnings,
        },
        files,
        warnings,
    };
}

/** What changed between two generated references, for the sync summary. */
export function describeReferenceDiff(prev, next) {
    const out = [];
    const prevFiles = prev?.files ?? {};
    for (const f of Object.keys(next.files)) if (!(f in prevFiles)) out.push(`reference page added: ${f}`);
    for (const f of Object.keys(prevFiles)) if (!(f in next.files)) out.push(`reference page removed: ${f}`);
    for (const [f, text] of Object.entries(next.files)) if (f in prevFiles && prevFiles[f] !== text) out.push(`reference page changed: ${f}`);
    if (JSON.stringify(prev?.index ?? null) !== JSON.stringify(next.index)) out.push("reference index changed");
    return out;
}

/** Reads src/generated/reference/ back: { index, files } (files keyed like extractEngineReference's). */
export function readGeneratedReference(dir) {
    const indexFile = path.join(dir, "index.json");
    if (!fs.existsSync(indexFile)) return null;
    const files = {};
    for (const rel of walkMarkdown(dir, ".")) files[rel.replace(/^\.\//, "")] = readText(path.join(dir, rel));
    return { index: JSON.parse(readText(indexFile)), files };
}

/** Writes src/generated/reference/ so it holds exactly this reference (stale pages are removed). */
export function writeGeneratedReference(dir, ref) {
    fs.rmSync(dir, { recursive: true, force: true });
    for (const [rel, text] of Object.entries(ref.files)) {
        fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
        fs.writeFileSync(path.join(dir, rel), text);
    }
    fs.writeFileSync(path.join(dir, "index.json"), `${JSON.stringify(ref.index, null, 2)}\n`);
}
