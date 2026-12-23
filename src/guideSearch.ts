// The guide's search. Pure and import-free, so it is tested directly under Node.

export interface GuideSearchItem {
    /** The heading. */
    t: string;
    /** The chapter it is in. */
    c: string;
    /** Where it is. */
    u: string;
    /** The text under it. */
    x: string;
}

export interface GuideHit {
    item: GuideSearchItem;
    /** A piece of the text around the first match, cut into [text, matches?] parts. */
    snippet: [string, boolean][];
}

const SNIPPET_BEFORE = 40;
const SNIPPET_LENGTH = 150;

function countOf(text: string, term: string): number {
    let n = 0;
    for (let i = text.indexOf(term); i !== -1 && n < 5; i = text.indexOf(term, i + term.length)) n++;
    return n;
}

const startsWord = (text: string, term: string) => ` ${text}`.replace(/[^\p{L}\p{N}_]+/gu, " ").includes(` ${term}`);

function snippetOf(text: string, terms: string[]): [string, boolean][] {
    const lower = text.toLowerCase();
    const found = terms.map((t) => lower.indexOf(t)).filter((i) => i !== -1);
    let start = Math.max(0, (found.length ? Math.min(...found) : 0) - SNIPPET_BEFORE);
    // Begin at a word.
    if (start > 0) start = text.indexOf(" ", start) + 1 || start;
    const end = Math.min(text.length, start + SNIPPET_LENGTH);
    const parts: [string, boolean][] = start > 0 ? [["…", false]] : [];
    let at = start;
    while (at < end) {
        let next = end;
        let length = 0;
        for (const term of terms) {
            const i = lower.indexOf(term, at);
            if (i !== -1 && i + term.length <= end && (i < next || (i === next && term.length > length))) {
                next = i;
                length = term.length;
            }
        }
        if (next > at) parts.push([text.slice(at, next), false]);
        if (length === 0) break;
        parts.push([text.slice(next, next + length), true]);
        at = next + length;
    }
    if (end < text.length) parts.push(["…", false]);
    return parts;
}

/**
 * The parts of the guide that hold every word of `query`, best first: words in the heading count most (the
 * whole query, then the start of a word, then anywhere), then the chapter's name, then the text.
 */
export function searchGuide(items: readonly GuideSearchItem[], query: string, limit = 12): GuideHit[] {
    const whole = query.trim().toLowerCase().replace(/\s+/g, " ");
    if (!whole) return [];
    const terms = [...new Set(whole.split(" "))];
    const scored: { item: GuideSearchItem; score: number; index: number }[] = [];
    items.forEach((item, index) => {
        const title = item.t.toLowerCase();
        const chapter = item.c.toLowerCase();
        const text = item.x.toLowerCase();
        let score = title === whole ? 100 : title.includes(whole) ? 40 : 0;
        for (const term of terms) {
            const inText = countOf(text, term);
            const inTitle = startsWord(title, term) ? 20 : title.includes(term) ? 10 : 0;
            const inChapter = startsWord(chapter, term) ? 4 : 0;
            if (inText + inTitle + inChapter === 0) return;
            score += inText + inTitle + inChapter;
        }
        if (terms.length > 1 && text.includes(whole)) score += 8;
        scored.push({ item, score, index });
    });
    return scored
        .sort((a, b) => b.score - a.score || a.index - b.index)
        .slice(0, limit)
        .map(({ item }) => ({ item, snippet: snippetOf(item.x, terms) }));
}
