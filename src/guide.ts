// /guide/ (the overview) and every /guide/<chapter>/: one shell, guide/index.html; the content is built by
// scripts/lib/guide-pages.mjs. An old /guide/#section address is sent on by a script in the overview's head.
import "./styles/base.css";
import { initColorScheme } from "./ui/colorScheme";
import { renderHeader } from "./ui/header";
import { initSmoothScroll } from "./ui/smoothScroll";
import { scheduleHighlightCuffBlocks } from "./editor/staticHighlight";
import { initRunnables } from "./ui/runnable";
import { initTocSpy } from "./ui/tocSpy";
import { initCollapsibleToc } from "./ui/collapsibleToc";
import { searchGuide, type GuideHit, type GuideSearchItem } from "./guideSearch";

initColorScheme();
initSmoothScroll();
renderHeader();
scheduleHighlightCuffBlocks();
initRunnables();

initCollapsibleToc(document.getElementById("guide-toc"), "Contents");

initTocSpy(
    Array.from(document.querySelectorAll<HTMLAnchorElement>(".ref-toc-sub a")),
    Array.from(document.querySelectorAll<HTMLElement>(".guide-section")),
);

const input = document.getElementById("guide-search") as HTMLInputElement | null;
const list = document.getElementById("guide-search-results") as HTMLUListElement | null;
const message = document.getElementById("guide-search-empty") as HTMLElement | null;

function hitElement({ item, snippet }: GuideHit): HTMLLIElement {
    const li = document.createElement("li");
    const a = document.createElement("a");
    a.href = item.u;
    a.className = "guide-hit";
    const title = document.createElement("strong");
    title.textContent = item.t;
    const chapter = document.createElement("span");
    chapter.className = "guide-hit-chapter";
    chapter.textContent = item.c;
    const text = document.createElement("span");
    text.className = "guide-hit-text";
    for (const [part, matches] of snippet) {
        if (!matches) {
            text.append(part);
            continue;
        }
        const mark = document.createElement("mark");
        mark.textContent = part;
        text.append(mark);
    }
    a.append(title, chapter, text);
    li.append(a);
    return li;
}

if (input && list && message) {
    // The guide's text is fetched when the box is first used, not with every page.
    let items: GuideSearchItem[] | null = null;
    let loading = false;

    const say = (text: string) => {
        message.textContent = text;
        message.hidden = text === "";
    };
    const render = () => {
        const query = input.value.trim();
        const found = items ? searchGuide(items, query) : [];
        list.replaceChildren(...found.map(hitElement));
        list.hidden = found.length === 0;
        if (query === "" || found.length > 0) say("");
        else if (items) say("Nothing in the guide has all of these words. Try fewer, or the reference for a function's name.");
        else say("Searching…");
    };
    const load = async () => {
        if (items || loading) return;
        loading = true;
        try {
            items = (await import("virtual:guide-search")).default;
            render();
        } catch {
            if (input.value.trim() !== "") say("The search could not be loaded. Check the connection and type again.");
        } finally {
            loading = false;
        }
    };

    input.addEventListener("focus", () => void load());
    input.addEventListener("input", () => {
        render();
        void load();
    });
    input.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
            list.querySelector<HTMLAnchorElement>("a")?.click();
        } else if (event.key === "Escape") {
            input.value = "";
            render();
        }
    });
    // A result on this same page only scrolls, so the list has to go.
    list.addEventListener("click", (event) => {
        if (!(event.target instanceof Element) || !event.target.closest("a") || event.ctrlKey || event.metaKey || event.shiftKey) return;
        input.value = "";
        render();
    });
    window.addEventListener("keydown", (event) => {
        if (event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey && !(event.target instanceof HTMLInputElement) && !(event.target instanceof HTMLTextAreaElement)) {
            event.preventDefault();
            input.focus();
        }
    });
}
