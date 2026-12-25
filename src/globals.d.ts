/** The version of the installed cuffscript-wasm package, filled in by vite.config.ts. */
declare const __ENGINE_VERSION__: string;

/** The guide's text for its search, made by scripts/vite-plugin-content.mjs. */
declare module "virtual:guide-search" {
    const items: import("./guideSearch").GuideSearchItem[];
    export default items;
}

/** How each function is called, made by scripts/vite-plugin-content.mjs from the reference. */
declare module "virtual:signatures" {
    const functions: import("./editor/signatures").LibraryFunction[];
    export default functions;
}
