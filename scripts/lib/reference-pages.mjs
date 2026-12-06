// The pages built from the engine's own docs and from the site's examples:
//
//   /reference/ and /reference/<page>/   src/generated/reference/<page>.md (see scripts/lib/engine-reference.mjs)
//   /changelog/                          src/generated/reference/changelog.md
//   /examples/                           src/examples, the same projects as the IDE's "Load an example" menu
//
// and what every page shares: links from inline code (an error code, a function, a library) to where it
// is described, and the Run / Open in IDE bar under a program that runs as it is.

import fs from "node:fs";
import path from "node:path";
import { renderMarkdown, renderInline, escapeText, escapeAttr, plainText } from "./markdown.mjs";
import { GROUP_ORDER, parseChangelog, readGeneratedReference, referenceUrl, releaseId } from "./engine-reference.mjs";

const ENTRY_FILE = "main.cuff";
const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj ?? {}, key);

/** src/generated/reference/ as { index, files }, or null before the first sync. */
export function loadReference(root) {
    return readGeneratedReference(path.join(root, "src/generated/reference"));
}

function requireReference(ctx) {
    if (!ctx.reference) throw new Error("src/generated/reference/ is missing: run node scripts/sync-engine.mjs <engine-dir>");
    return ctx.reference;
}

/** A link that opens these files in the IDE as a project: the format of the IDE's share links (src/ide/state.ts). */
export function ideUrl(files, activeFile = files[0]?.path ?? ENTRY_FILE) {
    const project = { files, activeFile, stdin: "" };
    return `/ide/#p=${Buffer.from(JSON.stringify(project), "utf8").toString("base64url")}`;
}

/** Whether a program loads a library that the browser IDE refuses (src/engine/webPolicy.json). */
export function usesBlockedLibrary(code, policy) {
    for (const line of code.split("\n")) {
        if (!/^\s*use\b/.test(line)) continue;
        for (const m of line.matchAll(/DLC:(\w+)/g)) if (has(policy.blockedDlcs, m[1])) return true;
    }
    return false;
}

/**
 * The tryIt option of renderMarkdown: which code blocks get a Run / Open in IDE bar.
 *   "reference": the engine's examples that the sync ran with cuffc and marked `try`
 *   "content":   our own pages, where check-engine runs every ```cuff block that is not `fragment` or `skip`
 * Never a program that loads a library the browser IDE refuses, since it could not run there.
 */
export function makeTryIt(ctx, kind) {
    return (fence, code) => {
        if (fence.lang !== "cuff") return undefined;
        const runnable = kind === "reference" ? fence.flags.has("try") : !fence.flags.has("fragment") && !fence.flags.has("skip");
        if (!runnable || usesBlockedLibrary(code, ctx.policy)) return undefined;
        return ideUrl([{ path: ENTRY_FILE, content: code.endsWith("\n") ? code : `${code}\n` }]);
    };
}

/**
 * The codeLink option of renderMarkdown: inline code that names something the reference describes links to
 * it. `E4-025` -> the error page; `math_sqrt`, `math_sqrt(16)` or `print(x)` -> the row of that function;
 * `DLC:math` or `use DLC:math` -> the library's page. A bare word without "_" (`count`, `length`) is too
 * often an ordinary word to link, and nothing links to the page it is on.
 */
export function makeCodeLink(ctx, currentPage = null) {
    const errors = new Set(ctx.meta.errorCodes.map((e) => e.code));
    const functions = ctx.reference?.index.functions ?? {};
    const libraries = new Set((ctx.reference?.index.pages ?? []).filter((p) => p.library).map((p) => p.library));
    return (text) => {
        const t = text.trim();
        if (/^E\d+-\d{3}$/.test(t)) return errors.has(t) ? `/errors/#${t}` : undefined;
        const lib = /^(?:use\s+)?DLC:(\w+)$/.exec(t);
        if (lib) return libraries.has(lib[1]) && currentPage !== `dlc/${lib[1]}` ? referenceUrl(`dlc/${lib[1]}`) : undefined;
        const call = /^([A-Za-z_]\w*)(\(.*\))?$/.exec(t);
        if (!call || (!call[2] && !call[1].includes("_")) || !has(functions, call[1])) return undefined;
        const fn = functions[call[1]];
        if (fn.page === currentPage) return undefined;
        return `${referenceUrl(fn.page)}${fn.anchor ? `#${fn.anchor}` : ""}`;
    };
}

