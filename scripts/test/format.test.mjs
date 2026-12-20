// The IDE's Format button calls the cuffscript-wasm package's cuffFormat in its worker (src/engine/worker.ts).
// These tests load the installed package in Node, the way the embedding guide shows, and check that it is
// there and formats as the cufffmt reference says.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const pkgDir = path.join(root, "node_modules/cuffscript-wasm");
// The engine-compat workflow runs the tests without `npm install`: then the package tests are skipped.
const installed = fs.existsSync(path.join(pkgDir, "dist/cuffscript.wasm"));
const skip = installed ? false : "cuffscript-wasm is not installed (run npm install)";
const pkg = installed ? JSON.parse(fs.readFileSync(path.join(pkgDir, "package.json"), "utf8")) : null;

async function loadModule() {
    const { default: create } = await import(pathToFileURL(path.join(pkgDir, "dist/cuffscript.mjs")).href);
    const wasmBytes = fs.readFileSync(path.join(pkgDir, "dist/cuffscript.wasm"));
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

test("the installed package has the formatter and says its version", { skip }, () => {
    assert.equal(typeof mod.cuffFormat, "function", "update cuffscript-wasm to 6.11.0 or later");
    assert.equal(mod.cuffVersion(), pkg.version);
});

test("cuffFormat lays a program out in the house style (the example of the cufffmt reference)", { skip }, () => {
    const messy = [
        "func   area( number w,number h=2 )   do:",
        "  if w*h>10    do:",
        "        return  w*h-10  note: over the limit",
        "  end",
        "  return w*h",
        "end",
        "",
    ].join("\n");
    const tidy = [
        "func area(number w, number h = 2) do:",
        "    if w * h > 10 do:",
        "        return w * h - 10  note: over the limit",
        "    end",
        "    return w * h",
        "end",
        "",
    ].join("\n");
    const out = mod.cuffFormat(messy);
    assert.deepEqual({ success: out.success, error: out.error }, { success: true, error: "" });
    assert.equal(out.text, tidy);
    // Every line stays on its line, which is what lets the IDE keep the cursor on its line.
    assert.equal(out.text.split("\n").length, messy.split("\n").length);
    assert.equal(mod.cuffFormat(tidy).text, tidy, "formatted text formats to itself");
});

test("a source with a syntax error is refused with the reason, and nothing is formatted", { skip }, () => {
    const out = mod.cuffFormat("if x > 1 do:\n    print(x)\n");
    assert.equal(out.success, false);
    assert.equal(out.text, "");
    assert.match(out.error, /Syntax Error|end/);
});

test("the IDE page has the Format button, and its worker asks the package for cuffFormat", () => {
    const shell = fs.readFileSync(path.join(root, "ide/index.html"), "utf8");
    assert.match(shell, /<button id="format-btn"[^>]*Shift\+Alt\+F/);
    const worker = fs.readFileSync(path.join(root, "src/engine/worker.ts"), "utf8");
    assert.match(worker, /cuffFormat/);
});
