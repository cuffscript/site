// What the IDE knows about the functions of a program: which call the cursor is in, how that function is
// called, and what can be written at the cursor. It reads the text only (nothing is run), so it says nothing
// where it cannot be sure. No editor code here (that is assist.ts), so the tests run it as it is.

/** A function of the engine, from `virtual:signatures`. */
export interface LibraryFunction {
    name: string;
    /** As the reference writes it: `math_round(x [, digits])`. More than one when it has several forms. */
    signatures: string[];
    doc: string;
    /** The library to load with `use DLC:...`, or null when it is always available. */
    library: string | null;
    /** Its name when it is written as a method of its first argument, or null. */
    method: string | null;
}

export interface Language {
    keywords: ReadonlySet<string>;
    types: ReadonlySet<string>;
    literals: ReadonlySet<string>;
    functions: readonly LibraryFunction[];
}

// ---- reading the text --------------------------------------------------------------------------------------

type TokenKind = "word" | "number" | "string" | "comment" | "open" | "close" | "comma" | "dot" | "interp" | "interpEnd" | "other";

interface Token {
    kind: TokenKind;
    from: number;
    to: number;
    text: string;
    /** The first token of its line. */
    first: boolean;
    /** The number of spaces its line starts with. */
    indent: number;
    /** A string or comment that ends where it says, not at the end of the line or the text. */
    closed: boolean;
}

const WORD = /[A-Za-z_][A-Za-z0-9_]*/y;
const NUMBER = /\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
const isWord = (t: Token | undefined, text?: string): t is Token => t?.kind === "word" && (text === undefined || t.text === text);

/**
 * The end of a string whose text starts at `from`. A string may span lines, but one that is never closed is still
 * being typed: it is taken to stop at the end of its line, so that the rest of the program is read as usual.
 */
function stringEnd(text: string, from: number, quote: string): { to: number; closed: boolean } {
    for (let i = from; i < text.length; i++) {
        if (text[i] === "\\") i++;
        else if (text[i] === quote) return { to: i + 1, closed: true };
    }
    const eol = text.indexOf("\n", from);
    return { to: eol === -1 ? text.length : eol, closed: false };
}

export function tokenize(text: string): Token[] {
    const out: Token[] = [];
    let pos = 0;
    let indent = 0;
    let first = true;
    const push = (kind: TokenKind, to: number, closed = true) => {
        out.push({ kind, from: pos, to, text: text.slice(pos, to), first, indent, closed });
        first = false;
        pos = to;
    };
    const newline = () => {
        pos++;
        first = true;
        indent = /[ \t]*/y.exec(text.slice(pos, pos + 200))?.[0].length ?? 0;
    };
    const match = (re: RegExp): string | null => {
        re.lastIndex = pos;
        return re.exec(text)?.[0] ?? null;
    };
    indent = /^[ \t]*/.exec(text)?.[0].length ?? 0;

    /** Code up to `limit`, or (inside f"{...}") to the `}` that ends it. */
    const code = (inString: boolean, limit: number): void => {
        let braces = 0;
        while (pos < limit) {
            const ch = text[pos] as string;
            if (ch === "\n" && !inString) newline();
            else if (/\s/.test(ch)) pos++;
            else if (inString && ch === "}" && braces === 0) return;
            else if (inString && text.startsWith('\\"', pos)) {
                // A string of the expression in an f-string, written \"...\".
                const end = text.indexOf('\\"', pos + 2);
                push("string", end === -1 || end >= limit ? limit : end + 2, end !== -1 && end < limit);
            } else if (ch === "'" || ch === '"') {
                const { to, closed } = stringEnd(text, pos + 1, ch);
                push("string", Math.min(to, limit), closed && to <= limit);
            } else if (!inString && text.startsWith('f"', pos)) formatString();
            else if (match(NUMBER)) push("number", pos + (match(NUMBER) as string).length);
            else {
                const word = match(WORD);
                if (word === "note" && text[pos + 4] === ":" && !inString) comment();
                else if (word) push("word", pos + word.length);
                else if ("([{".includes(ch)) {
                    if (ch === "{") braces++;
                    push("open", pos + 1);
                } else if (")]}".includes(ch)) {
                    if (ch === "}") braces--;
                    push("close", pos + 1);
                } else push(ch === "," ? "comma" : ch === "." ? "dot" : "other", pos + 1);
            }
        }
    };

    const comment = () => {
        const eol = text.indexOf("\n", pos);
        const lineEnd = eol === -1 ? text.length : eol;
        if (text.slice(pos + 5, lineEnd).trim()) return push("comment", lineEnd, false);
        const end = /\bendnote\b/g;
        end.lastIndex = pos + 5;
        const found = end.exec(text);
        const to = found ? found.index + 7 : text.length;
        push("comment", to, Boolean(found));
    };

    const formatString = () => {
        const start = pos;
        const { to: end, closed: ended } = stringEnd(text, pos + 2, '"');
        let i = pos + 2;
        // The pieces of text between the {...} are strings of their own; an open piece ends "not closed".
        const piece = (to: number, closed: boolean) => {
            if (to > pos) push("string", to, closed);
        };
        const limit = ended ? end - 1 : end;
        while (i < limit) {
            if (text[i] === "\\") i += 2;
            else if (text[i] === "{" && text[i + 1] === "{") i += 2;
            else if (text[i] === "{") {
                piece(i, i > start);
                push("interp", i + 1);
                code(true, limit);
                push("interpEnd", pos < limit ? pos + 1 : pos);
                i = pos;
            } else i++;
        }
        piece(end, ended);
    };

    code(false, text.length);
    return out;
}

