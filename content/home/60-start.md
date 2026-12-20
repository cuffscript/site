---
id: start
title: Get started
---

Try it right away without installing anything, or bring the engine into your own project.

### 1. In the browser, with nothing to install

The IDE on this site runs the CuffScript engine itself, compiled to WebAssembly, so you can run code immediately without installing anything.

<div class="home-cta">
<a class="btn btn-primary" href="/ide/">Open the IDE</a>
</div>

### 2. Embed in a JS/TS project

With the `cuffscript-wasm` package you can run CuffScript from any web page or bundler-based project, and from Node with a small loader. The [embedding guide](/guide/#embedding) also covers C++ and other languages.

```
npm install cuffscript-wasm
```

### 3. Install or build the native CLI

On Windows 10 or 11, the installer sets up `cuffc`, the `cuffsh` shell, the `cufffmt` formatter, a desktop IDE and the examples, with nothing to build, and puts `cuffc` on your `PATH`.

<div class="home-cta">
<a class="btn btn-primary" href="/download/">Download for Windows</a>
<a class="btn" href="/download/#vscode">Get the VS Code extension</a>
</div>

On any platform, a C++17 compiler is all you need to build `cuffc` from source. File reading and writing (`DLC:filesystem`) is available only in this native CLI; it is blocked in the browser IDE.

```vars
git clone {{site.cloneUrl}}
cd {{site.repoName}}
make
./cuffc your_script.cuff
```

::: p home-start-footnote
For more on the syntax, see the [language guide](/guide/) and the [reference](/reference/); for the history of changes, see the [changelog](/changelog/).
:::
