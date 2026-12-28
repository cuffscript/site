// Invariants of the generated pages, checked against the REAL content/ folder.
// These are the promises the rest of the site (guide.ts scrollspy, home.ts hooks,
// the generated reference tables) depends on - a typo in a .md file fails here,
// with a message, instead of silently shipping a broken page.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { applyContent, buildDownloadPage, buildGuide, buildHome, buildVars, guideSlugs, loadContext } from "../lib/content.mjs";
import { buildGuidePage, buildGuideSearch, guideSlugFromPath, resolveGuideLinks, stripTags } from "../lib/guide-pages.mjs";
import { applySiteChrome } from "../lib/site-header.mjs";
import { ContentError } from "../lib/markdown.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ctx = loadContext(root);
const guide = buildGuide(ctx);
const home = buildHome(ctx, guide);
const ids = (html, tag) => [...html.matchAll(new RegExp(`<${tag}[^>]*\\sid="([^"]+)"`, "g"))].map((m) => m[1]);
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

const guideHtml = guide.groups.map((g) => g.html).join("\n");
const chapterPages = guide.groups.map((g) => [g, buildGuidePage(guide, g.slug)]);

test("guide: section ids are unique in the whole guide, and the overview and each chapter's sidebar list them", () => {
    const sectionIds = ids(guideHtml, "section");
    assert.equal(new Set(sectionIds).size, sectionIds.length, "duplicate section ids");
    const overview = [...buildGuidePage(guide, "").articleHtml.matchAll(/<li><a href="\/guide\/([a-z-]+)\/#([^"]+)"/g)];
    assert.deepEqual(overview.map((m) => m[2]), sectionIds);
    for (const [, slug, id] of overview) assert.equal(guide.anchors.get(id), slug);
    for (const [g, page] of chapterPages) {
        assert.deepEqual([...page.navHtml.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]), ids(g.html, "section"), g.slug);
        const all = [...page.articleHtml.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
        assert.equal(new Set(all).size, all.length, `${g.slug}: an id is used twice on the page`);
    }
});

test("guide: every file is a chapter with a page of its own, a title, a lead and a way to the next", () => {
    const files = fs.readdirSync(path.join(root, "content/guide")).filter((f) => f.endsWith(".md") && !f.startsWith("_"));
    assert.equal(guide.groups.length, files.length);
    assert.deepEqual(guideSlugs(root), ["", ...guide.groups.map((g) => g.slug)]);
    chapterPages.forEach(([g, page], i) => {
        assert.ok(g.sections.length > 0, g.file);
        assert.match(page.articleHtml, /<h1>[^<]+<\/h1>\n<p class="guide-lead">[^<]/, g.slug);
        assert.ok(page.title.startsWith(g.title), g.slug);
        assert.ok(page.description.length > 20, g.slug);
        assert.equal((page.navHtml.match(/aria-current="page"/g) ?? []).length, 1);
        const next = guide.groups[i + 1];
        if (next) assert.ok(page.articleHtml.includes(`class="ref-pager-next" href="/guide/${next.slug}/"`), g.slug);
    });
    assert.match(buildGuidePage(guide, "").articleHtml, /^<h1>[^<]+<\/h1>\n<p class="guide-lead">/);
    assert.throws(() => buildGuidePage(guide, "nope"), /no guide chapter/);
});

test("guide: the page's address says which chapter it is", () => {
    for (const p of ["/guide/", "/guide/index.html", "/", "", undefined]) assert.equal(guideSlugFromPath(p), "", String(p));
    for (const p of ["/guide/classes/", "/guide/classes/index.html", "guide/classes", "C:\\x\\guide\\classes\\index.html"]) assert.equal(guideSlugFromPath(p), "classes", p);
});