/** The Run / Open in IDE bar around a code block that is built here rather than by renderMarkdown. */
function runnableHtml(code, files) {
    return `<div class="runnable"><pre><code class="language-cuff">${escapeText(code)}</code></pre><div class="runnable-bar"><a class="runnable-open" href="${escapeAttr(ideUrl(files))}" target="_blank" rel="noopener">Open in IDE</a></div></div>`;
}

const githubBlob = (ctx, rel) => `https://github.com/${ctx.site.repo}/blob/${ctx.site.branch}/${rel}`;

// ---------------------------------------------------------------------------------------------------------
// /reference/

function referenceNav(ref, currentSlug, headings) {
    const groups = GROUP_ORDER.map((g) => [g, ref.index.pages.filter((p) => p.group === g)]).filter(([, pages]) => pages.length);
    const link = (p) => {
        const current = p.slug === currentSlug;
        const attrs = current ? ' class="active" aria-current="page"' : "";
        const sub =
            current && headings.length
                ? `\n<div class="ref-toc-sub">\n${headings.map((h) => `<a href="#${escapeAttr(h.id)}">${escapeText(h.text)}</a>`).join("\n")}\n</div>`
                : "";
        return `<a href="${referenceUrl(p.slug)}"${attrs}>${renderInline(p.label)}</a>${sub}`;
    };
    return [
        `<div class="guide-toc-group">\n<h2>Reference</h2>\n<a href="/reference/"${currentSlug === "" ? ' class="active" aria-current="page"' : ""}>Overview</a>\n<a href="/errors/">Error codes</a>\n<a href="/changelog/">Changelog</a>\n</div>`,
        ...groups.map(([g, pages]) => `<div class="guide-toc-group">\n<h2>${escapeText(g)}</h2>\n${pages.map(link).join("\n")}\n</div>`),
    ].join("\n");
}

/** One reference page. slug "" is the overview at /reference/. */
export function buildReferencePage(ctx, slug) {
    const ref = requireReference(ctx);
    if (!slug) return buildReferenceIndex(ctx);
    const pages = ref.index.pages;
    const page = pages.find((p) => p.slug === slug);
    if (!page) throw new Error(`there is no reference page "${slug}" (src/generated/reference/index.json lists ${pages.length})`);
    const file = `src/generated/reference/${slug}.md`;
    const r = renderMarkdown(ref.files[`${slug}.md`], {
        file,
        vars: false,
        autoIds: true,
        wrapTables: "table-scroll",
        codeLink: makeCodeLink(ctx, slug),
        tryIt: makeTryIt(ctx, "reference"),
    });
    const h2 = r.headings.filter((h) => h.level === 2 && h.id);
    const i = pages.indexOf(page);
    const pagerLink = (p, rel) =>
        p
            ? `<a class="ref-pager-${rel}" href="${referenceUrl(p.slug)}"><span>${rel === "prev" ? "Previous" : "Next"}</span>${p.library ? `<code>DLC:${escapeText(p.library)}</code>` : renderInline(p.label)}</a>`
            : "<span></span>";
    const runnable = (r.html.match(/class="runnable"/g) ?? []).length;
    const checked = runnable ? ` The ${runnable === 1 ? "example with a Run button was" : `${runnable} examples with a Run button were`} run with cuffc ${escapeText(ctx.meta.engineVersion)} and print what this page shows.` : "";
    const articleHtml = [
        `<p class="ref-crumbs"><a href="/reference/">Reference</a><span aria-hidden="true">/</span>${escapeText(page.group)}</p>`,
        `<div class="guide-section ref-body">\n${r.html}\n</div>`,
        `<nav class="ref-pager" aria-label="Reference pages">${pagerLink(pages[i - 1], "prev")}${pagerLink(pages[i + 1], "next")}</nav>`,
        `<p class="ref-source">This page is <a href="${escapeAttr(githubBlob(ctx, page.source))}" target="_blank" rel="noreferrer">${escapeText(page.source)}</a> from the engine's repository, for CuffScript ${escapeText(ctx.meta.engineVersion)}.${checked}</p>`,
    ].join("\n");
    return {
        title: `${plainText(page.title)} — CuffScript Reference`,
        description: plainText(page.summary),
        url: referenceUrl(slug),
        navHtml: referenceNav(ref, slug, h2),
        articleHtml,
    };
}

