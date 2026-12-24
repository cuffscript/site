// Marks the sidebar link of the part of the page being read, and keeps that link in view when the
// sidebar has its own scrollbar (the changelog lists every release, the reference every library).

import { decodeAddress } from "./decode";

const VISIBLE_BAND = { rootMargin: "-72px 0px -70% 0px", threshold: 0 };

/** Scrolls a sidebar (only the sidebar) so that `link` is inside it. */
export function revealInSidebar(link: HTMLElement): void {
    const nav = link.closest<HTMLElement>("nav");
    if (!nav || nav.scrollHeight <= nav.clientHeight) return;
    const l = link.getBoundingClientRect();
    const n = nav.getBoundingClientRect();
    if (l.top < n.top || l.bottom > n.bottom) nav.scrollTop += l.top - n.top - n.height / 3;
}

/** links: sidebar links whose href is "#id"; targets: the elements with those ids. */
export function initTocSpy(links: HTMLAnchorElement[], targets: HTMLElement[]): void {
    if (links.length === 0 || targets.length === 0) return;
    const linkById = new Map(links.map((link) => [decodeAddress(link.getAttribute("href")?.slice(1) ?? ""), link]));

    let current: HTMLAnchorElement | undefined;
    links.forEach((link) => link.classList.remove("active"));
    const setActive = (id: string | null) => {
        const link = id ? linkById.get(id) : undefined;
        if (link === current) return;
        current?.classList.remove("active");
        current = link;
        if (!link) return;
        link.classList.add("active");
        revealInSidebar(link);
    };

    const observer = new IntersectionObserver((entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
    }, VISIBLE_BAND);
    targets.forEach((t) => observer.observe(t));
    setActive(targets[0]?.id ?? null);
}
