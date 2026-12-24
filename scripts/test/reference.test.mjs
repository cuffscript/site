// The reference pages made from the engine's own docs (scripts/lib/engine-reference.mjs), the pages built
// from them (scripts/lib/reference-pages.mjs), and the promises every page of the site keeps:
// every internal link lands on a page and an id that exist, every "Open in IDE" link carries a program
// the IDE can read, and every function the engine has can be linked to.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { githubSlug, renderMarkdown, renderInline } from "../lib/markdown.mjs";
import {
    describeReferenceDiff,
    extractEngineReference,
    fencedBlocks,
    idsOf,
    readGeneratedReference,
    writeGeneratedReference,
} from "../lib/engine-reference.mjs";
import {
    buildExamplesPage,
    buildReferencePage,
    ideUrl,
    listExampleProjects,
    makeCodeLink,
    makeTryIt,
    referenceSlugFromPath,
    referenceSlugs,
    usesBlockedLibrary,
} from "../lib/reference-pages.mjs";
import { applyContent, buildHome, guideSlugs, buildGuide, loadContext } from "../lib/content.mjs";
import { ContentError } from "../lib/markdown.mjs";
import { renderChangelog } from "../lib/changelog-render.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ctx = loadContext(root);

// ---------------------------------------------------------------------------------------------------------
// The markdown converter's part

test("githubSlug gives the anchors the engine's docs link to (its tools/docs.py slugify)", () => {
    assert.equal(githubSlug("10.4 Method calls on built-in values"), "104-method-calls-on-built-in-values");
    assert.equal(githubSlug("`length`, `contains` and `index_of`"), "length-contains-and-index_of");
    assert.equal(githubSlug("2.8 The flags system"), "28-the-flags-system");
    // A tag hidden inside another is removed too, and no "<" or ">" ever reaches an id.
    assert.equal(githubSlug("<code>x</code> and <b>y</b>"), "x-and-y");
    assert.doesNotMatch(githubSlug("<scr<b>ipt>alert(1)</script> Title"), /[<>]/);
    assert.doesNotMatch(githubSlug("<<script>script>x"), /[<>]/);
    // A tag is dropped whole, as the engine's slugify drops it, so "(`<name:...>`)" leaves a trailing "-".
    assert.equal(githubSlug("23. Named capture (`<name:...>`)"), "23-named-capture-");
    assert.equal(githubSlug("v6.5.0 - 2026-12-03"), "v650---2026-12-03");
    assert.equal(githubSlug("Fehler und Größen"), "fehler-und-größen");
});

test("autoIds: a heading gets its GitHub id, repeated ones are numbered, an explicit {#id} wins", () => {
    const { html } = renderMarkdown("# Title\n\n## Errors\n\n## Errors\n\n## Errors ##\n\n## Mine {#custom}\n", { autoIds: true });
    assert.deepEqual([...idsOf(html)], ["title", "errors", "errors-1", "errors-2", "custom"]);
    assert.ok(!renderMarkdown("## Plain\n").html.includes("id="), "no ids unless asked");
});

test("vars: false leaves {{...}} alone: the engine's docs are not templates", () => {
    const { html } = renderMarkdown("Write `f\"{x}\"` or {{a.b}} as it is.\n", { vars: false });
    assert.ok(html.includes("{{a.b}}"));
    assert.throws(() => renderMarkdown("{{a.b}}\n", {}), ContentError);
});

test("codeLink: inline code links where it is described, never inside a link or a heading", () => {
    const codeLink = (t) => (t === "E4-025" ? "/errors/#E4-025" : undefined);
    const { html } = renderMarkdown("## About `E4-025`\n\nIt is `E4-025`, see [`E4-025`](/x/) or <a href=\"/y/\">`E4-025`</a>; `E9-999` is not.\n", { codeLink });
    assert.match(html, /<h2>About <code>E4-025<\/code><\/h2>/);
    assert.equal((html.match(/class="code-link"/g) ?? []).length, 1, html);
    assert.ok(html.includes('<a href="/x/"><code>E4-025</code></a>'), "an existing link keeps its own target");
    assert.ok(!/<a [^>]*>[^<]*<a /.test(html), "no link inside a link");
    assert.ok(html.includes("<code>E9-999</code>"));
    // inline-only use (tables, lists) gets the same treatment
    assert.ok(renderInline("`E4-025`", { codeLink }).startsWith('<a class="code-link"'));
});

