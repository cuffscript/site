// /changelog/: every release of the engine (the content is built by scripts/lib/reference-pages.mjs).
import "./styles/base.css";
import { initColorScheme } from "./ui/colorScheme";
import { renderHeader } from "./ui/header";
import { initSmoothScroll } from "./ui/smoothScroll";
import { scheduleHighlightCuffBlocks } from "./editor/staticHighlight";
import { initTocSpy } from "./ui/tocSpy";
import { initCollapsibleToc } from "./ui/collapsibleToc";

initColorScheme();
initSmoothScroll();
renderHeader();
scheduleHighlightCuffBlocks();

initCollapsibleToc(document.getElementById("guide-toc"), "Releases");

initTocSpy(
    Array.from(document.querySelectorAll<HTMLAnchorElement>(".guide-toc a")),
    Array.from(document.querySelectorAll<HTMLElement>(".cl-release")),
);
