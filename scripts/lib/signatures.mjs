// How each function is called and what it does, for the IDE's parameter hints and its list of functions
// (`virtual:signatures`, imported by src/ide.ts). Everything is read from the engine's reference in
// src/generated/reference/: the tables of builtins.md and dlc/*.md write a function as
// `math_clamp(value, low, high)`, and functions.md says which library it needs and its name as a method.
import { plainText } from "./markdown.mjs";

const cells = (row) => row.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => c.trim());

/** The first sentence of a description, as plain text. "0.5" and "e.g. x" do not end a sentence. */
export function firstSentence(markdown) {
    const text = plainText(markdown);
    const end = /(?<!\be\.g|\bi\.e)[.;:](?= [A-Z]|$)/.exec(text);
    return end ? `${text.slice(0, end.index)}.` : text;
}

/** [{ name, signatures, doc, library, method }] in the order of the reference's function index. */
export function buildSignatures(reference) {
    if (!reference) return [];
    const written = new Map();
    for (const [file, text] of Object.entries(reference.files)) {
        if (file !== "builtins.md" && !file.startsWith("dlc/")) continue;
        for (const line of text.split("\n")) {
            if (!line.startsWith("|")) continue;
            const [call, result = ""] = cells(line);
            for (const [signature, name] of call.matchAll(/(?<=`)([a-z_][a-z0-9_]*)\([^`]*\)(?=`)/g)) {
                const entry = written.get(name) ?? { signatures: [], doc: firstSentence(result) };
                if (!entry.signatures.includes(signature)) entry.signatures.push(signature);
                written.set(name, entry);
            }
        }
    }
    const listed = new Map();
    for (const line of (reference.files["functions.md"] ?? "").split("\n")) {
        const m = /^\| \[`([a-z_][a-z0-9_]*)`\]/.exec(line);
        const entry = m && written.get(m[1]);
        if (!entry) continue;
        const [, library, method] = cells(line);
        // `to_str` is listed twice, as always available and as part of DLC:convert: the first is what matters.
        if (listed.has(m[1]) && library !== "always available") continue;
        listed.set(m[1], {
            name: m[1],
            ...entry,
            library: /`DLC:(\w+)`/.exec(library ?? "")?.[1] ?? null,
            method: /`(\w+)`/.exec(method ?? "")?.[1] ?? null,
        });
    }
    // One the index does not list (`pattern`) is always available.
    for (const [name, entry] of written) if (!listed.has(name)) listed.set(name, { name, ...entry, library: null, method: null });
    return [...listed.values()];
}