test("tryIt: a runnable block gets the Open in IDE bar, others stay plain", () => {
    const tryIt = (fence) => (fence.flags.has("try") ? "/ide/#p=abc" : undefined);
    const { html } = renderMarkdown("```cuff try\nprint(1)\n```\n\n```cuff\nprint(2)\n```\n", { tryIt });
    assert.equal((html.match(/class="runnable"/g) ?? []).length, 1);
    assert.match(html, /<div class="runnable"><pre><code class="language-cuff">print\(1\)<\/code><\/pre><div class="runnable-bar"><a class="runnable-open" href="\/ide\/#p=abc"/);
});

// ---------------------------------------------------------------------------------------------------------
// Extraction, against a small engine checkout made here and a stand-in cuffc

/** A stand-in cuffc: a program prints what its "note: prints X" lines say, or stops with "note: raises E4-025". */
function fakeCuffc() {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "fake-cuffc-")), "cuffc.mjs");
    fs.writeFileSync(
        file,
        [
            'import fs from "node:fs";',
            'const src = fs.readFileSync(process.argv[process.argv.length - 1], "utf8");',
            "const raised = /note: raises (E\\d-\\d{3})/.exec(src);",
            'if (raised) { process.stderr.write(`ERROR: [${raised[1]}] Runtime Error at line 1, column 1\\r\\n`); process.exit(1); }',
            'for (const m of src.matchAll(/note: prints (.*)/g)) process.stdout.write(`${m[1]}\\r\\n`);',
        ].join("\n"),
    );
    return file;
}

const FENCE = "```";
const FIXTURE = {
    "docs/README.md": `# Docs

## Reference: look it up

| Page | Covers |
| :--- | :--- |
| [Language reference](reference/language.md) | The language, defined |
| [Libraries](reference/dlc/README.md) | One page per library |
| [Built-in functions](reference/builtins.md), [function index](reference/functions.md) | Both pages together |
| [Error catalogue](reference/errors.md) | Every error code |
`,
    "docs/reference/language.md": `# Language reference

See [math](dlc/math.md#functions), [the error](errors.md#e4-025), [a release](../CHANGELOG.md#v200---2026-01-02),
[nothing](nope.md), [a lost heading](builtins.md#no-such-heading), [the policy](../../SECURITY.md) and [the examples](../../examples/).
In inline code a link stays as it is: \`[a](b.md)\`.

## Types and values

## Types and values

${FENCE}cuff
note: prints hello
${FENCE}

${FENCE}output
hello
${FENCE}

${FENCE}cuff error E4-025
note: raises E4-025
${FENCE}

${FENCE}cuff
note: prints never run
${FENCE}

${FENCE}sh
see [x](y.md)
${FENCE}
`,
    "docs/reference/dlc/README.md": `# Libraries

<!-- BEGIN GENERATED: dlc-table -->
_This table is generated from the engine's library tables by \`tools/docs.py\`. Change the source, then run \`python3 tools/docs.py generate\`._

| Library | Reference |
| :--- | :--- |
| math | [math](math.md) |
<!-- END GENERATED: dlc-table -->
`,
    "docs/reference/dlc/math.md": `# \`DLC:math\`

Mathematical functions. The rest of the paragraph.

## Functions

| Function | Result |
| :--- | :--- |
| \`math_sqrt(x)\` | The square root. |
| \`math_floor(x)\`, \`math_ceil(x)\` | Round down, round up. |
`,
    "docs/reference/builtins.md": `# Built-in functions

These functions are always available. No \`use\` is needed.

| Function | Result |
| :--- | :--- |
| \`print(a, ...)\` | Writes its arguments. |
`,
    "docs/reference/functions.md": `# Function index

| Function | Library | Method |
| :--- | :--- | :--- |
| [\`math_floor\`](dlc/math.md) | \`DLC:math\` | \`floor\` |
| [\`math_sqrt\`](dlc/math.md) | \`DLC:math\` | \`sqrt\` |
| [\`print\`](builtins.md) | always available |  |
`,
    "docs/reference/errors.md": "# Errors\n\nThe site has its own page for this one.\n",
    "docs/CHANGELOG.md": `## v2.0.0 - 2026-01-02

## Description

- **Added: x.** See [the types](reference/language.md#types-and-values-1) and [a page since removed](reference/gone.md).

---

## v1.0.0 - 2026-01-01

## Description

- First.
`,
    "SECURITY.md": "# Security\n",
    "examples/README.md": "# Examples\n",
};
const META = {
    engineVersion: "2.0.0",
    coreBuiltins: ["print"],
    dlc: { math: { functions: ["math_sqrt", "math_floor", "math_ceil"] } },
    errorCodes: [{ code: "E4-025", name: "InvalidArgumentValue" }],
};
const SITE = { repo: "o/r", branch: "main" };

