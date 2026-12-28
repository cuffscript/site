// Mistakes underlined while you write. The engine's check (cuffCheck, what `cuffc --check` does) looks the open
// file through in a worker and runs nothing; its reports are read by reports.ts.
import { linter, nextDiagnostic, previousDiagnostic, setDiagnostics } from "@codemirror/lint";
import type { Diagnostic } from "@codemirror/lint";
import type { Extension, Text } from "@codemirror/state";
import { ViewPlugin, keymap } from "@codemirror/view";
import type { EditorView, ViewUpdate } from "@codemirror/view";
import { markedPart, readProblems } from "../engine/reports";
import type { Problem } from "../engine/reports";

/** Gives the engine's report on a source: "" when nothing is wrong with it. */
export type Check = (source: string) => Promise<string>;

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

function toDiagnostic(doc: Text, problem: Problem): Diagnostic {
    const line = doc.line(Math.min(Math.max(problem.line, 1), doc.lines));
    const [from, to] = markedPart(line.text, problem.column);
    return {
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

/** Underlines what is wrong with the open file, with the message under the pointer; F8 and Shift+F8 go from one to the next. */
export function liveCheck(check: Check): Extension {
    return [linter(null), checker(check), keymap.of([{ key: "F8", run: nextDiagnostic, shift: previousDiagnostic, preventDefault: true }])];
}
