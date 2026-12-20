// Types for thanks-render.mjs, which src/thanksPage.ts imports.
export declare const THANKS_PATH: string;
export declare function renderThanks(
    text: string,
    data: { site: { repo: string; branch: string } },
): { introHtml: string; cardsHtml: string; people: number };
