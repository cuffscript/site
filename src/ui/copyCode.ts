// A Copy button on every program and command in a page (not on the text one prints): in the bar of a block that runs, else in its corner.
import { icons } from "./icons";

function copyButton(code: HTMLElement): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    const show = (label: string, icon: string) => {
        button.innerHTML = icon;
        button.setAttribute("aria-label", label);
        button.title = label;
    };
    show("Copy the code", icons.copy);
    let timer = 0;
    button.addEventListener("click", async () => {
        try {
            await navigator.clipboard.writeText((code.textContent ?? "").replace(/\n$/, ""));
            show("Copied", icons.check);
        } catch {
            show("The browser did not allow copying", icons.close);
        }
        window.clearTimeout(timer);
        timer = window.setTimeout(() => show("Copy the code", icons.copy), 1600);
    });
    return button;
}

export function initCopyCode(root: ParentNode = document): void {
    // The clipboard exists on https and localhost only.
    if (!navigator.clipboard) return;
    root.querySelectorAll<HTMLElement>("pre:not(.code-output) > code:not(.language-text)").forEach((code) => {
        const pre = code.parentElement as HTMLElement;
        const button = copyButton(code);
        const bar = pre.parentElement?.querySelector<HTMLElement>(":scope > .runnable-bar");
        if (bar) {
            button.className = "runnable-copy";
            bar.insertBefore(button, bar.querySelector(".runnable-open"));
            return;
        }
        // The block scrolls sideways, so the button sits on a box around it, not inside.
        const box = document.createElement("div");
        box.className = "code-box";
        button.className = "code-copy";
        pre.replaceWith(box);
        box.append(pre, button);
    });
}
