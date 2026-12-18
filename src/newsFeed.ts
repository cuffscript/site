// Renders the "Latest news" card on the home page from the engine's CHANGELOG.md, read from GitHub in the
// browser (src/changelogSource.ts, shared with the /changelog/ page).
import siteConfig from "./siteConfig.json";
import { parseChangelog, type ChangelogEntry } from "./changelog";
import { CHANGELOG_BLOB_URL, loadChangelog } from "./changelogSource";

const PARSE_OPTIONS = { maxEntries: siteConfig.newsCount, summaryMaxLen: 200 };

function entriesHtml(entries: ChangelogEntry[]): string {
    return entries
        .map(
            (e) => `<li>
                <div class="home-news-meta"><span class="home-news-version">v${e.version}</span><span class="home-news-date">${e.date}</span></div>
                <p>${e.summaryHtml}</p>
            </li>`
        )
        .join("");
}

export async function renderNewsFeed(listEl: HTMLElement, stateEl: HTMLElement): Promise<void> {
    try {
        // parseChangelog escapes before it formats, so nothing in the fetched text can add markup.
        const entries = parseChangelog(await loadChangelog(), PARSE_OPTIONS);
        if (entries.length === 0) throw new Error("no version headers found");
        listEl.innerHTML = entriesHtml(entries);
        stateEl.hidden = true;
    } catch {
        listEl.innerHTML = "";
        stateEl.hidden = false;
        stateEl.innerHTML = `Couldn't load the latest news. <a href="${CHANGELOG_BLOB_URL}" target="_blank" rel="noreferrer">View the CHANGELOG on GitHub →</a>`;
    }
}
