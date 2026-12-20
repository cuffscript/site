import { initColorScheme, toggleColorScheme } from "./colorScheme";

// The header markup and the early theme script are written into every page at build time
// (scripts/lib/site-header.mjs), so the page paints with them already in place. This only wires up the
// theme toggle; CSS shows the sun or the moon icon from <html data-theme>.
export function renderHeader(): void {
  const themeToggle = document.getElementById("theme-toggle");
  themeToggle?.addEventListener("click", () => toggleColorScheme());

  // The "More" menu is a <details>, so it opens without JavaScript; this closes it on a click elsewhere or Escape.
  const more = document.querySelector<HTMLDetailsElement>(".nav-more");
  if (!more) return;
  document.addEventListener("click", (event) => {
    if (more.open && !more.contains(event.target as Node)) more.open = false;
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && more.open) {
      more.open = false;
      more.querySelector("summary")?.focus();
    }
  });
}

export { initColorScheme };