/** What the overview's search box looks through: pages, functions (with their method names) and error codes. */
function searchItems(ctx, ref) {
    const items = ref.index.pages.map((p) => ({ k: "page", t: plainText(p.label), s: plainText(p.summary), u: referenceUrl(p.slug) }));
    for (const [name, f] of Object.entries(ref.index.functions)) {
        items.push({
            k: "function",
            t: name,
            m: f.method ?? undefined,
            s: f.library ? `DLC:${f.library}` : "built in",
            u: `${referenceUrl(f.page)}${f.anchor ? `#${f.anchor}` : ""}`,
        });
    }
    for (const e of ctx.docs.errors.filter((x) => !x.reserved)) items.push({ k: "error", t: e.code, m: e.name, s: plainText(e.meaning), u: `/errors/#${e.code}` });
    return items;
}

function buildReferenceIndex(ctx) {
    const ref = requireReference(ctx);
    const fnCount = Object.keys(ref.index.functions).length;
    const groups = GROUP_ORDER.map((g) => [g, ref.index.pages.filter((p) => p.group === g)]).filter(([, pages]) => pages.length);
    const card = (p) => {
        const count = p.library ? `<span class="ref-card-count">${ctx.meta.dlc[p.library]?.functions.length ?? 0} functions</span>` : "";
        const label = p.library ? `<code>DLC:${escapeText(p.library)}</code>` : renderInline(p.label);
        return `<a class="ref-card" href="${referenceUrl(p.slug)}"><strong>${label}</strong><span>${renderInline(p.summary)}</span>${count}</a>`;
    };
    const sections = groups.map(([g, pages]) => `<section class="ref-group" aria-labelledby="ref-group-${escapeAttr(g.toLowerCase())}"><h2 id="ref-group-${escapeAttr(g.toLowerCase())}">${escapeText(g)}</h2>\n<div class="ref-cards">\n${pages.map(card).join("\n")}\n</div></section>`);
    const data = JSON.stringify(searchItems(ctx, ref)).replace(/</g, "\\u003c");
    const articleHtml = [
        `<h1>Reference</h1>`,
        `<p class="guide-lead">The complete definition of CuffScript ${escapeText(ctx.meta.engineVersion)}: the language, all ${fnCount} of its functions (the built-ins and the ${Object.keys(ctx.meta.dlc).length} libraries), the tools and the limits. These pages are the engine's own documentation, and every example with a Run button was run with the real engine before it was published.</p>`,
        `<div class="ref-search" role="search">\n<label class="ref-search-label" for="ref-search">Search the reference</label>\n<input id="ref-search" type="search" autocomplete="off" spellcheck="false" placeholder="A function, a method, a page or an error code: sqrt, upper, patterns, E4-025" />\n<ul id="ref-search-results" class="ref-search-results" hidden></ul>\n<p id="ref-search-empty" class="ref-search-empty" hidden>Nothing matches. Try part of a name, such as <code>split</code> or <code>json</code>.</p>\n</div>`,
        `<script type="application/json" id="ref-search-data">${data}</script>`,
        ...sections,
    ].join("\n");
    return {
        title: "Reference — CuffScript",
        description: `The complete definition of CuffScript ${ctx.meta.engineVersion}: the language, every built-in and library function, the tools and the limits.`,
        url: "/reference/",
        navHtml: referenceNav(ref, "", []),
        articleHtml,
    };
}

