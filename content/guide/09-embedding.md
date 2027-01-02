---
group: Embedding
summary: Running CuffScript from JavaScript, TypeScript, C++ and other languages
---

## Ways to embed CuffScript {#embedding}

The CuffScript engine is a library, not only a command-line tool. Your own program can hand it source text, let it run, and read back the output and any error, so you can use CuffScript for plugins, game logic, user-written rules, teaching tools or anything else that benefits from a small, readable language. There are three ways in, and the right one depends on the language your program is written in and on how much you need to control what a script may do.

| | JavaScript / TypeScript | C++ | Any language, through the command line |
|---|---|---|---|
| What you use | The `cuffscript-wasm` package (the engine compiled to WebAssembly) | The engine's headers, nothing to link | The `cuffc` program, run as a separate process |
| Where it runs | Browsers and web workers; Node with a small loader | Any C++17 program | Anywhere you can start a process |
| Run a program | `mod.cuffRun(source, scriptDir, scriptFile?)` | `Engine::execute(...)`, or `engine.run(...)` on an `Engine` | `cuffc file.cuff`, or the source on standard input |
| Look for mistakes without running | `mod.cuffCheck(source)` | `Engine::check(source)` | `cuffc --check file.cuff` |
| Output | A callback, once per printed line | `std::cout` | Standard output |
| Errors and exit | `{ success, error, exited, exitStatus }` | `Outcome::error`, `exited`, `exitStatus` | Standard error and the exit status |
| Limits on a script | None inside the module: run it in a worker that you can terminate | Step and time budgets, libraries switched off, a root folder | The same, as flags |
| Programs that arrive in pieces | No: each run starts fresh | Yes: one `Engine` runs piece after piece | No |
| Call the program's functions, give it functions of your own | No | Yes: `call`, `get`, `set` and `addFunction` | No |

