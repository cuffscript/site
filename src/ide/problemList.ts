import type { FoundProblem } from "../editor/liveCheck";

/** The Problems tab: what the check found in the open file, and how many on the tab itself. */
export class ProblemList {
    private shown = "";

    constructor(
        private container: HTMLElement,
        private count: HTMLElement,
        private goTo: (problem: FoundProblem) => void,
    ) {
        this.show(null);
    }

    /** `null` while the file has not been checked yet. */
    show(problems: FoundProblem[] | null): void {
        // Every edit asks for this; a list that stays the same keeps its scroll position and the keyboard's place.
        const key = JSON.stringify(problems);
        if (key === this.shown) return;
        this.shown = key;
        this.count.textContent = problems?.length ? String(problems.length) : "";
        this.count.hidden = !problems?.length;
        if (!problems?.length) {
            const empty = document.createElement("p");
            empty.className = "problems-empty";
            empty.textContent = problems ? "No mistakes found in the open file." : "Checking the open file…";
            this.container.replaceChildren(empty);
            return;
        }
        const list = document.createElement("ul");
        list.className = "problems-list";
        list.append(...problems.map((p) => this.row(p)));
        this.container.replaceChildren(list);
    }

    private row(problem: FoundProblem): HTMLElement {
        const item = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        button.className = "problem";
        const part = (className: string, text: string) => {
            const span = document.createElement("span");
            span.className = className;
            span.textContent = text;
            button.append(span);
        };
        part("problem-message", problem.message);
        if (problem.hint) part("problem-hint", problem.hint);
        part("problem-place", `Line ${problem.line}, column ${problem.column}`);
        button.addEventListener("click", () => this.goTo(problem));
        const link = document.createElement("a");
        link.className = "problem-code";
        link.href = `/errors/#${problem.code}`;
        link.target = "_blank";
        link.rel = "noreferrer";
        link.title = "What does this error mean?";
        link.textContent = problem.code;
        item.append(button, link);
        return item;
    }
}
