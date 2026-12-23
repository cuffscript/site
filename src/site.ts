// What every page of the site runs. The build puts this script into each page shell before the page's own
// (applySiteChrome in scripts/lib/site-header.mjs), so a page needs nothing of its own for any of it.
import { initColorScheme } from "./ui/colorScheme";
import { renderHeader } from "./ui/header";

// Pages without smooth scrolling, by the first part of their address. The IDE's panels scroll on their own.
const NO_SMOOTH_SCROLL = ["ide"];

initColorScheme();
renderHeader();

// Loaded apart, so a page without it does not download it.
if (!NO_SMOOTH_SCROLL.includes(window.location.pathname.split("/")[1] ?? "")) {
    import("./ui/smoothScroll").then((m) => m.initSmoothScroll(), () => undefined);
}