function fixtureEngine(changes = {}) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fake-engine-"));
    for (const [rel, text] of Object.entries({ ...FIXTURE, ...changes })) {
        fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
        fs.writeFileSync(path.join(dir, rel), text);
    }
    return dir;
}

const extracted = extractEngineReference(fixtureEngine(), META, SITE, fakeCuffc());
const page = (slug) => extracted.files[`${slug}.md`];

test("extract: every page but errors.md, in the order docs/README.md and the folder index give", () => {
    const pages = extracted.index.pages;
    assert.deepEqual(pages.map((p) => p.slug), ["language", "dlc", "dlc/math", "builtins", "functions"]);
    assert.deepEqual(pages.map((p) => p.group), ["Language", "Libraries", "Libraries", "Functions", "Functions"]);
    assert.deepEqual(pages.map((p) => p.label), ["Language reference", "Libraries", "math", "Built-in functions", "Function index"]);
    assert.equal(pages[2].library, "math");
    assert.equal(pages[0].summary, "The language, defined");
    // a row that names two pages: each page speaks for itself
    assert.equal(pages[3].summary, "These functions are always available.");
    assert.equal(pages[2].summary, "Mathematical functions.");
});

test("extract: the notes for the engine's maintainers are dropped", () => {
    assert.ok(!/GENERATED|is generated/.test(page("dlc")), page("dlc"));
    assert.ok(page("dlc").includes("| math | [math](/reference/dlc/math/) |"));
});

test("extract: links go where the target lives on this site, or to GitHub", () => {
    const md = page("language");
    assert.ok(md.includes("[math](/reference/dlc/math/#functions)"));
    assert.ok(md.includes("[the error](/errors/#E4-025)"));
    assert.ok(md.includes("[a release](/changelog/#v2.0.0)"));
    assert.ok(md.includes("[the policy](https://github.com/o/r/blob/main/SECURITY.md)"));
    assert.ok(md.includes("[the examples](https://github.com/o/r/tree/main/examples)"));
    assert.ok(md.includes("`[a](b.md)`"), "inline code is not touched");
    assert.ok(md.includes("see [x](y.md)"), "fenced code is not touched");
});

