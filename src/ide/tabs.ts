import { icons } from "../ui/icons";

export interface TabBarCallbacks {
    onSelect: (path: string) => void;
    onAdd: () => void;
    onClose: (path: string) => void;
    onContextMenu?: (path: string, event: MouseEvent) => void;
}

export class TabBar {
    constructor(
        private container: HTMLElement,
        private callbacks: TabBarCallbacks,
    ) { }

    render(paths: string[], activePath: string): void {
        // The bar is made anew, so a keyboard user's place in it has to be found again.
        const hadFocus = this.container.contains(document.activeElement);
        this.container.innerHTML = "";
        let activeLabel: HTMLElement | null = null;

        for (const path of paths) {
            const tab = document.createElement("div");
            tab.className = "tab" + (path === activePath ? " active" : "");

            // A click on it reaches the tab, as one on the rest of the tab does.
            const label = document.createElement("button");
            label.type = "button";
            label.textContent = path;
            if (path === activePath) {
                label.setAttribute("aria-current", "true");
                activeLabel = label;
            }
            tab.appendChild(label);

            if (paths.length > 1) {
                const close = document.createElement("button");
                close.type = "button";
                close.className = "tab-close";
                close.innerHTML = icons.close;
                close.title = "Delete file";
                close.setAttribute("aria-label", `Delete ${path}`);
                close.addEventListener("click", (event) => {
                    event.stopPropagation();
                    this.callbacks.onClose(path);
                });
                tab.appendChild(close);
            }

            tab.addEventListener("click", () => this.callbacks.onSelect(path));
            tab.addEventListener("contextmenu", (event) => {
                if (event.shiftKey || !this.callbacks.onContextMenu) return;
                event.preventDefault();
                this.callbacks.onContextMenu(path, event);
            });
            this.container.appendChild(tab);
        }

        const addBtn = document.createElement("button");
        addBtn.type = "button";
        addBtn.className = "tab-add";
        addBtn.innerHTML = icons.plus;
        addBtn.title = "Add file";
        addBtn.setAttribute("aria-label", "Add file");
        addBtn.addEventListener("click", () => this.callbacks.onAdd());
        this.container.appendChild(addBtn);
        if (hadFocus) (activeLabel as HTMLElement | null)?.focus();
    }
}
