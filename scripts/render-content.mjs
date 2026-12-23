#!/usr/bin/env node
// Prints a fully rendered page (shell + generated content) without starting Vite.
//   node scripts/render-content.mjs guide          -> stdout
//   node scripts/render-content.mjs home --out dir -> dir/home.html
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { applyContent, loadContext } from "./lib/content.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const page = process.argv[2] ?? "";
const shells = {
    home: "index.html",
    guide: "guide/index.html",
    errors: "errors/index.html",
    download: "download/index.html",
    changelog: "changelog/index.html",
    examples: "examples/index.html",
    brand: "brand/index.html",
    thanks: "thanks/index.html",
    status: "status/index.html",
    "404": "404.html",
    reference: "reference/index.html",
};
// "reference/dlc/math" is a page of the reference: the reference shell, told which page it is. "guide/classes" likewise.
const shell = shells[page] ?? (page.startsWith("reference/") ? shells.reference : page.startsWith("guide/") ? shells.guide : undefined);
if (!shell) {
    console.error("usage: node scripts/render-content.mjs <home|guide|guide/<chapter>|errors|download|changelog|examples|reference|reference/<page>> [--out <dir>]");
    process.exit(2);
}
try {
    const html = applyContent(fs.readFileSync(path.join(root, shell), "utf8"), loadContext(root), `/${page}/index.html`);
    const outIdx = process.argv.indexOf("--out");
    if (outIdx !== -1) {
        const dir = path.resolve(process.argv[outIdx + 1] ?? ".");
        fs.mkdirSync(dir, { recursive: true });
        const name = `${page.replace(/\//g, "-")}.html`;
        fs.writeFileSync(path.join(dir, name), html);
        console.log(`wrote ${path.join(dir, name)}`);
    } else {
        process.stdout.write(html);
    }
} catch (err) {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
}
