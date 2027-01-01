// Builds the HTML the site's pages are made of from content/**/*.md.
//
//   content/guide/_lead.md      page title + lead paragraph
//   content/guide/NN-name.md    one chapter per file (front matter: group, summary, home, slug)
//   content/home/NN-name.md     one card per file    (front matter: type, id, title, toc, ...)
//
// Everything that can be derived is derived: the guide's contents from the headings,
// the home page's "docs" grid from the guide's groups, counts from the engine
// metadata, and the DLC / error-code reference tables from that same metadata.
// The guide's pages are put together in guide-pages.mjs. The pages made from the engine's own docs (/reference/) and the
// examples page are built in reference-pages.mjs.

import fs from "node:fs";
import path from "node:path";
import { renderMarkdown, parseFrontmatter, escapeText, escapeAttr, renderInline, ContentError } from "./markdown.mjs";
import { errorTagNumber } from "./errorTag.mjs";
import { applySiteChrome } from "./site-header.mjs";
import { buildBrandPage } from "./brand.mjs";
import { buildGuidePage, chapterSlug, guideSlugFromPath, guideUrl, resolveGuideLinks } from "./guide-pages.mjs";
import { ERROR_CATEGORIES } from "./engine-docs.mjs";
import {
    buildExamplesPage,
    buildReferencePage,
    loadReference,
    makeCodeLink,
    makeTryIt,
    referenceSlugFromPath,
} from "./reference-pages.mjs";

const ERROR_RANGES = [
    [1000, "Lexical"],
    [2000, "Syntax"],
    [3000, "Regex (syntax)"],
    [3100, "Regex (runtime)"],
    [4000, "Runtime"],
    [5000, "Module"],
    [6000, "Resource"],
    [9000, "Internal"],
];

function errorCategory(codeNumber) {
    let label = "Other";
    for (const [start, name] of ERROR_RANGES) if (codeNumber >= start) label = name;
    return label;
}

function readJson(file, fallback) {
    try {
        return JSON.parse(fs.readFileSync(file, "utf8"));
    } catch (err) {
        if (fallback !== undefined && err && err.code === "ENOENT") return fallback;
        throw new Error(`cannot read ${file}: ${err.message}`, { cause: err });
    }
}

function listMarkdown(dir) {
    if (!fs.existsSync(dir)) throw new Error(`content directory not found: ${dir}`);
    return fs
        .readdirSync(dir)
        .filter((f) => f.endsWith(".md"))
        .sort((a, b) => a.localeCompare(b, "en"));
}

/** Counts example projects the same way src/examples/index.ts discovers them. */
export function countExamples(examplesDir) {
    if (!fs.existsSync(examplesDir)) return 0;
    return fs.readdirSync(examplesDir).filter((n) => /^\d+_/.test(n) && (n.endsWith(".cuff") || fs.statSync(path.join(examplesDir, n)).isDirectory())).length;
}

/** Everything the content may reference: engine metadata, web policy, site config. */
export function loadContext(root) {
    const meta = readJson(path.join(root, "src/generated/engine-meta.json"));
    const policy = readJson(path.join(root, "src/engine/webPolicy.json"), { blockedDlcs: {} });
    const site = readJson(path.join(root, "src/siteConfig.json"));
    // What the engine's docs say about errors and limits (see scripts/lib/engine-docs.mjs).
    const docs = readJson(path.join(root, "src/generated/engine-docs.json"), { errors: [], limits: [] });
    // The engine's reference pages (see scripts/lib/engine-reference.mjs); null before the first sync.
    const reference = loadReference(root);
    return { root, meta, policy, site, docs, reference };
}

function dlcNames(meta) {
    return Object.keys(meta.dlc);
}

/** Repository URLs derived from src/siteConfig.json (one place to change if the repo moves). */
export function repoUrls(site) {
    const githubUrl = `https://github.com/${site.repo}`;
    const blobUrl = `${githubUrl}/blob/${site.branch}`;
    return { githubUrl, blobUrl, cloneUrl: `${githubUrl}.git`, changelogUrl: `${blobUrl}/docs/CHANGELOG.md`, repoName: site.repo.split("/").pop() };
}

