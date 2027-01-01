import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { highlight, indentation, nextPiece, startScan } from "../../src/editor/tokens.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const meta = JSON.parse(fs.readFileSync(path.join(root, "src/generated/engine-meta.json"), "utf8"));
const words = {
    keywords: new Set(meta.keywords),
    types: new Set(meta.types),
    literals: new Set(meta.literals),
    operators: new Set(["+", "-", "*", "/", "%", "&", "|", ">", "<", "!", "~"]),
    constantName: /^[A-Z][A-Z0-9_]*$/,
};

/** The pieces of `code` with one style, neighbours joined; a line break is "⏎". */
function styled(code, style) {
    const scan = startScan();
    const out = [];
    let before = false;
    code.split("\n").forEach((line, n) => {
        if (n && before) out[out.length - 1] += "⏎";
        for (let pos = 0; pos < line.length; ) {
            const piece = nextPiece(line, pos, scan, words);
            assert.ok(piece.to > pos, `no progress at ${pos} of ${line}`);
            const text = line.slice(pos, piece.to);
            if (piece.style === style) {
                if (before) out[out.length - 1] += text;
                else out.push(text);
            }
            before = piece.style === style;
            pos = piece.to;
        }
    });
    return out.map((s) => s.replace(/⏎$/, ""));
}

test("strings: both quotes, escapes, several lines, pattern flags", () => {
    assert.deepEqual(styled(`str a = 'it "is"' + "don't"`, "string"), [`'it "is"'`, `"don't"`]);
    assert.deepEqual(styled(String.raw`print("a\"b", 'c\'d')`, "string"), [String.raw`"a\"b"`, String.raw`'c\'d'`]);
    assert.deepEqual(styled('str a = "one\nif two"\nprint(a)', "string"), ['"one⏎if two"']);
    assert.deepEqual(styled('x matches p"[num]+"i and y', "string"), ['p"[num]+"i']);
    assert.deepEqual(styled('x matches p"a" is true', "string"), ['p"a"']);
});

test("format strings: the expressions are code", () => {
    assert.deepEqual(styled(`f"{a} {{b}} {c}!"`, "string"), ['f"{', "} {{b}} {", '}!"']);
    assert.deepEqual(styled(`f"{names['}']}" + a`, "variableName"), ["names", "a"]);
    assert.deepEqual(styled('f"{not x} and"', "keyword"), ["not"]);
    assert.deepEqual(styled(`f"{ {'a': 5}['a'] }" + 1`, "number"), ["5", "1"]);
    assert.deepEqual(styled(String.raw`f"{count(t, p\"[num]\")} d" is 2`, "keyword"), ["is"]);
    assert.deepEqual(styled('f"a\nb {1 +\n2} c"\nif', "keyword"), ["if"]);
});

test("as and by are words of the language only in their places", () => {
    assert.deepEqual(styled("f() or_else as Error as do:", "keyword"), ["or_else", "as", "do"]);
    assert.deepEqual(styled("number as = by", "keyword"), []);
    assert.deepEqual(styled("loop repeat number i = 1 ~ length(x) by -3 do:", "keyword"), ["loop", "repeat", "by", "do"]);
    assert.deepEqual(styled("loop repeat number i = by ~ by by by do:", "variableName"), ["i", "by", "by", "by"]);
});

test("a sign that changes a place is one piece", () => {
    assert.deepEqual(styled("a += 1", "operator"), ["+="]);
    assert.deepEqual(styled("self.b[1] -= -2 * 3", "operator"), ["-=", "-", "*"]);
    assert.deepEqual(styled("[number c, str d] = f(1)", "typeName"), ["number", "str"]);
});

test("numbers, members and paths", () => {
    assert.deepEqual(styled("1e6 + 2.5E-3 + 42", "number"), ["1e6", "2.5E-3", "42"]);
    assert.deepEqual(styled("m.end = 1 end", "keyword"), ["end"]);
    assert.deepEqual(styled("use a from ./end/lib or_else do: end", "string"), ["./end/lib"]);
    assert.deepEqual(styled('use a from "./my lib"', "string"), ['"./my lib"']);
});

test("comments end at the word endnote, wherever it stands", () => {
    assert.deepEqual(styled("note:\nlegendnote it's\nx endnote ignored\nif", "comment"), ["note:⏎legendnote it's⏎x endnote ignored"]);
    assert.deepEqual(styled("a = 1 note:\nmore\nendnote + 5", "number"), ["1", "5"]);
    assert.deepEqual(styled("if x note: the rest", "comment"), ["note: the rest"]);
});

test("highlighting changes no text of the examples", () => {
    const dir = path.join(root, "src/examples");
    const files = fs.readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith(".cuff"));
    assert.ok(files.length > 10);
    for (const file of files) {
        const code = fs.readFileSync(path.join(dir, file), "utf8").replace(/\r\n/g, "\n");
        // Without its spans the HTML is the escaped code: nothing is lost, added or left unescaped.
        const text = highlight(code, words).split(/<span class="tok-[a-z]+">|<\/span>/).join("");
        assert.equal(text, code.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"), file);
        // Every line of the examples stands where the editor would put it.
        const lines = code.split("\n");
        lines.forEach((line, n) => {
            if (n === 0 || !line.trim()) return;
            const want = indentation(`${lines.slice(0, n).join("\n")}\n`, line, 4, words);
            if (want !== null) assert.equal(want, line.length - line.trimStart().length, `${file}:${n + 1}`);
        });
    }
});

test("indentation of a new line", () => {
    const after = (before, next = "") => indentation(before, next, 4, words);
    assert.equal(after("if x is 1 do:"), 4);
    assert.equal(after("if x is 1 do: note: why"), 4);
    assert.equal(after('print("do:")'), 0);
    assert.equal(after("note: do:"), 0);
    assert.equal(after("if a do: print(1) end"), 0);
    assert.equal(after("if a do:\n    print(1)\n", "end"), 0);
    assert.equal(after("if a do:\n    print(1)\n", "ending = 1"), 4);
    assert.equal(after("loop repeat 3 do:\n    if a do:\n        x()\n    else do:\n        y()\n        ", "end"), 4);
    assert.equal(after("    print(sum("), 8);
    assert.equal(after("    list a = [\n        1,"), 8);
    assert.equal(after("    list a = [\n        1,\n", "]"), 4);
    assert.equal(after("    list a = [\n        1]"), 4);
    assert.equal(after("func f(\n    number a\n) do:"), 4);
    assert.equal(after('str a = "one do:'), null);
    assert.equal(after("note:\n    text do:"), null);
});

test("an unclosed bracket or string never stops the highlighter", () => {
    for (const code of ['f"{', 'f"{a', "'", '"\\', 'p"', 'f"{\\"', "}}}", "note:", "use a from ", 'f"{"', "안녕 é"]) assert.equal(typeof highlight(code, words), "string");
});
