---
id: why
title: Why CuffScript
---

**Code that says what it does.** Keywords are words (`if`, `loop`, `is`, `and`, `do:`, `end`), every variable shows its type, and a pattern is written `[num]3-[num]4`, not `\d{3}-\d{4}`. A script you come back to months later still reads clearly.

**Mistakes found early, and explained.** Before a program runs, the engine looks through all of it and refuses one with a misspelt name, a value of the wrong type or a call with the wrong number of arguments. It reports only what is certain to fail, and each report shows the line, points at the place and often says how to fix it.

**A small language with a lot in it.** Functions with typed parameters and return types, classes with inheritance and private members, `async` calls, pattern matching, error recovery and modules are part of the language, and {{engine.dlcCount}} built-in libraries cover work such as JSON, CSV, dates and hashes.

**An engine that fits inside your project.** The engine is header-only C++17 with no third-party dependencies, and it also comes as a WebAssembly package for JavaScript and TypeScript. The host decides what a script may touch and how long it may run.

The "Cuff" in the name means a sleeve cuff: something that sits lightly on your wrist and is always within reach. That is the aim of the language too, whether you are automating a small job, writing game logic or adding scripts to an application.