/** Every page of the reference, for the build (one HTML page each) and the tests. */
export function referenceSlugs(ctx) {
    return ctx.reference ? ["", ...ctx.reference.index.pages.map((p) => p.slug)] : [];
}

/** "/reference/dlc/math/index.html", "/reference/dlc/math/" or "reference/dlc/math" -> "dlc/math"; the overview -> "". */
export function referenceSlugFromPath(p) {
    return (p ?? "")
        .replace(/\\/g, "/")
        .replace(/^.*?\/?reference\/?/, "")
        .replace(/(^|\/)index\.html$/, "")
        .replace(/\/+$/, "");
}

// ---------------------------------------------------------------------------------------------------------
// /changelog/

export function buildChangelogPage(ctx) {
    const ref = requireReference(ctx);
    const file = "src/generated/reference/changelog.md";
    const { intro, releases } = parseChangelog(ref.files["changelog.md"] ?? "");
    if (releases.length === 0) throw new Error(`${file} has no releases: run node scripts/sync-engine.mjs <engine-dir>`);
    const opts = { file, vars: false, wrapTables: "table-scroll", codeLink: makeCodeLink(ctx) };
    const sections = releases.map((r) => {
        const id = releaseId(r.version);
        const date = r.date ? `<span class="cl-date">${escapeText(r.date)}</span>` : "";
        return `<section class="guide-section cl-release" id="${escapeAttr(id)}">\n<h2><a class="cl-version" href="#${escapeAttr(id)}">v${escapeText(r.version)}</a>${date}</h2>\n${renderMarkdown(r.body, opts).html}\n</section>`;
    });
    const majors = [...new Set(releases.map((r) => r.version.split(".")[0]))];
    const nav = majors
        .map((major) => {
            const list = releases.filter((r) => r.version.split(".")[0] === major);
            return `<div class="guide-toc-group">\n<h2>Version ${escapeText(major)}</h2>\n${list.map((r) => `<a href="#${escapeAttr(releaseId(r.version))}">${escapeText(r.version)}${r.date ? ` <span class="cl-nav-date">${escapeText(r.date)}</span>` : ""}</a>`).join("\n")}\n</div>`;
        })
        .join("\n");
    const newest = releases[0];
    const oldest = releases[releases.length - 1];
    const lead =
        `<h1>Changelog</h1>\n<p class="guide-lead">Every release of the CuffScript engine, newest first: ${releases.length} releases from v${escapeText(oldest.version)} to v${escapeText(newest.version)}` +
        `${newest.date ? `, released ${escapeText(newest.date)}` : ""}. This is the engine's <a href="${escapeAttr(githubBlob(ctx, "docs/CHANGELOG.md"))}" target="_blank" rel="noreferrer">docs/CHANGELOG.md</a>; ` +
        `to install a release, see <a href="/download/">Download</a>.</p>` +
        (intro ? `\n${renderMarkdown(intro, opts).html}` : "");
    return { navHtml: nav, articleHtml: `${lead}\n${sections.join("\n")}`, releases: releases.length, latest: newest.version };
}

// ---------------------------------------------------------------------------------------------------------
// /examples/

function walkCuff(dir, rel = "", out = []) {
    for (const entry of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
        const child = rel ? `${rel}/${entry.name}` : entry.name;
        if (entry.isDirectory()) walkCuff(dir, child, out);
        else if (entry.name.endsWith(".cuff")) out.push(child);
    }
    return out;
}

/**
 * The example projects in src/examples, built by the same rules as the IDE's menu (src/examples/discover.ts):
 * NN_name.cuff is a one-file project, NN_name/ a folder project whose entry is main.cuff; ordered by number.
 * Each also gets the text of the note: lines it starts with, as its description.
 */
