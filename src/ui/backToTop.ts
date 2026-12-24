/** A button that appears two screens down a long page and leads back to its beginning. */
export function initBackToTop(): void {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "back-to-top";
    button.textContent = "↑";
    button.title = "Back to top";
    button.setAttribute("aria-label", "Back to top");
    button.hidden = true;
    button.addEventListener("click", () => {
        window.scrollTo({ top: 0 });
        document.querySelector<HTMLElement>("main")?.focus({ preventScroll: true });
    });
    document.body.append(button);
    const update = () => {
        button.hidden = window.scrollY < window.innerHeight * 2;
    };
    window.addEventListener("scroll", update, { passive: true });
    update();
}
