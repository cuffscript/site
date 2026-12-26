# Maintaining the CuffScript website

How the site is put together and how it stays in step with the engine. For what the site is, see the [README](README.md).

## Pages

Entry points, each its own folder so they build to clean URLs:

- `/` — `index.html` / `src/home.ts` — landing page.
- `/ide/` — `ide/index.html` / `src/ide.ts` — the IDE. The parameter hints and the list of keywords and
  functions (Ctrl+Space, or the right-click menu) are `src/editor/assist.ts`, over `src/editor/signatures.ts`,
  which reads the program's text. How the engine's functions are called comes from the generated reference
  (`scripts/lib/signatures.mjs`, loaded as `virtual:signatures`), so a sync updates it.
- `/guide/` and `/guide/<chapter>/` — `guide/index.html` / `src/guide.ts` — the language guide: an overview,
  then one page per file in `content/guide/`, all from the one shell (virtual pages, as for the reference below).
  `scripts/lib/guide-pages.mjs` puts the pages together. Link to a section as `/guide/#id` from anywhere, or
  `#id` within the guide: the build finds the chapter that has it. The overview sends an old `/guide/#id`
  address, from when the guide was one page, to the right chapter. The search (`src/guideSearch.ts`) looks
  through the guide's text, which is loaded as `virtual:guide-search` when the box is first used.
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
  written for the site: see [The reference](#the-reference).
  Every page shares the one shell; `scripts/vite-plugin-content.mjs` adds the others to the build as
  virtual pages (and serves them in `npm run dev`), so a page the engine adds needs no change here.
- `/changelog/` — `changelog/index.html` / `src/changelogPage.ts` — every release of the engine. The
  browser reads the engine's `docs/CHANGELOG.md` from GitHub as the page opens (`src/changelogSource.ts`,
  shared with the landing page's news card) and renders it with `scripts/lib/changelog-render.mjs`, so a
  release appears without rebuilding the site, and the site keeps no copy of the file. The text is rendered
  with the Markdown renderer's `untrusted` option: no raw HTML blocks, only `<sup>`, `<sub>`, `<kbd>` and
  `<br>` without attributes, and only links to the web, mail or this site. Links are rewritten as on the
  reference, and a file a release names is linked as it was in that release's tag.
- `/examples/` — `examples/index.html` / `src/examplesPage.ts` — the IDE's example programs
  (`src/examples/`), each runnable in the page. They are read by the same rules as the IDE's menu
  (`listExampleProjects` in `scripts/lib/reference-pages.mjs` mirrors `src/examples/discover.ts`, and a
  test checks that the two agree).
- `/brand/` — `brand/index.html` / `scripts/lib/brand.mjs` — the logo and the symbol, shown and offered for
  download straight from the engine repository's `assets/` folder on `raw.githubusercontent.com` (which sends
  `Cross-Origin-Resource-Policy: cross-origin`, so the isolated site can show them). The site keeps no copy.
  `BRAND_ASSETS` names the files; `check:engine` fails when one is no longer in the engine's `assets/`.
- `/thanks/` — `thanks/index.html` / `src/thanksPage.ts` — the engine repository's `THANKS.md`, read from
  GitHub as the page opens and rendered by `scripts/lib/thanks-render.mjs` (strict mode, as the changelog), one
  card per `## ` heading. A new name shows up without rebuilding the site. The picture is that of the GitHub
  profile the heading links to; without one the card shows the first letter of the name.
- `/status/` — `status/index.html` / `src/statusPage.ts` — the newest CI run of each workflow in the repositories
  of `statusRepos` (`src/siteConfig.json`), from GitHub's API; `scripts/lib/status-render.mjs` decides what counts
  and how often to ask. The API allows 60 requests an hour per address without signing in, so each repository is
  one request, repeated every minute while a check runs and every five otherwise, spread out when few are left.
  `deploy` names the check run that reports a deployment (Cloudflare Pages), one more request.
  A new workflow appears by itself. `ignore` names workflows that check nothing (such as the one that restarts
  jobs), and a repository without `branch`, whose workflows run on release tags, is asked for all its runs.
