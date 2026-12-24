// sitemap.xml and robots.txt, written into the build by scripts/vite-plugin-content.mjs from the pages it builds.
import path from "node:path";

export const SITE_URL = "https://cuffscript.pages.dev";

/** The addresses of the built pages: ".../guide/classes/index.html" -> "/guide/classes/". Files such as 404.html are not pages. */
export function pageUrls(files, root) {
    return files
        .map((f) => path.relative(root, f).replace(/\\/g, "/"))
        .filter((f) => f === "index.html" || f.endsWith("/index.html"))
        .map((f) => `/${f.slice(0, -"index.html".length)}`)
        .sort();
}

export function sitemapXml(urls) {
    const entries = urls.map((u) => `  <url><loc>${SITE_URL}${u}</loc></url>`).join("\n");
    return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>\n`;
}

export const robotsTxt = () => `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`;
