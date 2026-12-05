import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";
import cuffContent from "./scripts/vite-plugin-content.mjs";

const root = fileURLToPath(new URL(".", import.meta.url));
const htmlEntry = (name: string) => fileURLToPath(new URL(name, import.meta.url));

const CROSS_ORIGIN_ISOLATION_HEADERS = {
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Embedder-Policy": "require-corp",
};

export default defineConfig({
    root,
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
        rollupOptions: {
            input: {
                home: htmlEntry("index.html"),
                ide: htmlEntry("ide/index.html"),
                guide: htmlEntry("guide/index.html"),
                errors: htmlEntry("errors/index.html"),
                download: htmlEntry("download/index.html"),
            },
        },
    },
});
