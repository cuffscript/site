// The guide's pages: /guide/ (the overview, with the search and every chapter) and /guide/<chapter>/, one per
// file in content/guide/. buildGuide (content.mjs) renders the chapters; this puts them on their pages.
import { escapeAttr, escapeText, renderInline } from "./markdown.mjs";

export const guideUrl = (slug, id = "") => `/guide/${slug ? `${slug}/` : ""}${id ? `#${id}` : ""}`;

/** "03-control-flow.md" -> "control-flow"; `slug:` in the front matter overrides it. */
export function chapterSlug(file, data = {}) {
    return String(data.slug ?? file.replace(/^\d+-/, "").replace(/\.md$/, ""));
}

/** "/guide/control-flow/index.html" or "/guide/control-flow/" -> "control-flow"; the overview -> "". */
export function guideSlugFromPath(p) {
    return /\/?guide\/([^/]+)(?:\/(?:index\.html)?)?$/.exec((p ?? "").replace(/\\/g, "/"))?.[1]?.replace(/^index\.html$/, "") ?? "";
}

/**
 * Points links at a section to the chapter it is in. `/guide/#id` is how other pages (and the text in
 * content/) name a section, whichever chapter holds it. Inside a chapter, `slug`, plain `#id` works too.
 */
export function resolveGuideLinks(html, anchors, slug = null) {
    const pattern = slug === null ? /(<a\b[^>]*?\shref=")\/guide\/#([^"]+)"/g : /(<a\b[^>]*?\shref=")(?:\/guide\/)?#([^"]+)"/g;
    return html.replace(pattern, (all, before, id) => {
        const target = anchors.get(id);
        if (target === undefined) return all;
        return `${before}${target === slug ? `#${id}` : guideUrl(target, id)}"`;
    });
}

function navHtml(guide, slug) {
    const link = (g) => {
        if (g.slug !== slug) return `<a href="${guideUrl(g.slug)}">${renderInline(g.title)}</a>`;
        const sections = g.sections.map((s) => `<a href="#${escapeAttr(s.id)}">${escapeText(s.label)}</a>`).join("\n");
        return `<a href="${guideUrl(g.slug)}" class="active" aria-current="page">${renderInline(g.title)}</a>\n<div class="ref-toc-sub">\n${sections}\n</div>`;
    };
    return (
        `<div class="guide-toc-group">\n<h2>Guide</h2>\n<a href="/guide/"${slug ? "" : ' class="active" aria-current="page"'}>Overview</a>\n` +
        `${guide.groups.map(link).join("\n")}\n</div>`
    );
}

const SEARCH_BOX =
    `<div class="ref-search" role="search">\n<label class="ref-search-label" for="guide-search">Search the guide</label>\n` +
    `<input id="guide-search" class="search-input" type="search" autocomplete="off" spellcheck="false" placeholder="A word or two: sort a list, or_else, copy" />\n` +
    `<ul id="guide-search-results" class="ref-search-results" hidden></ul>\n<p id="guide-search-empty" class="ref-search-empty" hidden></p>\n</div>`;

/** Sends an old address, /guide/#section from when the guide was one page, to the chapter that has the section. */
function redirectScript(guide) {
    const bySlug = {};
    for (const [id, slug] of guide.anchors) (bySlug[slug] ??= []).push(id);
    const map = JSON.stringify(bySlug).replace(/</g, "\\u003c");
    return `<script>(function(m){try{var h=decodeURIComponent(location.hash.slice(1));if(h)for(var s in m)if(m[s].indexOf(h)>=0){location.replace("/guide/"+s+"/#"+h);return}}catch(e){}})(${map})</script>`;
}

