// The header and the early theme script that the build writes into every page (scripts/lib/site-header.mjs),
// so pages paint with them in place instead of waiting for their module script.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { applySiteChrome, MORE_ITEMS, navKeyFromPath, NAV_ITEMS, renderSiteHeader, THEME_STORAGE_KEY } from "../lib/site-header.mjs";
import { pageUrls, robotsTxt, sitemapXml } from "../lib/sitemap.mjs";
import { applyContent, loadContext } from "../lib/content.mjs";
import { buildExamplesPage } from "../lib/reference-pages.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SHELLS = ["index.html", "404.html", ...fs.readdirSync(root).filter((d) => fs.existsSync(path.join(root, d, "index.html")) && d !== "dist" && d !== "node_modules").map((d) => `${d}/index.html`)];

function themeScriptOf(html) {
    const m = /<script>(try\{[^<]*)<\/script>/.exec(html);
    assert.ok(m, "the page has the early theme script");
    return m[1];
}

// Runs the inline theme script against a stored value and a system preference; returns the data-theme it set.
function runThemeScript(code, stored, systemDark) {
    const attrs = {};
    const sandbox = {
        localStorage: { getItem: (k) => (k === THEME_STORAGE_KEY ? stored : null) },
        matchMedia: (q) => ({ matches: q === "(prefers-color-scheme: dark)" && systemDark }),
        document: { documentElement: { setAttribute: (k, v) => (attrs[k] = v) } },
    };
    vm.runInNewContext(code, sandbox);
    return attrs["data-theme"];
}

test("navKeyFromPath: the first segment of the page's path, or home", () => {
    assert.equal(navKeyFromPath("/"), "home");
    assert.equal(navKeyFromPath("/index.html"), "home");
    assert.equal(navKeyFromPath(undefined), "home");
    assert.equal(navKeyFromPath("/ide/index.html"), "ide");
    assert.equal(navKeyFromPath("/guide/"), "guide");
    assert.equal(navKeyFromPath("/reference/dlc/math/index.html"), "reference");
    assert.equal(navKeyFromPath("/changelog/index.html"), "changelog");
});

test("renderSiteHeader marks only the current page, and both theme icons are present", () => {
    for (const [key, , href] of [...NAV_ITEMS, ...MORE_ITEMS]) {
        const html = renderSiteHeader(key);
        // Once in the navigation and once in the narrow screen's menu.
        for (const list of [/<nav class="site-nav">[\s\S]*?<\/nav>/, /<nav class="nav-menu-list"[\s\S]*?<\/nav>/]) {
            const part = html.match(list)[0];
            assert.equal((part.match(/aria-current="page"/g) ?? []).length, 1, key);
            assert.match(part, new RegExp(`<a href="${href}" aria-current="page">`));
            for (const [, , other] of [...NAV_ITEMS, ...MORE_ITEMS]) assert.ok(part.includes(`href="${other}"`), other);
        }
    }
    const home = renderSiteHeader("home");
    assert.doesNotMatch(home, /aria-current/);
    assert.match(home, /<details class="nav-more"><summary>More<\/summary><div class="nav-more-menu"><a href="\/changelog\/">Changelog<\/a>/);
    assert.match(home, /<button id="theme-toggle"[^>]*><span class="theme-icon-dark"><svg[\s\S]*<\/span><span class="theme-icon-light"><svg/);
});

test("applySiteChrome fills the header root and adds the theme script right after <meta charset>, once", () => {
    const shell = '<html>\n<head>\n    <meta charset="UTF-8" />\n    <title>x</title>\n</head>\n<body><div id="site-header-root"></div></body></html>';
    const once = applySiteChrome(shell, "/guide/index.html");
    assert.match(once, /<meta charset="UTF-8" \/>\n {4}<script>try\{/);
    assert.match(once, /<div id="site-header-root">\s*<header class="site-header">/);
    assert.match(once, /<a href="\/guide\/" aria-current="page">Guide<\/a>/);
    assert.equal(applySiteChrome(once, "/guide/index.html"), once, "applying it again changes nothing");
    assert.equal(applySiteChrome("<p>no shell</p>"), "<p>no shell</p>");
});

test("the theme script picks the stored choice, else the system preference (the rule of colorScheme.ts)", () => {
    const code = themeScriptOf(applySiteChrome('<meta charset="UTF-8" />'));
    assert.equal(runThemeScript(code, "dark", false), "dark");
    assert.equal(runThemeScript(code, "light", true), "light");
    assert.equal(runThemeScript(code, null, true), "dark");
    assert.equal(runThemeScript(code, "purple", false), "light");
    // Storage that throws (blocked cookies) must not break the page.
    assert.doesNotThrow(() => vm.runInNewContext(code, { localStorage: { getItem: () => { throw new Error("denied"); } } }));
    const colorScheme = fs.readFileSync(path.join(root, "src/ui/colorScheme.ts"), "utf8");
    assert.match(colorScheme, new RegExp(`STORAGE_KEY = "${THEME_STORAGE_KEY}"`), "colorScheme.ts uses the same key");
});

test("every page shell comes out of the build with the header and the theme script", () => {
    const ctx = loadContext(root);
    assert.ok(SHELLS.length >= 8, SHELLS.join(", "));
    for (const shell of SHELLS) {
        const pagePath = shell === "index.html" ? "/" : `/${shell}`;
        const html = applyContent(fs.readFileSync(path.join(root, shell), "utf8"), ctx, pagePath);
        themeScriptOf(html);
        // The shared script comes once, before the page's own, and the page does not repeat what it does.
        const modules = [...html.matchAll(/<script type="module" src="([^"]+)"/g)].map((m) => m[1]);
        assert.equal(modules.length, 2, shell);
        assert.equal(modules[0], "/src/site.ts", shell);
        assert.doesNotMatch(fs.readFileSync(path.join(root, modules[1]), "utf8"), /initSmoothScroll|renderHeader|initColorScheme/, modules[1]);
        assert.match(html, /<link rel="apple-touch-icon" href="\/apple-touch-icon\.png" \/>/, shell);
        assert.match(html, /<div id="site-header-root">\s*<header class="site-header">/, shell);
        const key = navKeyFromPath(pagePath);
        const current = html.match(/<nav class="site-nav">[\s\S]*?<\/nav>/)[0].match(/<a href="([^"]+)" aria-current="page">/);
        if ([...NAV_ITEMS, ...MORE_ITEMS].some(([k]) => k === key)) assert.equal(current?.[1], `/${key}/`, shell);
        else assert.equal(current, null, shell);
        // A page of the "More" menu marks the menu too, so the header shows where you are while it is closed.
        assert.equal(/<summary class="active">More<\/summary>/.test(html), MORE_ITEMS.some(([k]) => k === key), shell);
    }
});

test("the stylesheet shows one theme icon at a time", () => {
    const css = fs.readFileSync(path.join(root, "src/styles/base.css"), "utf8");
    assert.match(css, /:root\[data-theme="dark"\] \.theme-icon-light,\s*:root:not\(\[data-theme="dark"\]\) \.theme-icon-dark \{\s*display: none;/);
});

test("the examples page explains a gap in the numbering", () => {
    const page = buildExamplesPage(loadContext(root));
    const numbers = page.projects.map((p) => p.number).filter((n) => n !== null);
    const missing = [];
    for (let n = Math.min(...numbers) + 1; n < Math.max(...numbers); n++) if (!numbers.includes(n)) missing.push(n);
    for (const n of missing) assert.match(page.articleHtml, new RegExp(`numbers? [0-9, ]*\\b${n}\\b[0-9, ]* (is|are) left out`));
    if (!missing.length) assert.doesNotMatch(page.articleHtml, /left out/);
});

test("header: every page has a link that skips it, and its canonical address", () => {
    const ctx = loadContext(root);
    for (const shell of SHELLS) {
        const pagePath = shell === "index.html" ? "/" : `/${shell}`;
        const html = applyContent(fs.readFileSync(path.join(root, shell), "utf8"), ctx, pagePath);
        const target = /<a class="skip-link" href="#([^"]+)">/.exec(html)?.[1];
        assert.match(html, new RegExp(`<main[^>]* id="${target}"`), shell);
        assert.equal((html.match(/<main\b/g) ?? []).length, 1, shell);
        assert.equal((html.match(/<h1\b/g) ?? []).length, 1, `${shell}: one <h1>`);
        const canonical = [...html.matchAll(/<link rel="canonical" href="([^"]+)"/g)].map((m) => m[1]);
        assert.deepEqual(canonical, shell === "404.html" ? [] : [`https://cuffscript.pages.dev${pagePath.replace(/index\.html$/, "")}`], shell);
    }
    const chapter = applyContent(fs.readFileSync(path.join(root, "guide/index.html"), "utf8"), ctx, "/guide/classes/index.html");
    assert.match(chapter, /<link rel="canonical" href="https:\/\/cuffscript\.pages\.dev\/guide\/classes\/" \/>/);
});

