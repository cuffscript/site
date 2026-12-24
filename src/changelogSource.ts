// The engine's docs/CHANGELOG.md, read from GitHub in the browser. The home page's news card and the
// /changelog/ page both use it, and share one copy for a few minutes, so moving between them fetches it once.
//
// raw.githubusercontent.com serves with permissive CORS (Access-Control-Allow-Origin: *) and sits behind a
// CDN, so a plain client-side fetch is fine: no API token, and none of api.github.com's low rate limits.
import siteConfig from "./siteConfig.json";

const CHANGELOG_PATH = "docs/CHANGELOG.md";
export const CHANGELOG_RAW_URL = `https://raw.githubusercontent.com/${siteConfig.repo}/${siteConfig.branch}/${CHANGELOG_PATH}`;
export const CHANGELOG_BLOB_URL = `https://github.com/${siteConfig.repo}/blob/${siteConfig.branch}/${CHANGELOG_PATH}`;

// The cache holds the raw Markdown, never rendered HTML: every page renders it again with its own escaping,
// so a tampered sessionStorage cannot put markup into a page.
const CACHE_KEY = "cuffscript-site:changelog:v1";
const CACHE_TTL_MS = 10 * 60 * 1000;

function readCache(): string | null {
    try {
        const raw = sessionStorage.getItem(CACHE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as { at?: unknown; markdown?: unknown };
        if (typeof parsed.at !== "number" || typeof parsed.markdown !== "string") return null;
        if (Date.now() - parsed.at > CACHE_TTL_MS) return null;
        return parsed.markdown;
    } catch {
        return null; // private browsing or storage switched off: fetch again
    }
}

function writeCache(markdown: string): void {
    try {
        sessionStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), markdown }));
    } catch {
        // storage full or switched off: only an optimisation
    }
}

/** The changelog's Markdown; throws when GitHub cannot be reached or answers with an error. */
export async function loadChangelog(): Promise<string> {
    const cached = readCache();
    if (cached) return cached;
    const res = await fetch(CHANGELOG_RAW_URL, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`GitHub returned ${res.status}`);
    const markdown = await res.text();
    writeCache(markdown);
    return markdown;
}
