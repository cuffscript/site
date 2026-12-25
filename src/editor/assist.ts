// Help while writing, for the IDE's editor: how the function whose parentheses the cursor is in is called (as
// "(" is typed, or with Ctrl+Shift+Space), and a list of everything that can be written there (Ctrl+Space, or
// the right-click menu). What they say is worked out in signatures.ts.
import { autocompletion, pickedCompletion, startCompletion } from "@codemirror/autocomplete";
import type { Completion, CompletionContext, CompletionResult } from "@codemirror/autocomplete";
import { EditorSelection, Prec, StateEffect, StateField } from "@codemirror/state";
import type { EditorState, Extension, Text, Transaction } from "@codemirror/state";
import { keymap, showTooltip } from "@codemirror/view";
import type { EditorView, Tooltip } from "@codemirror/view";
import { CUFF_KEYWORDS, CUFF_LITERALS, CUFF_TYPES } from "./keywords";
import { callAt, hintFor, parameterSpans, readDefinitions, suggestionsAt } from "./signatures";
import type { Definitions, Hint, Language, LibraryFunction, Project, Suggestion } from "./signatures";

const language: Language = { keywords: CUFF_KEYWORDS, types: CUFF_TYPES, literals: CUFF_LITERALS, functions: [] };

/** Gives the editor the engine's functions, which the IDE loads after the page. */
export function setLibraryFunctions(functions: LibraryFunction[]): void {
    language.functions = functions;
}

// A document never changes (an edit makes another), so each is read once.
const definitions = new WeakMap<Text, Definitions>();
function read(doc: Text): Definitions {
    let found = definitions.get(doc);
    if (!found) definitions.set(doc, (found = readDefinitions(doc.toString())));
    return found;
}

// ---- parameter hints ---------------------------------------------------------------------------------------

const setHint = StateEffect.define<boolean>();

function hintElement(hint: Hint): HTMLElement {
    const dom = document.createElement("div");
    dom.className = "cm-signature";
    for (const { text, active } of hint.lines) {
        const line = document.createElement("div");
        line.className = "cm-signature-call";
        if (active) {
            const current = document.createElement("strong");
            current.textContent = text.slice(...active);
            line.append(text.slice(0, active[0]), current, text.slice(active[1]));
        } else line.textContent = text;
        dom.append(line);
    }
    appendNotes(dom, hint.doc, hint.missingLibrary);
    return dom;
}

function appendNotes(dom: HTMLElement, doc: string, missingLibrary: string | null): void {
    if (doc) {
        const text = document.createElement("div");
        text.className = "cm-signature-doc";
        text.textContent = doc;
        dom.append(text);
    }
    if (missingLibrary) {
        const needs = document.createElement("div");
        needs.className = "cm-signature-doc";
        const code = document.createElement("code");
        code.textContent = `use DLC:${missingLibrary}`;
        needs.append("Needs ", code);
        dom.append(needs);
    }
}

type OtherFiles = () => Text[];
const projectOf = (state: EditorState, others: OtherFiles): Project => [read(state.doc), ...others().map(read)];

function hintTooltip(state: EditorState, others: OtherFiles): Tooltip | null {
    const { main } = state.selection;
    if (!main.empty) return null;
    const call = callAt(read(state.doc).tokens, main.head, language.keywords);
    const hint = call && hintFor(call, projectOf(state, others), language);
    return hint ? { pos: call.from, above: true, create: () => ({ dom: hintElement(hint) }) } : null;
}

