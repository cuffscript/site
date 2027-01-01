// How CuffScript is coloured: the one set of rules behind both the IDE's editor (language.ts) and the code
// blocks of the pages (staticHighlight.ts). It reads a line at a time and keeps in `Scan` what goes on into the
// next line. No imports, so that the tests can run it in Node.

export interface Words {
    keywords: ReadonlySet<string>;
    types: ReadonlySet<string>;
    literals: ReadonlySet<string>;
    operators: ReadonlySet<string>;
    constantName: RegExp;
}

export type Style =
    | "keyword"
    | "typeName"
    | "atom"
    | "className"
    | "variableName"
    | "string"
    | "number"
    | "comment"
    | "operator"
    | "bracket"
    | "punctuation";

/** What is open at a place in the text. Plain values only: the editor copies it for every line. */
export interface Scan {
    /** A multi-line comment: "line" when it began a line, so that what follows `endnote` on its line is ignored. */
    comment: "" | "line" | "code";
    /** The string that is open: its quote, or "f" for a format string and "p" for a pattern. */
    string: "" | '"' | "'" | "f" | "p";
    /** Inside the {...} of a format string, and how many braces of the expression itself are open there. */
    interp: boolean;
    braces: number;
    /** The string that is open inside that expression: 'text' or \"text\". */
    inner: "" | "'" | '\\"';
    /** After `use` on this line, and after its `from`, where a path stands. */
    use: boolean;
    path: boolean;
}

export const startScan = (): Scan => ({ comment: "", string: "", interp: false, braces: 0, inner: "", use: false, path: false });

const WORD = /[A-Za-z_][A-Za-z0-9_]*/y;
const NUMBER = /\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
const SPACE = /\s+/y;
const PATH = /\S+/y;
const PATTERN_FLAGS = /[im]+(?![A-Za-z0-9_])/y;
const BLANK = /\s*$/y;

/** `as` after `or_else` and `by` after the range of a `loop repeat`: no reserved words, but words of the language in those places. */
function isWordOfPlace(word: string, before: string): boolean {
    if (word === "as") return /\bor_else$/.test(before.trimEnd());
    if (word !== "by" || !/^\s*loop\s+repeat\b/.test(before)) return false;
    const tilde = before.indexOf("~");
    const range = tilde === -1 ? "" : before.slice(tilde + 1).trim();
    return /[\w)\]]$/.test(range) && !/[\w)\]]\s+by\b/.test(range);
}

export interface Piece {
    to: number;
    style: Style | null;
}

/** The piece of `line` that starts at `pos`: where it ends and its style. Moves `scan` along. */
export function nextPiece(line: string, pos: number, scan: Scan, words: Words): Piece {
    const match = (re: RegExp): string => {
        re.lastIndex = pos;
        return re.exec(line)?.[0] ?? "";
    };
    const piece = (to: number, style: Style | null): Piece => ({ to, style });

    /** The rest of an open string on this line. A backslash keeps the next character from ending it. */
    const stringRest = (from: number, end: string): Piece => {
        let i = from;
        while (i < line.length) {
            if (line.startsWith(end, i)) {
                if (scan.interp) scan.inner = "";
                else scan.string = "";
                return piece(i + end.length, "string");
            }
            i += line[i] === "\\" ? 2 : 1;
        }
        return piece(line.length, "string");
    };

    if (pos === 0) scan.use = scan.path = false;

    if (scan.comment) {
        const end = /\bendnote\b/g;
        end.lastIndex = pos;
        const found = end.exec(line);
        if (!found) return piece(line.length, "comment");
        const beganLine = scan.comment === "line";
        scan.comment = "";
        return piece(beganLine ? line.length : found.index + found[0].length, "comment");
    }

    if (scan.string === "f" && !scan.interp) {
        let i = pos;
        while (i < line.length) {
            const ch = line[i];
            if (ch === '"') {
                scan.string = "";
                return piece(i + 1, "string");
            }
            if (ch === "{" && line[i + 1] !== "{") {
                scan.interp = true;
                scan.braces = 0;
                return piece(i + 1, "string");
            }
            i += ch === "\\" || ch === "{" ? 2 : 1;
        }
        return piece(line.length, "string");
    }
    if (scan.interp && scan.inner) return stringRest(pos, scan.inner);
    if (scan.string && !scan.interp) {
        const open = scan.string;
        const rest = stringRest(pos, open === "p" ? '"' : open);
        if (open !== "p" || scan.string) return rest;
        pos = rest.to; // the flags of a pattern belong to it
        return piece(pos + match(PATTERN_FLAGS).length, "string");
    }

    const space = match(SPACE);
    if (space) return piece(pos + space.length, null);

    const ch = line[pos] as string;
    if (scan.path) {
        scan.path = false;
        if (ch !== '"' && ch !== "'") return piece(pos + match(PATH).length, "string");
    }

    if (scan.interp) {
        if (ch === "}" && scan.braces === 0) {
            scan.interp = false;
            return piece(pos + 1, "string");
        }
        const quote = line.startsWith('p\\"', pos) ? 1 : 0;
        if (line.startsWith('\\"', pos + quote)) {
            scan.inner = '\\"';
            return stringRest(pos + quote + 2, '\\"');
        }
        if (ch === '"') {
            // The quote that ends the format string, though its { is still open.
            scan.interp = false;
            scan.string = "";
            return piece(pos + 1, "string");
        }
        if (ch === "'") {
            scan.inner = "'";
            return stringRest(pos + 1, "'");
        }
        if (ch === "{") scan.braces++;
        if (ch === "}") scan.braces--;
    } else {
        if (ch === '"' || ch === "'") {
            scan.string = ch;
            return stringRest(pos + 1, ch);
        }
        if ((ch === "f" || ch === "p") && line[pos + 1] === '"') {
            scan.string = ch;
            return piece(pos + 2, "string");
        }
    }

    const number = match(NUMBER);
    if (number) return piece(pos + number.length, "number");

    const word = match(WORD);
    if (word) {
        const to = pos + word.length;
        if (line[pos - 1] === ".") return piece(to, "variableName"); // a member, whatever it is called
        if (word === "note" && line[to] === ":" && !scan.interp) {
            const began = line.slice(0, pos).trim() === "";
            pos = to + 1;
            BLANK.lastIndex = pos;
            if (!BLANK.test(line)) return piece(line.length, "comment");
            scan.comment = began ? "line" : "code";
            return piece(pos, "comment");
        }
        if (word === "use") scan.use = true;
        if (word === "from" && scan.use) scan.path = true;
        if (words.keywords.has(word) || isWordOfPlace(word, line.slice(0, pos))) return piece(to, "keyword");
        if (words.types.has(word)) return piece(to, "typeName");
        if (words.literals.has(word)) return piece(to, "atom");
        return piece(to, word.length > 1 && words.constantName.test(word) ? "className" : "variableName");
    }

    if (line.startsWith(">=", pos) || line.startsWith("<=", pos)) return piece(pos + 2, "operator");
    if (/^[-+*/]=/.test(line.slice(pos, pos + 2))) return piece(pos + 2, "operator");
    if (words.operators.has(ch)) return piece(pos + 1, "operator");
    if ("()[]{}".includes(ch)) return piece(pos + 1, "bracket");
    return piece(pos + 1, ",:.".includes(ch) ? "punctuation" : null);
}