/**
 * Release download links for an engine version. The file names follow the engine's release workflow
 * (installer/cuffscript.iss names the installer after the version), so a sync to a new engine moves every link.
 */
export function releaseUrls(site, version) {
    const { githubUrl } = repoUrls(site);
    const tag = `v${version}`;
    const installerName = `cuffscript-${version}-windows-x64-setup.exe`;
    return {
        releaseUrl: `${githubUrl}/releases/tag/${tag}`,
        releasesUrl: `${githubUrl}/releases`,
        installerName,
        installerUrl: `${githubUrl}/releases/download/${tag}/${installerName}`,
    };
}

export function buildVars(ctx, extra = {}) {
    const names = dlcNames(ctx.meta);
    const urls = repoUrls(ctx.site);
    const release = releaseUrls(ctx.site, ctx.meta.engineVersion);
    return {
        "site.repo": ctx.site.repo,
        "site.repoName": urls.repoName,
        "site.githubUrl": urls.githubUrl,
        "site.blobUrl": urls.blobUrl,
        "site.cloneUrl": urls.cloneUrl,
        "site.changelogUrl": urls.changelogUrl,
        "engine.version": ctx.meta.engineVersion,
        "download.installerName": release.installerName,
        "download.installerUrl": release.installerUrl,
        "download.releaseUrl": release.releaseUrl,
        "download.vscodeUrl": `https://github.com/${ctx.site.vscodeRepo}/releases/latest`,
        "download.vscodeRepoUrl": `https://github.com/${ctx.site.vscodeRepo}`,
        "download.releasesUrl": release.releasesUrl,
        "engine.dlcCount": names.length,
        "engine.dlcNames": names.join(", "),
        // every reserved word, as inline code (the literals true/false are reserved too)
        "engine.keywords": [...ctx.meta.keywords, ...ctx.meta.literals.filter((w) => w !== "empty")].map((w) => `\`${w}\``).join(", "),
        "engine.keywordCount": ctx.meta.keywords.length + ctx.meta.literals.filter((w) => w !== "empty").length,
        "engine.functionCount": names.reduce((n, d) => n + (ctx.meta.dlc[d]?.functions.length ?? 0), 0),
        "engine.errorCodeCount": ctx.meta.errorCodes.length,
        // the errors a program can actually raise (the error page lists the reserved codes apart)
        "errors.raisedCount": ctx.docs.errors.filter((e) => !e.reserved).length,
        "examples.count": countExamples(path.join(ctx.root, "src/examples")),
        "site.newsCount": ctx.site.newsCount,
        "reference.pageCount": ctx.reference?.index.pages.length ?? 0,
        "reference.functionCount": Object.keys(ctx.reference?.index.functions ?? {}).length,
        // {{error.DivisionByZero}} -> the tag the engine prints for it, e.g. E4-006
        ...Object.fromEntries(ctx.meta.errorCodes.map((e) => [`error.${e.name}`, e.code])),
        ...extra,
    };
}

function code(s) {
    return `<code>${escapeText(s)}</code>`;
}

function dlcReferenceHtml(ctx) {
    const blocked = ctx.policy.blockedDlcs ?? {};
    const rows = dlcNames(ctx.meta)
        .map((name) => {
            const fns = ctx.meta.dlc[name]?.functions ?? [];
            const note = Object.prototype.hasOwnProperty.call(blocked, name) ? "<br /><em>Blocked in this browser IDE</em>" : "";
            return `<tr><td>${code(`DLC:${name}`)}${note}</td><td>${fns.map(code).join(", ")}</td></tr>`;
        })
        .join("");
    const always = ctx.meta.coreBuiltins.map(code).join(", ");
    return (
        `<div class="table-fit"><table class="ref-table"><thead><tr><th>Library</th><th>Functions</th></tr></thead><tbody>${rows}</tbody></table></div>\n` +
        `<p>Always available (no <code>use</code> needed): ${always}.</p>`
    );
}

