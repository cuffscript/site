import { EditorState } from "@codemirror/state";
import {
    EditorView,
    keymap,
    highlightActiveLine,
    highlightActiveLineGutter,
    drawSelection,
} from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { bracketMatching, indentOnInput } from "@codemirror/language";
import { closeBrackets, closeBracketsKeymap } from "@codemirror/autocomplete";
import { search, searchKeymap, highlightSelectionMatches } from "@codemirror/search";
import type { Extension, Text } from "@codemirror/state";
import { writingHelp } from "../editor/assist";
import { cuffLanguage } from "../editor/language";
import { liveCheck, problemsIn } from "../editor/liveCheck";
import type { Check, FoundProblem } from "../editor/liveCheck";
import { selectableLineNumbers } from "../editor/gutterSelect";
import { cuffSyntaxHighlighting } from "../editor/highlightStyle";
import { cuffEditorTheme } from "../editor/theme";
import type { CuffFile } from "../engine/types";

// Ctrl/Cmd+Enter runs the program (src/ide.ts); CodeMirror's own command for it would add an empty line.
const editingKeymap = defaultKeymap.filter((binding) => binding.key !== "Mod-Enter");

const baseExtensions: Extension[] = [
    selectableLineNumbers,
    highlightActiveLine(),
    highlightActiveLineGutter(),
    drawSelection(),
    history(),
    indentOnInput(),
    bracketMatching(),
    closeBrackets(),
    search(),
    highlightSelectionMatches(),
    cuffLanguage,
    cuffSyntaxHighlighting,
    cuffEditorTheme,
    keymap.of([...closeBracketsKeymap, ...editingKeymap, ...historyKeymap, ...searchKeymap, indentWithTab]),
];

export class EditorManager {
    readonly view: EditorView;
    private docs = new Map<string, EditorState>();
    private activePath = "";
    private onChangeCallback: ((path: string, content: string) => void) | null = null;
    private onProblemsCallback: ((problems: FoundProblem[] | null) => void) | null = null;

    constructor(parent: HTMLElement, private check: Check) {
        this.view = new EditorView({ parent });
    }

    onChange(cb: (path: string, content: string) => void): void {
        this.onChangeCallback = cb;
    }

    /** What is wrong with the open file, each time that changes; null while it has not been checked yet. */
    onProblems(cb: (problems: FoundProblem[] | null) => void): void {
        this.onProblemsCallback = cb;
    }

    /** Selects the part of the open file that a problem is about, and shows it. */
    goTo({ from, to }: FoundProblem): void {
        this.view.dispatch({ selection: { anchor: from, head: to }, scrollIntoView: true });
        this.view.focus();
    }

    private stateFor(path: string, content: string): EditorState {
        return EditorState.create({
            doc: content,
            extensions: [
                ...baseExtensions,
                writingHelp(() => this.otherDocs(path)),
                liveCheck(this.check, (state) => this.onProblemsCallback?.(problemsIn(state))),
                EditorView.updateListener.of((update) => {
                    if (update.docChanged) this.onChangeCallback?.(path, update.state.doc.toString());
                }),
            ],
        });
    }

    /** The text of the project's files other than `path`. */
    private otherDocs(path: string): Text[] {
        return [...this.docs].filter(([name]) => name !== path && name.endsWith(".cuff")).map(([, state]) => state.doc);
    }

    loadProject(files: CuffFile[], activePath: string): void {
        this.docs.clear();
        for (const file of files) {
            this.docs.set(file.path, this.stateFor(file.path, file.content));
        }
        this.activePath = "";
        const target = this.docs.has(activePath) ? activePath : (files[0]?.path ?? "");
        this.switchTo(target);
    }

    switchTo(path: string): void {
        const nextState = this.docs.get(path);
        if (!nextState) return;
        if (this.activePath) this.docs.set(this.activePath, this.view.state);
        this.activePath = path;
        this.view.setState(nextState);
        // What was found when the file was last open stands until the check that opening it starts is done.
        const known = problemsIn(nextState);
        this.onProblemsCallback?.(known.length > 0 ? known : null);
    }

    addFile(path: string, content = ""): void {
        this.docs.set(path, this.stateFor(path, content));
    }

    removeFile(path: string): void {
        this.docs.delete(path);
        // Prevent switchTo() from writing the live view state back under the
        // path we just deleted (it would otherwise resurrect it in `docs`).
        if (this.activePath === path) this.activePath = "";
    }

    hasFile(path: string): boolean {
        return this.docs.has(path);
    }

    listPaths(): string[] {
        return Array.from(this.docs.keys());
    }

    getContent(path: string): string {
        if (path === this.activePath) return this.view.state.doc.toString();
        return this.docs.get(path)?.doc.toString() ?? "";
    }

    snapshotFiles(): CuffFile[] {
        if (this.activePath) this.docs.set(this.activePath, this.view.state);
        return Array.from(this.docs.entries()).map(([path, state]) => ({
            path,
            content: state.doc.toString(),
        }));
    }

    // Replaces the open file's text with `text` as one change that Undo takes back, and keeps the cursor on
    // its line, at the same place relative to the line's indentation (the formatter never moves code to
    // another line). Only the part that differs is replaced. Returns whether anything changed.
    replaceCurrentText(text: string): boolean {
        const state = this.view.state;
        const old = state.doc.toString();
        if (old === text) return false;
        let start = 0;
        const max = Math.min(old.length, text.length);
        while (start < max && old.charCodeAt(start) === text.charCodeAt(start)) start++;
        let endOld = old.length;
        let endNew = text.length;
        while (endOld > start && endNew > start && old.charCodeAt(endOld - 1) === text.charCodeAt(endNew - 1)) {
            endOld--;
            endNew--;
        }

        const head = state.selection.main.head;
        const line = state.doc.lineAt(head);
        const indentOf = (s: string) => s.length - s.trimStart().length;
        const fromIndent = head - line.from - indentOf(line.text);

        const changes = { from: start, to: endOld, insert: text.slice(start, endNew) };
        const doc = state.update({ changes }).state.doc;
        const newLine = doc.line(Math.min(line.number, doc.lines));
        const col = Math.max(0, Math.min(newLine.length, indentOf(newLine.text) + fromIndent));
        this.view.dispatch({ changes, selection: { anchor: newLine.from + col }, scrollIntoView: true, userEvent: "input.format" });
        return true;
    }

    get currentPath(): string {
        return this.activePath;
    }
}
