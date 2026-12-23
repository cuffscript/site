import Lenis from "lenis";
import "lenis/dist/lenis.css";

/**
 * Smooth wheel scrolling. src/site.ts turns it on for every page but the ones it lists.
 * Lenis itself turns smoothing off for people who prefer reduced motion.
 */
export function initSmoothScroll(): void {
    new Lenis({
        autoRaf: true,
        lerp: 0.12,
        anchors: true,
        allowNestedScroll: true,
    });
}
