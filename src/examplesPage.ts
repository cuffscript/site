// /examples/: the IDE's example programs, each runnable in the page (built by scripts/lib/reference-pages.mjs).
import "./styles/base.css";
import { initColorScheme } from "./ui/colorScheme";
import { renderHeader } from "./ui/header";
import { initSmoothScroll } from "./ui/smoothScroll";
import { scheduleHighlightCuffBlocks } from "./editor/staticHighlight";
import { initRunnables } from "./ui/runnable";
import { initTocSpy } from "./ui/tocSpy";
import { initCollapsibleToc } from "./ui/collapsibleToc";

initColorScheme();
initSmoothScroll();
renderHeader();
scheduleHighlightCuffBlocks();
initRunnables();

initCollapsibleToc(document.getElementById("guide-toc"), "Examples");

initTocSpy(
    Array.from(document.querySelectorAll<HTMLAnchorElement>(".guide-toc a")),
    Array.from(document.querySelectorAll<HTMLElement>(".ex-card")),
);
