// The /changelog/ page, made from the engine's docs/CHANGELOG.md as GitHub serves it. The browser fetches the
// file when the page opens (src/changelogPage.ts), so a release shows up without rebuilding the site and the
// site keeps no copy of it. No Node imports, so the tests run exactly what the browser runs.
//
// The text is not ours: it is rendered with renderMarkdown's `untrusted` option (no raw HTML, safe links only).
import { escapeAttr, escapeText, githubSlug, renderMarkdown } from "./markdown.mjs";
import { codeLinker, referenceUrl, releaseId } from "./site-links.mjs";

export const CHANGELOG_PATH = "docs/CHANGELOG.md";
const ERRORS_PATH = "docs/reference/errors.md";

/** What a version heading of the changelog looks like: "## v6.6.0 - 2026-12-04". */
const RELEASE_RE = /^##\s+v?(\d+\.\d+\.\d+(?:[-+][\w.]+)?)(?:\s+[-–—]\s+(.+))?$/;

/**
 * Splits a changelog into its releases, newest first as written. Within a release the "## Description"
 * heading is dropped, any other "## " heading becomes "### ", and the "---" between releases goes.
 */
export function parseChangelog(text) {
    const lines = text.replace(/\r\n?/g, "\n").split("\n");
    const intro = [];
    const releases = [];
    let current = null;
    let fence = null;
    for (const line of lines) {
        const fm = /^ {0,3}(`{3,}|~{3,})/.exec(line);
        if (fm) fence = fence ? (line.trim() === fence ? null : fence) : fm[1];
        const rm = fence ? null : RELEASE_RE.exec(line.trimEnd());
        if (rm) {
            current = { version: rm[1], date: rm[2] ?? "", heading: line.replace(/^##\s+/, "").trim(), lines: [] };
            releases.push(current);
            continue;
        }
        if (!current) {
            if (!/^#\s/.test(line)) intro.push(line);
            continue;
        }
        if (!fence && /^##\s+Description\s*$/i.test(line)) continue;
        current.lines.push(!fence && /^##\s/.test(line) ? `#${line}` : line);
    }
    const trim = (ls) => {
        const out = [...ls];
        while (out.length && (out[0].trim() === "" || out[0].trim() === "---")) out.shift();
        while (out.length && (out[out.length - 1].trim() === "" || out[out.length - 1].trim() === "---")) out.pop();
        return out.join("\n");
    };
    return {
        intro: trim(intro),
        releases: releases.map((r) => ({ version: r.version, date: r.date, heading: r.heading, body: trim(r.lines) })),
    };
}

/** "docs/reference/../guide/x.md" -> "docs/guide/x.md"; a path that climbs out of the repository keeps its "..". */
function normalizePath(p) {
    const out = [];
    for (const part of p.split("/")) {
        if (part === "" || part === ".") continue;
        if (part === ".." && out.length && out[out.length - 1] !== "..") out.pop();
        else out.push(part);
    }
    return out.join("/");
}

/** Lines outside fenced code blocks go through fn. */
function mapOutsideFences(text, fn) {
    let fence = null;
    return text
        .split("\n")
        .map((line) => {
            const fm = /^ {0,3}(`{3,}|~{3,})/.exec(line);
            if (fm) {
                fence = fence ? (line.trim() === fence ? null : fence) : fm[1];
                return line;
            }
            return fence ? line : fn(line);
        })
        .join("\n");
}

/** Runs fn on the parts of a line that are not inline code. */
function outsideCodeSpans(line, fn) {
    return line
        .split(/(`+[^`]*`+)/)
        .map((part, i) => (i % 2 ? part : fn(part)))
        .join("");
}

/**
 * Renders the changelog.
 *   data: {
 *     site: { repo, branch },                     where the engine lives on GitHub
 *     pages: [{ slug, source }],                  the reference pages (src/generated/reference/index.json)
 *     functions: { [name]: { page, anchor } },    the same index's functions
 *     errorCodes: string[], libraries: string[]   for links from inline code
 *   }
 * Returns { navHtml, articleHtml, releases, latest }. Each release is a section with the id "v6.9.1", and
 * also carries the id GitHub gives its heading ("v691---2026-12-15"), which is what links into the
 * changelog from the engine's other docs use.
 */
export function renderChangelog(text, data) {
    const { intro, releases } = parseChangelog(text);
    if (releases.length === 0) throw new Error("the changelog has no releases");
    const github = `https://github.com/${data.site.repo}`;
    const pageBySource = new Map(data.pages.map((p) => [p.source, p.slug]));
    const sourceBySlug = new Map(data.pages.map((p) => [p.slug, p.source]));
    const releaseBySlug = new Map(releases.map((r) => [githubSlug(r.heading), r.version]));

    /** Where a link written in the changelog points on this site; a release links files as they were in its tag. */
    const resolve = (target, release) => {
        if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("/")) return target;
        const hashAt = target.indexOf("#");
        const file = hashAt === -1 ? target : target.slice(0, hashAt);
        const anchor = hashAt === -1 ? "" : target.slice(hashAt + 1);
        const rel = file ? normalizePath(`docs/${file}`) : CHANGELOG_PATH;
        if (rel.startsWith("..")) return target;
        if (rel === CHANGELOG_PATH) {
            const version = releaseBySlug.get(anchor);
            return version ? `#${releaseId(version)}` : anchor ? `#${anchor}` : "#";
        }
        if (rel === ERRORS_PATH) {
            const code = anchor.toUpperCase();
            return /^E\d+-\d{3}$/.test(code) ? `/errors/#${code}` : "/errors/";
        }
        if (pageBySource.has(rel)) return `${referenceUrl(pageBySource.get(rel))}${anchor ? `#${anchor}` : ""}`;
        return `${github}/blob/${release ? releaseId(release) : data.site.branch}/${rel}${anchor ? `#${anchor}` : ""}`;
    };

    /** Rewrites the links of a release; a link to a function's page lands on its row. */
    const rewrite = (body, release) =>
        mapOutsideFences(body, (line) =>
            outsideCodeSpans(
                line.replace(/\[`([A-Za-z_]\w*)`\]\(([^)\s#]+)\)/g, (all, fn, target) => {
                    const home = data.functions[fn];
                    const dest = normalizePath(`docs/${target}`);
                    return home?.anchor && sourceBySlug.get(home.page) === dest ? `[\`${fn}\`](${target}#${home.anchor})` : all;
                }),
                (part) => part.replace(/\]\(([^)\s]+)((?:\s+"[^"]*")?)\)/g, (_all, target, title) => `](${resolve(target, release)}${title})`),
            ),
        );

    const opts = { file: CHANGELOG_PATH, vars: false, untrusted: true, wrapTables: "table-scroll", codeLink: codeLinker(data) };
    const sections = releases.map((r) => {
        const id = releaseId(r.version);
        const alias = githubSlug(r.heading);
        const aliasAnchor = alias && alias !== id ? `<a class="cl-alias" id="${escapeAttr(alias)}"></a>` : "";
        const date = r.date ? `<span class="cl-date">${escapeText(r.date)}</span>` : "";
        return (
            `<section class="guide-section cl-release" id="${escapeAttr(id)}">${aliasAnchor}\n` +
            `<h2><a class="cl-version" href="#${escapeAttr(id)}">v${escapeText(r.version)}</a>${date}</h2>\n` +
            `${renderMarkdown(rewrite(r.body, r.version), opts).html}\n</section>`
        );
    });
    const majors = [...new Set(releases.map((r) => r.version.split(".")[0]))];
    const navHtml = majors
        .map((major) => {
            const list = releases.filter((r) => r.version.split(".")[0] === major);
            const links = list.map(
                (r) => `<a href="#${escapeAttr(releaseId(r.version))}">${escapeText(r.version)}${r.date ? ` <span class="cl-nav-date">${escapeText(r.date)}</span>` : ""}</a>`,
            );
            return `<div class="guide-toc-group">\n<h2>Version ${escapeText(major)}</h2>\n${links.join("\n")}\n</div>`;
        })
        .join("\n");
    const newest = releases[0];
    const oldest = releases[releases.length - 1];
    const lead =
        `<h1>Changelog</h1>\n<p class="guide-lead">Every release of the CuffScript engine, newest first: ${releases.length} releases from v${escapeText(oldest.version)} to v${escapeText(newest.version)}` +
        `${newest.date ? `, released ${escapeText(newest.date)}` : ""}. This is the engine's <a href="${escapeAttr(`${github}/blob/${data.site.branch}/${CHANGELOG_PATH}`)}" target="_blank" rel="noreferrer">docs/CHANGELOG.md</a>, ` +
        `read from GitHub as this page opens; to install a release, see <a href="/download/">Download</a>.</p>` +
        (intro ? `\n${renderMarkdown(rewrite(intro, null), opts).html}` : "");
    return { navHtml, articleHtml: `${lead}\n${sections.join("\n")}`, releases: releases.length, latest: newest.version };
}