test("guide: a link to a section goes to its chapter, and an old /guide/#section address is sent there", () => {
    const anchors = new Map([["a", "one"], ["b", "two"]]);
    assert.equal(resolveGuideLinks('<a href="#a"><a href="#b"><a href="/guide/#b"><a href="#own">', anchors, "one"), '<a href="#a"><a href="/guide/two/#b"><a href="/guide/two/#b"><a href="#own">');
    assert.equal(resolveGuideLinks('<a class="x" href="/guide/#a"><a href="#b">', anchors), '<a class="x" href="/guide/one/#a"><a href="#b">');

    const { headHtml } = buildGuidePage(guide, "");
    assert.ok(headHtml.startsWith("<script>") && headHtml.endsWith("</script>"));
    const script = headHtml.slice("<script>".length, -"</script>".length);
    assert.ok(!script.includes("</"), "nothing in the data can end the script");
    const open = (hash) => {
        let to = null;
        vm.runInNewContext(script, { location: { hash, replace: (u) => (to = u) }, decodeURIComponent });
        return to;
    };
    for (const [id, slug] of guide.anchors) assert.equal(open(`#${id}`), `/guide/${slug}/#${id}`);
    for (const hash of ["", "#", "#nothing-here", "#%"]) assert.equal(open(hash), null, hash);
    assert.equal(buildGuidePage(guide, "classes").headHtml, "");
});

test("guide: no tag is left, or formed again, when tags are removed", () => {
    assert.equal(stripTags("<p>a <code>b</code>c</p><p>d</p>"), " a bc  d ");
    for (const evil of ["<scr<script>ipt>alert(1)</scr</script>ipt>", "<<b>script>x", "a <script", "<", "<SCRIPT\n>x</SCRIPT x>"]) assert.ok(!stripTags(evil).includes("<"), evil);
    // A summary's own "<" is text: the page's description must carry it escaped.
    const evil = { ...guide, groups: guide.groups.map((g, i) => (i ? g : { ...g, summary: "&lt;script&gt;alert(1)&lt;/script&gt; &quot; onload=x" })) };
    const shell = applyContent('<meta name="description" content="<!--@guide:description-->" />', ctx, `/guide/${guide.groups[0].slug}/index.html`);
    assert.match(shell, /^<meta name="description" content="[^"<>]+" \/>$/);
    assert.equal(buildGuidePage(evil, guide.groups[0].slug).description, '<script>alert(1)</script> " onload=x');
});

test("guide search: every section is found under its own address, as plain text", () => {
    const items = buildGuideSearch(guide);
    const pageIds = new Map(guide.groups.map((g) => [g.slug, new Set([...g.html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]))]));
    for (const id of ids(guideHtml, "section")) assert.ok(items.some((i) => i.u.endsWith(`/#${id}`)), id);
    for (const i of items) {
        const [, slug, id] = /^\/guide\/([a-z-]+)\/#(.+)$/.exec(i.u);
        assert.ok(pageIds.get(slug).has(id), i.u);
        assert.ok(i.t, i.u);
        assert.doesNotMatch(i.x, /<\/?(?:p|div|code|a|table|td)\b|&(?:lt|gt|amp);|Open in IDE/, i.u);
    }
});