/** One page of the guide. slug "" is the overview at /guide/. */
export function buildGuidePage(guide, slug) {
    if (!slug) {
        const chapters = guide.groups.map(
            (g, i) =>
                `<section class="guide-chapter">\n<h2><a href="${guideUrl(g.slug)}"><span class="guide-chapter-num">${i + 1}</span>${renderInline(g.title)}</a></h2>\n<p>${g.summary}</p>\n` +
                `<ul>\n${g.sections.map((s) => `<li><a href="${guideUrl(g.slug, escapeAttr(s.id))}">${escapeText(s.label)}</a></li>`).join("\n")}\n</ul>\n</section>`,
        );
        return {
            title: "CuffScript — Guide",
            description: "Learn the CuffScript language syntax and how to use the CuffScript Web IDE.",
            url: guideUrl(""),
            headHtml: redirectScript(guide),
            navHtml: navHtml(guide, ""),
            articleHtml: `${guide.leadHtml}\n${SEARCH_BOX}\n${chapters.join("\n")}`,
        };
    }
    const i = guide.groups.findIndex((g) => g.slug === slug);
    const chapter = guide.groups[i];
    if (!chapter) throw new Error(`there is no guide chapter "${slug}" in content/guide/`);
    const pager = (g, rel) =>
        g ? `<a class="ref-pager-${rel}" href="${guideUrl(g.slug)}"><span>${rel === "prev" ? "Previous" : "Next"}</span>${renderInline(g.title)}</a>` : "<span></span>";
    return {
        title: `${chapter.title} — CuffScript Guide`,
        description: textOf(chapter.summary),
        url: guideUrl(slug),
        headHtml: "",
        navHtml: navHtml(guide, slug),
        articleHtml: [
            SEARCH_BOX,
            `<p class="ref-crumbs"><a href="/guide/">Guide</a><span aria-hidden="true">/</span>Chapter ${i + 1} of ${guide.groups.length}</p>`,
            `<h1>${renderInline(chapter.title)}</h1>\n<p class="guide-lead">${chapter.summary}</p>`,
            chapter.html,
            `<nav class="ref-pager" aria-label="Guide chapters">${pager(guide.groups[i - 1], "prev")}${pager(guide.groups[i + 1], "next")}</nav>`,
        ].join("\n"),
    };
}

const ENTITIES = { "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&amp;": "&" };
const decode = (s) => s.replace(/&(?:lt|gt|quot|#39|amp);/g, (e) => ENTITIES[e]);

const NO_GAP_TAG = /^\/?(?:a|code|strong|em|sup|sub|kbd|span)\b/;

/**
 * HTML without its tags: inline tags leave no gap, every other tag is a space. Everything from a "<" to the
 * next ">" goes (to the next "<" or the end when there is none), so no "<" is left to form a tag again.
 */
export function stripTags(html) {
    const [text, ...parts] = html.split("<");
    return parts.reduce((out, part) => {
        const end = part.indexOf(">");
        return out + (NO_GAP_TAG.test(part) ? "" : " ") + (end === -1 ? "" : part.slice(end + 1));
    }, text);
}

/**
 * HTML as the text a reader sees. Its entities are decoded, so the result can hold "<": it is text, to be
 * escaped (escapeAttr, escapeText) or set as textContent, never used as HTML.
 */
function textOf(html) {
    return decode(stripTags(html.replace(/<div class="runnable-bar">[\s\S]*?<\/div>/g, " ")))
        .replace(/\s+/g, " ")
        .trim();
}

/** What the guide's search looks through: { t: title, c: chapter, u: address, x: text }, one per heading. */
export function buildGuideSearch(guide) {
    return guide.groups.flatMap((g) =>
        // A part starts at a section, or at a "###" heading inside one.
        g.html
            .split(/(?=<section class="guide-section" id=")|(?=<h3 id=")/)
            .filter((part) => /^<(?:section|h3)/.test(part))
            .map((part) => {
                const [heading, title] = /<h[23][^>]*>([\s\S]*?)<\/h[23]>/.exec(part);
                const id = /\sid="([^"]+)"/.exec(part)[1];
                return { t: textOf(title), c: g.title, u: guideUrl(g.slug, id), x: textOf(part.slice(part.indexOf(heading) + heading.length)) };
            }),
    );
}