Whichever you choose, read [Before you ship](#embedding-safety) first if the scripts will not be written by you.

## JavaScript and TypeScript {#embedding-js}

### Install and create the module

```bash
npm install cuffscript-wasm
```

The package is an ES module with type definitions. Its default export, `createCuffScriptModule`, loads the engine and gives you back a promise of the **module**: the object that runs programs. Loading takes a moment, so create it once and reuse it. The configuration you pass in has four optional parts: `print` (called once for every line a program prints), `printErr` (the same for standard error), `stdin` (called to read input) and `locateFile` (where to fetch the `.wasm` file from).

In a bundler such as Vite, which is what this site's IDE uses, the module finds its `.wasm` file by itself. If your build or CDN puts the file somewhere else, pass `locateFile`; the package also exports the file as `cuffscript-wasm/cuffscript.wasm`, so a bundler can give you its URL.

```js
import createCuffScriptModule from "cuffscript-wasm";

const mod = await createCuffScriptModule({
    print: (line) => console.log(line),
    printErr: (line) => console.error(line),
    locateFile: (path) => `/static/${path}`, // only if the .wasm file is not next to the script
});
```

### Node.js: a small loader

The package is built for browsers and web workers. Its loader fetches the `.wasm` file by URL, and Node's `fetch` cannot read a `file:` path, so in Node the unmodified call fails. Read the file yourself and hand the bytes over through the `instantiateWasm` hook that the module accepts. This wrapper does it (it needs a recent Node, because of `import.meta.resolve`); the examples below use it wherever a browser would call `createCuffScriptModule` directly.

```js
// node-loader.mjs
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import createCuffScriptModule from "cuffscript-wasm";

const wasmBytes = await readFile(fileURLToPath(import.meta.resolve("cuffscript-wasm/cuffscript.wasm")));

export function loadCuffScript(config = {}) {
    return createCuffScriptModule({
        ...config,
        instantiateWasm(imports, done) {
            WebAssembly.instantiate(wasmBytes, imports).then(({ instance }) => done(instance));
            return {};
        },
    });
}
```

### Running a program

`mod.cuffRun(source, scriptDir, scriptFile?)` parses and runs one whole program and returns `{ success, error, exited, exitStatus }`. `scriptDir` is a folder of the module's virtual file system, which is where `use ... from` looks for other files; pass `"/"` when the program has none. `scriptFile` can be left out; it matters when [a module uses the program itself](#embedding-script-file). A failing program does not throw: `success` is `false` and `error` holds the finished report, with the line and a mark under the problem, ready to show. The report has no `ERROR:` prefix, so add your own if you want one. A program that called [`exit(status)`](#args-exit) is a success with `exited` set to `true` and the status in `exitStatus`.

```js
import { loadCuffScript } from "./node-loader.mjs";

const lines = [];
const mod = await loadCuffScript({ print: (line) => lines.push(line) });

const ok = mod.cuffRun('print(6 * 7)\nprint("done")', "/");
console.log(ok.success, lines);

const bad = mod.cuffRun("number a = 10\nnumber b = 0\nprint(a / b)", "/");
console.log(bad.success);
console.log(bad.error);
```

```text vars
true [ '42', 'done' ]
false
[{{error.DivisionByZero}}] Runtime Error at line 3, column 9
  |
3 | print(a / b)
  |         ^ division by zero
```

One module can run any number of programs, one after the other, but **each call starts from nothing**: a variable that one program declares is gone when the call ends, and the next program cannot see it. If you need programs that build on each other, that is what the C++ `Engine` is for.

### Input

When a program calls `input()`, the engine asks your `stdin` callback for bytes, one at a time. Return a number from 0 to 255 for the next byte, and `null` once the input has run out; `input()` then returns an empty text. To feed a program a fixed text, encode it as UTF-8 and hand out its bytes:

```js
import { loadCuffScript } from "./node-loader.mjs";

const input = new TextEncoder().encode("Ann\n30\n");
let next = 0;

const mod = await loadCuffScript({
    print: (line) => console.log(line),
    stdin: () => (next < input.length ? input[next++] : null),
});

mod.cuffRun('str name = input()\nnumber age = to_number(input())\nprint(f"{name} will be {age + 1} next year")', "/");
```

```text
Ann will be 31 next year
```

Input that arrives while the program is running, such as a user typing at a prompt, is harder, because the callback has to give an answer immediately. A browser host solves it by running the module in a worker and having the callback wait, with `Atomics.wait` on a shared buffer, until the page sends a line. This site's IDE does exactly that, and it needs the page to be cross-origin isolated for `SharedArrayBuffer` to be available.

### Programs made of several files

Everything a program loads with `use ... from` has to exist in the module's virtual file system (`mod.FS`) before the call. Write the files there, then pass the folder of the entry file as `scriptDir`:

```js
import { loadCuffScript } from "./node-loader.mjs";

const mod = await loadCuffScript({ print: (line) => console.log(line) });

mod.FS.mkdirTree("/project/lib");
mod.FS.writeFile("/project/lib/greetings.cuff", 'func greet(str name) do:\n    return "Hello, " + name + "!"\nend\n');

const result = mod.cuffRun('use greetings from ./lib\nprint(greet("CuffScript"))', "/project");
console.log(result.success);
```

```text
Hello, CuffScript!
true
```

### A module that uses the program {#embedding-script-file}

When a module uses the entry file itself (`use main from .`), write that file into `mod.FS` too and pass its path as `scriptFile`: `mod.cuffRun(source, "/project", "/project/main.cuff")`. The module then [reads the variables of the running program](#module-variables). Without the argument, the file is run again as a module.

### The syntax tree and the bytecode

`mod.cuffCheck(source)` looks a program through for mistakes that are certain, as `cuffRun` does before the program starts ([Mistakes found before the program runs](#check)), and does not run it. On failure `error` has a report for each mistake. `mod.cuffDump(source)` parses a program without running it and prints the token list and the syntax tree through your `print` callback, the same information as `cuffc --ast`. `mod.cuffBytecode(source, scriptDir, scriptFile?)` runs a program like `cuffRun` and also prints, in order with its output, the bytecode that each piece of it is compiled into, as `cuffc --bytecode` does. All three return `{ success, error, exited, exitStatus }`, which makes them useful for editors and other tools that need to understand a program rather than only run it; this site's IDE uses the last two for **View AST** and **View bytecode**.

### Formatting and the version

`mod.cuffFormat(source)` lays a program out in the house style, as the [`cufffmt`](/reference/cufffmt/) formatter does, with the same checks: only the whitespace between tokens changes, and a result that would not parse to the same program is refused. Nothing is run or printed. It returns `{ success, text, error }`: the formatted source, or the reason it could not be formatted (a syntax error with its source line, or a failed check) and an empty `text`. `mod.cuffVersion()` gives the version of the engine in the module as text, the number `cuffc --version` prints (here {{engine.version}}).

```js
const formatted = mod.cuffFormat("func   twice(number x)do:return x*2 end");
if (formatted.success) console.log(formatted.text);
console.log(mod.cuffVersion());
```

### TypeScript

The package ships its own types, so nothing else is needed. `CuffScriptModule` describes the module (`cuffRun`, `cuffCheck`, `cuffDump`, `cuffBytecode`, `cuffFormat`, `cuffVersion` and `FS`), `RunOutcome` the result of a run, and `CuffScriptModuleConfig` the configuration.

```ts
import createCuffScriptModule from "cuffscript-wasm";
import type { CuffScriptModule, RunOutcome } from "cuffscript-wasm";

const mod: CuffScriptModule = await createCuffScriptModule({ print: console.log });
const outcome: RunOutcome = mod.cuffRun('print("typed")', "/");
```

### Running code you did not write

A script that never ends would freeze the page or the process that runs it. The module has no budget of its own, so the guard has to come from outside: run it in a **web worker** that the page can terminate. The page starts the worker, sends it the source, and kills it if no answer comes back in time. A fresh worker costs a moment to start, so a host that runs many scripts keeps a worker and replaces it only after a timeout.

```js
// main.js
const worker = new Worker(new URL("./cuff-worker.js", import.meta.url), { type: "module" });
const output = [];

const finished = new Promise((resolve) => {
    worker.onmessage = ({ data }) => {
        if (data.type === "line") output.push(data.text);
        else resolve(data); // { type: "done", success, error }
    };
});
const timeout = new Promise((resolve) => setTimeout(() => resolve({ type: "timeout" }), 2000));

worker.postMessage({ source: 'print("hello from a worker")' });
const outcome = await Promise.race([finished, timeout]);
if (outcome.type === "timeout") worker.terminate(); // the script is stopped for good
console.log(outcome.type, output);
```

```js
// cuff-worker.js
import createCuffScriptModule from "cuffscript-wasm";

const modulePromise = createCuffScriptModule({
    print: (text) => postMessage({ type: "line", text }),
});

onmessage = async ({ data }) => {
    const mod = await modulePromise;
    const { success, error } = mod.cuffRun(data.source, "/");
    postMessage({ type: "done", success, error });
};
```

### What the JavaScript build cannot do

The module runs every program with the engine's default options. There is no step budget and no time budget, and every library is switched on. A program gets no arguments, so `args()` is always an empty list. A browser cannot open ordinary network connections, so `DLC:network` does not work there, and `DLC:filesystem` only sees the module's own in-memory file system. The memory of the module is capped when it is built, which also bounds what a script can allocate. If you need more control than that, use C++ or the command line, where every one of these is an option. A JavaScript host can still look at the source before it runs it: this site's IDE refuses to run a program that loads `DLC:filesystem`.

## C++ {#embedding-cpp}

The engine is a set of C++17 headers under `engine/`. There is nothing to build or link: include `engine/CuffEngine.h`, the one header a host needs, and compile with `-I` pointing at the repository's root, as C++17 or later (C++20 and C++23 work too). With Visual C++ that is `cl /EHsc /utf-8 /std:c++17 /I\path\to\cuffscript host.cpp`. Build with exceptions and RTTI on (both are the default); the engine uses exceptions internally, tells its errors apart with `dynamic_cast`, and never lets an exception escape. The headers compile without warnings under `-Wall -Wextra`, and under `/W4` with Visual C++. Everything lives in the `cuff` namespace, and the class that runs programs is `cuff::Engine`. `cuff::kVersion` is the engine's version as text, and `kVersionMajor`, `kVersionMinor` and `kVersionPatch` are its parts as `constexpr` numbers, so a host can require a version at compile time (`static_assert(cuff::kVersionMinor >= 11)`).

```cpp
// host.cpp
#include "engine/CuffEngine.h"
#include <iostream>
#include <sstream>

int main()
{
    cuff::Engine::Options options;
    options.timeoutMs = 2000;          // stop a runaway script after two seconds
    options.maxSteps = 1000000;        // and after a million loop passes and calls
    options.networkEnabled = false;    // scripts may not reach the network
    options.filesystemEnabled = false; // or the file system

    // print() writes to std::cout, so swap the stream buffer to capture it.
    std::ostringstream captured;
    std::streambuf *previous = std::cout.rdbuf(captured.rdbuf());
    auto result = cuff::Engine::execute("print(6 * 7)\n", ".", options);
    std::cout.rdbuf(previous);

    std::cout << "success: " << std::boolalpha << result.success << "\n";
    std::cout << "output: " << captured.str();

    // A failing script does not throw: the finished report is in result.error.
    auto failed = cuff::Engine::execute("print(1 / 0)\n", ".", options);
    std::cout << "success: " << failed.success << "\n" << failed.error << "\n";
    return 0;
}
```

```bash
g++ -std=c++17 -O2 -I/path/to/cuffscript -o host host.cpp
./host
```

With MinGW on Windows, add `-lws2_32` at the end, because the engine uses the Windows socket library. MinGW also says "file too big" when it compiles the headers without optimization (`-O0`); `-Wa,-mbig-obj` avoids that.

```text vars
success: true
output: 42
success: false
[{{error.DivisionByZero}}] Runtime Error at line 1, column 9
  |
1 | print(1 / 0)
  |         ^ division by zero
```

### Two ways to run a program

| Use | When |
|---|---|
| `Engine::execute(source, scriptDir, options)` | You have a whole program and want it run once. An engine is made for the call and discarded afterwards, so nothing the program declares outlives it. |
| A `cuff::Engine` object and `engine.run(source, scriptDir)` | The program arrives in pieces, as in a shell, a notebook or a game console, and what an earlier piece declared must be visible to the next. Also whenever the host wants to call the program's functions, read and set its variables, or give it functions of its own. |

Both report failures the same way, and neither throws for a failing script. `scriptDir` is the folder that `use ... from` and `DLC:filesystem` resolve against (unless `Options::rootDir` says otherwise); pass `"."` when the program has no file of its own. `scriptDir` and `rootDir` are UTF-8, like every string the engine takes, so a folder with a Korean or accented name works on Windows too; a string that is not valid UTF-8 is read in the system's ANSI code page, so a host that already passes ANSI paths keeps working. A `run` returns when the piece and every task it started ([Async functions and tasks](#async)) have finished. For a large program, pass the source as an rvalue (`std::move(text)`) to avoid a copy.

### Results and errors

Every call returns an `Engine::Outcome`: `success` says whether it finished, `error` holds the full report when it did not, and `value` holds what `call` returned (and is `empty` otherwise). A run or call that ended in [`exit(status)`](#args-exit) is a success with no report: `exited` is set and `exitStatus` holds the status, and the engine can run again afterwards. What the status means is the host's to decide. The report is the one `cuffc` prints, with the headline, the source line, a mark under the problem, a hint when there is one and, for an error inside a function, the calls that led to it ([Backtraces](#backtraces)), but without the `ERROR:` prefix. The engine never writes it anywhere itself: print it where you want. Format nothing on your own, and every front end stays in step when the report changes. An error of `call` or `set` itself, such as a function that does not exist, has no source line to draw, so its headline has no position and the message follows it. Running out of memory is reported the same way, from memory that the engine set aside for it, and the engine can be used again afterwards.

### Output and input

`print` writes to `std::cout` and `input` reads from `std::cin`. The engine has no stream of its own, so to capture the output or supply the input, replace the stream buffer around the call and put it back afterwards, as `host.cpp` does above. The same swap works for `std::cin` with a `std::istringstream`.

### Options

`Engine::Options` holds the configuration of the interpreter. Pass it to `execute` or to the `Engine` constructor:

| Field | Meaning | Default |
|---|---|---|
| `rootDir` | The folder that `use ... from` and `DLC:filesystem` may reach | The script's folder |
| `scriptFile` | The file the program was read from. A module that uses it reads the program's variables; without it, the file would be run again as a module | none |
| `maxSteps` | Loop passes plus function calls allowed before the run stops with `ExecutionStepLimit` ({{error.ExecutionStepLimit}}); `0` is unlimited | `0` |
| `timeoutMs` | Milliseconds allowed before the run stops with `ExecutionTimeout` ({{error.ExecutionTimeout}}); `0` is unlimited | `0` |
| `stackBudgetBytes` | The native stack the engine may use for work that nests inside it (a program's own calls use none); `0` works it out from the real stack | `0` |
| `networkEnabled` | Whether `DLC:network` calls are allowed | `true` |
| `allowPrivateNetworkTargets` | Whether `DLC:network` may reach loopback, private and other non-public addresses | `false` |
| `filesystemEnabled` | Whether `DLC:filesystem` calls are allowed | `true` |
| `allowRead`, `allowWrite` | Folders and files outside `rootDir` that `DLC:filesystem` may read, or read and change (`std::vector<std::string>`); a script names them by absolute paths ([Modules and libraries](#dlc-filesystem)) | none |
| `check` | Whether a program is [looked through for mistakes](#check) before it runs, and refused when it has one | `true` |
| `collectCycles` | Whether the engine frees, as a program runs, lists, maps and objects that refer only to each other. Off, they wait for `collectCycles()` or the engine's end | `true` |
| `hardware` | The parts of the device that `DLC:hardware` reaches, each a function of the host ([below](#embedding-hardware)) | none |
| `arguments` | What the program's [`args()`](#args-exit) gives, in order (`std::vector<std::string>`, UTF-8). `cuffc` puts there every argument after the script | empty |
| `onCompiled` | A function that the engine calls with each piece of bytecode as it compiles it, for tools that want to show what a script turns into (`cuffc --bytecode` uses it) | none |

A library that is switched off raises `DLCFeatureUnavailable` ({{error.DLCFeatureUnavailable}}) from every call to it. The two budget errors cannot be caught by `or_else`, so a script cannot swallow them. `engine/EngineOptionsCli.h` has `parseEngineOption`, the function that fills an `Options` from `cuffc`'s command-line flags, so a host can accept the same flags with the same meaning.

### Programs in pieces

An `Engine` is one program that can be run in pieces. Each `run` parses and executes a piece against the same interpreter, so the variables, functions, classes and loaded modules of earlier pieces are visible to later ones. A piece is [checked](#check) before it runs, against what is there at that moment; `run(source, scriptDir, true)` says that it is the last one, so that a name which a function uses and only a later piece could declare is reported too. `reset()` forgets everything the program declared and keeps the options and the host functions. An engine keeps every program it has run until it is reset, because the interpreter holds pointers into them, so its memory grows with the amount of code it has run, and an engine that lives long should be reset now and then.

```cpp
// engine.cpp
#include "engine/CuffEngine.h"
#include <iostream>

int main()
{
    cuff::Engine engine; // default options
    engine.run("number n = 5\n");
    auto a = engine.run("print(n * 2)\n"); // sees n
    std::cout << "piece ok: " << std::boolalpha << a.success << "\n";

    engine.reset(); // forget everything, keep the options
    auto b = engine.run("print(n)\n");
    std::cout << "after reset ok: " << b.success << "\n";
    std::cout << b.error << "\n";
    return 0;
}
```

```text vars
10
piece ok: true
after reset ok: false
[{{error.UndefinedVariable}}] Check Error at line 1, column 7
  |
1 | print(n)
  |       ^ undefined variable 'n'
```

### Calling the program, and giving it functions of your own

The host can reach into the program it has run:

- `engine.call("name", {arguments})` calls a function that an earlier piece declared and gives its value in `Outcome::value`. The arguments are checked as a script's call is checked, and default values fill in the missing ones. An `async` function runs to its end, as `await f()` does.
- `engine.get("name")` gives the value of a top-level variable of the program, or nothing (it is a `std::optional<Value>`). The [variables of a module](#module-variables) are its own and are not found. A list, map or object is shared with the program, so a change the host makes through it is seen by the program. What belongs to a constant (`asList()->constant`) is read-only for scripts only, so a host should change a copy, made with `cuff::ordinaryCopy(value)`.
- `engine.set("name", value)` assigns to a top-level variable as a script would, so its type and `constant` are respected; a name the program does not have is declared as `any`. A number that is not finite is refused ({{error.InvalidArgumentValue}}), as it is for an argument of `engine.call`.
- `engine.addFunction("name", function)` makes a function of the host callable from scripts as `name(...)`, from the next piece that runs, for as long as the engine lasts (a `reset()` keeps it). The function receives an `Args` and returns a `Value`. `Args` checks the arguments as a library function does, so a wrong call is reported at the call, naming the function and the argument: `expectCount(n)`, `number(i)`, `str(i)`, `list(i)`, `map(i)` and `boolean(i)`; `fail("message")` ends the call with an error that a script can catch with `or_else`. A host function must not wait, and it may not call `run`, `call` or `set` on the engine that is running it.

```cpp
// hostfn.cpp
#include "engine/CuffEngine.h"
#include <iostream>

int main()
{
    cuff::Engine engine;

    // A function of the host that scripts can call.
    engine.addFunction("host_add", [](cuff::Args &args) -> cuff::Value {
        args.expectCount(2);
        return cuff::Value::makeNumber(args.number(0) + args.number(1));
    });
    engine.run("func twice(number n) do:\n    return host_add(n, n)\nend\nnumber answer = 1\n");

    // The host calls a function of the program, and reads and sets its variables.
    auto r = engine.call("twice", {cuff::Value::makeNumber(21)});
    std::cout << std::boolalpha << r.success << " " << r.value.asNumber() << "\n";

    engine.set("answer", cuff::Value::makeNumber(7));
    auto answer = engine.get("answer");
    std::cout << (answer ? answer->asNumber() : -1) << "\n";

    auto bad = engine.run("print(host_add(1))\n"); // a wrong call is reported at the call
    std::cout << bad.success << "\n" << bad.error << "\n";
    return 0;
}
```

```text vars
true 42
7
false
[{{error.ArgumentCountMismatch}}] Runtime Error at line 1, column 7
  |
1 | print(host_add(1))
  |       ^^^^^^^^ host_add() expects 2 argument(s), got 1
```

A value is a `cuff::Value`. Make one with `Value::makeNumber(double)`, `makeStr(std::string)`, `makeBool(bool)`, `Value()` for `empty`, `makeList(...)` or `makeMap(...)`; ask it with `type()`, `isNumber()`, `isStr()`, `isBool()`, `isList()`, `isMap()`, `isObject()` and `isEmpty()`; read it with `asNumber()`, `asStr()`, `asBool()`, `asList()` and `asMap()`. The last two give a `Ref`, which is used as a smart pointer is and becomes a `std::shared_ptr` where one is asked for. The `items` of a list are a `cuff::ItemVector<Value>`, used as a `std::vector` is, made from one and turned into one. Reading a value as a type it is not is a programming error, which a build without `NDEBUG` stops with an assertion. `toDisplayString()` is the text `print` writes.

### Giving a program hardware {#embedding-hardware}

`DLC:hardware` ([Modules and libraries](#dlc-hardware)) reaches only what the host supplies. `Options::hardware` is a `cuff::Hardware` struct with one `std::function` for each part: `battery`, `button`, `led`, `beep`, `screenText`, `serialWrite`, `serialRead`, `sensor`, `pinRead`, `pinWrite`, `pwm` and `analog`, and an optional `supports`. A part left empty is a part the device does not have, and a script that uses it gets `HardwareUnsupported` ({{error.HardwareUnsupported}}). The header `engine/DesktopHardware.h` has `desktopHardware()`, the parts of a desktop or laptop computer that `cuffc --hardware` gives.

```cpp
// hw.cpp
#include "engine/CuffEngine.h"
#include <iostream>

int main()
{
    cuff::Engine::Options options;
    options.hardware.battery = [] { return cuff::BatteryState{81, true}; };
    options.hardware.led = [](int light, bool on) { std::cout << "light " << light << (on ? " on" : " off") << "\n"; };

    cuff::Engine engine(options);
    auto r = engine.run(
        "use DLC:hardware\n"
        "print(hw_supports(\"battery\"), hw_supports(\"beep\"))\n"
        "map b = hw_battery()\n"
        "print(b[\"level\"], b[\"charging\"])\n"
        "hw_led(1, true)\n"
        "hw_beep() or_else as Error e do:\n"
        "    print(e.message)\n"
        "end\n");
    std::cout << std::boolalpha << r.success << "\n";
    return 0;
}
```

```text
true false
81 true
light 1 on
hw_beep() is not supported on this device
true
```

### Leaving libraries out {#embedding-exclude}

A device that has no use for `DLC:network` or `DLC:hardware` can build the engine without them. Define `CUFF_EXCLUDE_DLC_<NAME>` for each library to leave out, in capitals, on the compiler's command line:

```bash
g++ -std=c++17 -DCUFF_EXCLUDE_DLC_NETWORK -DCUFF_EXCLUDE_DLC_HARDWARE -I/path/to/cuffscript -o host host.cpp
```

A library that is left out is unknown to that build, exactly as a name that never existed: `use DLC:network` is {{error.UnknownDLC}}, with the libraries that are there in its hint, and its functions and methods do not exist. Its code is not in the binary. `Engine::Options` keeps every field in every build, so the same host source compiles against either; a field of a library that is not there is simply not read. `DLC:convert` cannot be left out, because its functions are built-ins, and a name that is not one of the libraries that can be left out stops the build. The same choice is made for the `cuffc` program with `make EXCLUDE_DLC="network hardware"`; the options are in the [building notes]({{site.blobUrl}}/docs/contributing/building.md#leaving-libraries-out).

### Parsing only, memory and threads

`Engine::check(source)` looks a whole program through as [before a run](#check), without running it or loading its modules, and succeeds when there is nothing to report. `Engine::parse(source)` parses without running. On success its result holds the syntax tree and, if you ask, the token streams, and `Engine::dump(parsed)` prints what `cuffc --ast` prints. Lists, maps and objects are counted, and freed when their last holder lets go. Those that refer to each other in a cycle are found and freed by the engine while a program runs (`collectCycles()` does it at once), and what the host holds is never freed under it. A cycle that the host still holds when its engine is destroyed is not freed by anything, so empty the list before letting it go.

An `Engine` cannot be copied, and it is not shared between threads: give each thread its own, and copy and let go of an engine's values on that thread only. Two engines that run at the same time on different threads share no value, so hand a text over as a `std::string`. A script's own calls take frames of the engine's bytecode machine and no native stack, so a script can recurse to the call depth limit even on a thread with a small stack, and a runaway recursion ends with the catchable `StackOverflow` ({{error.StackOverflow}}). The engine measures the stack it really runs on only for the work that does nest inside it, such as an object's `to_str` that shows another object, and ends that with the same error instead of overflowing. Two small pieces of state are shared by every engine in the process and are locked: the table of identifier names, and the random generator behind `DLC:random`, so `random_seed` in one engine changes the sequence that the others see.

Running a script makes and drops many small blocks of memory. A program that does little besides running scripts can include `engine/ProgramAllocator.h` in one of its source files, as `cuffc` does, to replace its `operator new` and `operator delete` with an allocator made for that; Windows gains most by it. That memory is used again but not given back to the system while the program runs, so a host that keeps running for other purposes may prefer its usual allocator.

The [C++ API reference](/reference/cpp-api/) lists every type and function, and [`examples/embedding`]({{site.blobUrl}}/examples/embedding/README.md) in the repository is a complete host program.

## From any other language: run cuffc {#embedding-cli}

A program in Python, Go, Rust or any other language does not need bindings. Start `cuffc` as a child process, give it the source on standard input (`-` or no file name means "read the script from standard input"), and read standard output, standard error and the exit status. A program that ends with an error exits with status 1 and writes the report, with an `ERROR:` prefix, to standard error; the status is also 1 when the output could not be written, as on a full disk; one that calls `exit(status)` ends with that status. Arguments after the script name (or after `-`) reach the script's `args()`. The limits are flags:

| Flag | Meaning |
|---|---|
| `--timeout <ms>` | Stop after this many milliseconds of run time (`0` is unlimited); one long call of a library function can overrun it, so limit the process too when the limit must be hard |
| `--max-steps <n>` | Stop after this many loop passes plus function calls (`0` is unlimited) |
| `--no-check` | Run without [looking for mistakes](#check) first |
| `--no-network` | Switch `DLC:network` off |
| `--no-filesystem` | Switch `DLC:filesystem` off |
| `--allow-read <path>` | Let `DLC:filesystem` read this folder or file too, by its absolute path (may be repeated) |
| `--allow-write <path>` | The same, and also create, change and delete there (may be repeated) |
| `--root <dir>` | Let `use ... from` load modules anywhere under this folder (by default, only from the script's own folder) |
| `--allow-private-network` | Let `DLC:network` reach loopback, private and other non-public addresses |
| `--hardware` | Give `DLC:hardware` this computer's battery, temperature and beep |

```python
import subprocess

source = 'print("hello from " + "Python")\n'
run = subprocess.run(
    ["cuffc", "--timeout", "2000", "--no-network", "--no-filesystem", "-"],
    input=source, text=True, capture_output=True,
)
print(run.returncode, run.stdout.strip())
```

```text
0 hello from Python
```

A script that runs too long is stopped and reports the budget error:

```text vars
ERROR: [{{error.ExecutionTimeout}}] Resource Limit Error at line 2, column 1
  |
2 | loop while true do:
  | ^^^^ execution time limit (300 ms) exceeded
```

Starting a process costs more than calling a library, and each run starts from nothing, so this fits hosts that run a script occasionally. A host that runs many scripts, or that needs a session, is better served by the C++ API.

## Before you ship {#embedding-safety}

If the scripts are yours, the defaults are fine. If they come from users, decide what a script may do before you let it run:

| Concern | JavaScript (wasm) | C++ and the command line |
|---|---|---|
| A script that never ends | Run the module in a worker and terminate it on a timer | Set `timeoutMs` and `maxSteps` (`--timeout`, `--max-steps`) |
| Reaching the network | A browser cannot open raw connections; the module cannot be configured | `networkEnabled = false`, and leave `allowPrivateNetworkTargets` off (`--no-network`) |
| Reading and writing files | Only the in-memory file system exists; check the source for `use DLC:filesystem` if you want to refuse it | `filesystemEnabled = false`, or a narrow `rootDir` with nothing in `allowRead` and `allowWrite` (`--no-filesystem`, `--root`) |
| Reaching the device's parts | No part is supplied in a browser | Only the parts you put in `Options::hardware`; `--hardware` gives a computer's own |
| Memory and CPU as a whole | The browser's limits, and the memory cap built into the module | Process-level limits from your operating system |

The engine's own protections, such as the sandbox root, the blocked private network addresses and the budgets, reduce what a script can do, but they are not a promise that hostile code is harmless, so they belong together with limits that your platform applies to the process. The engine's guide to [running untrusted scripts]({{site.blobUrl}}/docs/guide/untrusted-scripts.md) says what to switch off and limit, and what the engine does and does not protect against.