test("extract: what cannot be linked exactly is a warning, with the file and line", () => {
    const w = extracted.warnings.join("\n");
    assert.match(w, /docs\/reference\/language\.md:4: links to nope\.md, which does not exist/);
    assert.match(w, /docs\/reference\/language\.md:4: links to builtins\.md#no-such-heading, but that page has no heading or anchor "no-such-heading"/);
    assert.equal(extracted.warnings.length, 2, w);
});

test("extract: each function gets an anchor on its row, and the function index links to the row", () => {
    assert.ok(page("dlc/math").includes('| <a id="math_sqrt"></a>`math_sqrt(x)` |'));
    assert.ok(page("dlc/math").includes('| <a id="math_floor"></a><a id="math_ceil"></a>`math_floor(x)`, `math_ceil(x)` |'));
    assert.ok(page("builtins").includes('| <a id="print"></a>`print(a, ...)` |'));
    assert.ok(page("functions").includes("[`math_sqrt`](/reference/dlc/math/#math_sqrt)"));
    assert.deepEqual(extracted.index.functions.math_sqrt, { page: "dlc/math", anchor: "math_sqrt", library: "math", method: "sqrt" });
    // not in the function index: its library's page is its home
    assert.deepEqual(extracted.index.functions.math_ceil, { page: "dlc/math", anchor: "math_ceil", library: "math", method: null });
    assert.deepEqual(extracted.index.functions.print, { page: "builtins", anchor: "print", library: null, method: null });
});

test("extract: the examples the engine's docs check are run, and the ones that pass are marked try", () => {
    const fences = fencedBlocks(page("language")).map((b) => b.words.join(" "));
    assert.deepEqual(fences, ["cuff try", "output", "cuff error E4-025 try", "cuff", "sh"]);
    assert.deepEqual(extracted.index.counts, { pages: 5, examples: 2, outputs: 1 });
});

test("extract: an example that prints something else stops the sync, saying where and what", () => {
    const broken = FIXTURE["docs/reference/language.md"].replace("```output\nhello", "```output\ngoodbye");
    assert.throws(
        () => extractEngineReference(fixtureEngine({ "docs/reference/language.md": broken }), META, SITE, fakeCuffc()),
        (err) => /language\.md:\d+: the example prints something else/.test(err.message) && /"goodbye"/.test(err.message) && /"hello"/.test(err.message),
    );
});

test("extract: an example that should fail with a code but does not stops the sync", () => {
    const broken = FIXTURE["docs/reference/language.md"].replace("note: raises E4-025", "note: prints fine");
    assert.throws(() => extractEngineReference(fixtureEngine({ "docs/reference/language.md": broken }), META, SITE, fakeCuffc()), /should fail with E4-025 but it succeeded/);
});

test("extract: no copy of the changelog is kept (the browser reads it from GitHub); links into it still name the release", () => {
    assert.ok(!("changelog.md" in extracted.files));
    assert.ok(!("changelog" in extracted.index));
    assert.ok(page("language").includes("[a release](/changelog/#v2.0.0)"));
    assert.ok(!extracted.warnings.some((w) => w.includes("CHANGELOG")));
});

test("extract: written to disk and read back unchanged; a stale page is removed; a change is reported", () => {
    const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "gen-ref-")), "reference");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "stale.md"), "old\n");
    writeGeneratedReference(dir, extracted);
    const back = readGeneratedReference(dir);
    assert.ok(!("stale.md" in back.files));
    assert.deepEqual(describeReferenceDiff(back, extracted), []);
    const changed = { ...extracted, files: { ...extracted.files, "builtins.md": "# Built-in functions\n" } };
    assert.deepEqual(describeReferenceDiff(back, changed), ["reference page changed: builtins.md"]);
});

// ---------------------------------------------------------------------------------------------------------
// The committed reference (src/generated/reference/), as the site uses it

const ref = ctx.reference;

test("generated reference: it exists, and nothing in the engine's docs failed to link", () => {
    assert.ok(ref, "src/generated/reference/ is missing: run node scripts/sync-engine.mjs <engine-dir>");
    assert.equal(ref.index.engineVersion, ctx.meta.engineVersion, "reference/ and engine-meta.json come from the same engine");
    assert.deepEqual(ref.index.warnings, []);
    assert.ok(ref.index.counts.examples > 0);
});

