// Tests the engine-source extractor against a small FAKE engine tree, so the
// scraping rules are pinned down without needing the real engine (see
// check-engine.test.mjs for tests against a real build).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { extractEngineMeta, describeDiff } from "../lib/engine-meta.mjs";

function fakeEngine(files) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fake-engine-"));
    for (const [rel, content] of Object.entries(files)) {
        const full = path.join(dir, rel);
        fs.mkdirSync(path.dirname(full), { recursive: true });
        fs.writeFileSync(full, content);
    }
    return dir;
}

const KEYWORDS = `
static const std::unordered_map<std::string, TokenType> &keywordMap() {
    static const std::unordered_map<std::string, TokenType> m = {
        {"set", TokenType::SET}, {"change", TokenType::CHANGE}, {"if", TokenType::IF},
        {"else", TokenType::ELSE}, {"loop", TokenType::LOOP}, {"do", TokenType::DO},
        {"end", TokenType::END}, {"func", TokenType::FUNCTION}, {"pure", TokenType::PURE},
        {"true", TokenType::TRUE}, {"false", TokenType::FALSE}, {"empty", TokenType::EMPTY},
    };
    return m;
}`;

const TYPES = `
inline bool builtinTypeFromName(const std::string &word, TypeKind &out)
{
    static const struct { const char *word; TypeKind kind; } table[] = {
        {"number", TypeKind::Number}, {"str", TypeKind::Str}, {"empty", TypeKind::Empty}};
    return false;
}`;

const ERRORS = `
enum class ErrorCode {
    UnexpectedCharacter = 1001,
    ExpectedToken = 2001,
    DivisionByZero = 4006,
};`;

const MATH = `
inline void registerMathDLC(std::unordered_map<std::string, NativeFn> &reg)
{
    reg["math_abs"] = nullptr;
    // reg["math_old_removed"] = nullptr;   <- commented out, must not count
    /* reg["math_block_commented"] = nullptr; */
    const char *msg = "text with a { brace and a quote \\" inside";
    auto unary = [&](const std::string &name, double (*f)(double)) { reg[name] = nullptr; };
    unary("math_sqrt", nullptr);
    unary("math_sin", nullptr);
    char quote = '"';
    reg["math_after_char_literal"] = nullptr;
}`;

const CORE = `
inline void registerMathDLC(std::unordered_map<std::string, NativeFn> &reg);
inline void registerConvertDLC(std::unordered_map<std::string, NativeFn> &reg);

inline void registerBuiltins(std::unordered_map<std::string, NativeFn> &reg)
{
    reg["print"] = nullptr;
    reg["type_of"] = nullptr;
    registerConvertDLC(reg);
}

inline const std::vector<DLCEntry> &dlcTable()
{
    static const std::vector<DLCEntry> table = {
        {"math", [](NativeTable &reg, const DLCOptions &) { registerMathDLC(reg); }},
        {"convert", [](NativeTable &reg, const DLCOptions &) { registerConvertDLC(reg); }},
        {"extra", [](NativeTable &reg, const DLCOptions &) { registerExtraDLC(reg); }},
    };
    return table;
}`;

const CONVERT = `
inline void registerConvertDLC(std::unordered_map<std::string, NativeFn> &reg)
{
    reg["to_str"] = nullptr;
}`;

const EXTRA = `
inline void registerExtraDLC(std::unordered_map<std::string, NativeFn> &reg)
{
    reg["extra_thing"] = nullptr;
}`;

const baseFiles = () => ({
    "engine/lexer/KeywordClassifier.h": KEYWORDS,
    "engine/parser/ASTNodes.h": TYPES,
    "engine/common/ErrorCodes.h": ERRORS,
    "engine/interpreter/NativeFunctions.h": CORE,
    "engine/dlc/MathDLC.h": MATH,
    "engine/dlc/ConvertDLC.h": CONVERT,
    "engine/dlc/ExtraDLC.h": EXTRA,
    "npm/package.json": JSON.stringify({ version: "9.9.9" }),
});

