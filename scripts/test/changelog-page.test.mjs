// /changelog/ is rendered in the browser from the engine's docs/CHANGELOG.md on GitHub, by
// scripts/lib/changelog-render.mjs. These tests run that same module.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseChangelog, renderChangelog } from "../lib/changelog-render.mjs";
import { idsOf } from "../lib/engine-reference.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const DATA = {
    site: { repo: "o/r", branch: "main" },
    pages: [
        { slug: "language", source: "docs/reference/language.md" },
        { slug: "dlc/math", source: "docs/reference/dlc/math.md" },
    ],
    functions: { math_sqrt: { page: "dlc/math", anchor: "math_sqrt" }, print: { page: "builtins", anchor: "print" } },
    errorCodes: ["E4-025"],
    libraries: ["math"],
};

const CHANGELOG = `# Changelog

Every release, newest first. See [the guide](guide/README.md).

## v2.0.0 - 2026-01-02

## Description

- **Added: x.** See [the types](reference/language.md#types), [\`math_sqrt\`](reference/dlc/math.md), [the error](reference/errors.md#e4-025),
  [the policy](../SECURITY.md), [the older release](#v100---2026-01-01) and [the web](https://example.com/).
- \`math_sqrt(x)\` and \`E4-025\` link themselves; \`print\` alone does not. 2<sup>53</sup> stays.

---

## v1.0.0 - 2026-01-01

## Description

- First.
`;

const rendered = renderChangelog(CHANGELOG, DATA);
const release = (v) => {
    const html = rendered.articleHtml;
    const start = html.indexOf(`id="v${v}"`);
    return html.slice(start, html.indexOf("</section>", start));
};

test("every release is a section with the id v<version>, newest first, and the id GitHub gives its heading", () => {
    assert.equal(rendered.releases, 2);
    assert.equal(rendered.latest, "2.0.0");
    const ids = [...rendered.articleHtml.matchAll(/<section class="guide-section cl-release" id="([^"]+)">/g)].map((m) => m[1]);
    assert.deepEqual(ids, ["v2.0.0", "v1.0.0"]);
    const all = idsOf(rendered.articleHtml);
    assert.ok(all.has("v200---2026-01-02") && all.has("v100---2026-01-01"), [...all].join(" "));
    assert.ok(!rendered.articleHtml.includes("Description"));
});

test("the sidebar lists the releases by major version", () => {
    assert.match(rendered.navHtml, /<h2>Version 2<\/h2>\n<a href="#v2\.0\.0">2\.0\.0 <span class="cl-nav-date">2026-01-02<\/span><\/a>/);
    assert.match(rendered.navHtml, /<h2>Version 1<\/h2>/);
});

test("links go where the target lives on this site; other files are linked as they were in the release's tag", () => {
    const v2 = release("2.0.0");
    assert.ok(v2.includes('href="/reference/language/#types"'), v2);
    assert.ok(v2.includes('href="/reference/dlc/math/#math_sqrt"'), "a link to a function's page lands on its row");
    assert.ok(v2.includes('href="/errors/#E4-025"'));
    assert.ok(v2.includes('href="https://github.com/o/r/blob/v2.0.0/SECURITY.md"'));
    assert.ok(v2.includes('href="#v1.0.0"'), "a link to another release stays on this page");
    assert.ok(v2.includes('href="https://example.com/"'));
    // the intro is not a release: it links to the branch
    assert.ok(rendered.articleHtml.includes('href="https://github.com/o/r/blob/main/docs/guide/README.md"'));
});

test("inline code links itself as everywhere on the site", () => {
    const v2 = release("2.0.0");
    assert.ok(v2.includes('<a class="code-link" href="/reference/dlc/math/#math_sqrt"><code>math_sqrt(x)</code></a>'));
    assert.ok(v2.includes('<a class="code-link" href="/errors/#E4-025"><code>E4-025</code></a>'));
    assert.ok(v2.includes("<code>print</code>") && !v2.includes('href="/reference/builtins/#print"'));
    assert.ok(v2.includes("2<sup>53</sup>"));
});

test("the fetched text cannot add markup: raw HTML is escaped and unsafe links lose their target", () => {
    const evil = `## v9.9.9 - 2026-01-01

<script>alert(1)</script>

- <img src=x onerror=alert(1)> <a href="javascript:alert(1)">a</a> <sup onclick="x">y</sup>
- [click](javascript:alert(1)) [data](data:text/html,x) and \`<b>\`

### <img src=x onerror=alert(2)>
`;
    const html = renderChangelog(evil, DATA).articleHtml;
    // No real element, event attribute or script link: what is left is text.
    assert.doesNotMatch(html, /<(?:script|img)\b|<[a-z][^>]*\s(?:on\w+=|href="(?:javascript|data):)/i);
    assert.ok(html.includes("&lt;script&gt;"));
    assert.ok(html.includes("<code>&lt;b&gt;</code>"));
});

test("a changelog without releases is an error, which the page shows as a link to GitHub", () => {
    assert.throws(() => renderChangelog("# Changelog\n\nnothing yet\n", DATA), /no releases/);
    assert.deepEqual(parseChangelog("").releases, []);
});

test("the shell has no copy of the changelog, a loading line and a link for readers without JavaScript", () => {
    const shell = fs.readFileSync(path.join(root, "changelog/index.html"), "utf8");
    assert.match(shell, /id="cl-state"/);
    assert.match(shell, /<noscript>[\s\S]*docs\/CHANGELOG\.md[\s\S]*<\/noscript>/);
    assert.doesNotMatch(shell, /<!--@changelog:/);
    assert.ok(!fs.existsSync(path.join(root, "src/generated/reference/changelog.md")));
});

// The real engine's changelog, if one is around (a sibling checkout or $CUFFSCRIPT_ENGINE).
const real = [process.env.CUFFSCRIPT_ENGINE, path.join(root, "../cuffscript"), path.join(root, "../cuffscript-main")]
    .filter(Boolean)
    .map((d) => path.join(d, "docs/CHANGELOG.md"))
    .find((f) => fs.existsSync(f));

test("the engine's real changelog renders, one section per release", { skip: !real && "no engine checkout found" }, () => {
    const text = fs.readFileSync(real, "utf8");
    const index = JSON.parse(fs.readFileSync(path.join(root, "src/generated/reference/index.json"), "utf8"));
    const meta = JSON.parse(fs.readFileSync(path.join(root, "src/generated/engine-meta.json"), "utf8"));
    const out = renderChangelog(text, {
        site: JSON.parse(fs.readFileSync(path.join(root, "src/siteConfig.json"), "utf8")),
        pages: index.pages,
        functions: index.functions,
        errorCodes: meta.errorCodes.map((e) => e.code),
        libraries: index.pages.filter((p) => p.library).map((p) => p.library),
    });
    const versions = [...text.matchAll(/^## v(\d+\.\d+\.\d+)/gm)].map((m) => m[1]);
    assert.equal(out.releases, versions.length);
    assert.equal(out.latest, versions[0]);
    assert.doesNotMatch(out.articleHtml, /<script|href="javascript:/i);
});