// ---- what the program defines ------------------------------------------------------------------------------

interface ClassInfo {
    name: string;
    parent: string | null;
    from: number;
    to: number;
    /** Method name -> what stands between its parentheses. */
    methods: Map<string, string>;
}

export interface Definitions {
    tokens: Token[];
    functions: Map<string, string>;
    classes: Map<string, ClassInfo>;
    libraries: Set<string>;
}

/**
 * Where the name stands in the declaration whose `func` is token `i`: `func area(` or, with a return type,
 * `func number area(`. -1 when it is not (yet) a declaration.
 */
function declaredNameAt(tokens: readonly Token[], i: number): number {
    if (!isWord(tokens[i], "func") || !isWord(tokens[i + 1])) return -1;
    if (tokens[i + 2]?.text === "(") return i + 1;
    return isWord(tokens[i + 2]) && tokens[i + 3]?.text === "(" ? i + 2 : -1;
}

/** The functions, classes and `use DLC:` lines of one file. A function that is indented after a class line is its method. */
export function readDefinitions(text: string): Definitions {
    const tokens = tokenize(text);
    const functions = new Map<string, string>();
    const classes = new Map<string, ClassInfo>();
    const libraries = new Set<string>();
    let current: ClassInfo | null = null;
    // Inside brackets a line may start anywhere, so its indentation says nothing.
    let brackets = 0;
    tokens.forEach((t, i) => {
        if (t.kind === "comment") return;
        if (t.first && isWord(t) && STATEMENTS.has(t.text)) brackets = 0;
        const outside = brackets === 0;
        if (t.kind === "open") brackets++;
        else if (t.kind === "close" && brackets > 0) brackets--;
        if (current && t.first && t.indent === 0 && outside) {
            current.to = t.from;
            current = null;
        }
        const name = tokens[i + 1];
        const declared = declaredNameAt(tokens, i);
        if (isWord(t, "class") && isWord(name)) {
            const parent = isWord(tokens[i + 2], "extends") ? tokens[i + 3] : undefined;
            current = { name: name.text, parent: isWord(parent) ? parent.text : null, from: t.from, to: Infinity, methods: new Map() };
            classes.set(name.text, current);
        } else if (declared !== -1) {
            const open = declared + 1;
            let depth = 0;
            let end = open;
            for (; end < tokens.length; end++) {
                const kind = tokens[end]?.kind;
                if (kind === "open") depth++;
                else if (kind === "close" && --depth === 0) break;
            }
            const close = tokens[end];
            if (!close) return;
            const params = text.slice((tokens[open] as Token).to, close.from).split("\n").map((line) => line.trim()).filter(Boolean).join(" ");
            (current?.methods ?? functions).set((tokens[declared] as Token).text, params);
        } else if (isWord(t, "DLC") && tokens[i + 1]?.text === ":" && isWord(tokens[i + 2])) {
            libraries.add((tokens[i + 2] as Token).text);
        }
    });
    return { tokens, functions, classes, libraries };
}

