// Vite plugin: fills the <!--@guide:...--> / <!--@home:...--> / ... placeholders in the page shells
// (index.html, guide/index.html, ...) with HTML generated from content/**/*.md and src/generated/.
// All the logic lives in scripts/lib/content.mjs so it can be tested without Vite.
//
// The reference has one page per page of the engine's docs/reference, and they all share one shell,
// reference/index.html. The others (/reference/dlc/math/ ...) are not files: the plugin adds them to the
// build as virtual pages and serves them in `npm run dev`, so a page the engine adds needs nothing here.
import fs from "node:fs";
import path from "node:path";
import { applyContent, loadContext } from "./lib/content.mjs";
import { referenceSlugFromPath, referenceSlugs } from "./lib/reference-pages.mjs";

// Anything that can change the generated pages. Editing any of these while
// `npm run dev` is running triggers a full reload.
const WATCHED = ["content", "src/generated", "src/siteConfig.json", "src/engine/webPolicy.json", "src/examples"];

const toPosix = (p) => p.replace(/\\/g, "/");

/** The reference pages that are not files: { slug -> absolute path of their virtual index.html }. */
function virtualReferencePages(root) {
    const pages = new Map();
    for (const slug of referenceSlugs(loadContext(root))) {
        if (slug) pages.set(slug, toPosix(path.join(root, "reference", slug, "index.html")));
    }
    return pages;
}

export default function cuffContent() {
    let root = process.cwd();
    let virtualPages = new Map();
    let virtualIds = new Set();
    const shell = () => fs.readFileSync(path.join(root, "reference/index.html"), "utf8");

    return {
        name: "cuff-content",

        config(config) {
            root = config.root ? path.resolve(config.root) : process.cwd();
            virtualPages = virtualReferencePages(root);
            virtualIds = new Set(virtualPages.values());
            const input = Object.fromEntries([...virtualPages].map(([slug, file]) => [`reference-${slug.replace(/\//g, "-")}`, file]));
            return { build: { rolldownOptions: { input } } };
        },

        configResolved(config) {
            root = config.root;
        },

        resolveId(id) {
            const normalized = toPosix(id);
            return virtualIds.has(normalized) ? normalized : null;
        },

        load(id) {
            return virtualIds.has(toPosix(id)) ? shell() : null;
        },

        configureServer(server) {
            const targets = WATCHED.map((p) => path.join(root, p));
            server.watcher.add(targets);
            const reload = (file) => {
                if (targets.some((t) => path.resolve(file).startsWith(t))) server.ws.send({ type: "full-reload" });
            };
            server.watcher.on("change", reload);
            server.watcher.on("add", reload);
            server.watcher.on("unlink", reload);

            // /reference/<page>/ in `npm run dev`: the shared shell, transformed like any other page.
            server.middlewares.use(async (req, res, next) => {
                const url = (req.url ?? "").split(/[?#]/)[0];
                if (!/^\/reference\/.+/.test(url) || /\.\w+$/.test(url.replace(/\/index\.html$/, ""))) return next();
                const slug = referenceSlugFromPath(url);
                if (!referenceSlugs(loadContext(root)).includes(slug) || !slug) return next();
                if (!url.endsWith("/") && !url.endsWith("/index.html")) {
                    res.statusCode = 301;
                    res.setHeader("Location", `${url}/`);
                    return res.end();
                }
                try {
                    const html = await server.transformIndexHtml(url, shell(), req.originalUrl);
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
