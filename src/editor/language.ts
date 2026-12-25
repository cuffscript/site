import { StreamLanguage, indentService, indentUnit } from "@codemirror/language";
import type { StringStream } from "@codemirror/language";
import type { Extension } from "@codemirror/state";
import { CUFF_WORDS } from "./keywords";
import { indentation, nextPiece, startScan } from "./tokens";
import type { Scan } from "./tokens";

const language = StreamLanguage.define<Scan>({
    name: "cuffscript",
    startState: startScan,
    token(stream: StringStream, scan: Scan): string | null {
        const { to, style } = nextPiece(stream.string, stream.pos, scan, CUFF_WORDS);
        stream.pos = Math.min(to, stream.string.length);
        return style;
    },
    languageData: {
        commentTokens: { line: "note:" },
        closeBrackets: { brackets: ["(", "[", "{", '"', "'"], stringPrefixes: ["f", "p"] },
        // Typing the last letter of these moves the line to where it belongs.
        indentOnInput: /^\s*(?:end|else|[)\]}])$/,
    },
});

const indent = indentService.of((context, pos) => {
    const line = context.state.doc.lineAt(pos);
    // On a line of spaces only, Enter keeps the indentation that was chosen there.
    if (pos > line.from && line.text.trim() === "") return null;
    return indentation(context.state.doc.sliceString(0, pos), context.textAfterPos(pos), context.unit, CUFF_WORDS);
});

export const cuffLanguage: Extension = [language, indent, indentUnit.of("    ")];
