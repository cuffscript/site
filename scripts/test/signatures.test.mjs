import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadReference } from "../lib/reference-pages.mjs";
import { buildSignatures, firstSentence } from "../lib/signatures.mjs";
import { callAt, hintFor, methodSignature, parameterSpans, readDefinitions, suggestionsAt, tokenize } from "../../src/editor/signatures.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const meta = JSON.parse(fs.readFileSync(path.join(root, "src/generated/engine-meta.json"), "utf8"));
const functions = buildSignatures(loadReference(root));
const language = { keywords: new Set(meta.keywords), types: new Set(meta.types), literals: new Set(meta.literals), functions };

/** `code` without the "|" that marks the cursor, and where that was. */
function atCursor(code) {
    const pos = code.indexOf("|");
    assert.notEqual(pos, -1, "the code marks the cursor with |");
    return { pos, text: code.slice(0, pos) + code.slice(pos + 1) };
}

/** The hint at the "|" in `code`: its lines with the current parameter in «», or null. */
function hint(code, ...others) {
    const { pos, text: open } = atCursor(code);
    const project = [open, ...others].map(readDefinitions);
    const call = callAt(project[0].tokens, pos, language.keywords);
    const found = call && hintFor(call, project, language);
    return found && found.lines.map(({ text, active }) => (active ? `${text.slice(0, active[0])}«${text.slice(...active)}»${text.slice(active[1])}` : text)).join("\n");
}
const names = (code) => {
    const { pos, text } = atCursor(code);
    const from = pos - /\w*$/.exec(text.slice(0, pos))[0].length;
    return suggestionsAt([readDefinitions(text)], language, from, pos).map((s) => s.name);
};

test("every function of the engine has a signature and a description", () => {
    const known = new Map(functions.map((f) => [f.name, f]));
    for (const name of [...meta.coreBuiltins, ...Object.values(meta.dlc).flatMap((d) => d.functions)]) {
        const f = known.get(name);
        assert.ok(f, `${name} has no signature: its table in the engine's reference changed`);
        assert.ok(f.signatures.length && f.doc, name);
    }
    assert.equal(known.get("math_clamp").library, "math");
    assert.equal(known.get("str_upper").method, "upper");
    // Listed under DLC:convert too, but always available.
    assert.deepEqual([known.get("to_str").library, known.get("to_str").method], [null, "to_str"]);
});

test("the first sentence is not cut at a number or an abbreviation", () => {
    assert.equal(firstSentence("At most 0.5 of `x`, e.g. Half. More."), "At most 0.5 of x, e.g. Half.");
});

test("a library function: the parameter the cursor is in", () => {
    assert.equal(hint("print(math_clamp(|))"), "math_clamp(«value», low, high)");
    assert.equal(hint("print(math_clamp(1, (2 + 3), |))"), "math_clamp(value, low, «high»)");
    assert.equal(hint("print(math_clamp(1, 2, 3), |)"), "print(a, «b», ...)");
    assert.equal(hint("print(1, 2, 3, 4|)"), "print(a, b, «...»)");
    assert.equal(hint("math_round(1.5, |"), "math_round(x [, «digits»])");
    assert.equal(hint("exit(|)"), "exit()\nexit(«status»)");
});

test("commas in lists, maps and strings do not count", () => {
    assert.equal(hint('list_join([1, 2, f(3, 4)], "a, (b", |)'), "list_join(xs, separator)");
    assert.equal(hint('list_join([1, 2], "a, (b|")'), "list_join(xs, «separator»)");
    assert.equal(hint("math_max([1, 2, |])"), "math_max(«a», ...)");
});

test("strings in single quotes, over several lines, and with \\\" in an f-string", () => {
    assert.equal(hint("print('a, \"(b', |)"), "print(a, «b», ...)");
    assert.equal(hint('print("one,\ntwo, (", |)'), "print(a, «b», ...)");
    assert.equal(hint('print(f"{count(t, p\\"[num],(\\")}", |)'), "print(a, «b», ...)");
    assert.equal(hint(`print(f"{names['}'] + to_str(|)}")`), "to_str(«x»)");
    assert.equal(hint('func f(number a) do:\nend\nprint(f(|), "open'), "f(«number a»)");
});

test("a parameter list over several lines, in a class too", () => {
    const code = "class A do:\n    func f(\nnumber a,\nnumber b\n) do:\n    end\n    func g(str s) do:\n    end\nend\nA x = A()\n";
    assert.equal(hint(`${code}x.f(1, |)`), "f(number a, «number b»)");
    assert.equal(hint(`${code}x.g(|)`), "g(«str s»)");
});

test("nothing outside a call, in a comment, in a declaration or after a keyword", () => {
    for (const code of ["print(1)|", "note: print(|", "note:\nprint(|\nendnote", "func print(|)", "if (|", "unknown(|)", "(|)"]) {
        assert.equal(hint(code), null, code);
    }
    assert.equal(hint("note:\nprint(\nendnote print(|"), "print(«a», b, ...)");
});

test("a bracket left open does not reach into the next statement", () => {
    assert.equal(hint("print(1,\nif x do:\n    |"), null);
    assert.equal(hint("print(1,\n    |"), "print(a, «b», ...)");
});

test("inside the {...} of a format string", () => {
    assert.equal(hint('print(f"{math_clamp(1, |)}")'), "math_clamp(value, «low», high)");
    assert.equal(hint('print(f"{length(xs)} {{(|", 2)'), "print(«a», b, ...)");
    assert.equal(hint('str a = f"{length(|\nprint(1)'), "length(«x»)");
});

