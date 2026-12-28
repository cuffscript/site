// Mistakes underlined while you write. The engine's check (cuffCheck, what `cuffc --check` does) looks the open
// file through in a worker and runs nothing; its reports are read by reports.ts.
import { forEachDiagnostic, linter, nextDiagnostic, previousDiagnostic, setDiagnostics, setDiagnosticsEffect } from "@codemirror/lint";
import type { Diagnostic } from "@codemirror/lint";
import type { EditorState, Extension, Text } from "@codemirror/state";
import { EditorView, ViewPlugin, keymap } from "@codemirror/view";
import type { ViewUpdate } from "@codemirror/view";
import { markedPart, readProblems } from "../engine/reports";
import type { Problem } from "../engine/reports";

/** Gives the engine's report on a source: "" when nothing is wrong with it. */
export type Check = (source: string) => Promise<string>;

/** A problem where it stands in the text now, after the edits made since the check. */
export interface FoundProblem extends Problem {
    from: number;
    to: number;
}

interface ProblemDiagnostic extends Diagnostic {
    problem: Problem;
}

/** How long after the last change the file is checked. */
const CHECK_DELAY = 300;
/** How long after it a problem on the line being written is shown: a line is wrong until it is finished. */
const CURRENT_LINE_DELAY = 1200;

function messageElement(problem: Problem): HTMLElement {
    const dom = document.createElement("div");
    dom.className = "cm-problem";
    const message = document.createElement("div");
    message.className = "cm-problem-message";
    message.textContent = problem.message;
    dom.append(message);
    if (problem.hint) {
        const hint = document.createElement("div");
        hint.className = "cm-problem-hint";
        hint.textContent = problem.hint;
        dom.append(hint);
    }
    const link = document.createElement("a");
    link.href = `/errors/#${problem.code}`;
    link.target = "_blank";
    link.rel = "noreferrer";
    link.title = "What does this error mean?";
    link.textContent = problem.code;
    dom.append(link);
    return dom;
}

function toDiagnostic(doc: Text, problem: Problem): ProblemDiagnostic {
    const line = doc.line(Math.min(Math.max(problem.line, 1), doc.lines));
    const [from, to] = markedPart(line.text, problem.column);
    return {
        problem,
        from: line.from + from,
        to: line.from + to,
        severity: "error",
        message: problem.hint ? `${problem.message}\n${problem.hint}` : problem.message,
        renderMessage: () => messageElement(problem),
    };
}

const checker = (check: Check) =>
    ViewPlugin.fromClass(
        class {
            private timer: number | undefined;
            private changedAt = 0;
            private destroyed = false;

            constructor(private view: EditorView) {
                this.schedule(CHECK_DELAY, () => void this.run());
            }

            update(update: ViewUpdate): void {
                if (!update.docChanged) return;
                this.changedAt = performance.now();
                this.schedule(CHECK_DELAY, () => void this.run());
            }

            destroy(): void {
                this.destroyed = true;
                window.clearTimeout(this.timer);
            }

            private schedule(delay: number, action: () => void): void {
                window.clearTimeout(this.timer);
                this.timer = window.setTimeout(action, delay);
            }

            private async run(): Promise<void> {
                const { doc } = this.view.state;
                let report: string;
                try {
                    report = await check(doc.toString());
                } catch {
                    return; // The engine cannot be reached; Run says so when it is pressed.
                }
                // An edit made in the meantime has asked for a check of its own.
                if (this.destroyed || this.view.state.doc !== doc) return;
                const diagnostics = readProblems(report).map((p) => toDiagnostic(doc, p));
                const show = () => this.view.dispatch(setDiagnostics(this.view.state, diagnostics));
                const current = doc.lineAt(this.view.state.selection.main.head);
                const writing = this.changedAt > 0 && diagnostics.some((d) => d.to >= current.from && d.from <= current.to);
                const wait = this.changedAt + CURRENT_LINE_DELAY - performance.now();
                if (writing && wait > 0) this.schedule(wait, show);
                else show();
            }
        },
    );

/** Everything underlined in `state`, from the top. */
export function problemsIn(state: EditorState): FoundProblem[] {
    const found: FoundProblem[] = [];
    forEachDiagnostic(state, (d, from, to) => {
        const line = state.doc.lineAt(from);
        const column = [...line.text.slice(0, from - line.from)].length + 1;
        found.push({ ...(d as ProblemDiagnostic).problem, from, to, line: line.number, column });
    });
    return found;
}

/**
 * Underlines what is wrong with the open file, with the message under the pointer; F8 and Shift+F8 go from one to
 * the next. `changed` is called after each check, and after an edit, which can move the problems.
 */
export function liveCheck(check: Check, changed: (state: EditorState) => void): Extension {
    const report = EditorView.updateListener.of((update) => {
        const checked = update.transactions.some((tr) => tr.effects.some((e) => e.is(setDiagnosticsEffect)));
        if (checked || (update.docChanged && problemsIn(update.startState).length > 0)) changed(update.state);
    });
    return [linter(null), checker(check), report, keymap.of([{ key: "F8", run: nextDiagnostic, shift: previousDiagnostic, preventDefault: true }])];
}