export function listExampleProjects(dir, labels) {
    const bySlug = new Map();
    for (const rel of walkCuff(dir)) {
        const slash = rel.indexOf("/");
        const slug = slash === -1 ? rel.replace(/\.cuff$/, "") : rel.slice(0, slash);
        const filePath = slash === -1 ? ENTRY_FILE : rel.slice(slash + 1);
        const content = fs.readFileSync(path.join(dir, rel), "utf8").replace(/\r\n?/g, "\n");
        bySlug.set(slug, [...(bySlug.get(slug) ?? []), { path: filePath, content }]);
    }
    return [...bySlug.entries()]
        .sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true }))
        .map(([slug, files]) => {
            if (!files.some((f) => f.path === ENTRY_FILE)) throw new Error(`example "${slug}" has no ${ENTRY_FILE} (multi-file examples need one as the entry point)`);
            const prefixed = /^(\d+)_(.*)$/.exec(slug);
            const humanized = prefixed ? `${Number(prefixed[1])}. ${prefixed[2].replace(/_/g, " ")}` : slug;
            files.sort((a, b) => (a.path === ENTRY_FILE ? -1 : b.path === ENTRY_FILE ? 1 : a.path.localeCompare(b.path, "en")));
            const entry = files[0].content;
            const notes = [];
            for (const line of entry.split("\n")) {
                const m = /^note:\s?(.*)$/.exec(line);
                if (!m) break;
                notes.push(m[1].trim());
            }
            return {
                id: slug.replace(/^\d+_/, "").replace(/_/g, "-"),
                slug,
                number: prefixed ? Number(prefixed[1]) : null,
                label: has(labels, slug) ? labels[slug] : humanized,
                entryPath: ENTRY_FILE,
                files,
                description: notes.join(" "),
            };
        });
}

export function buildExamplesPage(ctx) {
    const dir = path.join(ctx.root, "src/examples");
    const labels = JSON.parse(fs.readFileSync(path.join(dir, "labels.json"), "utf8"));
    const projects = listExampleProjects(dir, labels);
    const title = (p) => p.label.replace(/^\d+\.\s*/, "");
    const cards = projects.map((p) => {
        const [entry, ...rest] = p.files;
        const others = rest
            .map((f) => `<details class="ex-file"><summary><code>${escapeText(f.path)}</code></summary><pre><code class="language-cuff">${escapeText(f.content)}</code></pre></details>`)
            .join("\n");
        const desc = p.description ? `<p class="ex-desc">${renderInline(p.description, { codeLink: makeCodeLink(ctx) })}</p>` : "";
        const files = p.files.length > 1 ? `<p class="ex-files">${p.files.length} files: ${p.files.map((f) => `<code>${escapeText(f.path)}</code>`).join(", ")}</p>` : "";
        return (
            `<section class="guide-section ex-card" id="${escapeAttr(p.id)}">\n<h2>${p.number !== null ? `<span class="ex-num">${p.number}</span>` : ""}${escapeText(title(p))}</h2>\n${desc}\n${files}\n` +
            `${runnableHtml(entry.content, p.files)}\n${others}\n</section>`
        );
    });
    const nav = `<div class="guide-toc-group">\n<h2>Examples</h2>\n${projects.map((p) => `<a href="#${escapeAttr(p.id)}">${escapeText(p.label)}</a>`).join("\n")}\n</div>`;
    // The numbers are those of the engine's examples folder; `npm run sync:examples` leaves out the ones that
    // need a library the browser blocks, which would otherwise look like a numbering mistake.
    const numbers = projects.map((p) => p.number).filter((n) => n !== null);
    const missing = [];
    for (let n = Math.min(...numbers) + 1; n < Math.max(...numbers); n++) if (!numbers.includes(n)) missing.push(n);
    const gap = missing.length
        ? ` The numbers are those of the engine's own examples; ${missing.length === 1 ? `number ${missing[0]} is` : `numbers ${missing.join(", ")} are`} left out here because ${missing.length === 1 ? "it needs" : "they need"} a library that only the native <code>cuffc</code> allows.`
        : "";
    const lead =
        `<h1>Examples</h1>\n<p class="guide-lead">${projects.length} complete programs, in the order to read them: from a first line through functions, classes and modules to small programs that do a real job. ` +
        `They are the programs in the IDE's <strong>Load an example</strong> menu. Run one here, or open it in the IDE to change it and run it again.${gap}</p>`;
    return { navHtml: nav, articleHtml: `${lead}\n${cards.join("\n")}`, count: projects.length, projects };
}
