// Types for changelog-render.mjs, which src/changelogPage.ts imports.
export interface ChangelogData {
    site: { repo: string; branch: string };
    pages: ReadonlyArray<{ slug: string; source: string }>;
    functions: Readonly<Record<string, { page: string; anchor: string | null }>>;
    errorCodes: readonly string[];
    libraries: readonly string[];
}

export interface RenderedChangelog {
    navHtml: string;
    articleHtml: string;
    releases: number;
    latest: string;
}

export declare const CHANGELOG_PATH: string;
export declare function parseChangelog(text: string): {
    intro: string;
    releases: Array<{ version: string; date: string; heading: string; body: string }>;
};
export declare function renderChangelog(text: string, data: ChangelogData): RenderedChangelog;
