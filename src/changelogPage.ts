// /changelog/: every release of the engine, read from its docs/CHANGELOG.md on GitHub as the page opens
// (src/changelogSource.ts) and rendered by scripts/lib/changelog-render.mjs, so a release shows up here
// without rebuilding the site.
import "./styles/base.css";
import { initColorScheme } from "./ui/colorScheme";
import { renderHeader } from "./ui/header";
import { initSmoothScroll } from "./ui/smoothScroll";
import { scheduleHighlightCuffBlocks } from "./editor/staticHighlight";
import { initTocSpy } from "./ui/tocSpy";
import { initCollapsibleToc } from "./ui/collapsibleToc";
import { CHANGELOG_BLOB_URL, loadChangelog } from "./changelogSource";
import { renderChangelog } from "../scripts/lib/changelog-render.mjs";
import siteConfig from "./siteConfig.json";
import referenceIndex from "./generated/reference/index.json";
import engineMeta from "./generated/engine-meta.json";

initColorScheme();
initSmoothScroll();
renderHeader();

const toc = document.getElementById("guide-toc") as HTMLElement;
const article = document.getElementById("cl-article") as HTMLElement;
const state = document.getElementById("cl-state") as HTMLElement;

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
    article.innerHTML = rendered.articleHtml;
    article.removeAttribute("aria-busy");

    scheduleHighlightCuffBlocks();
    initCollapsibleToc(toc, "Releases");
    initTocSpy(
        Array.from(toc.querySelectorAll<HTMLAnchorElement>("a")),
        Array.from(article.querySelectorAll<HTMLElement>(".cl-release")),
    );
    // The page had no releases when the browser looked for the #anchor of the address: go there now.
    const id = decodeURIComponent(location.hash.slice(1));
    if (id) document.getElementById(id)?.scrollIntoView();
}

void show();
