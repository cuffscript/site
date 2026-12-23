import { initColorScheme, toggleColorScheme } from "./colorScheme";

// The header markup and the early theme script are written into every page at build time
// (scripts/lib/site-header.mjs), so the page paints with them already in place. This only wires up the
// theme toggle; CSS shows the sun or the moon icon from <html data-theme>.
export function renderHeader(): void {
  const themeToggle = document.getElementById("theme-toggle");
  themeToggle?.addEventListener("click", () => toggleColorScheme());

  // The "More" menu, and the menu of a narrow screen, are <details>, so they open without JavaScript; this
  // closes them on a click elsewhere or Escape.
  const menus = document.querySelectorAll<HTMLDetailsElement>(".nav-more, .nav-menu");
  document.addEventListener("click", (event) => {
    for (const menu of menus) if (menu.open && !menu.contains(event.target as Node)) menu.open = false;
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    for (const menu of menus) {
      if (!menu.open) continue;
      menu.open = false;
      menu.querySelector("summary")?.focus();
    }
  });
}

export { initColorScheme };
