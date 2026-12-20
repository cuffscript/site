// A right-click menu of the page's own: shown at the pointer, kept inside the window, worked with the mouse or
// the keyboard (arrows, Home, End, Enter, Escape), and gone on a click elsewhere, a scroll, a resize or a lost
// focus. Shift + right-click is left to the browser, so its own menu is always one key away.

export type MenuItem =
    | { label: string; shortcut?: string; disabled?: boolean; action: () => void }
    | "separator";

let open: { menu: HTMLElement; restoreFocus: HTMLElement | null; cleanup: () => void } | null = null;

export function closeContextMenu(): void {
    if (!open) return;
    const { menu, restoreFocus, cleanup } = open;
    open = null;
    cleanup();
    menu.remove();
    restoreFocus?.focus({ preventScroll: true });
}

/** Opens a menu at (x, y), in the coordinates of the window. Items that are all disabled still show. */
export function showContextMenu(x: number, y: number, items: MenuItem[]): void {
    closeContextMenu();
    const menu = document.createElement("div");
    menu.className = "context-menu";
    menu.setAttribute("role", "menu");
    menu.tabIndex = -1;

    const buttons: HTMLButtonElement[] = [];
    for (const item of items) {
        if (item === "separator") {
            const sep = document.createElement("div");
            sep.className = "context-menu-separator";
            sep.setAttribute("role", "separator");
            menu.append(sep);
            continue;
        }
        const button = document.createElement("button");
        button.type = "button";
        button.className = "context-menu-item";
        button.setAttribute("role", "menuitem");
        button.disabled = Boolean(item.disabled);
        const label = document.createElement("span");
        label.textContent = item.label;
        button.append(label);
        if (item.shortcut) {
            const key = document.createElement("kbd");
            key.textContent = item.shortcut;
            button.append(key);
        }
        button.addEventListener("click", () => {
            closeContextMenu();
            item.action();
        });
        button.addEventListener("pointerenter", () => {
            if (!button.disabled) button.focus({ preventScroll: true });
        });
        menu.append(button);
        if (!button.disabled) buttons.push(button);
    }

    document.body.append(menu);
    // Inside the window: open to the left or upwards when there is no room to the right or below.
    const rect = menu.getBoundingClientRect();
    const left = x + rect.width > window.innerWidth - 4 ? Math.max(4, x - rect.width) : x;
    const top = y + rect.height > window.innerHeight - 4 ? Math.max(4, y - rect.height) : y;
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;

    const move = (step: number) => {
        if (buttons.length === 0) return;
        const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const next = at === -1 ? (step > 0 ? 0 : buttons.length - 1) : (at + step + buttons.length) % buttons.length;
        buttons[next]?.focus();
    };
    const onKey = (event: KeyboardEvent) => {
        if (event.key === "Escape" || event.key === "Tab") {
            event.preventDefault();
            closeContextMenu();
        } else if (event.key === "ArrowDown") {
            event.preventDefault();
            move(1);
        } else if (event.key === "ArrowUp") {
            event.preventDefault();
            move(-1);
        } else if (event.key === "Home") {
            event.preventDefault();
            buttons[0]?.focus();
        } else if (event.key === "End") {
            event.preventDefault();
            buttons[buttons.length - 1]?.focus();
        }
    };
    const onPointerDown = (event: PointerEvent) => {
        if (!menu.contains(event.target as Node)) closeContextMenu();
    };
    const onAway = () => closeContextMenu();
    menu.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("resize", onAway);
    window.addEventListener("blur", onAway);
    document.addEventListener("scroll", onAway, true);

    open = {
        menu,
        restoreFocus: document.activeElement instanceof HTMLElement ? document.activeElement : null,
        cleanup: () => {
            document.removeEventListener("pointerdown", onPointerDown, true);
            window.removeEventListener("resize", onAway);
            window.removeEventListener("blur", onAway);
            document.removeEventListener("scroll", onAway, true);
        },
    };
    (buttons[0] ?? menu).focus({ preventScroll: true });
}

/** Calls build(event) on a right-click inside `target` and shows what it returns; Shift keeps the browser's menu. */
export function attachContextMenu(target: HTMLElement, build: (event: MouseEvent) => MenuItem[] | null): void {
    target.addEventListener("contextmenu", (event) => {
        if (event.shiftKey) return;
        const items = build(event);
        if (!items || items.length === 0) return;
        event.preventDefault();
        // A menu opened with the keyboard (the Menu key, Shift+F10) has no pointer: open it at the focus.
        let { clientX: x, clientY: y } = event;
        if (x === 0 && y === 0 && document.activeElement instanceof HTMLElement) {
            const r = document.activeElement.getBoundingClientRect();
            x = r.left + 8;
            y = r.top + 8;
        }
        showContextMenu(x, y, items);
    });
}
