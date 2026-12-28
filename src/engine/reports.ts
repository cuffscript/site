// Reading the engine's error reports: the text that cuffRun and cuffCheck give for what is wrong. The format is
// renderErrorWithSnippet() in the engine's common/ErrorFormat.h; scripts/test/reports.test.mjs reads real ones.

export interface Problem {
    code: string;
    message: string;
    /** The engine's suggestion, or "". */
    hint: string;
    /** From 1. */
    line: number;
    /** From 1, in characters (code points), as the engine counts them. */
    column: number;
}

/**
 * The reports in one text, without the "ERROR: " in front. The check before a run reports every mistake it
 * finds, and all but the first start with "ERROR: ".
 */
export function splitReports(text: string): string[] {
    return text.split(/\n\n(?=ERROR: \[E)/).map((one) => one.replace(/^ERROR: /, ""));
}

const HEADLINE = /^\[(E\d+-\d{3})\] [^\n]*? at line (\d+), column (\d+)(?:: ([^\n]*))?/;
const HINT = "\n\n  hint: ";

/** What the reports in `text` say and where. A report without a place in the program is left out. */
export function readProblems(text: string): Problem[] {
    const problems: Problem[] = [];
    for (const report of splitReports(text)) {
        const head = HEADLINE.exec(report);
        if (!head) continue;
        const [, code = "", line, column, inline] = head;
        // Under the headline: "  |", the source line, then the marks with the message beside them. A message of
        // several lines goes on under itself, behind the same bar.
        const rows = report.split("\n").slice(3);
        const message = inline === undefined ? [(rows[0] ?? "").replace(/^\s*\|\s*\^+ ?/, "")] : [inline];
        if (inline === undefined) {
            for (const row of rows.slice(1)) {
                if (!/^\s*\|/.test(row)) break;
                message.push(row.replace(/^\s*\|\s*/, ""));
            }
        }
        const at = report.indexOf(HINT);
        const hint = at === -1 ? "" : (report.slice(at + HINT.length).split("\n\n")[0] ?? "").replace(/\n\s*/g, "\n");
        problems.push({ code, message: message.join("\n"), hint, line: Number(line), column: Number(column) });
    }
    return problems;
}

// What the engine puts its marks under (tokenEnd() in ErrorFormat.h): a string, a number, a word, an operator of
// two characters, or one character.
const TOKEN = /[fp]?"(?:\\.|[^"\\])*"?|[fp]?'(?:\\.|[^'\\])*'?|\d\w*(?:\.\d+)?|\w+|\*\*|[<>!=]=|->|./uy;

/** The part of a source line to mark for a problem at `column`, as positions in the string. */
export function markedPart(line: string, column: number): [number, number] {
    let from = 0;
    for (let i = 1; i < column && from < line.length; i++) from += (line.codePointAt(from) as number) > 0xffff ? 2 : 1;
    if (from >= line.length) {
        // The statement stopped too early: there is nothing at the place itself, so mark what stands before it.
        const end = line.trimEnd().length;
        const last = [...line.slice(0, end)].at(-1);
        return last ? [end - last.length, end] : [0, line.length];
    }
    TOKEN.lastIndex = from;
    return [from, from + (TOKEN.exec(line)?.[0].length ?? 1)];
}