test("generated reference: every function of the engine has a page and an anchor that exists on it", () => {
    const all = [...new Set([...ctx.meta.coreBuiltins, ...Object.values(ctx.meta.dlc).flatMap((d) => d.functions)])];
    const pageIds = new Map();
    for (const fn of all) {
        const f = ref.index.functions[fn];
        assert.ok(f, `${fn} has no page in the reference`);
        assert.ok(f.anchor, `${fn} has no row anchor on ${f.page}`);
        if (!pageIds.has(f.page)) pageIds.set(f.page, idsOf(buildReferencePage(ctx, f.page).articleHtml));
        assert.ok(pageIds.get(f.page).has(f.anchor), `/reference/${f.page}/ has no id "${f.anchor}"`);
    }
});

test("generated reference: every page renders with unique ids and a title, and the sidebar lists them all", () => {
    for (const slug of referenceSlugs(ctx)) {
        const p = buildReferencePage(ctx, slug);
        const ids = [...p.articleHtml.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
        assert.equal(new Set(ids).size, ids.length, `duplicate ids on /reference/${slug}/`);
        assert.ok(p.title && p.description, slug);
        for (const other of ref.index.pages) assert.ok(p.navHtml.includes(`href="/reference/${other.slug}/"`), `${slug}: sidebar lacks ${other.slug}`);
    }
});

test("generated reference: a library the browser refuses gets no Run bar", () => {
    const blocked = Object.keys(ctx.policy.blockedDlcs ?? {});
    for (const lib of blocked) {
        const html = buildReferencePage(ctx, `dlc/${lib}`).articleHtml;
        for (const m of html.matchAll(/<div class="runnable"><pre><code[^>]*>([\s\S]*?)<\/code>/g)) {
            assert.ok(!m[1].includes(`DLC:${lib}`), `a ${lib} example has a Run bar`);
        }
    }
    assert.ok(usesBlockedLibrary("use DLC:math, DLC:filesystem\n", { blockedDlcs: { filesystem: "x" } }));
    assert.ok(!usesBlockedLibrary('print("use DLC:filesystem")\n', { blockedDlcs: { filesystem: "x" } }));
});

test("reference pages are told apart by their path", () => {
    assert.equal(referenceSlugFromPath("/reference/index.html"), "");
    assert.equal(referenceSlugFromPath("/reference/"), "");
    assert.equal(referenceSlugFromPath("/reference/dlc/math/index.html"), "dlc/math");
    assert.equal(referenceSlugFromPath("/reference/dlc/math/"), "dlc/math");
    assert.equal(referenceSlugFromPath("/reference/dlc/"), "dlc");
});

test("codeLink: error codes, functions and libraries; not bare words, not the page itself", () => {
    const link = makeCodeLink(ctx, "dlc/string");
    const err = ctx.meta.errorCodes[0].code;
    assert.equal(link(err), `/errors/#${err}`);
    assert.equal(link("E9-998"), undefined);
    const sqrt = ref.index.functions.math_sqrt;
    assert.equal(link("math_sqrt"), `/reference/${sqrt.page}/#math_sqrt`);
    assert.equal(link("math_sqrt(16)"), `/reference/${sqrt.page}/#math_sqrt`);
    assert.equal(link("print(x)"), `/reference/${ref.index.functions.print.page}/#print`);
    assert.equal(link("print"), undefined, "a bare word is too often just a word");
    assert.equal(link("str_upper(s)"), undefined, "nothing links to the page it is on");
    assert.equal(link("DLC:math"), "/reference/dlc/math/");
    assert.equal(link("use DLC:math"), "/reference/dlc/math/");
    assert.equal(link("DLC:string"), undefined);
    assert.equal(link("x = 1"), undefined);
});

// ---------------------------------------------------------------------------------------------------------
// The IDE links and the examples

const decode = (href) => JSON.parse(Buffer.from(href.slice(href.indexOf("#p=") + 3), "base64url").toString("utf8"));

test("ideUrl carries the project the IDE's share links carry, and the IDE reads it back", async () => {
    const files = [{ path: "main.cuff", content: 'print("한글 ✓")\n' }, { path: "lib/x.cuff", content: "func f() do:\nend\n" }];
    const url = ideUrl(files);
    assert.match(url, /^\/ide\/#p=[A-Za-z0-9_-]+$/);
    assert.deepEqual(decode(url), { files, activeFile: "main.cuff", stdin: "" });
    let state;
    try {
        state = await import("../../src/ide/state.ts");
    } catch {
        return; // a Node without TypeScript support: the format is still checked above
    }
    assert.deepEqual(state.decodeProjectHash(url.slice(url.indexOf("#"))), { files, activeFile: "main.cuff", stdin: "" });
    assert.equal(state.decodeProjectHash("#p=not-base64!"), null);
    assert.equal(state.decodeProjectHash(""), null);
});

test("tryIt: our pages run what check-engine runs; the reference runs what the sync marked", () => {
    const content = makeTryIt(ctx, "content");
    const fence = (flags) => ({ lang: "cuff", flags: new Set(flags), attrs: {} });
    assert.ok(content(fence([]), "print(1)"));
    assert.equal(content(fence(["fragment"]), "print(1)"), undefined);
    assert.equal(content(fence(["skip"]), "print(1)"), undefined);
    assert.equal(content({ lang: "text", flags: new Set(), attrs: {} }, "x"), undefined);
    const reference = makeTryIt(ctx, "reference");
    assert.equal(reference(fence([]), "print(1)"), undefined);
    assert.deepEqual(decode(reference(fence(["try"]), "print(1)")).files, [{ path: "main.cuff", content: "print(1)\n" }]);
});

test("examples page: the same projects as the IDE's menu (src/examples/discover.ts), each with a working IDE link", async () => {
    const labels = JSON.parse(fs.readFileSync(path.join(root, "src/examples/labels.json"), "utf8"));
    const projects = listExampleProjects(path.join(root, "src/examples"), labels);
    let discover;
    try {
        discover = await import("../../src/examples/discover.ts");
    } catch {
        discover = null;
    }
    if (discover) {
        const raw = {};
        const walk = (rel) => {
            for (const e of fs.readdirSync(path.join(root, "src/examples", rel), { withFileTypes: true })) {
                const child = rel ? `${rel}/${e.name}` : e.name;
                if (e.isDirectory()) walk(child);
                else if (e.name.endsWith(".cuff")) raw[`./${child}`] = fs.readFileSync(path.join(root, "src/examples", child), "utf8");
            }
        };
        walk("");
        const ide = discover.buildExamples(raw, labels);
        assert.deepEqual(projects.map(({ id, label, entryPath, files }) => ({ id, label, entryPath, files })), ide);
    }
    const page = buildExamplesPage(ctx);
    assert.equal(page.count, projects.length);
    for (const p of projects) {
        const card = page.articleHtml.slice(page.articleHtml.indexOf(`id="${p.id}"`));
        const href = /class="runnable-open" href="([^"]+)"/.exec(card)?.[1];
        assert.ok(href, `${p.id} has no IDE link`);
        assert.deepEqual(decode(href.replace(/&amp;/g, "&")), { files: p.files, activeFile: "main.cuff", stdin: "" });
        assert.ok(p.description, `${p.id} has no description (its first lines should be note: comments)`);
    }
});