test("extracts version, keywords, types, literals, libraries, functions and error codes", () => {
    const meta = extractEngineMeta(fakeEngine(baseFiles()));
    assert.equal(meta.engineVersion, "9.9.9");
    assert.deepEqual(meta.keywords, ["set", "change", "if", "else", "loop", "do", "end", "func", "pure", "empty"]);
    assert.deepEqual(meta.types, ["number", "str"]);
    assert.deepEqual(meta.literals, ["true", "false", "empty"]);
    assert.deepEqual(Object.keys(meta.dlc), ["math", "convert", "extra"]); // order of dlcTable()
    assert.deepEqual(meta.errorCodes, [
        { code: "E1-001", name: "UnexpectedCharacter" },
        { code: "E2-001", name: "ExpectedToken" },
        { code: "E4-006", name: "DivisionByZero" },
    ]);
});

test("true and false are literals under their token names since 6.11.1 (KW_TRUE, KW_FALSE) too", () => {
    const files = baseFiles();
    files["engine/lexer/KeywordClassifier.h"] = KEYWORDS.replace("::TRUE", "::KW_TRUE").replace("::FALSE", "::KW_FALSE");
    const meta = extractEngineMeta(fakeEngine(files));
    assert.deepEqual(meta.literals, ["true", "false", "empty"]);
    assert.ok(!meta.keywords.includes("true") && !meta.keywords.includes("false"));
});

test("finds functions registered through helper lambdas, ignoring comments, strings and char literals", () => {
    const meta = extractEngineMeta(fakeEngine(baseFiles()));
    assert.deepEqual(meta.dlc.math.functions.sort(), ["math_abs", "math_after_char_literal", "math_sin", "math_sqrt"]);
});

test("uses the register<Name>DLC *definition*, not a forward declaration, wherever it lives", () => {
    // The forward declaration in NativeFunctions.h is listed first; extraction must skip it.
    const meta = extractEngineMeta(fakeEngine(baseFiles()));
    assert.deepEqual(meta.dlc.convert.functions, ["to_str"]);
    assert.deepEqual(meta.dlc.extra.functions, ["extra_thing"]);
});

test("a brand-new library is picked up with no code change here", () => {
    const files = baseFiles();
    files["engine/interpreter/NativeFunctions.h"] = CORE.replace('{"extra",', '{"shiny", [](NativeTable &reg, const DLCOptions &) { registerShinyDLC(reg); }},\n        {"extra",');
    files["engine/dlc/deep/nested/ShinyDLC.h"] = `inline void registerShinyDLC(std::unordered_map<std::string, NativeFn> &reg) { reg["shiny_one"] = nullptr; }`;
    const meta = extractEngineMeta(fakeEngine(files));
    assert.deepEqual(Object.keys(meta.dlc), ["math", "convert", "shiny", "extra"]);
    assert.deepEqual(meta.dlc.shiny.functions, ["shiny_one"]);
});

test("a library defined twice (an #ifdef stub and the real one) keeps the real functions", () => {
    const files = baseFiles();
    files["engine/dlc/ExtraDLC.h"] = `
#ifdef DISABLED
inline void registerExtraDLC(std::unordered_map<std::string, NativeFn> &reg)
{
    for (const char *name : {"extra_thing"}) reg[name] = nullptr;
}
#else
inline void registerExtraDLC(std::unordered_map<std::string, NativeFn> &reg)
{
    reg["extra_thing"] = nullptr;
    reg["extra_more"] = nullptr;
}
#endif`;
    const meta = extractEngineMeta(fakeEngine(files));
    assert.deepEqual(meta.dlc.extra.functions, ["extra_thing", "extra_more"]);
});

