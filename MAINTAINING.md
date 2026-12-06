# Maintaining the CuffScript website

How the site is put together and how it stays in step with the engine. For what the site is, see the [README](README.md).

## Pages

Eight entry points, each its own folder so they build to clean URLs:

- `/` — `index.html` / `src/home.ts` — landing page.
- `/ide/` — `ide/index.html` / `src/ide.ts` — the IDE.
- `/guide/` — `guide/index.html` / `src/guide.ts` — the language guide.
- `/errors/` — `errors/index.html` / `src/errors.ts` — the error reference: every
  error code with its meaning, usual cause, fix and the real report of an
  example, searchable by code, name or message. The entries are rendered at build
  time from `src/generated/engine-docs.json`; `src/errorSearch.ts` is the search.
- `/download/` — `download/index.html` / `src/download.ts` — the Windows installer and other ways
  to get CuffScript. The text is `content/download.md`; the installer link is built from the engine
  version (`releaseUrls` in `scripts/lib/content.mjs`), so syncing a new engine moves it, and
  `check:engine` notes when that release has no installer yet.
- `/reference/` and `/reference/<page>/` — `reference/index.html` / `src/reference.ts` — the engine's
  own reference documentation (`docs/reference/` in the engine repository): the language, every built-in
  and library function, the tools and the limits, with a search box on the overview. Nothing here is
  written for the site: see [The reference and the changelog](#the-reference-and-the-changelog).
  Every page shares the one shell; `scripts/vite-plugin-content.mjs` adds the others to the build as
  virtual pages (and serves them in `npm run dev`), so a page the engine adds needs no change here.
- `/changelog/` — `changelog/index.html` / `src/changelogPage.ts` — every release of the engine, from its
  `docs/CHANGELOG.md`.
- `/examples/` — `examples/index.html` / `src/examplesPage.ts` — the IDE's example programs
  (`src/examples/`), each runnable in the page. They are read by the same rules as the IDE's menu
  (`listExampleProjects` in `scripts/lib/reference-pages.mjs` mirrors `src/examples/discover.ts`, and a
  test checks that the two agree).

The text of the landing page and the guide is **not** written in HTML: it lives
in `content/` as Markdown and is turned into HTML at build time (see [Content](#content)). `index.html` and `guide/index.html` are thin shells with
placeholders.

`scripts/lib/site-header.mjs` writes the shared header (logo, nav, theme toggle) and a tiny theme script into every page at build time, so pages paint with them already in place and there's one place to change them; `src/ui/header.ts` only wires up the toggle.

### Programs that run in the page

A code block that runs as it is gets a bar with **Run** and **Open in IDE** (`src/ui/runnable.ts`). The
build decides which: on our own pages, every ```` ```cuff ```` block that `check:engine` runs (not
`fragment` or `skip`); on the reference, every example the sync ran with the real `cuffc`; never a
program that loads a library the browser IDE refuses. The bar's link is the IDE's share link for the
program (`ideUrl` in `scripts/lib/reference-pages.mjs`, read back by `decodeProjectHash` in
`src/ide/state.ts`), and Run runs that same program, loading the engine only when it is first pressed.

### Links from inline code

Inline code that names something the reference describes links to it, on every page: an error code
(`E4-025`) to `/errors/`, a function written with "_" or as a call (`math_sqrt`, `print(x)`) to its row
in the reference, a library (`DLC:math`) to its page. Plain words such as `count` are left alone. See
`makeCodeLink` in `scripts/lib/reference-pages.mjs`.

## Structure

- `src/engine/` — `engine.ts` (main-thread wrapper), `worker.ts` (the code
  that actually loads the wasm module and calls it), and `stdinChannel.ts`
  (the SharedArrayBuffer/Atomics protocol behind real-time `input()`). This is
  the "glue" layer between the wasm package and the UI.
- `src/editor/` — CodeMirror language definition, theme, and the static code
  highlighter used on the guide and landing pages.
- `src/ide/` — editor/tab/console state management.
- `src/examples/` — curated example projects. They are discovered from the
  folder (`NN_name.cuff`, or `NN_name/main.cuff` + more files); drop a file in
  and it appears in the IDE menu. Menu text is in `labels.json`.
- `content/` — the guide and landing-page text, as Markdown.
- `scripts/` — build-time tooling with no dependencies (Markdown converter,
  Vite plugin, engine metadata extractor, engine compatibility checker) and its
  tests in `scripts/test/`.
- `src/generated/engine-meta.json` — keywords, built-in functions and error
  codes of the engine, generated from its source. Committed; do not edit.
- `src/generated/engine-docs.json` — what the engine's `errors.md` and
  `limits.md` say (meaning, cause and fix of each error, a program that raises
  it and the report the real `cuffc` prints for it; the table of limits).
  Generated by `sync:engine`; committed; do not edit.
- `src/generated/reference/` — the engine's reference pages and changelog, ready for the site
  (`index.json` lists the pages, the page and row of every function, the releases, and any warnings).
  Generated by `sync:engine`; committed; do not edit.
- `src/styles/` — `base.css` (variables, shared header/buttons, the landing
  and guide pages) and `ide.css` (the IDE workspace only) — `ide.ts` imports
  both, `home.ts`/`guide.ts` import just `base.css`.

## Develop

```bash
npm install
npm run dev     # editing content/**/*.md reloads the page
npm test        # unit tests for the content pipeline (Node 22+)
```

`cuffscript-wasm` is published to npm, so a normal install picks it up. To
test against a local engine build instead (e.g. while iterating on the engine
itself), point the dependency at a local path in this repo's `package.json`:

```json
"cuffscript-wasm": "file:../cuffscript/npm"
```

(after running `make wasm` in the `cuffscript` repo so `npm/dist/` is
populated), or use `npm link`.

## Content

Write and edit the guide and the landing page in `content/` — see
[`content/README.md`](content/README.md) (in Korean) for the syntax and the
common tasks. In short: one Markdown file per guide group / landing-page card;
the table of contents, the landing page's "docs" grid and the reference tables
are generated; counts such as "10 libraries" are variables (`{{engine.dlcCount}}`)
instead of numbers typed by hand.

`vite.config.ts` loads `scripts/vite-plugin-content.mjs`, which fills the
`<!--@guide:...-->` / `<!--@home:...-->` placeholders in the page shells. To
look at the generated HTML without Vite: `npm run content -- guide`.

## Staying compatible with the engine

The site follows the engine instead of being updated by hand:

- `npm run update:engine` does everything below in one go (build the engine,
  sync, check). Pass a custom engine folder as `CUFFSCRIPT_ENGINE=<dir>`.
- `npm run sync:examples` replaces the IDE examples with the engine's numbered
  example programs (one that loads a module becomes a folder project; one that
  needs a library the browser blocks is skipped). Menu names live in
  `src/examples/labels.json`.
- `npm run sync:engine -- ../cuffscript` reads the engine's **source** and
  regenerates `src/generated/engine-meta.json` (keywords, library functions,
  error codes) and `src/generated/engine-docs.json` (the error reference and
  the limits table, which needs a built `cuffc` to run each error example; a
  listed example that raises another code stops the sync). If a built `cuffc` is
  next to it, every function is also checked against the real binary. Code highlighting and the generated
  reference tables follow automatically. With a `cuffc` it also writes `src/generated/reference/`: see
  [below](#the-reference-and-the-changelog).
- `npm run check:engine -- --cuffc ../cuffscript/cuffc` runs every `cuff` code
  block in `content/` and every IDE example against the real engine, compares
  documented output, checks that functions mentioned in the text exist, and
  that the generated metadata and reference are up to date (running the
  reference's examples again). It points at the exact file and line of anything
  that no longer works.
- `npm test` also renders every page of the site and checks that every internal
  link lands on a page and an id that exist, and that every Open in IDE link
  carries a program the IDE can open.
- `.github/workflows/engine-compat.yml` runs both against the engine's `main`
  branch every week, so drift is reported without anyone remembering to look.
- The live "latest news" card on the landing page reads the engine's
  `docs/CHANGELOG.md` from GitHub in the browser (`src/newsFeed.ts`).
- Libraries the browser IDE refuses to run (currently `filesystem`) are listed
  in `src/engine/webPolicy.json`; the guide's tables mention it automatically.

### The reference and the changelog

`/reference/` and `/changelog/` are the engine's own `docs/reference/` and `docs/CHANGELOG.md`.
`npm run sync:engine` reads them (`scripts/lib/engine-reference.mjs`) and writes
`src/generated/reference/`. It does more than copy:

- **Which pages, in what order, called what** come from the engine's `docs/README.md` and each folder's
  `README.md` (the libraries table), so a page the engine adds appears by itself (in "More" until it is
  given a group in `GROUPS`). `errors.md` is left out: the site's `/errors/` page is built from it.
- **Links** are rewritten to where the target lives on this site, or to the file on GitHub. Every anchor
  is checked against the ids the site's renderer really gives the target page (the same GitHub-style
  ids the engine's own link check uses), and every file against the engine checkout.
- **Every function gets an anchor** on the table row that describes it, so the function index, the
  search and inline code can land on the row. The page of each function comes from the engine's
  function index.
- **Every example that the engine's docs check runs** (a ```` ```cuff ```` block followed by
  ```` ```output ````, or marked `error E4-025` or `run`) is run with the real `cuffc`, by the same rules
  as the engine's `tools/docs.py`. Output that differs stops the sync; the examples that pass get the
  Run bar.
- The notes meant for the engine's maintainers ("This table is generated ...") are dropped.

What does not make a page wrong (a link to a heading that no longer exists) is printed as a warning
and kept in `index.json`; a test fails while there is one, so it gets noticed. A whole sync of the
reference takes a few seconds.

### Real-time input()

The IDE answers `input()` inline in the console as the program runs, instead
of asking for stdin up front. This needs the page to be [cross-origin
isolated](https://developer.mozilla.org/en-US/docs/Web/API/crossOriginIsolated)
(for `SharedArrayBuffer` + `Atomics.wait`, see `src/engine/stdinChannel.ts`) —
`vite.config.ts` sets the required headers for `dev`/`preview`, and
`public/_headers` does the same for Cloudflare Pages in production. If a
deploy target doesn't honor `public/_headers`, add the equivalent
`Cross-Origin-Opener-Policy: same-origin` /
`Cross-Origin-Embedder-Policy: require-corp` headers there yourself. Without
them, the IDE falls back to the old "type stdin ahead of time" panel
automatically — no code changes needed either way.

## Build

```bash
npm run build
```

Outputs a static site in `dist/` (`index.html`, `ide/index.html`,
`guide/index.html`, `reference/<page>/index.html`, ...) that can be hosted anywhere that serves static files with
correct MIME types for `.wasm`. Most static hosts (Netlify, Vercel, Cloudflare
Pages, GitHub Pages) resolve `/ide` and `/guide` to their folder's
`index.html` automatically; if yours doesn't, add a rewrite for
`/ide -> /ide/` and `/guide -> /guide/`.

## IDE features that depend on the engine

The IDE's **View bytecode** button runs a program and prints the bytecode that each piece of it is
compiled into (what `cuffc --bytecode` does). It needs a `cuffscript-wasm` that exports
`cuffBytecode` (the function is declared in the engine's `wasm/bindings.cpp`). If the installed
package is older, the button still shows and reports that the engine cannot do it yet, so run
`npm update cuffscript-wasm` after publishing the engine. To hide the button instead, set
`viewBytecode` to `false` in `src/siteConfig.json`.
