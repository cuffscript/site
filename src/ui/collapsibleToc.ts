// On a narrow screen the sidebar sits above the page, and a long one (every reference page, every release)
// would push the page itself out of sight. There it folds into one button that names where you are and
// opens the list. Without JavaScript the whole list simply stays open.

const NARROW = "(max-width: 860px)";

export function initCollapsibleToc(nav: HTMLElement | null, fallbackLabel: string): void {
    if (!nav) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "toc-toggle";
    button.setAttribute("aria-expanded", "false");
    const label = document.createElement("span");
    const current = nav.querySelector<HTMLElement>("a[aria-current='page']");
    label.textContent = current?.textContent?.trim() || fallbackLabel;
    const chevron = document.createElement("span");
    chevron.className = "toc-toggle-chevron";
    chevron.setAttribute("aria-hidden", "true");
    button.append(label, chevron);
    nav.prepend(button);
    nav.classList.add("toc-collapsible");

    const setOpen = (open: boolean) => {
        nav.classList.toggle("toc-open", open);
        button.setAttribute("aria-expanded", String(open));
    };
    button.addEventListener("click", () => setOpen(!nav.classList.contains("toc-open")));
    // Following a link closes the list again, so the page it leads to is in view.
    nav.addEventListener("click", (event) => {
        if (event.target instanceof Element && event.target.closest("a") && window.matchMedia(NARROW).matches) setOpen(false);
    });
}
