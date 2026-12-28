export class ConsoleView {
    private lineCount = 0;
    private pendingInput: HTMLInputElement | null = null;
    // Lines wait here and reach the page together, once per frame: a program that prints thousands of
    // lines would otherwise make the browser lay the console out (and scroll it) once per line.
    private pending: DocumentFragment | null = null;
    private flushFrame = 0;
    private flushTimer: number | undefined;

    constructor(private container: HTMLElement) {
        this.renderEmpty();
    }

    private renderEmpty(): void {
        this.container.innerHTML = '<div class="console-empty">Output will appear here.</div>';
    }

    clear(): void {
        this.cancelFlush();
        this.pending = null;
        this.lineCount = 0;
        this.pendingInput = null;
        this.renderEmpty();
    }

    // Puts the waiting lines on the page now (and scrolls to them).
    flush(): void {
        this.cancelFlush();
        if (!this.pending) return;
        const lines = this.pending;
        this.pending = null;
        if (this.container.querySelector(":scope > .console-empty")) this.container.innerHTML = "";
        this.container.appendChild(lines);
        this.container.scrollTop = this.container.scrollHeight;
    }

    private scheduleFlush(): void {
        if (this.flushFrame || this.flushTimer !== undefined) return;
        // The next frame, or soon after if the page is in the background and frames are paused.
        this.flushFrame = requestAnimationFrame(() => this.flush());
        this.flushTimer = window.setTimeout(() => this.flush(), 100);
    }

    private cancelFlush(): void {
        if (this.flushFrame) cancelAnimationFrame(this.flushFrame);
        if (this.flushTimer !== undefined) window.clearTimeout(this.flushTimer);
        this.flushFrame = 0;
        this.flushTimer = undefined;
    }

    private appendLine(text: string, className?: string, linkErrorCode = false): void {
        const line = document.createElement("div");
        if (className) line.className = className;
        const tag = linkErrorCode ? /\[E(\d{1,2})-(\d{3})\]/.exec(text) : null;
        if (tag) {
            // "ERROR: [E4-006] Runtime Error ..." -> the code becomes a link to its page in the error reference.
            // The href is rebuilt from the parsed numbers, never from the program's output text,
            // so nothing the running program prints can reach the link target.
            const category = Number(tag[1]);
            const number = Number(tag[2]);
            const code = `E${category}-${String(number).padStart(3, "0")}`;
            const link = document.createElement("a");
            link.className = "console-error-link";
            link.href = `/errors/#${code}`;
            link.target = "_blank";
            link.rel = "noreferrer";
            link.title = "What does this error mean?";
            link.textContent = `[${code}]`;
            line.append(text.slice(0, tag.index), link, text.slice(tag.index + tag[0].length));
        } else {
            line.textContent = text.length > 0 ? text : "\u00A0";
        }
        (this.pending ??= document.createDocumentFragment()).appendChild(line);
        this.lineCount += 1;
        this.scheduleFlush();
    }

    stdout(text: string): void {
        this.appendLine(text);
    }

    stderr(text: string): void {
        this.appendLine(text, "console-line-stderr", true);
    }

    /**
     * The report of a run that failed. When the check before a run finds several mistakes it holds one report for
     * each, and all but the first start with "ERROR: ": each becomes a line of its own, with its own link.
     */
    report(text: string): void {
        text.split(/\n\n(?=ERROR: \[E)/).forEach((one, i) => {
            if (i > 0) this.stderr("");
            this.stderr(one.replace(/^ERROR: /, ""));
        });
    }

    status(text: string): void {
        this.appendLine(text, "console-line-status");
    }

    // Shows a focused inline input line at the bottom of the console; calls
    // onSubmit with whatever was typed once the person presses Enter.
    requestInput(onSubmit: (value: string) => void): void {
        this.flush();
        if (this.lineCount === 0) this.container.innerHTML = "";

        const row = document.createElement("div");
        row.className = "console-input-row";

        const prompt = document.createElement("span");
        prompt.className = "console-input-prompt";
        prompt.textContent = "❯";

        const field = document.createElement("input");
        field.type = "text";
        field.className = "console-input-field";
        field.autocomplete = "off";
        field.spellcheck = false;

        row.appendChild(prompt);
        row.appendChild(field);
        this.container.appendChild(row);
        this.lineCount += 1;
        this.pendingInput = field;
        this.container.scrollTop = this.container.scrollHeight;
        field.focus();

        field.addEventListener("keydown", (event) => {
            if (event.key !== "Enter") return;
            const value = field.value;
            row.remove();
            this.pendingInput = null;
            this.appendLine(value, "console-line-input-echo");
            onSubmit(value);
        });
    }

    // Removes a pending inline input row, e.g. when the run is stopped.
    cancelInput(): void {
        this.pendingInput?.closest(".console-input-row")?.remove();
        this.pendingInput = null;
    }
}
