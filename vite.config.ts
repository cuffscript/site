import { defineConfig } from "vite";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import cuffContent from "./scripts/vite-plugin-content.mjs";

const root = fileURLToPath(new URL(".", import.meta.url));
const htmlEntry = (name: string) => fileURLToPath(new URL(name, import.meta.url));

const CROSS_ORIGIN_ISOLATION_HEADERS = {
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Embedder-Policy": "require-corp",
};

// The IDE shows the version of the engine it runs, which is the installed package's, not the one the docs were
// synced from. The package does not export its package.json, so it is read as a file.
const enginePackage = JSON.parse(readFileSync(htmlEntry("node_modules/cuffscript-wasm/package.json"), "utf8")) as { version: string };

export default defineConfig({
    root,
    define: { __ENGINE_VERSION__: JSON.stringify(enginePackage.version) },
    // Pages, not a single-page app: an address that matches nothing is a 404 (404.html in preview and on
    // Cloudflare Pages) instead of the home page.
    appType: "mpa",
    // Generates the guide / home page content from content/**/*.md (see README).
    plugins: [cuffContent()],
    assetsInclude: ["**/*.wasm"],
    worker: {
        format: "es",
    },
    optimizeDeps: {
        exclude: ["cuffscript-wasm"],
    },
    // Cross-origin isolation unlocks SharedArrayBuffer + Atomics.wait, which
    // the IDE uses for real-time input() prompts (see src/engine/stdinChannel.ts).
    // Production needs the equivalent in public/_headers (see that file).
    server: {
        headers: CROSS_ORIGIN_ISOLATION_HEADERS,
    },
    preview: {
        headers: CROSS_ORIGIN_ISOLATION_HEADERS,
    },
    build: {
        rolldownOptions: {
            input: {
                home: htmlEntry("index.html"),
                ide: htmlEntry("ide/index.html"),
                guide: htmlEntry("guide/index.html"),
                errors: htmlEntry("errors/index.html"),
                download: htmlEntry("download/index.html"),
                // The other reference pages (/reference/<page>/) share this shell; the content plugin adds them.
                reference: htmlEntry("reference/index.html"),
                changelog: htmlEntry("changelog/index.html"),
                examples: htmlEntry("examples/index.html"),
                brand: htmlEntry("brand/index.html"),
                thanks: htmlEntry("thanks/index.html"),
                status: htmlEntry("status/index.html"),
                // Cloudflare Pages serves 404.html, with the status 404, for an address that matches no page.
                notFound: htmlEntry("404.html"),
            },
        },
    },
});