test("guide search: every word must match, headings come first, and the snippet marks the words", async (t) => {
    let searchGuide;
    try {
        ({ searchGuide } = await import("../../src/guideSearch.ts"));
    } catch {
        return t.skip("this Node cannot import TypeScript");
    }
    const items = [
        { t: "Loops", c: "Control flow", u: "/1", x: "Sorting is in another place. A loop repeats." },
        { t: "Sorting a list", c: "Cookbook", u: "/2", x: "Use sort." },
        { t: "Text", c: "Basics", u: "/3", x: `${"word ".repeat(60)}needle in here` },
    ];
    const urls = (q) => searchGuide(items, q).map((h) => h.item.u);
    assert.deepEqual(urls("sorting"), ["/2", "/1"]);
    assert.deepEqual(urls("sort  LOOP"), ["/1"]);
    assert.deepEqual(urls("cookbook"), ["/2"]);
    assert.deepEqual(urls("sorting zebra"), []);
    assert.deepEqual(urls("   "), []);
    const snippet = searchGuide(items, "needle")[0].snippet;
    assert.equal(snippet[0][0], "…");
    assert.deepEqual(snippet.filter(([, m]) => m), [["needle", true]]);
    // The real guide: a topic's own section is the first hit.
    const real = buildGuideSearch(guide);
    assert.match(searchGuide(real, "inheritance")[0].item.u, /^\/guide\/classes\//);
    assert.match(searchGuide(real, "DLC:csv")[0].item.u, /#dlc-csv$/);
    assert.ok(searchGuide(real, "or_else").length > 3);
});

test("code is always escaped: no raw '<' ever appears inside a <pre><code> block", () => {
    for (const html of [guideHtml, home.cardsHtml]) {
        for (const m of html.matchAll(/<pre[^>]*><code[^>]*>([\s\S]*?)<\/code><\/pre>/g)) {
            assert.ok(!m[1].includes("<"), `unescaped '<' in code block: ${m[1].slice(0, 80)}`);
        }
    }
});

test("regression: the named-capture example renders as text, not as <year:...> elements", () => {
    assert.ok(guideHtml.includes("&lt;year:[num]4&gt;-&lt;month:[num]2&gt;-&lt;day:[num]2&gt;"));
    assert.ok(!/<year|<month|<day/.test(guideHtml));
});

test("no template syntax leaks into the output ({{...}} or @-placeholders)", () => {
    for (const html of [guideHtml, ...chapterPages.map(([, p]) => p.navHtml + p.title + p.description), home.cardsHtml, home.tocHtml]) {
        assert.ok(!/\{\{[\w.:-]+\}\}/.test(html), "unreplaced {{...}}");
        assert.ok(!html.includes("<!--@"), "unreplaced placeholder");
    }
});

test("generated DLC reference lists every library and every function once per library that has it", () => {
    const ref = guideHtml.slice(guideHtml.indexOf(">Full function list</h3>"));
    const table = ref.slice(0, ref.indexOf("</table>"));
    // length / contains / index_of are registered by several libraries on purpose,
    // so a function must appear once for EACH library that lists it.
    const libsWith = (fn) => Object.values(ctx.meta.dlc).filter((d) => d.functions.includes(fn)).length;
    for (const [dlc, info] of Object.entries(ctx.meta.dlc)) {
        assert.ok(table.includes(`<code>DLC:${dlc}</code>`), `missing library ${dlc}`);
        for (const fn of info.functions) {
            assert.equal(table.split(`<code>${fn}</code>`).length - 1, libsWith(fn), `${fn} listed the wrong number of times`);
        }
    }
});

test("generated error-code table lists every engine error code", () => {
    const details = guideHtml.match(/<details>[\s\S]*?<\/details>/)?.[0] ?? "";
    for (const e of ctx.meta.errorCodes) assert.ok(details.includes(`<code>${e.code}</code>`), e.code);
});

test("blocked libraries are flagged in the generated reference (so the guide never promises them)", () => {
    for (const name of Object.keys(ctx.policy.blockedDlcs)) {
        assert.match(guideHtml, new RegExp(`<code>DLC:${name}</code><br /><em>Blocked in this browser IDE</em>`));
    }
});

test("home: exactly one hero, unique card ids, sidebar links match the cards", () => {
    assert.equal((home.cardsHtml.match(/home-card-hero/g) ?? []).length, 1);
    const cardIds = ids(home.cardsHtml, "section");
    assert.equal(new Set(cardIds).size, cardIds.length);
    const tocTargets = [...home.tocHtml.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(tocTargets, cardIds);
});

test("home: the hooks home.ts / newsFeed.ts look up by id exist", () => {
    for (const id of ["news-list", "news-state", "icon-play"]) {
        assert.ok(home.cardsHtml.includes(`id="${id}"`), `missing #${id} (the page script needs it)`);
    }
});

test("home: the docs grid is derived from the guide and every link lands on a real chapter", () => {
    const items = [...home.cardsHtml.matchAll(/class="home-docs-item" href="\/guide\/([^"/]+)\/"/g)].map((m) => m[1]);
    assert.equal(items.length, guide.groups.filter((g) => g.showOnHome).length);
    for (const slug of items) assert.ok(guide.groups.some((g) => g.slug === slug), `docs grid points at missing chapter ${slug}`);
});

test("home: counts shown in the text come from the real data, not from memory", () => {
    const tour = home.cardsHtml;
    assert.ok(tour.includes(`${Object.keys(ctx.meta.dlc).length} libraries`), "DLC count");
    assert.ok(tour.includes(Object.keys(ctx.meta.dlc).join(", ")), "DLC list");
    const exampleCount = fs.readdirSync(path.join(root, "src/examples")).filter((n) => /^\d+_/.test(n)).length;
    assert.ok(tour.includes(`${exampleCount} complete programs that cover the language`), "example count");
});

test("page shells still contain every placeholder, and applying content removes them all", () => {
    for (const [file, marks] of [
        ["index.html", ["<!--@home:toc-->", "<!--@home:cards-->"]],
        ["guide/index.html", ["<!--@guide:toc-->", "<!--@guide:article-->"]],
        ["download/index.html", ["<!--@download:installer-url-->", "<!--@download:body-->"]],
    ]) {
        const shell = read(file);
        for (const m of marks) assert.ok(shell.includes(m), `${file} lost ${m}`);
        const out = applyContent(shell, ctx);
        assert.ok(!out.includes("<!--@"), `${file}: placeholder left behind`);
        assert.ok(out.includes('<script type="module"'), `${file}: lost its script tag`);
    }
});

test("download: the installer link follows the engine version", () => {
    const page = buildDownloadPage(ctx);
    const v = ctx.meta.engineVersion;
    assert.equal(page.installerUrl, `https://github.com/${ctx.site.repo}/releases/download/v${v}/cuffscript-${v}-windows-x64-setup.exe`);
    const out = applyContent(read("download/index.html"), ctx);
    assert.ok(out.includes(`href="${page.installerUrl}"`), "the download button links to the installer");
    assert.ok(!page.bodyHtml.includes("{{"), "a variable was left unfilled");
});

test("pages without placeholders get only the header and the theme script (e.g. the IDE page)", () => {
    const ide = read("ide/index.html");
    assert.equal(applyContent(ide, ctx, "/ide/index.html"), applySiteChrome(ide, "/ide/index.html"));
});

test("authoring mistakes fail the build with file:line, not silently", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "content-bad-"));
    fs.cpSync(path.join(root, "src"), path.join(dir, "src"), { recursive: true });
    fs.cpSync(path.join(root, "content"), path.join(dir, "content"), { recursive: true });
    const bad = (rel, fn) => {
        const f = path.join(dir, rel);
        const before = fs.readFileSync(f, "utf8");
        fs.writeFileSync(f, fn(before));
        try {
            return assert.throws(() => buildHome(loadContext(dir), buildGuide(loadContext(dir))), ContentError);
        } finally {
            fs.writeFileSync(f, before);
        }
    };
    bad("content/home/03-why.md", (s) => `${s}\n{{engine.noSuchThing}}\n`);
    bad("content/guide/04-functions.md", (s) => s.replace("{#functions}", "{#async}")); // duplicate id
    bad("content/guide/02-syntax.md", (s) => `${s}\n\`\`\`cuff\nnever closed\n`);
    bad("content/home/30-tour.md", (s) => s.replace("id: tour", "type: weird\nid: tour"));
});

