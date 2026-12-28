// The IDE underlines mistakes from the text of the engine's reports (src/engine/reports.ts). These tests read the
// reports of the installed cuffscript-wasm package, so a change of their format is noticed here.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { markedPart, readProblems, splitReports } from "../../src/engine/reports.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const dist = path.join(root, "node_modules/cuffscript-wasm/dist");
// The engine-compat workflow runs the tests without `npm install`: then the package tests are skipped.
const installed = fs.existsSync(path.join(dist, "cuffscript.wasm"));
const skip = installed ? false : "cuffscript-wasm is not installed (run npm install)";

async function loadModule() {
    const { default: create } = await import(pathToFileURL(path.join(dist, "cuffscript.mjs")).href);
    const wasmBytes = fs.readFileSync(path.join(dist, "cuffscript.wasm"));
    return create({
        print: () => {},
        printErr: () => {},
        instantiateWasm(imports, done) {
            WebAssembly.instantiate(wasmBytes, imports).then(({ instance }) => done(instance));
            return {};
        },
    });
}
const mod = installed ? await loadModule() : null;

const check = (source) => {
    const outcome = mod.cuffCheck(source);
    return outcome.success ? [] : readProblems(outcome.error);
};
/** What is underlined in `source`: "code: text". */
const marked = (source) =>
    check(source).map((p) => {
        const line = source.split("\n")[p.line - 1];
        return `${p.code}: ${line.slice(...markedPart(line, p.column))}`;
    });

test("every mistake is read, with its message, hint and place", { skip }, () => {
    const [first, second, ...more] = check("print(totl)\nmath_sqrt(4)\n");
    assert.deepEqual(first, { code: "E4-001", message: "undefined variable 'totl'", hint: "", line: 1, column: 7 });
    assert.equal(second.message, "undefined function 'math_sqrt'");
    assert.match(second.hint, /use DLC:math/);
    assert.deepEqual([second.line, second.column, more.length], [2, 1, 0]);
    assert.deepEqual(check("print(1)\n"), []);
});

test("the word, text or sign itself is marked, whatever stands before it on the line", { skip }, () => {
    assert.deepEqual(marked('print("한글😀é", totl)'), ["E4-001: totl"]);
    assert.deepEqual(marked("func f() do:\n\tprint(\ttotl)\nend"), ["E4-001: totl"]);
    assert.deepEqual(marked(`print("${"가".repeat(400)}", totl, "${"x".repeat(400)}")`), ["E4-001: totl"]);
    assert.deepEqual(marked('str s = "abc'), ['E2-001: "abc']);
});

test("a statement that stops too early is marked at its last character", { skip }, () => {
    assert.deepEqual(marked("number x =\n"), ["E2-001: ="]);
    assert.deepEqual(marked("if true do:\n    print(1)\n"), ["E2-001: )"]);
});

test("a very long list of mistakes ends without a problem of its own", { skip }, () => {
    const found = check(Array.from({ length: 300 }, (_, i) => `print(x${i})`).join("\n"));
    assert.ok(found.length > 5 && found.length < 300);
    assert.equal(found.at(-1).hint, "");
    assert.match(found.at(-1).message, /^undefined variable 'x\d+'$/);
});

test("no example of the site has anything underlined", { skip }, () => {
    const dir = path.join(root, "src/examples");
    for (const f of fs.readdirSync(dir, { recursive: true }).filter((n) => String(n).endsWith(".cuff"))) {
        assert.deepEqual(check(fs.readFileSync(path.join(dir, f), "utf8").replace(/\r\n/g, "\n")), [], f);
    }
});

test("messages and hints of several lines, and reports without a place", () => {
    const report = "[E4-005] Check Error at line 2, column 3\n  |\n2 |   a + b\n  |   ^ first\n  |     second\n\n  hint: one\n        two";
    assert.deepEqual(readProblems(report), [{ code: "E4-005", message: "first\nsecond", hint: "one\ntwo", line: 2, column: 3 }]);
    assert.deepEqual(readProblems("[E6-003] Resource Limit Error: the program ran out of memory"), []);
    assert.deepEqual(readProblems(""), []);
    assert.equal(readProblems("[E4-006] Runtime Error at line 1, column 2: division by zero")[0].message, "division by zero");
    assert.deepEqual(splitReports("[E4-001] a\n\nERROR: [E4-002] b"), ["[E4-001] a", "[E4-002] b"]);
});

test("marks stay inside the line", () => {
    assert.deepEqual(markedPart("", 1), [0, 0]);
    assert.deepEqual(markedPart("ab", 99), [1, 2]);
    assert.deepEqual(markedPart("x 😀", 9), [2, 4]);
    assert.deepEqual(markedPart("a >= 1.5", 3), [2, 4]);
    assert.deepEqual(markedPart("a >= 1.5", 6), [5, 8]);
});