test("sitemap: every page once, without the 404 page", () => {
    const files = ["index.html", "404.html", "guide/index.html", "guide/classes/index.html"].map((f) => path.join(root, f));
    assert.deepEqual(pageUrls(files, root), ["/", "/guide/", "/guide/classes/"]);
    assert.match(sitemapXml(["/guide/"]), /<url><loc>https:\/\/cuffscript\.pages\.dev\/guide\/<\/loc><\/url>/);
    assert.match(robotsTxt(), /^Sitemap: https:\/\/cuffscript\.pages\.dev\/sitemap\.xml$/m);
});

test("colours: text is readable on every background, in both themes", () => {
    const css = fs.readFileSync(path.join(root, "src/styles/base.css"), "utf8").replace(/\r\n/g, "\n");
    const block = (selector) => Object.fromEntries([...css.slice(css.indexOf(`${selector} {`)).split("\n}")[0].matchAll(/--([\w-]+): (#[0-9a-f]{6});/g)].map((m) => [m[1], m[2]]));
    const light = block(":root");
    const dark = { ...light, ...block(':root[data-theme="dark"]') };
    const luminance = (hex) => {
        const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrast = (a, b) => (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05);
    const texts = ["text", "text-muted", "text-faint", "accent", "danger", ...Object.keys(light).filter((k) => k.startsWith("code-"))];
    for (const [name, colours] of Object.entries({ light, dark })) {
        for (const text of texts) for (const bg of ["bg", "bg-elevated", "bg-inset"]) {
            const ratio = contrast(colours[text], colours[bg]);
            assert.ok(ratio >= 4.5, `${name}: --${text} on --${bg} is ${ratio.toFixed(2)}:1`);
        }
        assert.ok(contrast(colours["accent-fg"], colours.accent) >= 4.5, `${name}: a button's label`);
    }
    // The address bar's colours are the page's.
    const bars = fs.readFileSync(path.join(root, "src/ui/colorScheme.ts"), "utf8");
    assert.ok(bars.includes(`light: "${light.bg}", dark: "${dark.bg}"`));
});
