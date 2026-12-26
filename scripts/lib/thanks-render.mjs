// /thanks/: the people who have helped CuffScript, from the engine repository's THANKS.md as GitHub serves it.
// The browser reads the file as the page opens (src/thanksPage.ts), so a new name shows up without rebuilding
// the site. No Node imports: the tests run what the browser runs. The text is not ours, so it is rendered with
// renderMarkdown's `untrusted` option (no raw HTML, safe links only).
import { escapeAttr, escapeText, githubSlug, plainText, renderMarkdown } from "./markdown.mjs";

export const THANKS_PATH = "THANKS.md";

/** The GitHub profile a heading links to: "## Ann ([@ann](https://github.com/ann))". */
const PROFILE_RE = /\]\(https:\/\/github\.com\/([a-z\d](?:-?[a-z\d]){0,38})\/?\)/i;

/**
 * The person's picture from GitHub, over the first letter of their name, which shows when there is no picture.
 * It comes straight from GitHub's picture server: github.com/<login>.png answers with a redirect that the site's
 * Cross-Origin-Embedder-Policy (public/_headers) refuses. It only decorates the name, so it is hidden from
 * screen readers.
 */
function avatar(heading) {
    const letter = /[\p{L}\p{N}]/u.exec(plainText(heading))?.[0].toUpperCase() ?? "";
    const login = PROFILE_RE.exec(heading)?.[1];
    const img = login ? `<img src="https://avatars.githubusercontent.com/${escapeAttr(login)}?s=96" alt="" width="48" height="48" decoding="async" />` : "";
    return `<span class="thanks-avatar" aria-hidden="true">${escapeText(letter)}${img}</span>`;
}

/**
 * Renders THANKS.md: its introduction, then one card per "## " section (a person). Relative links go to the
 * file on GitHub. data: { site: { repo, branch } }. Returns { introHtml, cardsHtml, people }.
 */
export function renderThanks(text, data) {
    const github = `https://github.com/${data.site.repo}`;
    const lines = text.replace(/\r\n?/g, "\n").split("\n");
    // The page has its own title, and the cards replace the rules between people.
    const body = lines.filter((l, i) => !(i === lines.findIndex((x) => /^#\s/.test(x)) && /^#\s/.test(l)) && l.trim() !== "---").join("\n");
    const firstPerson = body.search(/^##\s/m);
    const intro = firstPerson === -1 ? body : body.slice(0, firstPerson);
    const people = firstPerson === -1 ? "" : body.slice(firstPerson);
    const rewrite = (md) =>
        md.replace(/\]\(([^)\s]+)\)/g, (all, target) => {
            if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("/") || target.startsWith("#")) return all;
            return `](${github}/blob/${data.site.branch}/${target.replace(/^\.\//, "")})`;
        });
    const opts = { file: THANKS_PATH, vars: false, untrusted: true };
    // One card per "## " heading; its id is the one GitHub gives the heading, or "person-N" when that is empty.
    const chunks = people ? people.split(/^(?=##\s)/m).filter((c) => c.trim()) : [];
    const used = new Set();
    const cards = chunks.map((chunk, i) => {
        const heading = /^##\s+(.*)$/m.exec(chunk)?.[1] ?? "";
        let id = githubSlug(heading.replace(/\]\([^)]*\)/g, "]")) || `person-${i + 1}`;
        while (used.has(id)) id = `${id}-${i + 1}`;
        used.add(id);
        const html = renderMarkdown(rewrite(chunk.trim()), opts).html.replace(/^<h2[^>]*>.*?<\/h2>/s, (h2) => `<div class="thanks-head">${avatar(heading)}${h2}</div>`);
        return `<section class="thanks-card" id="${escapeAttr(id)}">\n${html}\n</section>`;
    });
    return {
        introHtml: renderMarkdown(rewrite(intro.trim()), opts).html,
        cardsHtml: cards.join("\n"),
        people: cards.length,
    };
}
