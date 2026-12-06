// The search of the reference overview. Pure and import-free, so it is tested directly under Node.

export interface SearchItem {
    /** What it is: a page of the reference, a function, an error code. */
    k: "page" | "function" | "error";
    /** Its name: "Pattern syntax", "str_upper", "E4-025". */
    t: string;
    /** The other name it is found by: a function's method name ("upper"), an error's name ("DivisionByZero"). */
    m?: string;
    /** One line about it. */
    s: string;
    /** Where it is. */
    u: string;
}

const norm = (s: string) => s.toLowerCase().replace(/[\s_-]+/g, "");

/**
 * The items that match `query`, best first: the name itself, then names that start with it, then a
 * method or error name, then names that contain it, then the one-line text. Case, spaces, "_" and "-"
 * are ignored, so "strupper", "str upper" and "STR_UPPER" all find str_upper, and "e4025" finds E4-025.
 */
export function searchReference(items: readonly SearchItem[], query: string, limit = 40): SearchItem[] {
    const q = norm(query.trim());
    if (!q) return [];
    const scored: { item: SearchItem; score: number; index: number }[] = [];
    items.forEach((item, index) => {
        const name = norm(item.t);
        const other = item.m ? norm(item.m) : "";
        // A library function without its prefix: "sqrt" for math_sqrt.
        const unprefixed = item.k === "function" && item.t.includes("_") ? norm(item.t.slice(item.t.indexOf("_") + 1)) : "";
        let score: number;
        if (name === q || other === q) score = 0;
        else if (name.startsWith(q)) score = 1;
        else if (other.startsWith(q) || (unprefixed !== "" && unprefixed.startsWith(q))) score = 2;
        else if (name.includes(q) || other.includes(q)) score = 3;
        else if (norm(item.s).includes(q)) score = 4;
        else return;
        scored.push({ item, score, index });
    });
    return scored
        .sort((a, b) => a.score - b.score || a.item.t.length - b.item.t.length || a.index - b.index)
        .slice(0, limit)
        .map((s) => s.item);
}