function errorCodesHtml(ctx) {
    const rows = ctx.meta.errorCodes
        .map((e) => `<tr><td>${code(e.code)}</td><td>${errorCategory(errorTagNumber(e.code))}</td><td>${code(e.name)}</td></tr>`)
        .join("");
    return (
        `<details><summary>Full list of error codes (${ctx.meta.errorCodes.length})</summary>` +
        `<div class="table-fit"><table class="ref-table"><thead><tr><th>Code</th><th>Category</th><th>Name</th></tr></thead><tbody>${rows}</tbody></table></div></details>`
    );
}

/**
 * Links in the engine's own docs are relative to docs/reference/. A link to an error code stays on
 * this site (the error page); anything else points at the file in the repository.
 */
function engineDocLinks(md, ctx) {
    const blob = repoUrls(ctx.site).blobUrl;
    return md.replace(/\]\(([^)\s#]+)(#[^)\s]*)?\)/g, (all, target, hash = "") => {
        if (/^[a-z][a-z0-9+.-]*:/i.test(target)) return all;
        const resolved = path.posix.normalize(path.posix.join("docs/reference", target));
        if (resolved === "docs/reference/errors.md" && /^#e\d+-\d{3}$/i.test(hash)) return `](/errors/${hash.toUpperCase()})`;
        return `](${blob}/${resolved}${hash})`;
    });
}

function limitsTableHtml(ctx) {
    const rows = ctx.docs.limits
        .map((l) => {
            const raises = l.raises ? `<a href="/errors/#${l.raises}">${code(l.raises)}</a>` : "";
            return `<tr><td>${renderInline(l.name)}</td><td class="num">${renderInline(l.value)}</td><td>${raises}</td><td>${renderInline(engineDocLinks(l.description, ctx))}</td></tr>`;
        })
        .join("");
    return `<div class="table-scroll"><table class="ref-table"><thead><tr><th>Limit</th><th>Value</th><th>Raises</th><th>What it is</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

function errorEntryHtml(e, ctx, vars) {
    const codeLink = makeCodeLink(ctx);
    const opts = { file: "src/generated/engine-docs.json", firstLine: 1, vars, wrapTables: "table-scroll", codeLink, tryIt: makeTryIt(ctx, "reference") };
    const state = e.reserved
        ? '<span class="err-tag err-tag-muted">never raised</span>'
        : e.catchable
          ? '<span class="err-tag err-tag-ok">or_else can catch it</span>'
          : '<span class="err-tag err-tag-stop">ends the program</span>';
    const parts = [
        `<section class="err-entry${e.reserved ? " err-reserved" : ""}" id="${escapeAttr(e.code)}" data-category="${escapeAttr(e.category)}">`,
        `<header class="err-head"><h3><a class="err-code" href="#${escapeAttr(e.code)}">${escapeText(e.code)}</a><span class="err-name">${escapeText(e.name)}</span></h3>` +
            `<span class="err-tags"><span class="err-tag">${escapeText(e.category)}</span>${state}</span></header>`,
        `<p class="err-meaning">${renderInline(engineDocLinks(e.meaning, ctx), { codeLink })}</p>`,
    ];
    if (e.detail) {
        parts.push(`<div class="err-how"><h4>Cause and fix</h4>${renderMarkdown(engineDocLinks(e.detail, ctx), opts).html}</div>`);
    }
    if (e.example) {
        const fence = "```";
        // `try`: the sync ran it with the real cuffc, so it can run here as it is (it raises this error).
        const md = `${fence}cuff try\n${e.example}\n${fence}\n\n${fence}text\n${e.report}\n${fence}`;
        parts.push(`<details class="err-example"><summary>A program that raises it, and what the engine prints</summary>${renderMarkdown(md, opts).html}</details>`);
    }
    parts.push("</section>");
    return parts.join("\n");
}

