// What every page of the site runs. The build puts this script into each page shell before the page's own
// (applySiteChrome in scripts/lib/site-header.mjs), so a page needs nothing of its own for any of it.
import { initColorScheme } from "./ui/colorScheme";
import { renderHeader } from "./ui/header";
import { initBackToTop } from "./ui/backToTop";
import { initCopyCode } from "./ui/copyCode";

// Pages without smooth scrolling, by the first part of their address. The IDE's panels scroll on their own.
const NO_SMOOTH_SCROLL = ["ide"];

initColorScheme();
renderHeader();
initCopyCode();
initBackToTop();

// It smooths the wheel, so a phone (no mouse, no touchpad) goes without: nothing to download, and nothing
// that runs on every frame. Loaded apart for the same reason.
const hasWheel = window.matchMedia("(any-pointer: fine)").matches;

if (hasWheel && !NO_SMOOTH_SCROLL.includes(window.location.pathname.split("/")[1] ?? "")) {
    import("./ui/smoothScroll").then((m) => m.initSmoothScroll(), () => undefined);
}