test("reserved words are read from the list of a macro, as the engine has them since 7.0.1", () => {
    const old = extractEngineMeta(fakeEngine(baseFiles()));
    const files = baseFiles();
    files["engine/common/Token.h"] = `
#define CUFF_SIGNS(X) X(PLUS, "+") X(MINUS, "-")
#define CUFF_RESERVED_WORDS(X)            \\
    X(SET, "set") X(CHANGE, "change") X(IF, "if") X(ELSE, "else") X(LOOP, "loop") X(DO, "do") \\
    X(END, "end") X(FUNCTION, "func") X(PURE, "pure")                                         \\
    X(KW_TRUE, "true") X(KW_FALSE, "false") X(EMPTY, "empty")

#define OTHER(X) X(NOT_A_WORD, "other")`;
    files["engine/lexer/KeywordClassifier.h"] = `
inline const std::unordered_map<std::string, TokenType> &keywordMap()
{
#define CUFF_WORD_ENTRY(name, text) {text, TokenType::name},
    static const std::unordered_map<std::string, TokenType> m = {CUFF_RESERVED_WORDS(CUFF_WORD_ENTRY)};
    return m;
}`;
    const meta = extractEngineMeta(fakeEngine(files));
    assert.deepEqual(meta.keywords, old.keywords);
    assert.deepEqual(meta.literals, old.literals);
});

test("functions registered through a table of name and function pointer are found", () => {
    const files = baseFiles();
    files["engine/dlc/ExtraDLC.h"] = `
inline void registerExtraDLC(std::unordered_map<std::string, NativeFn> &reg)
{
    static const struct { const char *name; Value (*fn)(int); } functions[] = {{"extra_one", &one}, {"extra_two", two}};
    for (const auto &f : functions) reg[f.name] = nullptr;
}`;
    const meta = extractEngineMeta(fakeEngine(files));
    assert.deepEqual(meta.dlc.extra.functions, ["extra_one", "extra_two"]);
});

test("functions registered through a table of formulas are found, as DLC:math has them since 8.0.0", () => {
    const files = baseFiles();
    files["engine/dlc/ExtraDLC.h"] = `
inline void registerExtraDLC(NativeTable &reg)
{
    static const struct { const char *name; NativeFn::OfNumbers formula; const char *problem; } formulas[] = {
        {"extra_floor", {[](const double *a) { return std::floor(a[0]); }, 1}, ""},
        {"extra_root", {[](const double *a) { return a[0] < 0 ? kNone : std::sqrt(a[0]); }, 1}, "cannot take the root"},
        {"extra_pi", {[](const double *) { return 3.14; }, 0}, ""},
    };
}`;
    const meta = extractEngineMeta(fakeEngine(files));
    assert.deepEqual(meta.dlc.extra.functions, ["extra_floor", "extra_root", "extra_pi"]);
});

test("always-available functions include the DLC that the core registers itself (convert)", () => {
    const meta = extractEngineMeta(fakeEngine(baseFiles()));
    assert.deepEqual(meta.coreBuiltins.sort(), ["print", "to_str", "type_of"]);
});

test("fails loudly (with a pointer to what changed) when the engine layout is not recognised", () => {
    assert.throws(() => extractEngineMeta(fakeEngine({ "README.md": "x" })), /not a CuffScript engine checkout/);
    const files = baseFiles();
    delete files["engine/lexer/KeywordClassifier.h"];
    assert.throws(() => extractEngineMeta(fakeEngine(files)), /keywordMap\(\).*layout may have changed/s);
    const files2 = baseFiles();
    files2["engine/lexer/KeywordClassifier.h"] = "static auto &keywordMap() { return m; }";
    assert.throws(() => extractEngineMeta(fakeEngine(files2)), /keyword map looks empty/);
});

test("describeDiff summarises what changed between two metadata snapshots", () => {
    const a = extractEngineMeta(fakeEngine(baseFiles()));
    const b = structuredClone(a);
    b.engineVersion = "10.0.0";
    b.keywords.push("closure");
    b.dlc.math.functions = b.dlc.math.functions.filter((f) => f !== "math_sin").concat("math_cos");
    b.errorCodes.push({ code: "E4-029", name: "PureFunctionImpureCall" });
    assert.deepEqual(describeDiff(a, b), [
        "engine version: 9.9.9 -> 10.0.0",
        "keywords: + closure",
        "DLC:math: + math_cos",
        "DLC:math: - math_sin",
        "error codes: + E4-029=PureFunctionImpureCall",
    ]);
    assert.deepEqual(describeDiff(a, structuredClone(a)), []);
});
