import { initColorScheme, toggleColorScheme } from "./colorScheme";

// The header markup and the early theme script are written into every page at build time
// (scripts/lib/site-header.mjs), so the page paints with them already in place. This only wires up the
// theme toggle; CSS shows the sun or the moon icon from <html data-theme>.
export function renderHeader(): void {
  const themeToggle = document.getElementById("theme-toggle");
  themeToggle?.addEventListener("click", () => toggleColorScheme());
}

export { initColorScheme };
