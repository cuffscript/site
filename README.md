# CuffScript Website

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-646CFF?style=flat&logo=vite&logoColor=white)
![WebAssembly](https://img.shields.io/badge/WebAssembly-654FF0?style=flat&logo=webassembly&logoColor=white)
![License](https://img.shields.io/badge/License-Apache%202.0-red?style=flat)

**Learn and run [CuffScript](https://github.com/cuffscript/cuffscript) in your browser, with nothing to install.**

CuffScript is a small, readable scripting language with a C++ engine. This site is its home on the web. It has an IDE that runs
the real engine, compiled to WebAssembly, a full language guide, the complete reference, runnable examples, and a page for every
error the engine can raise. Code on every page runs in place with one click.

```cuff
func greet(str name) do:
    return f"Hello, {name}!"
end

list names = ["Ada", "Linus"]
loop each str n in names do:
    print(greet(n))
end
```

## Features

- **Browser IDE** ([`/ide/`](https://cuffscript.pages.dev/ide/)): an editor with syntax highlighting, parameter hints, projects of several
  files, live `input()` in the console, ready-made examples, and views of the tokens, syntax tree and bytecode. **Share link**
  turns a whole program into a URL.
- **Language guide** ([`/guide/`](https://cuffscript.pages.dev/guide/)): the language from the first program to classes, errors,
  patterns, libraries, embedding and a cookbook of short recipes, a page per chapter, with a search. Every example in it is run against the real engine before the
  site is built.
- **Reference** ([`/reference/`](https://cuffscript.pages.dev/reference/)): the language, every built-in and library function,
  the tools and the limits, taken from the engine's own documentation, with a search that finds a function by its name, its
  method name or a part of it. Every example in it is run with the real engine when the site is synced.
- **Examples** ([`/examples/`](https://cuffscript.pages.dev/examples/)): complete programs, from Hello World to small real
  programs, each runnable in the page or in the IDE.
- **Error reference** ([`/errors/`](https://cuffscript.pages.dev/errors/)): every error code with what it means, its usual cause
  and fix, and the report the engine prints, searchable by code, name or message. An error in the IDE links straight to it.
- **Changelog** ([`/changelog/`](https://cuffscript.pages.dev/changelog/)): every release of the engine, read live from
  its `docs/CHANGELOG.md` on GitHub.
- **Download** ([`/download/`](https://cuffscript.pages.dev/download/)): the Windows installer, which sets up `cuffc`, the
  `cuffsh` shell, the `cufffmt` formatter, a desktop IDE and the examples; the VS Code extension; and how to build from
  source on other systems.
- **Status** ([`/status/`](https://cuffscript.pages.dev/status/)): the latest CI run of every workflow of the
  engine, the VS Code extension and this site, and the site's last deployment, read live from GitHub.
- **Logo and Thanks** ([`/brand/`](https://cuffscript.pages.dev/brand/), [`/thanks/`](https://cuffscript.pages.dev/thanks/)):
  the logo and symbol to download, and the people who have helped CuffScript, both read from the main repository.
- **Runs in place:** a program on any page has a **Run** button that runs it with the real engine right there, and an
  **Open in IDE** link. Inline code that names a function, a library or an error code links to where it is described.
- **Always in step with the engine:** keywords, library functions, error codes, limits and the reference pages are
  generated from the engine's own source and documentation, and the changelog is read from GitHub as the page opens. A weekly check reports anything in the guide that no longer
  works.

## Built with

- [Vite](https://vitejs.dev/) and TypeScript, with no UI framework
- [CodeMirror 6](https://codemirror.net/) for the editor
- [`cuffscript-wasm`](https://www.npmjs.com/package/cuffscript-wasm): the engine compiled to WebAssembly, run in a web worker
- The guide is written in Markdown, and the reference is the engine's own Markdown; both are rendered at build time by a small
  converter of its own
- Hosted on Cloudflare Pages

## Running it locally

Node 22 or newer is needed.

```bash
git clone https://github.com/cuffscript/site.git
cd site
npm install
npm run dev      # http://localhost:5173, reloads as you edit
npm run build    # a static site in dist/
npm test
```

## Contributing

Corrections to the guide are welcome: the text lives in [`content/`](content/) as Markdown. How to write it, how the site is built and how it
follows new engine releases are in [`MAINTAINING.md`](MAINTAINING.md). Bugs in the language itself belong in the
[engine repository](https://github.com/cuffscript/cuffscript).

## License

[Apache-2.0](LICENSE)
