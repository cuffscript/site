// The site header and the early theme script, written into every page shell at build time (and by the dev
// server), so the page paints with its header and its colour scheme already in place instead of waiting for
// the page's module script. src/ui/header.ts only wires up the theme toggle.

/** localStorage key of the chosen colour scheme; src/ui/colorScheme.ts uses the same one. */
export const THEME_STORAGE_KEY = "cuffscript-ide:theme";

const svg = (body) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

const ICON_SUN = svg(
    '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M2 12h2M20 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4"/>',
);
const ICON_MOON = svg('<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/>');
const ICON_MENU = svg('<path d="M4 6h16M4 12h16M4 18h16"/>');
const ICON_EXTERNAL = svg('<path d="M7 17L17 7"/><path d="M9 7h8v8"/>');

const BRAND_MARK = `<svg viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg">
  <path d="M43.294 55a24.745 23.277-44.124 0 1 25.468-24h410a16.497 15.518-44.124 0 1 15.021 16l-25.077 410a24.745 23.277-44.124 0 1-25.468 24h-410a16.497 15.518-44.124 0 1-15.021-16Z" fill="#008f6b"/>
  <text x="462" y="465" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Inter', 'Arial', sans-serif" font-size="208" font-weight="700" font-style="italic" letter-spacing="-13" fill="#fff" text-anchor="end" dominant-baseline="ideographic">CS</text>
</svg>`;

/** The header's navigation, in order: [key, label, href]. */
export const NAV_ITEMS = [
    ["ide", "IDE", "/ide/"],
    ["guide", "Guide", "/guide/"],
    ["reference", "Reference", "/reference/"],
    ["examples", "Examples", "/examples/"],
    ["errors", "Errors", "/errors/"],
    ["download", "Download", "/download/"],
];

/** The header's "More" menu: the pages that are not in the main navigation. */
export const MORE_ITEMS = [
    ["changelog", "Changelog", "/changelog/"],
    ["status", "Status", "/status/"],
    ["brand", "Logo and symbol", "/brand/"],
    ["thanks", "Thanks", "/thanks/"],
];

/** "/reference/dlc/math/index.html" → "reference"; "/" or "/index.html" → "home". */
export function navKeyFromPath(pagePath) {
    const first = String(pagePath ?? "/").split("/").filter(Boolean)[0] ?? "";
    return first === "" || first === "index.html" ? "home" : first;
}

export function renderSiteHeader(active) {
    const link = ([key, label, href]) => `<a href="${href}"${key === active ? ' aria-current="page"' : ""}>${label}</a>`;
    const nav = NAV_ITEMS.map(link).join("\n        ");
    const moreActive = MORE_ITEMS.some(([key]) => key === active);
    const more = MORE_ITEMS.map(link).join("");
    // The narrow screen's menu: every page in one list, behind a button. CSS shows it or the navigation, never both.
    const menu = `<details class="nav-menu"><summary class="icon-btn" aria-label="Menu" title="Menu">${ICON_MENU}</summary><nav class="nav-menu-list" aria-label="Site">${NAV_ITEMS.map(link).join("")}<hr />${more}</nav></details>`;
    return `
    <header class="site-header">
      <a class="brand" href="/">${BRAND_MARK}<span>CuffScript</span></a>
      <nav class="site-nav">
        ${nav}
        <details class="nav-more"><summary${moreActive ? ' class="active"' : ""}>More</summary><div class="nav-more-menu">${more}</div></details>
      </nav>
      <div class="header-spacer"></div>
      <div class="header-actions">
        <a id="github-link" class="icon-btn" href="https://github.com/cuffscript/cuffscript" target="_blank" rel="noreferrer" title="GitHub repository">${ICON_EXTERNAL}</a>
        <button id="theme-toggle" class="icon-btn" type="button" title="Toggle theme"><span class="theme-icon-dark">${ICON_SUN}</span><span class="theme-icon-light">${ICON_MOON}</span></button>
        ${menu}
      </div>
    </header>
  `;
}

// Runs before the first paint: the stored choice, else the system preference (same rule as colorScheme.ts).
const THEME_SCRIPT = `<script>try{var t=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});if(t!=="light"&&t!=="dark")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.setAttribute("data-theme",t)}catch(e){}</script>`;

// The script every page shares; module scripts run in order, so it runs before the page's own.
const SITE_SCRIPT = '<script type="module" src="/src/site.ts"></script>';

// The system's choice until colorScheme.ts puts in the colour of the theme that is on.
const THEME_COLOR =
    '<meta name="theme-color" media="(prefers-color-scheme: light)" content="#ffffff" />\n    <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#14171a" />';

const HEADER_ROOT = '<div id="site-header-root"></div>';

/**
 * Adds the early theme script and the shared page script to <head>, and fills the empty header root,
 * after a link that skips it. A page with an address of its own (og:url) names it as the canonical one. Leaves other
 * HTML untouched.
 */
export function applySiteChrome(html, pagePath = "/") {
    let out = html;
    if (out.includes(HEADER_ROOT)) {
        // The skip link needs a <main> it can go to.
        out = out.replace(/<main(?![^>]*\sid=)/, '<main id="main" tabindex="-1"');
        const main = /<main[^>]*\sid="([^"]+)"/.exec(out)?.[1];
        const skip = main ? `<a class="skip-link" href="#${main}">Skip to the content</a>` : "";
        out = out.replace(HEADER_ROOT, () => `${skip}<div id="site-header-root">${renderSiteHeader(navKeyFromPath(pagePath))}</div>`);
    }
    if (!out.includes(THEME_SCRIPT) && /<meta charset="UTF-8"\s*\/?>/i.test(out)) {
        out = out.replace(/<meta charset="UTF-8"\s*\/?>/i, (meta) => `${meta}\n    ${THEME_SCRIPT}\n    ${SITE_SCRIPT}\n    ${THEME_COLOR}`);
        out = out.replace(/([ \t]*)<meta property="og:url" content="([^"]+)" \/>/, (tag, indent, url) => `${tag}\n${indent}<link rel="canonical" href="${url}" />`);
    }
    return out;
}