/** Whether this change typed a "(" or a "," or picked something from the list that has one. */
function typedCall(tr: Transaction): boolean {
    if (!tr.docChanged || !(tr.isUserEvent("input.type") || tr.isUserEvent("input.complete"))) return false;
    let typed = false;
    tr.changes.iterChanges((_fromA, _toA, _fromB, _toB, inserted) => {
        if (/[(,]/.test(inserted.toString())) typed = true;
    });
    return typed;
}

const signatureHint = (others: OtherFiles): Extension => {
    // Once open it follows the cursor, and closes when the cursor leaves every call it knows.
    const field = StateField.define<Tooltip | null>({
        create: () => null,
        update(value, tr) {
            let open = value !== null || typedCall(tr);
            let asked = false;
            for (const effect of tr.effects) {
                if (!effect.is(setHint)) continue;
                open = effect.value;
                asked = true;
            }
            if (!open) return null;
            return tr.docChanged || tr.selection || asked ? hintTooltip(tr.state, others) : value;
        },
        provide: (f) => showTooltip.from(f),
    });
    return [
        field,
        Prec.high(
            keymap.of([
                {
                    key: "Escape",
                    run: (view) => {
                        if (!view.state.field(field)) return false;
                        view.dispatch({ effects: setHint.of(false) });
                        return true;
                    },
                },
                {
                    key: "Ctrl-Shift-Space",
                    run: (view) => {
                        view.dispatch({ effects: setHint.of(true) });
                        return true;
                    },
                },
            ]),
        ),
    ];
};

// ---- the list ----------------------------------------------------------------------------------------------

const TYPE = { function: "function", method: "method", class: "class", keyword: "keyword", type: "type", constant: "constant", library: "namespace" };
const GROUPS = ["This project", "Keywords", "Types and values", "Built-in"];

function completion(s: Suggestion, typed: boolean): Completion {
    const [signature] = s.signatures;
    const rank = GROUPS.indexOf(s.group);
    const option: Completion = {
        label: s.name,
        type: TYPE[s.kind],
        // Once letters are typed, the group with the best match comes first.
        section: { name: s.group, rank: typed ? "dynamic" : rank === -1 ? GROUPS.length : rank },
    };
    if (signature === undefined) return option;
    option.detail = signature.slice(signature.indexOf("("));
    if (s.doc || s.missingLibrary) {
        option.info = () => {
            const dom = document.createElement("div");
            appendNotes(dom, s.doc, s.missingLibrary);
            return dom;
        };
    }
    const takesArguments = s.signatures.some((text) => parameterSpans(text, "reference").length > 0);
    option.apply = (view, picked, from, to) => {
        // The parentheses come along, unless they are there already.
        const call = view.state.sliceDoc(to, to + 1) === "(" ? "" : "()";
        const cursor = from + s.name.length + (call && !takesArguments ? 2 : 1);
        view.dispatch({
            changes: { from, to, insert: s.name + call },
            selection: EditorSelection.cursor(cursor),
            annotations: pickedCompletion.of(picked),
            userEvent: "input.complete",
            scrollIntoView: true,
        });
    };
    return option;
}

const suggest = (others: OtherFiles) => (context: CompletionContext): CompletionResult | null => {
    const word = context.matchBefore(/[A-Za-z_]\w*/);
    const from = word?.from ?? context.pos;
    const options = suggestionsAt(projectOf(context.state, others), language, from, context.pos).map((s) => completion(s, word !== null));
    return options.length ? { from, options, validFor: word ? /^\w+$/ : /^$/ } : null;
};

/** Opens the list at the cursor. A cursor in a word goes to its end first, so the whole word is completed. */
export function openSuggestions(view: EditorView): void {
    const { main } = view.state.selection;
    const word = view.state.wordAt(main.head);
    view.focus();
    if (word && word.from < main.head && main.head < word.to) view.dispatch({ selection: { anchor: word.to } });
    startCompletion(view);
}

/** `others` gives the project's other files, whose functions and classes a program can use too. */
export function writingHelp(others: OtherFiles): Extension {
    return [
        signatureHint(others),
        autocompletion({
            // Only when asked for: a list that opens at every letter gets in the way of a beginner's typing.
            activateOnTyping: false,
            override: [suggest(others)],
            maxRenderedOptions: 400,
            icons: false,
        }),
    ];
}
