// Vite plugin: fills the <!--@guide:...--> / <!--@home:...--> / ... placeholders in the page shells
// (index.html, guide/index.html, ...) with HTML generated from content/**/*.md and src/generated/.
// All the logic lives in scripts/lib/ so it can be tested without Vite.
//
// The reference has one page per page of the engine's docs/reference, and the guide one per chapter in
// content/guide/. Each family shares one shell, reference/index.html and guide/index.html. The other pages
// (/reference/dlc/math/, /guide/classes/ ...) are not files: the plugin adds them to the build as virtual
// pages and serves them in `npm run dev`, so a page the engine adds, or a new chapter, needs nothing here.
//
// `virtual:guide-search` is the text of the guide as JSON, which src/guide.ts imports when a search starts, and
// `virtual:signatures` is how each function is called, for the IDE's parameter hints and list of functions.
import fs from "node:fs";
import path from "node:path";
import { applyContent, buildGuide, guideSlugs, loadContext } from "./lib/content.mjs";
import { buildGuideSearch, guideSlugFromPath } from "./lib/guide-pages.mjs";
import { pageUrls, robotsTxt, sitemapXml } from "./lib/sitemap.mjs";
import { buildSignatures } from "./lib/signatures.mjs";
import { referenceSlugFromPath, referenceSlugs } from "./lib/reference-pages.mjs";

// Anything that can change the generated pages. Editing any of these while
// `npm run dev` is running triggers a full reload.
const WATCHED = ["content", "src/generated", "src/siteConfig.json", "src/engine/webPolicy.json", "src/examples"];

const FAMILIES = [
    { name: "reference", slugs: (root) => referenceSlugs(loadContext(root)), slugOf: referenceSlugFromPath },
    { name: "guide", slugs: (root) => guideSlugs(root), slugOf: guideSlugFromPath },
];

// Data made from the content, imported by the pages' scripts as JSON.
const DATA_MODULES = {
    "virtual:guide-search": (root) => buildGuideSearch(buildGuide(loadContext(root))),
    "virtual:signatures": (root) => buildSignatures(loadContext(root).reference),
};

const toPosix = (p) => p.replace(/\\/g, "/");

export default function cuffContent() {
    let root = process.cwd();
    let pageFiles = [];
    // The absolute path of each virtual index.html -> the family it belongs to.
    const virtualPages = new Map();
    const shell = (family) => fs.readFileSync(path.join(root, family.name, "index.html"), "utf8");

    return {
        name: "cuff-content",

        config(config) {
            root = config.root ? path.resolve(config.root) : process.cwd();
            const input = {};
            for (const family of FAMILIES) {
                for (const slug of family.slugs(root).filter(Boolean)) {
                    const file = toPosix(path.join(root, family.name, slug, "index.html"));
                    virtualPages.set(file, family);
                    input[`${family.name}-${slug.replace(/\//g, "-")}`] = file;
                }
            }
            return { build: { rolldownOptions: { input } } };
        },

        configResolved(config) {
            root = config.root;
            pageFiles = Object.values(config.build.rolldownOptions?.input ?? {});
        },

        // Every page of the build, for search engines.
        generateBundle() {
            this.emitFile({ type: "asset", fileName: "sitemap.xml", source: sitemapXml(pageUrls(pageFiles, root)) });
            this.emitFile({ type: "asset", fileName: "robots.txt", source: robotsTxt() });
        },

        resolveId(id) {
            if (Object.hasOwn(DATA_MODULES, id)) return `\0${id}`;
            const normalized = toPosix(id);
            return virtualPages.has(normalized) ? normalized : null;
        },

        load(id) {
            if (id.startsWith("\0") && Object.hasOwn(DATA_MODULES, id.slice(1))) {
                const json = JSON.stringify(DATA_MODULES[id.slice(1)](root));
                return `export default JSON.parse(${JSON.stringify(json)});`;
            }
            const family = virtualPages.get(toPosix(id));
            return family ? shell(family) : null;
        },

        configureServer(server) {
            const targets = WATCHED.map((p) => path.join(root, p));
            server.watcher.add(targets);
            const reload = (file) => {
                if (!targets.some((t) => path.resolve(file).startsWith(t))) return;
                for (const id of Object.keys(DATA_MODULES)) {
                    const module = server.moduleGraph.getModuleById(`\0${id}`);
                    if (module) server.moduleGraph.invalidateModule(module);
                }
                server.ws.send({ type: "full-reload" });
            };
            server.watcher.on("change", reload);
            server.watcher.on("add", reload);
            server.watcher.on("unlink", reload);

            // /reference/<page>/ and /guide/<chapter>/ in `npm run dev`: the shared shell, transformed like any other page.
            server.middlewares.use(async (req, res, next) => {
                const url = (req.url ?? "").split(/[?#]/)[0];
                const family = FAMILIES.find((f) => url.startsWith(`/${f.name}/`));
                if (!family || /\.\w+$/.test(url.replace(/\/index\.html$/, ""))) return next();
                const slug = family.slugOf(url);
                if (!slug || !family.slugs(root).includes(slug)) return next();
                if (!url.endsWith("/") && !url.endsWith("/index.html")) {
                    res.statusCode = 301;
                    res.setHeader("Location", `${url}/`);
                    return res.end();
                }
                try {
                    const html = await server.transformIndexHtml(url, shell(family), req.originalUrl);
                    for (const [name, value] of Object.entries(server.config.server.headers ?? {})) res.setHeader(name, value);
                    res.setHeader("Content-Type", "text/html; charset=utf-8");
                    res.end(html);
                } catch (err) {
                    next(err);
                }
            });
        },

        transformIndexHtml: {
            order: "pre",
            handler(html, ctx) {
                try {
                    return applyContent(html, loadContext(root), ctx?.path ?? "/");
                } catch (err) {
                    // A bad include / unknown variable / unclosed fence fails the build with file:line.
                    throw new Error(`[cuff-content] ${err instanceof Error ? err.message : String(err)}`, { cause: err });
                }
            },
        },
    };
}
