import { CUFF_WORDS } from "./keywords";
import { highlight } from "./tokens";

export function highlightCuffBlocks(root: ParentNode = document): void {
    root.querySelectorAll<HTMLElement>("code.language-cuff").forEach((block) => {
        const source = block.textContent ?? "";
        block.innerHTML = highlight(source, CUFF_WORDS);
    });
}

// Defers highlighting until the browser is idle (or, lacking that API, until
// right after the current paint) so a page full of code blocks never delays
// first render.
export function scheduleHighlightCuffBlocks(root: ParentNode = document): void {
    const withIdle = window as typeof window & {
        requestIdleCallback?: (callback: () => void) => number;
    };
    if (typeof withIdle.requestIdleCallback === "function") {
        withIdle.requestIdleCallback(() => highlightCuffBlocks(root));
    } else {
        window.setTimeout(() => highlightCuffBlocks(root), 0);
    }
}