// ---------------------------------------------------------------------------------------------------------
// Every internal link of the whole site lands on a page and an id that exist

const SHELLS = {
    "/": "index.html",
    "/guide/": "guide/index.html",
    "/errors/": "errors/index.html",
    "/download/": "download/index.html",
    "/changelog/": "changelog/index.html",
    "/examples/": "examples/index.html",
    "/brand/": "brand/index.html",
    "/thanks/": "thanks/index.html",
    "/status/": "status/index.html",
    "/404.html": "404.html",
};

// The real engine's changelog, if one is around (a sibling checkout or $CUFFSCRIPT_ENGINE): /changelog/ is
// rendered from it the way the browser renders it, so the links in it and into it are checked too.
const REAL_CHANGELOG = [process.env.CUFFSCRIPT_ENGINE, path.join(root, "../cuffscript"), path.join(root, "../cuffscript-main")]
    .filter(Boolean)
    .map((d) => path.join(d, "docs/CHANGELOG.md"))
    .find((f) => fs.existsSync(f));

function changelogData() {
    return {
        site: ctx.site,
        pages: ref.index.pages,
        functions: ref.index.functions,
        errorCodes: ctx.meta.errorCodes.map((e) => e.code),
        libraries: ref.index.pages.filter((p) => p.library).map((p) => p.library),
    };
}

