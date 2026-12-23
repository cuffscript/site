import Lenis from "lenis";
import "lenis/dist/lenis.css";

/**
 * Smooth wheel scrolling. src/site.ts turns it on for every page but the ones it lists.
 * Lenis itself turns smoothing off for people who prefer reduced motion.
 */
export function initSmoothScroll(): void {
    new Lenis({
        autoRaf: true,
        // Higher is closer to the browser's own scrolling (1 = no smoothing).
        lerp: 0.18,
        anchors: true,
        allowNestedScroll: true,
    });
}
