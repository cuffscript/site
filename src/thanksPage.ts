// /thanks/: the people who have helped CuffScript, read from the engine repository's THANKS.md on GitHub as the
// page opens and rendered by scripts/lib/thanks-render.mjs, so a new name shows up without rebuilding the site.
import "./styles/base.css";
import { renderThanks, THANKS_PATH } from "../scripts/lib/thanks-render.mjs";
import siteConfig from "./siteConfig.json";

const RAW_URL = `https://raw.githubusercontent.com/${siteConfig.repo}/${siteConfig.branch}/${THANKS_PATH}`;
const BLOB_URL = `https://github.com/${siteConfig.repo}/blob/${siteConfig.branch}/${THANKS_PATH}`;

const article = document.getElementById("thanks-article") as HTMLElement;
const intro = document.getElementById("thanks-intro") as HTMLElement;
const cards = document.getElementById("thanks-cards") as HTMLElement;

async function show(): Promise<void> {
    try {
        const res = await fetch(RAW_URL, { signal: AbortSignal.timeout(20_000) });
        if (!res.ok) throw new Error(`GitHub returned ${res.status}`);
        const rendered = renderThanks(await res.text(), { site: siteConfig });
        if (rendered.people === 0) throw new Error("no one is listed");
        intro.innerHTML = rendered.introHtml;
        cards.innerHTML = rendered.cardsHtml;
        // A picture that does not load goes, and the letter behind it shows.
        for (const img of cards.querySelectorAll(".thanks-avatar img")) img.addEventListener("error", () => img.remove());
    } catch {
        intro.innerHTML = `<p class="guide-lead">The list could not be loaded from GitHub. <a href="${BLOB_URL}" target="_blank" rel="noreferrer">Read THANKS.md on GitHub →</a></p>`;
    } finally {
        article.removeAttribute("aria-busy");
    }
}

void show();