test("site: a damaged address is shown as it is instead of stopping the page", async (t) => {
    let decodeAddress;
    try {
        ({ decodeAddress } = await import("../../src/ui/decode.ts"));
    } catch {
        return t.skip("this Node cannot import TypeScript");
    }
    assert.equal(decodeAddress("a%20b"), "a b");
    for (const bad of ["%", "/no%E0page"]) assert.equal(decodeAddress(bad), bad);
});

test("site: every table is in a box that scrolls, so a wide one cannot widen the page on a phone", () => {
    for (const [url, html] of renderSite()) {
        for (const m of html.matchAll(/<table\b/g)) {
            assert.match(html.slice(Math.max(0, m.index - 40), m.index), /<div class="table-(?:scroll|fit)">$/, `${url}: ${html.slice(m.index, m.index + 160)}`);
        }
    }
    const css = fs.readFileSync(path.join(root, "src/styles/base.css"), "utf8");
    assert.match(css, /\nbody \{[^}]*overflow-wrap: break-word;/, "a long word has to break");
    assert.doesNotMatch(css, /grid-template-columns: 1fr;[^}]*\}\s*\.guide-toc/, "a 1fr column grows with its content; minmax(0, 1fr) does not");
});

function renderSite() {
    const pages = new Map();
    for (const [url, shell] of Object.entries(SHELLS)) pages.set(url, applyContent(fs.readFileSync(path.join(root, shell), "utf8"), ctx, `${url}index.html`));
    if (REAL_CHANGELOG) {
        const { navHtml, articleHtml } = renderChangelog(fs.readFileSync(REAL_CHANGELOG, "utf8"), changelogData());
        const html = pages.get("/changelog/");
        pages.set("/changelog/", html.replace('aria-label="Releases"></nav>', `aria-label="Releases">${navHtml}</nav>`).replace("</article>", `${articleHtml}</article>`));
    }
    const referenceShell = fs.readFileSync(path.join(root, "reference/index.html"), "utf8");
    for (const slug of referenceSlugs(ctx)) {
        const url = slug ? `/reference/${slug}/` : "/reference/";
        pages.set(url, applyContent(referenceShell, ctx, `${url}index.html`));
    }
    const guideShell = fs.readFileSync(path.join(root, "guide/index.html"), "utf8");
    for (const slug of guideSlugs(root).filter(Boolean)) pages.set(`/guide/${slug}/`, applyContent(guideShell, ctx, `/guide/${slug}/index.html`));
    pages.set("/ide/", fs.readFileSync(path.join(root, "ide/index.html"), "utf8"));
    return pages;
}

test("every internal link on every page lands on a page that exists, and on an id that page has", () => {
    const pages = renderSite();
    const ids = new Map([...pages].map(([url, html]) => [url, idsOf(html)]));
    const problems = [];
    let checked = 0;
    for (const [url, html] of pages) {
        for (const m of html.matchAll(/\shref="([^"]*)"/g)) {
            const href = m[1].replace(/&amp;/g, "&");
            if (/^(https?:|mailto:)/.test(href) || href.startsWith("/ide/#p=") || /^\/[^#]*\.\w+$/.test(href.split("#")[0])) continue;
            const [pathPart, anchor] = href.split("#");
            const target = pathPart === "" ? url : pathPart;
            checked++;
            if (!pages.has(target)) problems.push(`${url}: links to ${href}, which is not a page`);
            // Without an engine checkout the changelog's releases are not here to check against.
            else if (anchor && !(target === "/changelog/" && !REAL_CHANGELOG) && !ids.get(target).has(decodeURIComponent(anchor)))
                problems.push(`${url}: links to ${href}, but ${target} has no id "${anchor}"`);
        }
    }
    assert.ok(checked > 1000, `only ${checked} links checked`);
    assert.deepEqual(problems, []);
});

test("every Open in IDE link on the site carries a project the IDE can open", () => {
    const pages = renderSite();
    let count = 0;
    for (const [url, html] of pages) {
        for (const m of html.matchAll(/href="(\/ide\/#p=[^"]+)"/g)) {
            const project = decode(m[1]);
            assert.ok(Array.isArray(project.files) && project.files.length > 0, url);
            assert.ok(project.files.some((f) => f.path === project.activeFile), url);
            assert.ok(project.files.every((f) => typeof f.content === "string" && f.content.endsWith("\n")), url);
            count++;
        }
    }
    assert.ok(count > 100, `only ${count} runnable programs on the site`);
});