test("{{error.Name}} prints the engine's own tag, and the guide uses it instead of hand-typed codes", () => {
    const tag = ctx.meta.errorCodes.find((e) => e.name === "DivisionByZero").code;
    assert.equal(buildVars(ctx)["error.DivisionByZero"], tag);
    assert.ok(guideHtml.includes(tag), "the guide shows the tag somewhere");
    for (const f of fs.readdirSync(path.join(root, "content/guide")).filter((n) => n.endsWith(".md"))) {
        assert.doesNotMatch(read(`content/guide/${f}`), /\bE\d-\d{3}\b|\bE\d{4}\b/, `${f}: type {{error.Name}} instead of a literal code`);
    }
});

test("home: the highlights card is a grid of tiles, each with a title", () => {
    const tiles = [...home.cardsHtml.matchAll(/<article class="home-feature">\n<h3>([^<]+)<\/h3>/g)].map((m) => m[1]);
    assert.ok(tiles.length >= 3, "several tiles");
    assert.ok(tiles.includes("Mistakes found before the run"));
    assert.ok(home.cardsHtml.includes('<div class="home-features">'));
});

test("home: the FAQ card is a list of questions that open on click, and the playground card is gone", () => {
    const questions = [...home.cardsHtml.matchAll(/<details class="faq-item">\n<summary>([^<]+)<\/summary>/g)].map((m) => m[1]);
    assert.ok(questions.length >= 8, "many questions");
    assert.ok(questions.includes("Why does counting start at 1?"));
    assert.ok(!home.cardsHtml.includes("try-code"));
});
