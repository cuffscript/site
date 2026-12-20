// /brand/: the CuffScript logo and symbol, shown and offered for download straight from the engine repository's
// assets/ folder (raw.githubusercontent.com sends Cross-Origin-Resource-Policy: cross-origin, so the
// cross-origin-isolated site can show them). The site keeps no copy; check-engine makes sure every file named
// here is still in the engine checkout.
import { escapeAttr, escapeText } from "./markdown.mjs";

/** The artwork, by what it is. `files` are in assets/ of the engine repository; the first one is shown. */
export const BRAND_ASSETS = [
    {
        id: "symbol",
        title: "The symbol",
        text: "The CS mark on its own: for icons, avatars, favicons and anywhere small or square.",
        files: [
            ["cuffscript_symbol.svg", "SVG"],
            ["cuffscript_symbol_512.png", "PNG, 512 × 512"],
            ["cuffscript_symbol.ico", "ICO, for Windows"],
        ],
    },
    {
        id: "horizontal",
        title: "The horizontal logo",
        text: "The symbol and the name side by side: for headers, banners and slides.",
        files: [
            ["cuffscript_horiz.svg", "SVG"],
            ["cuffscript_horiz.png", "PNG"],
        ],
    },
    {
        id: "vertical",
        title: "The vertical logo",
        text: "The name under the symbol: for square spaces, posters and covers.",
        files: [
            ["cuffscript_vertical.svg", "SVG"],
            ["cuffscript_vertical.png", "PNG"],
        ],
    },
];

/** The editable source of all of them. */
export const BRAND_SOURCE = ["cuffscript.ai", "Adobe Illustrator"];

/** Every file the page names, for the check against the engine checkout. */
export function brandFiles() {
    return [...BRAND_ASSETS.flatMap((a) => a.files.map(([f]) => f)), BRAND_SOURCE[0]];
}

const COLOURS = [
    ["CuffScript green", "#008f6b", "The symbol and “Cuff”."],
    ["Ink", "#333333", "“Script” in the logos, on a light background."],
    ["White", "#ffffff", "The letters CS inside the symbol."],
];

export function buildBrandPage(ctx) {
    const raw = (file) => `https://raw.githubusercontent.com/${ctx.site.repo}/${ctx.site.branch}/assets/${file}`;
    const blob = (rel) => `https://github.com/${ctx.site.repo}/blob/${ctx.site.branch}/${rel}`;
    const cards = BRAND_ASSETS.map((a) => {
        const [shown] = a.files[0];
        const links = a.files
            .map(([file, kind]) => `<li><a href="${escapeAttr(raw(file))}" download="${escapeAttr(file)}" target="_blank" rel="noreferrer">${escapeText(kind)}</a></li>`)
            .join("");
        return (
            `<section class="brand-card" id="${escapeAttr(a.id)}">\n` +
            `<div class="brand-art brand-art-${escapeAttr(a.id)}"><img src="${escapeAttr(raw(shown))}" alt="${escapeAttr(`CuffScript ${a.title.replace(/^The /, "")}`)}" loading="lazy" decoding="async" /></div>\n` +
            `<div class="brand-card-text"><h2>${escapeText(a.title)}</h2>\n<p>${escapeText(a.text)}</p>\n<ul class="brand-files">${links}</ul></div>\n</section>`
        );
    }).join("\n");
    const colours = COLOURS.map(
        ([name, hex, use]) =>
            `<li class="brand-colour"><span class="brand-swatch" style="background:${escapeAttr(hex)}"></span><span><strong>${escapeText(name)}</strong> <code>${escapeText(hex)}</code><br />${escapeText(use)}</span></li>`,
    ).join("\n");
    return {
        articleHtml:
            `<h1>Logo and symbol</h1>\n` +
            `<p class="guide-lead">The CuffScript logo in its three forms, to download and use when you write about CuffScript, teach it or build something with it. ` +
            `They come straight from the <a href="${escapeAttr(`https://github.com/${ctx.site.repo}/tree/${ctx.site.branch}/assets`)}" target="_blank" rel="noreferrer">assets folder</a> of the main repository, so they are always the current ones.</p>\n` +
            `<div class="brand-cards">\n${cards}\n</div>\n` +
            `<section class="guide-section" id="colours">\n<h2>Colours</h2>\n<ul class="brand-colours">\n${colours}\n</ul>\n</section>\n` +
            `<section class="guide-section" id="using">\n<h2>Using the logo</h2>\n<ul>\n` +
            `<li>Write the name <strong>CuffScript</strong>: one word, with a capital C and a capital S. Its files end in <code>.cuff</code>.</li>\n` +
            `<li>Use the files as they are. Keep the proportions and the colours, and leave space around the logo. On a dark background, put the horizontal or vertical logo on a light area, because “Script” is dark; the symbol works on any background.</li>\n` +
            `<li>Prefer SVG: it stays sharp at every size. The PNG files are for places that do not take SVG.</li>\n` +
            `<li>The files are part of the repository and come under its <a href="${escapeAttr(blob("LICENSE"))}" target="_blank" rel="noreferrer">Apache-2.0 license</a>, which, as its section 6 says, does not grant permission to use the name or the logo as a trademark.</li>\n` +
            `</ul>\n<p>The editable source of all three is <a href="${escapeAttr(raw(BRAND_SOURCE[0]))}" download="${escapeAttr(BRAND_SOURCE[0])}" target="_blank" rel="noreferrer"><code>${escapeText(BRAND_SOURCE[0])}</code></a> (${escapeText(BRAND_SOURCE[1])}).</p>\n</section>`,
    };
}
