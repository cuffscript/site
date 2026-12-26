// /brand/ shows the engine repository's logo files by name (scripts/lib/brand.mjs), and /thanks/ renders its
// THANKS.md in the browser (scripts/lib/thanks-render.mjs, the module these tests run).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BRAND_ASSETS, brandFiles, buildBrandPage } from "../lib/brand.mjs";
import { renderThanks } from "../lib/thanks-render.mjs";
import { loadContext } from "../lib/content.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ctx = loadContext(root);
const engine = [process.env.CUFFSCRIPT_ENGINE, path.join(root, "../cuffscript"), path.join(root, "../cuffscript-main")]
    .filter(Boolean)
    .find((d) => fs.existsSync(path.join(d, "engine")));

test("brand: every logo file the page names is in the engine's assets/", { skip: !engine && "no engine checkout found" }, () => {
    const missing = brandFiles().filter((f) => !fs.existsSync(path.join(engine, "assets", f)));
    assert.deepEqual(missing, []);
});

test("brand: each form is shown from GitHub and offered in every format, and the colours are listed", () => {
    const html = buildBrandPage(ctx).articleHtml;
    const raw = `https://raw.githubusercontent.com/${ctx.site.repo}/${ctx.site.branch}/assets/`;
    for (const a of BRAND_ASSETS) {
        assert.ok(html.includes(`<img src="${raw}${a.files[0][0]}"`), a.id);
        for (const [file] of a.files) assert.ok(html.includes(`href="${raw}${file}"`), file);
    }
    assert.match(html, /#008f6b/);
    assert.ok(html.includes(`${raw}cuffscript.ai`));
});

const SITE = { site: { repo: "o/r", branch: "main" } };
const THANKS = `# Thanks

People who helped. See [contributing](CONTRIBUTING.md).

---

## Ann ([@ann](https://github.com/ann))

Found [#1](https://github.com/o/r/issues/1) in \`engine/x.h\`.

---

## Ben

Made it faster.
`;

test("thanks: an introduction, then one card per person; relative links go to the file on GitHub", () => {
    const r = renderThanks(THANKS, SITE);
    assert.equal(r.people, 2);
    assert.ok(r.introHtml.includes('href="https://github.com/o/r/blob/main/CONTRIBUTING.md"'));
    assert.doesNotMatch(r.introHtml, /<h1/, "the page has its own title");
    assert.match(r.cardsHtml, /<section class="thanks-card" id="[^"]+">\n<div class="thanks-head">.*<h2>Ann \(<a href="https:\/\/github\.com\/ann"/);
    assert.ok(r.cardsHtml.includes("<code>engine/x.h</code>"));
    assert.doesNotMatch(r.cardsHtml, /<hr/);
});

test("thanks: a picture for a GitHub profile, a letter for everyone", () => {
    const card = (heading) => renderThanks(`## ${heading}\n\nHelped.\n`, SITE).cardsHtml;
    const ann = card("Ann ([@ann-b](https://github.com/ann-b))");
    assert.match(ann, /<span class="thanks-avatar" aria-hidden="true">A<img src="https:\/\/avatars\.githubusercontent\.com\/ann-b\?s=96" alt=""/);
    for (const heading of ["Éva", "Bo ([site](https://example.com/bo))", "Cy ([#1](https://github.com/o/r/issues/1))", 'D ([x](https://github.com/a"b))']) {
        const html = card(heading);
        assert.doesNotMatch(html, /<img/, heading);
        assert.ok(html.includes(`aria-hidden="true">${heading[0]}</span>`), heading);
    }
});

test("thanks: the fetched text cannot add markup", () => {
    const evil = "## <img src=x onerror=alert(1)>\n\n<script>alert(2)</script>\n\n[x](javascript:alert(3)) <a href=\"javascript:alert(4)\">y</a>\n";
    const r = renderThanks(evil, SITE);
    const html = r.introHtml + r.cardsHtml;
    assert.doesNotMatch(html, /<(?:script|img)\b|<[a-z][^>]*\s(?:on\w+=|href="(?:javascript|data):)/i);
});

test("thanks: the shell has a loading line and a link for readers without JavaScript", () => {
    const shell = fs.readFileSync(path.join(root, "thanks/index.html"), "utf8");
    assert.match(shell, /id="thanks-state"/);
    assert.match(shell, /<noscript>[\s\S]*THANKS\.md[\s\S]*<\/noscript>/);
});

test("thanks: the engine's real THANKS.md renders, one card per person", { skip: !engine && "no engine checkout found" }, () => {
    const text = fs.readFileSync(path.join(engine, "THANKS.md"), "utf8");
    const r = renderThanks(text, { site: ctx.site });
    assert.equal(r.people, (text.match(/^## /gm) ?? []).length);
    assert.ok(r.people > 0);
});