/** The files of a project: the open one first, because its definitions win over the others'. */
export type Project = readonly [Definitions, ...Definitions[]];

function findClass(project: Project, name: string): ClassInfo | undefined {
    for (const file of project) {
        const found = file.classes.get(name);
        if (found) return found;
    }
    return undefined;
}

/** The parameters of a method, looked for in the class and then in the classes it extends. */
function findMethod(project: Project, className: string | null, method: string): string | undefined {
    const seen = new Set<string>();
    for (let name = className; name && !seen.has(name); ) {
        seen.add(name);
        const found = findClass(project, name);
        const params = found?.methods.get(method);
        if (params !== undefined) return params;
        name = found?.parent ?? null;
    }
    return undefined;
}

// ---- the call at the cursor --------------------------------------------------------------------------------

export interface Call {
    name: string;
    /** Where the name starts. */
    from: number;
    /** Which argument the cursor is in, from 0. */
    argument: number;
    /** null for `name(`; for `receiver.name(` the receiver when it is a plain name, else "". */
    receiver: string | null;
}

// A line that starts with one of these starts a statement, so a bracket left open above it is a slip, not a
// call that is still being written.
const STATEMENTS = new Set(["func", "class", "if", "else", "loop", "return", "end", "stop", "skip", "fail", "use", "add", "remove", "global", "with"]);

/** Whether `pos` is in a comment, or in the text of a string (not in the {...} of a format string). */
export function inTextAt(tokens: readonly Token[], pos: number): "comment" | "string" | null {
    for (const t of tokens) {
        if (t.from >= pos) break;
        if ((t.kind === "comment" || t.kind === "string") && (pos < t.to || (pos === t.to && !t.closed))) return t.kind;
    }
    return null;
}

/** The innermost call whose parentheses hold `pos`. */
export function callAt(tokens: readonly Token[], pos: number, keywords: ReadonlySet<string>): Call | null {
    if (inTextAt(tokens, pos) === "comment") return null;
    interface Frame {
        kind: string;
        commas: number;
        call: Omit<Call, "argument"> | null;
        declaration: boolean;
    }
    const stack: Frame[] = [];
    const popTo = (kind: string) => {
        const i = stack.map((f) => f.kind).lastIndexOf(kind);
        if (i !== -1) stack.length = i;
    };
    for (let i = 0; i < tokens.length; i++) {
        const t = tokens[i] as Token;
        // The end of an unfinished {...} is where the line stops: a cursor there is still inside it.
        if (t.from >= pos) break;
        if (t.first && isWord(t) && STATEMENTS.has(t.text)) stack.length = 0;
        if (t.kind === "interp") stack.push({ kind: "f", commas: 0, call: null, declaration: false });
        else if (t.kind === "interpEnd") popTo("f");
        else if (t.kind === "comma") {
            const top = stack.at(-1);
            if (top) top.commas++;
        } else if (t.kind === "close") popTo({ ")": "(", "]": "[", "}": "{" }[t.text] ?? "");
        else if (t.kind === "open") {
            const name = tokens[i - 1];
            const before = tokens[i - 2];
            const isCall = t.text === "(" && !t.first && isWord(name) && !keywords.has(name.text);
            let receiver: string | null = null;
            if (isCall && before?.kind === "dot") {
                const owner = tokens[i - 3];
                receiver = isWord(owner) && owner.to === before.from && tokens[i - 4]?.kind !== "dot" ? owner.text : "";
            }
            stack.push({
                kind: t.text,
                commas: 0,
                call: isCall ? { name: name.text, from: name.from, receiver } : null,
                declaration: isCall && (declaredNameAt(tokens, i - 2) === i - 1 || declaredNameAt(tokens, i - 3) === i - 1),
            });
        }
    }
    for (const frame of stack.reverse()) {
        if (frame.declaration) return null;
        if (frame.call) return { ...frame.call, argument: frame.commas };
    }
    return null;
}