const CLASSES: Partial<Record<Style, string>> = {
    keyword: "tok-keyword",
    typeName: "tok-type",
    atom: "tok-type",
    className: "tok-const",
    string: "tok-string",
    number: "tok-number",
    comment: "tok-comment",
    operator: "tok-op",
    bracket: "tok-op",
};

const escapeHtml = (text: string): string => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** `code` as HTML, with a span around every coloured piece. */
export function highlight(code: string, words: Words): string {
    const scan = startScan();
    return code
        .split("\n")
        .map((line) => {
            let out = "";
            for (let pos = 0; pos < line.length; ) {
                const { to, style } = nextPiece(line, pos, scan, words);
                const text = escapeHtml(line.slice(pos, to));
                const cls = style && CLASSES[style];
                out += cls ? `<span class="${cls}">${text}</span>` : text;
                pos = to;
            }
            return out;
        })
        .join("\n");
}

// ---- indentation -------------------------------------------------------------------------------------------

/**
 * How many columns the line that starts after `before` is indented, when `after` is what stands on it: one level
 * deeper after `do:` and after a bracket that stays open, back at the block for `end` and `else`, and back at the
 * statement when its last bracket is closed. null inside a string or a multi-line comment, and for no answer.
 */
export function indentation(before: string, after: string, unit: number, words: Words): number | null {
    const scan = startScan();
    const blocks: number[] = [];
    const brackets: { indent: number; line: number }[] = [];
    let statement = 0;
    let lastIndent = 0;
    let lastLine = -1;
    let afterDo = false;
    before.split("\n").forEach((line, n) => {
        if (line.trim() === "") return;
        const continued = scan.comment !== "" || scan.string !== "";
        if (!continued) {
            lastIndent = 0;
            for (const c of /^[ \t]*/.exec(line)?.[0] ?? "") lastIndent += c === "\t" ? 4 - (lastIndent % 4) : 1;
            lastLine = n;
            if (brackets.length === 0) statement = lastIndent;
        }
        let word = "";
        for (let pos = 0; pos < line.length; ) {
            const inString = scan.interp;
            const { to, style } = nextPiece(line, pos, scan, words);
            const text = line.slice(pos, to);
            pos = to;
            if (style === null || style === "comment" || inString) continue;
            afterDo = word === "do" && text === ":";
            word = style === "keyword" ? text : "";
            if (afterDo) blocks.push(statement);
            else if (word === "end" || word === "else") blocks.pop();
            else if (style === "bracket") {
                if ("([{".includes(text)) brackets.push({ indent: lastIndent, line: n });
                else brackets.pop();
            }
        }
    });
    if (scan.comment || scan.string) return null;
    const next = after.trimStart();
    const open = brackets.at(-1);
    if (open) {
        if (/^[)\]}]/.test(next)) return open.indent;
        return open.line === lastLine ? open.indent + unit : lastIndent;
    }
    if (/^(?:end|else)\b/.test(next)) return blocks.at(-1) ?? null;
    return afterDo ? statement + unit : statement;
}