- `404.html` — `src/notFound.ts` — what Cloudflare Pages answers, with the status 404, for an address that
  matches no page (with a root `404.html` it no longer falls back to the home page). It names the address and
  offers a search of the reference (`/reference/?q=...` starts that search). `appType: "mpa"` in
  `vite.config.ts` makes `vite dev` and `vite preview` answer 404 too, instead of the home page.
- Icons: `public/favicon.svg`, and `public/apple-touch-icon.png` (180x180) for the iOS home screen. The latter is
  the engine's `assets/cuffscript_symbol_512.png` on a full square of its green, as iOS shows transparency as black
  and rounds the corners itself. A new page shell needs both `<link>` lines.
- The header (`scripts/lib/site-header.mjs`) has the main pages in `NAV_ITEMS` and the rest in `MORE_ITEMS`,
  a **More** menu. Under 900px one menu button holds them all. Both are `<details>`, so they open without
  JavaScript.
- The download page's **VS Code** card links the `.vsix` of the latest release of `vscodeRepo` (in
  `src/siteConfig.json`), which `src/download.ts` asks GitHub for as the page opens; without an answer it
  links the releases page.

The text of the landing page and the guide is **not** written in HTML: it lives
in `content/` as Markdown and is turned into HTML at build time (see [Content](#content)). `index.html` and `guide/index.html` are thin shells with
placeholders.

`scripts/lib/site-header.mjs` writes the shared header (logo, nav, theme toggle), a tiny theme script and the shared page script into every page at build time, so pages paint with them already in place and there's one place to change them.

That shared page script, `src/site.ts`, runs on every page before the page's own: the colour scheme, the header's menus and toggle, and smooth scrolling (Lenis, set up in `src/ui/smoothScroll.ts`). A new page gets all of it without a line of its own; a page that should not scroll smoothly goes in `NO_SMOOTH_SCROLL` there (the IDE is the only one). A device without a mouse or touchpad does not load Lenis, which only smooths the wheel.

The build also gives every page a link that skips the header, its canonical address (from `og:url`) and the colour of a phone's address bar, and writes `sitemap.xml` and `robots.txt` (`scripts/lib/sitemap.mjs`), so a new page is in them by itself. `src/site.ts` adds a Copy button to every program and command, and a button back to the top of a long page. `npm test` fails when a text colour in `src/styles/base.css` has a contrast under 4.5:1.

No page may be wider than the screen, or a phone lets it slide sideways. In `src/styles/base.css`, `body` breaks a word that is longer than its line, `.app-shell > main` is as wide as the screen, and grid columns that hold text are `minmax(0, 1fr)`, not `1fr`. A table or a program that needs more room scrolls in a box of its own: `.table-scroll` or `.table-fit` around a table (`npm test` checks that every table has one), and `overflow-x: auto` on a `pre`.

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
  highlighter used on the guide and landing pages. Both colour code by the one
  set of rules in `tokens.ts`, which also says how far Enter indents a line.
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
npm run typecheck && npm run lint
```

`.github/workflows/site-ci.yml` runs all of these and the build on every push to `main` and every pull request.

The site builds with Vite 8, which needs Node 20.19 or later; `.node-version` asks Cloudflare Pages
for Node 22, and `engines` in `package.json` says the same to npm.

`cuffscript-wasm` is published to npm, so a normal install picks it up. To
test against a local engine build instead (e.g. while iterating on the engine
itself), point the dependency at a local path in this repo's `package.json`:

```json
"cuffscript-wasm": "file:../cuffscript/npm"
```

(after running `make wasm` in the `cuffscript` repo so `npm/dist/` is
populated), or use `npm link`.

## Content

The text of the guide and the landing page is the Markdown in `content/`; nothing is written in HTML by
hand. With `npm run dev` running, saving a `.md` file reloads the browser.

```
content/
  guide/
    _lead.md           the guide's title and first paragraph
    01-start.md ...    one file = one chapter, with a page of its own (file name order = chapter order)
  home/
    00-hero.md ...     one file = one landing-page card (file name order = page order)
  download.md          the text of /download/
```

### Common tasks

| To | Do this |
|---|---|
| Fix a sentence | Edit the `.md` file and save |
| Add a guide section | Add `## Title {#english-id}` in a chapter file; the sidebar, the overview and the search follow |
| Add a guide chapter | Create `content/guide/NN-name.md` with `group:` at the top: it is `/guide/name/`; the overview and the landing page's docs grid follow |
| Add a landing-page card | Create `content/home/NN-name.md` with `id:` and `title:`; the sidebar follows |
| Reorder | Change the number at the start of the file name |
| Fix `/errors/` or `/reference/` | Not written here: they come from the engine's `docs/`. Fix the engine's docs, then `npm run update:engine` |
| Fix `/changelog/` | Fix the engine's `docs/CHANGELOG.md` and push it: the page reads it from GitHub, with nothing to rebuild |
| Fix `/examples/` | It shows the IDE examples (`src/examples/`); each description is the example's leading `note:` lines |
| Add an IDE example | Add `src/examples/NN_name.cuff` (several files: `NN_name/main.cuff` and the others). Menu text in `src/examples/labels.json` (made from the file name if missing) |
| Block a library in the browser | Add `"name": "reason"` to `blockedDlcs` in `src/engine/webPolicy.json` |

### Front matter

```
---
group: Functions                  # guide: the chapter's title
summary: Defining functions, ...  # guide: the line under the title, on the overview and on the landing page's docs card
home: false                       # guide: leave the chapter off the landing page
slug: functions                   # guide: the address, when it should not be the file name (optional)
---
```

A landing-page card has `id:` and `title:`, and optionally `toc:` (a shorter name for the sidebar) and
`type:` (`hero`, `news`, `docs`, `features`, `faq` or `links`; omitted, it is a plain card):

- `faq`: each `### Question` becomes an item that opens on click, with the text under it as the answer.
- `features`: each `### Title` becomes a tile (text and a short program); its `cuff` and `output` blocks are checked too.
- `links`: each `### [Title](/url)` becomes a tile that is one link, so the text under it may hold no link (the build stops).

### Syntax

Ordinary Markdown, plus:

| Write | Result |
|---|---|
| `## Title {#id}` | A guide section (`#id` in the URL). Unique in the whole guide. A shorter name in the contents: `{#id toc="Short"}` |
| `` `code` `` `**bold**` `*italic*` `[link](url)` | Inline markup. An outside link (`https://`) opens in a new tab |
| A table with `\|` columns | A table; write `\|` for a literal bar in a cell |
| `::: callout Title` … `:::` | A blue note box; `::: warn Title` is the red one |
| `::: p class` … `:::` | A paragraph with that class |
| A line that starts with `<` | Passed through as HTML (buttons and the like) |

Code is always escaped, so write `<year:[num]4>` as it is.

Inline code links itself: an error code (`` `E4-025` ``) goes to its entry on the error page, a function
name with `_` or written as a call (`` `math_sqrt` ``, `` `print(x)` ``) to its row in the reference, and
`` `DLC:math` `` to that library's page. A single word without `_` (`count`) is often a plain word and is
not linked, and nothing in a heading or inside a link is.

### Code blocks are run by the engine

`npm run check:engine` runs every `cuff` block with the real engine. Mark a block that is wrong on purpose,
or only a fragment:

````
```cuff                        must run and exit with status 0
```cuff error=DivisionByZero   must fail with this error (a name is better than a code such as E4-006)
```cuff fragment               needs context around it: not run
```cuff skip                   not run (uses the network, for example)
````

A block that runs (not `fragment` or `skip`) gets **Run** (in the page, with the real engine) and **Open
in IDE** on the site, unless it uses a library the browser blocks (`filesystem`).

An `output` block right after a code block is compared with what the engine really prints, and readers
see it as the result. A program that prints nothing without failing passes on its exit status alone, so
give every example whose result matters an `output` block.

````
```cuff
print(1 + 2)
```

```output
3
```
````

### Values filled in at build time

`{{name}}` in the text becomes the real value when the site is built (not inside code blocks or inline
code). Never type such numbers by hand: they go stale when the engine or the examples change.

| Name | Value |
|---|---|
| `{{engine.dlcCount}}` / `{{engine.dlcNames}}` | How many libraries there are / their names (`math, string, ...`) |
| `{{engine.functionCount}}` / `{{engine.errorCodeCount}}` | How many built-in functions / error codes |
| `{{errors.raisedCount}}` | How many errors a program can raise (the count on the error page) |
| `{{reference.functionCount}}` / `{{reference.pageCount}}` | Functions described in the reference (with the built-ins) / reference pages |
| `{{error.Name}}` | The code the engine prints for that error (`{{error.DivisionByZero}}`); never write the code itself |
| `{{examples.count}}` | How many IDE examples there are |
| `{{engine.keywords}}` / `{{engine.keywordCount}}` | The reserved words (formatted as code) / how many |
| `{{docs.count}}` | How many guide chapters there are (landing page only) |
| `{{site.githubUrl}}` `{{site.blobUrl}}` `{{site.cloneUrl}}` `{{site.changelogUrl}}` `{{site.repoName}}` | Repository addresses (`src/siteConfig.json`) |

To fill values inside a code block, use a `vars` fence (` ```vars `). A line of its own can also become a
whole table:

| Line | Result |
|---|---|
| `{{engine:dlc-reference}}` | Every function, library by library (ones blocked in the IDE are marked) |
| `{{engine:error-codes}}` | Every error code (collapsible) |
| `{{engine:limits}}` | The engine's limits, read from its `limits.md` |

What a check cannot catch is a rule explained in words (the scope rules, say). When the engine's
CHANGELOG changes one, fix the text; explaining each rule in one place and linking to it elsewhere keeps
that to one edit.

`vite.config.ts` loads `scripts/vite-plugin-content.mjs`, which fills the `<!--@...-->` placeholders in the
page shells. To look at the generated HTML without Vite: `npm run content -- guide`.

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
  [below](#the-reference).
- `npm run check:engine -- --cuffc ../cuffscript/cuffc` runs every `cuff` code
  block in `content/` and every IDE example against the real engine, compares
  documented output, checks that functions mentioned in the text exist, and
  that the generated metadata and reference are up to date (running the
  reference's examples again). It points at the exact file and line of anything
  that no longer works. It uses the engine folder as it is, changes that are not
  committed included.
- `npm run check:engine -- --remote` does the same with the engine on GitHub (its
  `main` branch; `--remote=v6.11.3` for another branch or tag), so it needs no engine
  folder: it clones the engine into a temporary folder, builds it (`git`, `make` and a
  C++17 compiler are needed, and the build takes minutes) and deletes it afterwards.
- `npm test` also renders every page of the site and checks that every internal
  link lands on a page and an id that exist, and that every Open in IDE link
  carries a program the IDE can open.
- `.github/workflows/engine-compat.yml` runs both against the engine's `main`
  branch every week, so drift is reported without anyone remembering to look.
- The live "latest news" card on the landing page and the `/changelog/` page read the engine's
  `docs/CHANGELOG.md` from GitHub in the browser (`src/changelogSource.ts`), so they need no sync.
  `npm test` renders the changelog of an engine checkout, if there is one next to the site, and checks
  its links with the rest.
- Libraries the browser IDE refuses to run (currently `filesystem`) are listed
  in `src/engine/webPolicy.json`; the guide's tables mention it automatically.

### The reference

`/reference/` is the engine's own `docs/reference/`. `npm run sync:engine` reads it
(`scripts/lib/engine-reference.mjs`) and writes `src/generated/reference/`. It does more than copy:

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

`public/_headers` also lets browsers keep everything under `/assets/` for a year: those files are named
after a hash of their content, so a new build gives a changed file a new name.

### The IDE's right-click menu

`src/ui/contextMenu.ts` is the menu (keyboard: arrows, Home, End, Enter, Escape; Shift + right-click keeps
the browser's own). `src/ide.ts` gives the editor, the output panel and the file tabs their items. **Look
up** uses the reference's function index, which the IDE loads when the page is idle rather than with it.

## Build

```bash
npm run build
```

Outputs a static site in `dist/` (`index.html`, `ide/index.html`,
`guide/<chapter>/index.html`, `reference/<page>/index.html`, ...) that can be hosted anywhere that serves static files with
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

The **Format** button (Shift+Alt+F) lays the open file out with the package's `cuffFormat`, the same
formatter as `cufffmt`, in a worker of its own that stays loaded (formatting runs nothing, so it needs
no fresh engine). It needs `cuffscript-wasm` 6.11.0 or later; an older package makes the button report
that the engine has no formatter. The result replaces the file as one edit, so Undo takes it back, and
the cursor stays on its line. `scripts/test/format.test.mjs` loads the installed package in Node and
checks the formatter.
