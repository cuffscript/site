---
title: Download
---

## What the installer sets up {#installer}

| Part | What you get |
|---|---|
| `cuffc` | The command-line tool that runs a `.cuff` file: `cuffc program.cuff` |
| `cuffsh` | An interactive shell, for trying a line at a time |
| `cufffmt` | The formatter, which lays a program out in the house style: `cufffmt -i program.cuff` (see [its reference](/reference/cufffmt/)) |
| CuffScript IDE | A desktop editor that runs your programs with `cuffc` and formats them with `cufffmt` (**Edit › Format Document**). It shows the parameters of a call while you type it. Double-clicking a `.cuff` file opens it there |
| Examples | The numbered example programs, in a folder of their own |

By default it installs for your user account only, into `%LOCALAPPDATA%\Programs\CuffScript`, without administrator rights. The first page offers an install for every user of the computer, into `Program Files`, instead. To update, close CuffScript and run the installer of the newer version: before it copies anything it removes the version already installed, for your account or for every user (which asks for administrator rights), so no file of the old one stays behind. If a CuffScript program is still running it asks you to close it first, and if the installed version is newer than the setup it asks before it replaces it.

Two options are on by default, and the page that lists them lets you switch either off:

- **Add to `PATH`.** `cuffc`, `cuffsh` and `cufffmt` then work from any folder in a terminal opened after the install.
- **Open `.cuff` files in the IDE.** If you already chose another program for `.cuff` files in Windows' "Open with", your choice wins.

The Start menu gets a "CuffScript" folder with the IDE, the shell, the examples, a link to this site and the uninstaller. Installed for every user, the examples are under `Program Files`, where a program cannot write: copy `15_files.cuff`, `20_bmp_image.cuff` and `21_landscape.cuff`, which write a file beside themselves, to a folder of your own to run them.

## After installing {#after-installing}

Open a **new** terminal, so that it sees the new `PATH`, and run a program:

```powershell
cuffc --version
cuffc hello.cuff
```

Start with the examples from the Start menu, or with [Your first program](/guide/#first-program) in the guide.

::: callout Windows says "Windows protected your PC"?
Windows shows this for an installer it has not seen many times before. Choose **More info**, then **Run anyway**.
:::

## Uninstalling {#uninstalling}

Remove "CuffScript" from **Settings › Apps › Installed apps**. It takes out its own `PATH` entry and file association and leaves the rest of `PATH` as it was.

## macOS, Linux and building from source {#from-source}

There is no installer for other systems yet. The [release]({{download.releaseUrl}}) has programs for Linux, which need the C library 2.38 and the C++ library of GCC 14 or later: Ubuntu 24.04, Debian 13 and Fedora 40 have them. The desktop IDE for Linux needs the C library 2.42, which Ubuntu 26.04 has.

Anywhere else, build from source. The engine is plain C++17 with no dependencies, so a compiler and `make` are all it takes:

```vars
git clone {{site.cloneUrl}}
cd {{site.repoName}}
make
./cuffc your_script.cuff
```

[Running programs on your own computer](/guide/#running-locally) in the guide lists `cuffc`'s options.

## Visual Studio Code {#vscode}

The extension colours `.cuff` files (keywords, types, functions, strings and f-strings, and pattern literals down to their tokens), knows the built-in and library functions, sets up `note:` comments, brackets and quotes, and formats a file with **Format Document** (Shift+Alt+F) or on save.

1. Download the `.vsix` file with the button above.
2. In VS Code, open the **Extensions** view, choose the **...** menu and **Install from VSIX...**, and pick the file. Or, in a terminal: `code --install-extension` followed by the file's name.

Formatting runs `cufffmt`, the [formatter](/reference/cufffmt/) that the installer puts on your `PATH`; the extension finds it there, or in the installer's folders on Windows. To format every time you save, add `"[cuffscript]": { "editor.formatOnSave": true }` to your VS Code settings. The extension's source, its settings and its releases are on [GitHub]({{download.vscodeRepoUrl}}).

## Other ways to get CuffScript {#other-ways}

- **[The browser IDE](/ide/)** runs the same engine, compiled to WebAssembly, with nothing to install.
- **The `cuffscript-wasm` npm package** runs CuffScript from JavaScript or TypeScript: `npm install cuffscript-wasm`. See [Embedding](/guide/#embedding).
- **[The v{{engine.version}} release]({{download.releaseUrl}})** on GitHub also has `cuffc`, `cuffsh` and the IDE as single programs, without the installer. Older versions are on the [releases page]({{download.releasesUrl}}), and what changed in each is in the [CHANGELOG]({{site.changelogUrl}}).
