// Where things live on the site, and which inline code becomes a link. No Node imports: the build
// (scripts/lib/*.mjs) and the browser (src/changelogPage.ts) both use this.

/** The URL of a reference page: "dlc/math" -> "/reference/dlc/math/"; the overview "" -> "/reference/". */
export const referenceUrl = (slug) => (slug ? `/reference/${slug}/` : "/reference/");

/** The id of a release on /changelog/: "v6.6.0". */
export const releaseId = (version) => `v${version}`;

const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

/**
 * A codeLink function for renderMarkdown: the URL that the text of an inline code span links to, or undefined.
 * An error code goes to the error page, `DLC:name` to that library's page, and a function name with "_" or
 * written as a call to its row in the reference. Nothing links to the page it is on (`currentPage`, a slug).
 *   data: { errorCodes: string[], functions: { [name]: { page, anchor } }, libraries: string[] }
 */
export function codeLinker(data, currentPage = null) {
    const errors = new Set(data.errorCodes);
    const functions = data.functions ?? {};
    const libraries = new Set(data.libraries);
    return (text) => {
        const t = text.trim();
        if (/^E\d+-\d{3}$/.test(t)) return errors.has(t) ? `/errors/#${t}` : undefined;
        const lib = /^(?:use\s+)?DLC:(\w+)$/.exec(t);
        if (lib) return libraries.has(lib[1]) && currentPage !== `dlc/${lib[1]}` ? referenceUrl(`dlc/${lib[1]}`) : undefined;
        const call = /^([A-Za-z_]\w*)(\(.*\))?$/.exec(t);
        if (!call || (!call[2] && !call[1].includes("_")) || !has(functions, call[1])) return undefined;
        const fn = functions[call[1]];
        if (fn.page === currentPage) return undefined;
        return `${referenceUrl(fn.page)}${fn.anchor ? `#${fn.anchor}` : ""}`;
    };
}