// ---- how a function is called ------------------------------------------------------------------------------

export interface Hint {
    /** One line per form of the function, with the part to show as the current parameter (from, to). */
    lines: { text: string; active: [number, number] | null }[];
    doc: string;
    /** The library the function needs and that no file loads yet. */
    missingLibrary: string | null;
}

/** Where each parameter stands in a signature. In the reference's own notation `[, digits]` is an optional one. */
export function parameterSpans(signature: string, notation: "reference" | "program"): [number, number][] {
    const start = signature.indexOf("(") + 1;
    const end = signature.lastIndexOf(")");
    const spans: [number, number][] = [];
    const add = (from: number, to: number) => {
        const skip = notation === "reference" ? /[\s[\]]/ : /\s/;
        while (from < to && skip.test(signature[from] as string)) from++;
        while (to > from && skip.test(signature[to - 1] as string)) to--;
        if (to > from) spans.push([from, to]);
    };
    if (notation === "reference") {
        let from = start;
        for (let i = start; i <= end; i++) {
            if (i !== end && signature[i] !== ",") continue;
            add(from, i);
            from = i + 1;
        }
        return spans;
    }
    let from = start;
    let depth = 0;
    for (const t of tokenize(signature.slice(start, end))) {
        if (t.kind === "open") depth++;
        else if (t.kind === "close") depth--;
        else if (t.kind === "comma" && depth === 0) {
            add(from, start + t.from);
            from = start + t.to;
        }
    }
    add(from, end);
    return spans;
}