test("a function of the program, with types and defaults, from any of its files", () => {
    const code = 'func greet(str name, list xs = [1, 2], str end_ = "a,b") do:\nend\n';
    assert.equal(hint(`${code}greet("a", [3], |)`), 'greet(str name, list xs = [1, 2], «str end_ = "a,b"»)');
    assert.equal(hint("greet(|)", code), 'greet(«str name», list xs = [1, 2], str end_ = "a,b")');
});

test("a function and a method that say what they return", () => {
    const code = "func number area(number w, number h) do:\n    return w * h\nend\n";
    assert.equal(hint(`${code}area(1, |)`), "area(number w, «number h»)");
    assert.ok(names(`${code}|`).includes("area"));
    for (const open of ["func number area(|)", "async func str load(|)", "func Dog find(|)"]) assert.equal(hint(open), null, open);
    const kennel = "class Dog do:\n    func str speak(number times) do:\n    end\nend\nfunc Dog find(str name) do:\nend\n";
    assert.equal(hint(`${kennel}find(|)`), "find(«str name»)");
    assert.equal(hint(`${kennel}Dog d = find("a")\nd.speak(|)`), "speak(«number times»)");
    assert.equal(hint(`${kennel}any find = 1\nfunc Dog find(str name) do:\nend\nfind.upper(|)`), "upper()");
});

const CLASSES = `class Animal do:
    func init(str name) do:
        self.name = name
    end
    func speak(number times) do:
    end
end
class Dog extends Animal do:
    func fetch(str thing) do:
        self.speak(1)
    end
end
class Cat do:
    func speak() do:
    end
end
func after(number z) do:
end
`;

test("classes: making an object, inherited methods, self and super", () => {
    assert.equal(hint(`${CLASSES}Dog(|)`), "Dog(«str name»)");
    assert.equal(hint(`${CLASSES}Cat(|)`), "Cat()");
    assert.equal(hint(`${CLASSES}Dog d = Dog("a")\nd.speak(|)`), "speak(«number times»)");
    assert.equal(hint(`${CLASSES}[number n, Dog d] = [1, Dog("a")]\nd.speak(|)`), "speak(«number times»)");
    assert.equal(hint(CLASSES.replace("self.speak(1)", "self.speak(|)")), "speak(«number times»)");
    assert.equal(hint(CLASSES.replace("self.speak(1)", "super.init(|)")), "init(«str name»)");
    assert.equal(hint(`${CLASSES}after(|)`), "after(«number z»)");
});

test("a method of an unknown object is shown only when there is one of that name", () => {
    assert.equal(hint(`${CLASSES}any x = 1\nx.speak(|)`), null);
    assert.equal(hint(`${CLASSES}any x = 1\nx.fetch(|)`), "fetch(«str thing»)");
    assert.equal(hint(`${CLASSES}str s = ""\ns.fetch(|)`), null);
});

test("a library function as a method", () => {
    assert.equal(hint("255.to_base(16, |)"), "to_base(base [, «width»])");
    assert.equal(hint("number n = 1.234\nn.round(|)"), "round([«digits»])");
    assert.equal(methodSignature("str_upper(s)", "upper"), "upper()");
});

test("a class that extends itself does not hang", () => {
    assert.equal(hint("class A extends B do: end\nclass B extends A do: end\nA(|)"), "A()");
});

test("a library that is not loaded is named", () => {
    const at = (code) => {
        const file = readDefinitions(code);
        return hintFor(callAt(file.tokens, code.length, language.keywords), [file], language).missingLibrary;
    };
    assert.equal(at("math_sqrt("), "math");
    assert.equal(at("use DLC:string, DLC:math\nmath_sqrt("), null);
    assert.equal(at("print("), null);
});

test("parameter spans of an empty list and of nested brackets", () => {
    assert.deepEqual(parameterSpans("f()", "program"), []);
    const nested = "m(a [, b [, c]])";
    assert.deepEqual(parameterSpans(nested, "reference").map((s) => nested.slice(...s)), ["a", "b", "c"]);
});

test("the list: everything at a statement, methods after a dot, libraries after DLC:", () => {
    const all = names(`${CLASSES}|`);
    for (const name of ["after", "Dog", "loop", "number", "true", "print", "math_sqrt"]) assert.ok(all.includes(name), name);
    assert.equal(new Set(all).size, all.length);
    const methods = names(`${CLASSES}x.|`);
    assert.ok(methods.includes("fetch") && methods.includes("upper"));
    assert.ok(!methods.includes("loop") && !methods.includes("init"));
    assert.ok(names("use DLC:ma|").includes("math"));
    assert.ok(!names("use DLC:ma|").includes("print"));
    assert.deepEqual(names('"abc|"'), []);
    assert.deepEqual(names("note: abc|"), []);
});

test("every example program is read without losing text", () => {
    const dir = path.join(root, "src/examples");
    for (const f of fs.readdirSync(dir, { recursive: true }).filter((n) => String(n).endsWith(".cuff"))) {
        const text = fs.readFileSync(path.join(dir, f), "utf8").replace(/\r\n/g, "\n");
        let at = 0;
        for (const t of tokenize(text)) {
            assert.ok(t.from >= at && /^\s*$/.test(text.slice(at, t.from)), `${f} at ${at}`);
            at = t.to;
        }
        assert.match(text.slice(at), /^\s*$/, f);
    }
});

test("a very long run of spaces in a parameter list does not hold up the editor", () => {
    const start = Date.now();
    const { functions: found } = readDefinitions(`func f(number a,${" ".repeat(200_000)}number b) do:\nend`);
    assert.ok(found.has("f"));
    assert.ok(Date.now() - start < 2000, "reading takes time in proportion to the text");
});
