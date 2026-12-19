---
title: Download
---

## What the installer sets up {#installer}

| Part | What you get |
|---|---|
| `cuffc` | The command-line tool that runs a `.cuff` file: `cuffc program.cuff` |
| `cuffsh` | An interactive shell, for trying a line at a time |
| CuffScript IDE | A desktop editor that runs your programs with `cuffc`. Double-clicking a `.cuff` file opens it there |
| Examples | The numbered example programs, in a folder of their own |

By default it installs for your user account only, into `%LOCALAPPDATA%\Programs\CuffScript`, without administrator rights. The first page offers an install for every user of the computer, into `Program Files`, instead. To update, run the installer of the newer version: it removes the version already installed first, for your account or for every user (which asks for administrator rights), so no file of the old one stays behind.

Two options are on by default, and the page that lists them lets you switch either off:

- **Add to `PATH`.** `cuffc` and `cuffsh` then work from any folder in a terminal opened after the install.
- **Open `.cuff` files in the IDE.** If you already chose another program for `.cuff` files in Windows' "Open with", your choice wins.

The Start menu gets a "CuffScript" folder with the IDE, the shell, the examples and the uninstaller.

## After installing {#after-installing}

Open a **new** terminal, so that it sees the new `PATH`, and run a program:

```powershell
cuffc --help
cuffc hello.cuff
```

Start with the examples from the Start menu, or with [Your first program](/guide/#first-program) in the guide.

::: callout Windows says "Windows protected your PC"?
Windows shows this for an installer it has not seen many times before. Choose **More info**, then **Run anyway**.
:::

## Uninstalling {#uninstalling}

Remove "CuffScript" from **Settings › Apps › Installed apps**. It takes out its own `PATH` entry and file association and leaves the rest of `PATH` as it was.

## macOS, Linux and building from source {#from-source}

There is no installer for other systems yet. The engine is plain C++17 with no dependencies, so a compiler and `make` are all it takes:

```vars
git clone {{site.cloneUrl}}
cd {{site.repoName}}
make
./cuffc your_script.cuff
```

[Running programs on your own computer](/guide/#running-locally) in the guide lists `cuffc`'s options.

## Other ways to get CuffScript {#other-ways}

- **[The browser IDE](/ide/)** runs the same engine, compiled to WebAssembly, with nothing to install.
- **The `cuffscript-wasm` npm package** runs CuffScript from JavaScript or TypeScript: `npm install cuffscript-wasm`. See [Embedding](/guide/#embedding).
- **[The v{{engine.version}} release]({{download.releaseUrl}})** on GitHub also has `cuffc`, `cuffsh` and the IDE as single programs, without the installer. Older versions are on the [releases page]({{download.releasesUrl}}), and what changed in each is in the [CHANGELOG]({{site.changelogUrl}}).