/** `str_pad_left(s, width [, fill])` as a method: `pad_left(width [, fill])`. */
export function methodSignature(signature: string, method: string): string {
    const inner = signature.slice(signature.indexOf("(") + 1, signature.lastIndexOf(")"));
    const cut = /^[^,[]*/.exec(inner)?.[0].length ?? 0;
    const rest = inner.slice(cut).replace(/^\s*,\s*/, "").replace(/^\s*\[\s*,\s*/, "[");
    return `${method}(${rest})`;
}

interface Form {
    signatures: string[];
    notation: "reference" | "program";
    doc: string;
    library: string | null;
}

const ofProgram = (name: string, params: string): Form => ({ signatures: [`${name}(${params})`], notation: "program", doc: "", library: null });
const ofLibrary = (f: LibraryFunction, signatures = f.signatures): Form => ({ signatures, notation: "reference", doc: f.doc, library: f.library });

/** The type a name was last declared with before `pos` (`Player p = ...`, `func f(str s)`), or null. */
function declaredType(project: Project, language: Language, name: string, pos: number): string | null {
    const { tokens } = project[0];
    let type: string | null = null;
    for (let i = 1; i < tokens.length; i++) {
        const t = tokens[i] as Token;
        if (t.from >= pos) break;
        const before = tokens[i - 1];
        // `func Dog find(` declares a function, not a variable of the type Dog.
        if (isWord(tokens[i - 2], "func")) continue;
        if (isWord(t, name) && isWord(before) && (language.types.has(before.text) || findClass(project, before.text))) type = before.text;
    }
    return type;
}

function resolveMethod(project: Project, language: Language, call: Call): Form | null {
    const own = (className: string | null): Form | null => {
        const params = findMethod(project, className, call.name);
        return params === undefined ? null : ofProgram(call.name, params);
    };
    if (call.receiver === "self" || call.receiver === "super") {
        const inside = [...project[0].classes.values()].find((c) => c.from <= call.from && call.from < c.to);
        return inside ? own(call.receiver === "self" ? inside.name : inside.parent) : null;
    }
    const type = call.receiver ? declaredType(project, language, call.receiver, call.from) : null;
    if (type && findClass(project, type)) return own(type);

    // The type is not known: say something only when every method of this name is called the same way.
    const forms: Form[] = [];
    if (type !== "object") {
        for (const f of language.functions) if (f.method === call.name) forms.push(ofLibrary(f, f.signatures.map((s) => methodSignature(s, call.name))));
    }
    if (!type || type === "any" || type === "object") {
        for (const file of project) {
            for (const c of file.classes.values()) {
                const params = c.methods.get(call.name);
                if (params !== undefined) forms.push(ofProgram(call.name, params));
            }
        }
    }
    const [only] = forms;
    return only && forms.every((f) => f.signatures.join() === only.signatures.join()) ? only : null;
}

function resolveFunction(project: Project, language: Language, name: string): Form | null {
    for (const file of project) {
        const params = file.functions.get(name);
        if (params !== undefined) return ofProgram(name, params);
    }
    if (findClass(project, name)) return ofProgram(name, findMethod(project, name, "init") ?? "");
    const library = language.functions.find((f) => f.name === name);
    return library ? ofLibrary(library) : null;
}

/** What to show for a call, or null when the function is not known. */
export function hintFor(call: Call, project: Project, language: Language): Hint | null {
    const form = call.receiver === null ? resolveFunction(project, language, call.name) : resolveMethod(project, language, call);
    if (!form) return null;
    const lines = form.signatures.map((text) => {
        const spans = parameterSpans(text, form.notation);
        const last = spans.at(-1);
        // "..." stands for every argument from there on.
        const more = last && text.slice(...last) === "..." ? last : null;
        return { text, active: spans[call.argument] ?? more };
    });
    const loaded = form.library === null || project.some((file) => file.libraries.has(form.library as string));
    return { lines, doc: form.doc, missingLibrary: loaded ? null : form.library };
}

// ---- what can be written at the cursor ---------------------------------------------------------------------

export interface Suggestion {
    name: string;
    kind: "function" | "method" | "class" | "keyword" | "type" | "constant" | "library";
    group: string;
    /** For something that is called: its forms, the first one's parameters deciding where the cursor goes. */
    signatures: string[];
    doc: string;
    missingLibrary: string | null;
}

/** Everything the list offers at `pos`, where a word that starts at `from` may have been begun. */
export function suggestionsAt(project: Project, language: Language, from: number, pos: number): Suggestion[] {
    const { tokens } = project[0];
    if (inTextAt(tokens, pos)) return [];
    const plain = (name: string, kind: Suggestion["kind"], group: string): Suggestion => ({ name, kind, group, signatures: [], doc: "", missingLibrary: null });
    const missing = (library: string | null) => (library && !project.some((f) => f.libraries.has(library)) ? library : null);
    const out = new Map<string, Suggestion>();
    const add = (s: Suggestion) => {
        if (!out.has(s.name)) out.set(s.name, s);
    };

    const before = tokens.filter((t) => t.to <= from).slice(-2);
    if (isWord(before[0], "DLC") && before[1]?.text === ":") {
        for (const f of language.functions) if (f.library) add(plain(f.library, "library", "Libraries"));
        return [...out.values()];
    }
    if (before.at(-1)?.kind === "dot" && before.at(-1)?.to === from) {
        for (const file of project) {
            for (const c of file.classes.values()) {
                for (const [name, params] of c.methods) {
                    if (name !== "init") add({ ...plain(name, "method", "This project"), signatures: [`${name}(${params})`] });
                }
            }
        }
        for (const f of language.functions) {
            if (!f.method) continue;
            const signatures = f.signatures.map((s) => methodSignature(s, f.method as string));
            add({ name: f.method, kind: "method", group: f.library ? `DLC:${f.library}` : "Built-in", signatures, doc: f.doc, missingLibrary: missing(f.library) });
        }
        return [...out.values()];
    }

    for (const file of project) {
        for (const [name, params] of file.functions) add({ ...plain(name, "function", "This project"), signatures: [`${name}(${params})`] });
        for (const name of file.classes.keys()) {
            add({ ...plain(name, "class", "This project"), signatures: [`${name}(${findMethod(project, name, "init") ?? ""})`] });
        }
    }
    for (const f of language.functions) {
        // `match` and `pattern` are functions and types: the function is listed, since its name writes both.
        add({ name: f.name, kind: "function", group: f.library ? `DLC:${f.library}` : "Built-in", signatures: f.signatures, doc: f.doc, missingLibrary: missing(f.library) });
    }
    for (const name of language.keywords) add(plain(name, "keyword", "Keywords"));
    for (const name of language.types) add(plain(name, "type", "Types and values"));
    for (const name of language.literals) add(plain(name, "constant", "Types and values"));
    return [...out.values()];
}
