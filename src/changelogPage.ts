// /changelog/: every release of the engine, read from its docs/CHANGELOG.md on GitHub as the page opens
// (src/changelogSource.ts) and rendered by scripts/lib/changelog-render.mjs, so a release shows up here
// without rebuilding the site.
import "./styles/base.css";
import { scheduleHighlightCuffBlocks } from "./editor/staticHighlight";
import { initTocSpy } from "./ui/tocSpy";
import { initCollapsibleToc } from "./ui/collapsibleToc";
import { initCopyCode } from "./ui/copyCode";
import { decodeAddress } from "./ui/decode";
import { CHANGELOG_BLOB_URL, loadChangelog } from "./changelogSource";
import { renderChangelog } from "../scripts/lib/changelog-render.mjs";
import siteConfig from "./siteConfig.json";
import referenceIndex from "./generated/reference/index.json";
import engineMeta from "./generated/engine-meta.json";

const toc = document.getElementById("guide-toc") as HTMLElement;
const article = document.getElementById("cl-article") as HTMLElement;
const state = document.getElementById("cl-state") as HTMLElement;

// The page is very long, and laying it all out at once blocks the browser. So the newest releases come first
// and the rest follow, a few in each frame. They are added below what is there, so nothing on the screen moves.
const FIRST = 4;
const STEP = 4;
const FRAME_MS = 20;

async function addArticle(html: string, atOnce: boolean): Promise<void> {
    const template = document.createElement("template");
    template.innerHTML = html;
    const parts = Array.from(template.content.children);
    if (atOnce) article.replaceChildren(...parts);
    else article.replaceChildren(...parts.splice(0, FIRST + 2)); // the title and the lead, then releases
    while (!atOnce && parts.length > 0) {
        await new Promise((resolve) => setTimeout(resolve, FRAME_MS));
        article.append(...parts.splice(0, STEP));
    }
}

async function show(): Promise<void> {
    let rendered;
    try {
        rendered = renderChangelog(await loadChangelog(), {
            site: siteConfig,
            pages: referenceIndex.pages,
            functions: referenceIndex.functions,
            errorCodes: engineMeta.errorCodes.map((e) => e.code),
            libraries: referenceIndex.pages.flatMap((p) => (p.library ? [p.library] : [])),
        });
    } catch {
        state.innerHTML = `The changelog could not be loaded from GitHub. <a href="${CHANGELOG_BLOB_URL}" target="_blank" rel="noreferrer">Read docs/CHANGELOG.md on GitHub →</a>`;
        state.classList.add("cl-state-error");
        article.removeAttribute("aria-busy");
        return;
    }
    toc.innerHTML = rendered.navHtml;
    initCollapsibleToc(toc, "Releases");
    // An address with an #anchor needs the whole page to know where that is.
    await addArticle(rendered.articleHtml, location.hash.length > 1);
    article.removeAttribute("aria-busy");

    scheduleHighlightCuffBlocks();
    initCopyCode(article);
    initTocSpy(
        Array.from(toc.querySelectorAll<HTMLAnchorElement>("a")),
        Array.from(article.querySelectorAll<HTMLElement>(".cl-release")),
    );
    // The page had no releases when the browser looked for the #anchor of the address: go there now.
    const id = decodeAddress(location.hash.slice(1));
    if (id) document.getElementById(id)?.scrollIntoView();
}

void show();