export function buildErrorsPage(ctx) {
    const vars = buildVars(ctx);
    const errors = ctx.docs.errors;
    if (errors.length === 0) throw new Error("src/generated/engine-docs.json has no errors: run node scripts/sync-engine.mjs <engine-dir>");
    const categories = Object.values(ERROR_CATEGORIES).filter((c) => errors.some((e) => e.category === c));
    const raised = errors.filter((e) => !e.reserved);
    const reserved = errors.filter((e) => e.reserved);

    const chips =
        `<button type="button" class="err-chip" data-category="" aria-pressed="true">All <span>${raised.length}</span></button>` +
        categories
            .map((c) => {
                const n = raised.filter((e) => e.category === c).length;
                return n ? `<button type="button" class="err-chip" data-category="${escapeAttr(c)}" aria-pressed="false">${escapeText(c)} <span>${n}</span></button>` : "";
            })
            .join("");

    const groups = categories
        .map((c) => {
            const list = raised.filter((e) => e.category === c);
            if (list.length === 0) return "";
            const id = `cat-${c.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
            return `<section class="err-group guide-section" id="${escapeAttr(id)}" data-category="${escapeAttr(c)}"><h2>${escapeText(c)} errors <span class="err-count">${list.length}</span></h2>\n${list.map((e) => errorEntryHtml(e, ctx, vars)).join("\n")}\n</section>`;
        })
        .join("\n");

    const reservedHtml = reserved.length
        ? `<details class="err-reserved-group guide-section" id="never-raised"><summary>Codes the engine never raises (${reserved.length})</summary>` +
          `<p>These numbers are reserved. Most syntax problems, for example, are reported as <a href="#E2-001">E2-001</a>, whose message says what is wrong.</p>\n` +
          `${reserved.map((e) => errorEntryHtml(e, ctx, vars)).join("\n")}</details>`
        : "";

    return { total: errors.length, raised: raised.length, chipsHtml: chips, listHtml: `${groups}\n${reservedHtml}` };
}

function makeInclude(ctx) {
    const table = {
        "engine:dlc-reference": () => dlcReferenceHtml(ctx),
        "engine:error-codes": () => errorCodesHtml(ctx),
        "engine:limits": () => limitsTableHtml(ctx),
    };
    return (name) => (table[name] ? table[name]() : undefined);
}

/** The guide's pages, for the build (one HTML page each): "" (the overview), then a slug per chapter. */
export function guideSlugs(root) {
    const dir = path.join(root, "content/guide");
    const chapters = listMarkdown(dir).filter((f) => !f.startsWith("_"));
    return ["", ...chapters.map((f) => chapterSlug(f, parseFrontmatter(fs.readFileSync(path.join(dir, f), "utf8"), f).data))];
}

/**
 * Renders every chapter. `anchors` maps each section id (and each "###" heading with an {#id}) to the chapter
 * that has it, so those ids are unique in the whole guide; other "###" headings get an id for their own page.
 */
export function buildGuide(ctx) {
    const dir = path.join(ctx.root, "content/guide");
    const files = listMarkdown(dir);
    const vars = buildVars(ctx);
    const include = makeInclude(ctx);
    const codeLink = makeCodeLink(ctx);
    const tryIt = makeTryIt(ctx, "content");

    let lead = "";
    const groups = [];
    const anchors = new Map();
    const slugs = new Set();

    for (const file of files) {
        const full = path.join(dir, file);
        const { data, body, bodyLine } = parseFrontmatter(fs.readFileSync(full, "utf8"), full);
        if (file.startsWith("_")) {
            if (file === "_lead.md") {
                const r = renderMarkdown(body, { file: full, firstLine: bodyLine, vars, include });
                lead = `<h1>${renderInline(String(data.title ?? "Guide"))}</h1>\n${r.html.replace(/^<p>/, '<p class="guide-lead">')}`;
            }
            continue;
        }
        if (!data.group) throw new ContentError("guide file needs a 'group:' in its front matter", full, 1);
        const r = renderMarkdown(body, { file: full, firstLine: bodyLine, vars, include, codeLink, tryIt, autoIds: true, wrapTables: "table-fit", sections: { className: "guide-section" } });
        const slug = chapterSlug(file, data);
        if (!/^[a-z0-9-]+$/.test(slug) || slugs.has(slug)) throw new ContentError(`the chapter needs a slug of its own in a-z, 0-9 and "-", not "${slug}"`, full, 1);
        slugs.add(slug);
        for (const h of r.headings.filter((x) => x.id && x.explicitId)) {
            if (anchors.has(h.id)) throw new ContentError(`duplicate section id "${h.id}" (also in the chapter "${anchors.get(h.id)}")`, full, h.line);
            anchors.set(h.id, slug);
        }
        const sections = r.headings
            .filter((h) => h.level === 2)
            .map((h) => ({ id: h.id, label: h.toc ?? h.text, title: h.text }));
        if (sections.length === 0) throw new ContentError("guide file has no '## Title {#id}' sections", full, 1);
        groups.push({
            slug,
            title: String(data.group),
            summary: data.summary === undefined ? "" : renderMarkdownInline(String(data.summary), { file: full, vars }),
            showOnHome: data.home !== false,
            sections,
            html: r.html,
            file,
        });
    }

    for (const g of groups) g.html = resolveGuideLinks(g.html, anchors, g.slug);
    return { groups, anchors, leadHtml: lead };
}

/** Inline-only markdown (front matter values), with variables. */
function renderMarkdownInline(text, { file, vars }) {
    const r = renderMarkdown(text, { file, vars });
    return r.html.replace(/^<p>([\s\S]*)<\/p>$/, "$1");
}

function docsGridHtml(guide) {
    const items = guide.groups
        .filter((g) => g.showOnHome)
        .map(
            (g) =>
                `<a class="home-docs-item" href="${guideUrl(g.slug)}">\n<h3>${renderInline(g.title)}</h3>\n<p>${g.summary}</p>\n</a>`,
        );
    return { html: `<div class="home-docs-grid">\n${items.join("\n")}\n</div>`, count: items.length };
}

/** Splits a card body into the text before the first `### ` heading and one part per `### ` heading. */
function splitByHeading(body) {
    const parts = body.split(/^### /m);
    const intro = parts.shift() ?? "";
    return { intro, items: parts.map((p) => ({ title: p.slice(0, p.indexOf("\n")).trim(), text: p.slice(p.indexOf("\n") + 1) })) };
}

export function buildHome(ctx, guide) {
    const dir = path.join(ctx.root, "content/home");
    const docs = docsGridHtml(guide);
    const vars = buildVars(ctx, { "docs.count": docs.count });
    const include = makeInclude(ctx);
    const codeLink = makeCodeLink(ctx);
    const tryIt = makeTryIt(ctx, "content");

    const cards = [];
    const toc = [];
    const seen = new Set();

    for (const file of listMarkdown(dir)) {
        const full = path.join(dir, file);
        const { data, body, bodyLine } = parseFrontmatter(fs.readFileSync(full, "utf8"), full);
        const type = String(data.type ?? "card");
        const id = data.id ? String(data.id) : undefined;
        const title = String(data.title ?? "");
        const opts = { file: full, firstLine: bodyLine, vars, include, codeLink, tryIt, wrapTables: "table-scroll" };
        const rendered = type === "links" ? "" : renderMarkdown(body, opts).html;

        if (type !== "hero") {
            if (!id) throw new ContentError("home card needs an 'id:' in its front matter", full, 1);
            if (seen.has(id)) throw new ContentError(`duplicate card id "${id}"`, full, 1);
            seen.add(id);
            toc.push(`<a href="#${escapeAttr(id)}">${escapeText(String(data.toc ?? title))}</a>`);
        }

        if (type === "hero") {
            cards.push(
                `<section class="home-card home-card-hero">\n` +
                `<a class="home-logo-link" href="/">\n<img class="home-logo" src="/favicon.svg" alt="CuffScript logo" />\n</a>\n` +
                `<h1>${renderInline(title)}</h1>\n` +
                (data.slogan ? `<p class="home-slogan">${renderInline(String(data.slogan))}</p>\n` : "") +
                `${rendered}\n</section>`,
            );
        } else if (type === "news") {
            cards.push(
                `<section class="home-card" id="${id}">\n<h2>${renderInline(title)}</h2>\n${rendered}\n` +
                `<ul class="home-news-list" id="news-list"></ul>\n` +
                `<p class="home-news-state" id="news-state">Loading…</p>\n` +
                `<p class="home-news-more">\n<a href="/changelog/">View the full change history →</a>\n</p>\n</section>`,
            );
        } else if (type === "docs") {
            cards.push(`<section class="home-card" id="${id}">\n<h2>${renderInline(title)}</h2>\n${rendered}\n${docs.html}\n</section>`);
        } else if (type === "links") {
            // Each "### [Title](/url)" and the text under it is one tile, and the whole tile is the link,
            // so the text itself may not hold a link (no links from inline code either).
            const tileOpts = { ...opts, codeLink: undefined, tryIt: undefined };
            const { intro, items } = splitByHeading(body);
            if (items.length === 0) throw new ContentError("a links card needs '### [Title](/url)' sections", full, bodyLine);
            const tiles = items.map((it) => {
                const m = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(it.title);
                if (!m) throw new ContentError(`a links card item needs a title of the form '### [Title](/url)', not "${it.title}"`, full, bodyLine);
                const text = renderMarkdown(it.text, tileOpts).html;
                if (/<a[\s>]/.test(text)) throw new ContentError(`the text under "${m[1]}" holds a link, but the whole tile is already one`, full, bodyLine);
                const external = /^https?:\/\//.test(m[2]) ? ' target="_blank" rel="noreferrer"' : "";
                return `<a class="home-link" href="${escapeAttr(m[2])}"${external}>\n<h3>${renderInline(m[1])}</h3>\n${text}\n</a>`;
            });
            cards.push(
                `<section class="home-card" id="${id}">\n<h2>${renderInline(title)}</h2>\n${renderMarkdown(intro, tileOpts).html}\n` +
                `<div class="home-links">\n${tiles.join("\n")}\n</div>\n</section>`,
            );
        } else if (type === "features") {
            const { intro, items } = splitByHeading(body);
            if (items.length === 0) throw new ContentError("a features card needs '### Title' sections", full, bodyLine);
            const tiles = items.map((it) => `<article class="home-feature">\n<h3>${renderInline(it.title)}</h3>\n${renderMarkdown(it.text, opts).html}\n</article>`);
            cards.push(
                `<section class="home-card" id="${id}">\n<h2>${renderInline(title)}</h2>\n${renderMarkdown(intro, opts).html}\n` +
                `<div class="home-features">\n${tiles.join("\n")}\n</div>\n</section>`,
            );
        } else if (type === "faq") {
            const { intro, items } = splitByHeading(body);
            if (items.length === 0) throw new ContentError("a faq card needs '### Question' sections", full, bodyLine);
            const entries = items.map((it) => `<details class="faq-item">\n<summary>${renderInline(it.title)}</summary>\n<div class="faq-answer">\n${renderMarkdown(it.text, opts).html}\n</div>\n</details>`);
            cards.push(
                `<section class="home-card" id="${id}">\n<h2>${renderInline(title)}</h2>\n${renderMarkdown(intro, opts).html}\n` +
                `<div class="faq">\n${entries.join("\n")}\n</div>\n</section>`,
            );
        } else if (type === "card") {
            cards.push(`<section class="home-card" id="${id}">\n<h2>${renderInline(title)}</h2>\n${rendered}\n</section>`);
        } else {
            throw new ContentError(`unknown card type "${type}" (hero | news | docs | card | features | faq | links)`, full, 1);
        }
    }
    return { tocHtml: `<div class="home-toc-group">\n<h2>On this page</h2>\n${toc.join("\n")}\n</div>`, cardsHtml: cards.join("\n") };
}

/** The download page: content/download.md, rendered with the same variables as the guide. */
export function buildDownloadPage(ctx) {
    const file = path.join(ctx.root, "content/download.md");
    const { body, bodyLine } = parseFrontmatter(fs.readFileSync(file, "utf8"), file);
    const vars = buildVars(ctx);
    return {
        bodyHtml: renderMarkdown(body, { file, firstLine: bodyLine, vars, include: makeInclude(ctx), codeLink: makeCodeLink(ctx), tryIt: makeTryIt(ctx, "content"), wrapTables: "table-scroll" }).html,
        version: ctx.meta.engineVersion,
        installerUrl: vars["download.installerUrl"],
        installerName: vars["download.installerName"],
        vscodeUrl: vars["download.vscodeUrl"],
    };
}

const PLACEHOLDERS = {
    "<!--@guide:title-->": (b) => escapeText(b.guidePage.title),
    "<!--@guide:description-->": (b) => escapeAttr(b.guidePage.description),
    "<!--@guide:url-->": (b) => escapeAttr(`https://cuffscript.pages.dev${b.guidePage.url}`),
    "<!--@guide:head-->": (b) => b.guidePage.headHtml,
    "<!--@guide:toc-->": (b) => b.guidePage.navHtml,
    "<!--@guide:article-->": (b) => b.guidePage.articleHtml,
    "<!--@home:toc-->": (b) => b.home.tocHtml,
    "<!--@home:cards-->": (b) => b.home.cardsHtml,
    "<!--@home:year-->": () => String(new Date().getFullYear()), // src/home.ts writes the visitor's current year over it
    "<!--@errors:filters-->": (b) => b.errors.chipsHtml,
    "<!--@errors:list-->": (b) => b.errors.listHtml,
    "<!--@errors:count-->": (b) => String(b.errors.raised),
    "<!--@download:version-->": (b) => escapeText(b.download.version),
    "<!--@download:installer-url-->": (b) => escapeAttr(b.download.installerUrl),
    "<!--@download:installer-name-->": (b) => escapeText(b.download.installerName),
    "<!--@download:vscode-url-->": (b) => escapeAttr(b.download.vscodeUrl),
    "<!--@download:body-->": (b) => b.download.bodyHtml,
    "<!--@reference:title-->": (b) => escapeText(b.reference.title),
    "<!--@reference:description-->": (b) => escapeAttr(b.reference.description),
    "<!--@reference:url-->": (b) => escapeAttr(`https://cuffscript.pages.dev${b.reference.url}`),
    "<!--@reference:nav-->": (b) => b.reference.navHtml,
    "<!--@reference:article-->": (b) => b.reference.articleHtml,
    "<!--@examples:nav-->": (b) => b.examples.navHtml,
    "<!--@examples:article-->": (b) => b.examples.articleHtml,
    "<!--@brand:article-->": (b) => b.brand.articleHtml,
};

/**
 * Replaces the @-placeholders in a page shell. Builds lazily: only what is used.
 * pagePath: the page's URL path ("/reference/dlc/math/index.html"); the reference pages share one shell
 * (reference/index.html), as the guide's chapters do, and are told apart by it. A link to "/guide/#section", in
 * the text or in a shell, goes to the chapter that has the section. Every page also gets the pre-rendered header and the early
 * theme script (see site-header.mjs).
 */
export function applyContent(html, ctx, pagePath = "/") {
    html = applySiteChrome(html, pagePath);
    if (!html.includes('href="/guide/#') && !Object.keys(PLACEHOLDERS).some((p) => html.includes(p))) return html;
    const built = {};
    const lazy = {
        get guide() {
            return (built.guide ??= buildGuide(ctx));
        },
        get guidePage() {
            return (built.guidePage ??= buildGuidePage(lazy.guide, guideSlugFromPath(pagePath)));
        },
        get home() {
            return (built.home ??= buildHome(ctx, lazy.guide));
        },
        get errors() {
            return (built.errors ??= buildErrorsPage(ctx));
        },
        get download() {
            return (built.download ??= buildDownloadPage(ctx));
        },
        get reference() {
            return (built.reference ??= buildReferencePage(ctx, referenceSlugFromPath(pagePath)));
        },
        get examples() {
            return (built.examples ??= buildExamplesPage(ctx));
        },
        get brand() {
            return (built.brand ??= buildBrandPage(ctx));
        },
    };
    let out = html;
    for (const [placeholder, fn] of Object.entries(PLACEHOLDERS)) {
        if (out.includes(placeholder)) out = out.split(placeholder).join(fn(lazy));
    }
    return out.includes('href="/guide/#') ? resolveGuideLinks(out, lazy.guide.anchors) : out;
}
