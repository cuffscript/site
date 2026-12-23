// /status/: the newest CI run of every workflow in CuffScript's repositories (`statusRepos` in
// siteConfig.json), asked of GitHub's API as the page opens and again while it stays open.
// What counts, how often to ask and the HTML are in scripts/lib/status-render.mjs.
import "./styles/base.css";
import { initColorScheme } from "./ui/colorScheme";
import { renderHeader } from "./ui/header";
import { ago, deployCheck, isActive, latestChecks, nextDelay, overall, renderRepo, requestUrls } from "../scripts/lib/status-render.mjs";
import type { StatusRepo, StatusResult } from "../scripts/lib/status-render.mjs";
import siteConfig from "./siteConfig.json";

initColorScheme();
renderHeader();

type Entry = StatusRepo & StatusResult & { card: HTMLElement; dueAt: number };

const summary = document.getElementById("status-summary") as HTMLElement;
const updated = document.getElementById("status-updated") as HTMLElement;
const cards = document.getElementById("status-repos") as HTMLElement;

const entries: Entry[] = (siteConfig.statusRepos as StatusRepo[]).map((repo) => {
    const card = document.createElement("section");
    card.className = "status-card";
    cards.append(card);
    return { ...repo, checks: null, error: null, card, dueAt: 0 };
});

const requestsPerRound = entries.reduce((n, e) => n + requestUrls(e).length, 0);

// GitHub's count of the requests this address may still make, from the last answer.
let remaining: number | null = null;
let resetAt: number | null = null;
let checkedAt: string | null = null;
let busy = false;

function readLimit(res: Response): void {
    const left = res.headers.get("x-ratelimit-remaining");
    const reset = res.headers.get("x-ratelimit-reset");
    if (left === null || reset === null) return;
    const resetMs = Number(reset) * 1000;
    // Answers can arrive out of order: within one hour's count the lowest number is the newest.
    remaining = remaining !== null && resetAt === resetMs ? Math.min(remaining, Number(left)) : Number(left);
    resetAt = resetMs;
}

class LimitReached extends Error {}

async function ask(url: string): Promise<unknown> {
    const res = await fetch(url, { headers: { Accept: "application/vnd.github+json" }, signal: AbortSignal.timeout(20_000) });
    readLimit(res);
    if (res.status === 403 || res.status === 429) throw new LimitReached();
    if (!res.ok) throw new Error(`GitHub returned ${res.status}`);
    return res.json();
}

function listOf(data: unknown, key: string): unknown[] {
    const list = (data as Record<string, unknown> | null)?.[key];
    if (!Array.isArray(list)) throw new Error("unexpected answer");
    return list;
}

async function refresh(entry: Entry): Promise<void> {
    try {
        const [runs, deploys] = await Promise.all(requestUrls(entry).map(ask));
        const checks = latestChecks(listOf(runs, "workflow_runs"), entry);
        if (entry.deploy) checks.push(deployCheck(listOf(deploys, "check_runs"), entry));
        entry.checks = checks;
        entry.error = null;
        checkedAt = new Date().toISOString();
    } catch (err) {
        if (err instanceof LimitReached) entry.error = "GitHub's hourly limit for requests from your network is used up; this page tries again when it ends.";
        else entry.error = entry.checks ? "The last refresh failed, so this may be out of date." : "The checks could not be loaded.";
    }
}

const shown = new Map<HTMLElement, string>();

/** Writes a card only when it changed, and gives the focus back to the link that had it. */
function setHtml(el: HTMLElement, html: string): void {
    if (shown.get(el) === html) return;
    shown.set(el, html);
    const links = () => [...el.querySelectorAll("a")];
    const focused = links().find((a) => a === document.activeElement)?.href;
    el.innerHTML = html;
    if (focused) links().find((a) => a.href === focused)?.focus({ preventScroll: true });
}

function show(): void {
    const now = Date.now();
    for (const entry of entries) setHtml(entry.card, renderRepo(entry, now));
    const { state, text } = overall(entries);
    summary.className = `status-summary status-${state}`;
    if (summary.textContent !== text) summary.textContent = text;
    updated.textContent = checkedAt ? `Last checked ${ago(checkedAt, now)}.` : "";
}

async function tick(): Promise<void> {
    if (busy || document.hidden) return;
    busy = true;
    try {
        const due = entries.filter((e) => e.dueAt <= Date.now());
        await Promise.all(due.map(refresh));
        const now = Date.now();
        for (const entry of due) {
            const active = entry.checks !== null && isActive(entry.checks);
            entry.dueAt = now + nextDelay({ active, remaining, resetAt, now, requests: requestsPerRound });
        }
        show();
    } finally {
        busy = false;
    }
}

show();
void tick();
// A hidden tab asks nothing; coming back to it catches up at once.
setInterval(() => void tick(), 10_000);
document.addEventListener("visibilitychange", () => void tick());