// ---------------------------------------------------------------------------------------------------------
// The home page's "links" card

test("home: the links card makes one tile per '### [Title](/url)', and the tiles hold no other link", () => {
    const home = buildHome(ctx, buildGuide(ctx));
    const tiles = [...home.cardsHtml.matchAll(/<a class="home-link" href="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(tiles, ["/ide/", "/guide/", "/reference/", "/examples/", "/errors/", "/download/"]);
    const section = home.cardsHtml.slice(home.cardsHtml.indexOf('id="explore"'), home.cardsHtml.indexOf("</section>", home.cardsHtml.indexOf('id="explore"')));
    assert.equal((section.match(/<a /g) ?? []).length, tiles.length, "a link inside a tile");

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "site-links-"));
    fs.cpSync(path.join(root, "content"), path.join(dir, "content"), { recursive: true });
    fs.cpSync(path.join(root, "src"), path.join(dir, "src"), { recursive: true });
    const file = path.join(dir, "content/home/03-explore.md");
    const original = fs.readFileSync(file, "utf8");
    fs.writeFileSync(file, original.replace("Write and run programs", "Write and run [programs](/x/)"));
    assert.throws(() => buildHome(loadContext(dir), buildGuide(loadContext(dir))), /holds a link/);
    fs.writeFileSync(file, original.replace("### [Learn the language](/guide/)", "### Learn the language"));
    assert.throws(() => buildHome(loadContext(dir), buildGuide(loadContext(dir))), /needs a title of the form/);
});

// ---------------------------------------------------------------------------------------------------------
// The search box of the reference overview (src/referenceSearch.ts, the real TypeScript)

test("search: a name, a method name, a name without its library prefix, an error code in any spelling", async (t) => {
    let search;
    try {
        search = await import("../../src/referenceSearch.ts");
    } catch {
        return t.skip("this Node cannot import TypeScript");
    }
    const html = buildReferencePage(ctx, "").articleHtml;
    const items = JSON.parse(/<script type="application\/json" id="ref-search-data">([\s\S]*?)<\/script>/.exec(html)[1]);
    const first = (q) => search.searchReference(items, q)[0];
    assert.equal(first("str_upper").t, "str_upper");
    assert.equal(first("upper").t, "str_upper", "found by its method name");
    assert.equal(first("sqrt").t, "math_sqrt", "found without its library prefix");
    assert.equal(first("STR UPPER").t, "str_upper", "case, spaces and _ are ignored");
    const code = ctx.docs.errors.find((e) => !e.reserved);
    assert.equal(first(code.code.toLowerCase().replace("-", "")).t, code.code);
    assert.equal(first(code.name).t, code.code, "an error is found by its name");
    assert.equal(first("pattern syntax").k, "page");
    assert.deepEqual(search.searchReference(items, "   "), []);
    assert.deepEqual(search.searchReference(items, "zzzz-no-such-thing"), []);
    assert.ok(search.searchReference(items, "a", 5).length === 5, "the limit holds");
    // every result leads somewhere the site has
    for (const item of items) assert.match(item.u, /^\/(reference|errors)\//);
});
