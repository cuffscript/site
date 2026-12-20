// /reference/ and every /reference/<page>/: the engine's own reference documentation (one shell,
// reference/index.html; the content is built by scripts/lib/reference-pages.mjs).
import "./styles/base.css";
import { initColorScheme } from "./ui/colorScheme";
import { renderHeader } from "./ui/header";
import { initSmoothScroll } from "./ui/smoothScroll";
import { scheduleHighlightCuffBlocks } from "./editor/staticHighlight";
import { initRunnables } from "./ui/runnable";
import { initTocSpy, revealInSidebar } from "./ui/tocSpy";
import { initCollapsibleToc } from "./ui/collapsibleToc";
import { searchReference, type SearchItem } from "./referenceSearch";

initColorScheme();
initSmoothScroll();
renderHeader();
scheduleHighlightCuffBlocks();
initRunnables();
initCollapsibleToc(document.getElementById("ref-toc"), "Reference");

// The sidebar lists every page; the current one (and its sections) should be in view.
const current = document.querySelector<HTMLAnchorElement>(".ref-toc a[aria-current='page']");
if (current) revealInSidebar(current);

const sectionLinks = Array.from(document.querySelectorAll<HTMLAnchorElement>(".ref-toc-sub a"));
const sectionTargets = sectionLinks
    .map((link) => document.getElementById(decodeURIComponent(link.getAttribute("href")?.slice(1) ?? "")))
    .filter((el): el is HTMLElement => el !== null);
initTocSpy(sectionLinks, sectionTargets);

// The overview's search box.
const input = document.getElementById("ref-search") as HTMLInputElement | null;
const list = document.getElementById("ref-search-results") as HTMLUListElement | null;
const empty = document.getElementById("ref-search-empty");
const dataEl = document.getElementById("ref-search-data");
if (input && list && empty && dataEl) {
    const items = JSON.parse(dataEl.textContent ?? "[]") as SearchItem[];
    const KIND_LABEL: Record<SearchItem["k"], string> = { page: "Page", function: "Function", error: "Error" };

    const render = () => {
        const query = input.value;
        const found = searchReference(items, query, 40);
        list.replaceChildren(
            ...found.map((item) => {
                const li = document.createElement("li");
                const a = document.createElement("a");
                a.href = item.u;
                const kind = document.createElement("span");
                kind.className = `ref-hit-kind ref-hit-${item.k}`;
                kind.textContent = KIND_LABEL[item.k];
                const name = document.createElement(item.k === "page" ? "strong" : "code");
                name.textContent = item.t;
                a.append(kind, name);
                if (item.m) {
                    const extra = document.createElement("span");
                    extra.className = "ref-hit-method";
                    extra.textContent = item.k === "function" ? `.${item.m}()` : item.m;
                    a.append(extra);
                }
                const summary = document.createElement("span");
                summary.className = "ref-hit-summary";
                summary.textContent = item.s;
                a.append(summary);
                li.append(a);
                return li;
            }),
        );
        const searching = query.trim() !== "";
        list.hidden = !searching || found.length === 0;
        empty.hidden = !searching || found.length > 0;
    };
    input.addEventListener("input", render);
    input.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
            const first = list.querySelector<HTMLAnchorElement>("a");
            if (first) window.location.href = first.href;
        } else if (event.key === "Escape") {
            input.value = "";
            render();
        }
    });
    window.addEventListener("keydown", (event) => {
        if (event.key === "/" && document.activeElement !== input && !(event.target instanceof HTMLInputElement)) {
            event.preventDefault();
            input.focus();
        }
    });
    // /reference/?q=sqrt (the 404 page's search box, or a link) starts with that search.
    const asked = new URLSearchParams(window.location.search).get("q");
    if (asked) {
        input.value = asked.slice(0, 200);
        input.focus();
    }
    render();
}
