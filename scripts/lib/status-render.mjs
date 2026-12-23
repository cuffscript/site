// The /status/ page's logic without the network or the DOM: which run of each workflow counts, what it says,
// when to ask GitHub again, and the HTML. src/statusPage.ts fetches and shows it; status.test.mjs tests it.
// Everything from GitHub (workflow names, commit titles, addresses) is untrusted text and is escaped here.

const API = "https://api.github.com";
const MINUTE = 60_000;
const PLENTY = 30; // requests left above which there is no need to save them

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const githubUrl = (url, fallback) => (/^https:\/\/github\.com\/[^\s"'<>]+$/.test(String(url)) ? url : fallback);
const validDate = (s) => (Number.isFinite(Date.parse(s)) ? new Date(s).toISOString() : null);

export const actionsUrl = (repo) => `https://github.com/${repo}/actions`;

/** One request per repository: its newest runs, on its branch when it has one to filter by. */
export function runsUrl({ repo, branch }) {
    return `${API}/repos/${repo}/actions/runs?per_page=100&exclude_pull_requests=true${branch ? `&branch=${encodeURIComponent(branch)}` : ""}`;
}

/**
 * The requests one refresh of a repository makes. A deployment is not a workflow: the host reports it as a
 * check run (named by `deploy`) on the newest commit, which takes a request of its own.
 */
export function requestUrls(config) {
    if (!config.deploy) return [runsUrl(config)];
    return [runsUrl(config), `${API}/repos/${config.repo}/commits/${encodeURIComponent(config.branch)}/check-runs?check_name=${encodeURIComponent(config.deploy)}`];
}

/** Workflows GitHub runs itself name each run after its cause ("Push on main"), so they are named here. */
function workflowName(run) {
    if (run.path === "dynamic/github-code-scanning/codeql") return "CodeQL";
    return run.name || run.path;
}

function stateOf(run) {
    if (run.status !== "completed") return run.status === "in_progress" ? "running" : "queued";
    if (run.conclusion === "success" || run.conclusion === "neutral") return "passed";
    if (run.conclusion === "cancelled" || run.conclusion === "stale") return "cancelled";
    return "failed"; // failure, timed_out, startup_failure, action_required
}

/**
 * The newest run of each workflow, by name. Left out: runs for pull requests, runs that were skipped (they
 * checked nothing, so the one before still stands), Dependabot's own jobs, and the paths in `ignore`.
 */
export function latestChecks(runs, { ignore = [] } = {}) {
    const newest = new Map();
    for (const run of runs) {
        const path = String(run.path ?? "").split("@")[0];
        if (/^pull_request/.test(run.event) || run.conclusion === "skipped") continue;
        if (path.startsWith("dynamic/dependabot/") || ignore.includes(path)) continue;
        const seen = newest.get(run.workflow_id);
        if (!seen || Date.parse(run.created_at) > Date.parse(seen.created_at)) newest.set(run.workflow_id, { ...run, path });
    }
    return [...newest.values()]
        .map((run) => ({
            name: workflowName(run),
            state: stateOf(run),
            url: run.html_url,
            branch: run.head_branch ?? "",
            commit: String(run.head_sha ?? "").slice(0, 7),
            startedAt: validDate(run.run_started_at ?? run.created_at),
            finishedAt: run.status === "completed" ? validDate(run.updated_at) : null,
        }))
        .sort((a, b) => a.name.localeCompare(b.name, "en"));
}

/**
 * The deployment of the newest commit, from its check runs. The host may report only once it is done, so no
 * report yet counts as waiting.
 */
export function deployCheck(checkRuns, { deploy, branch }) {
    const run = checkRuns.reduce((a, b) => (a && Date.parse(a.started_at) >= Date.parse(b.started_at) ? a : b), null);
    if (!run) return { name: deploy, state: "queued", url: "", branch, commit: "", startedAt: null, finishedAt: null, note: "no report for the latest commit yet" };
    return {
        name: deploy,
        state: stateOf(run),
        url: run.html_url,
        branch,
        commit: String(run.head_sha ?? "").slice(0, 7),
        startedAt: validDate(run.started_at),
        finishedAt: run.status === "completed" ? validDate(run.completed_at) : null,
    };
}

export const isActive = (checks) => checks.some((c) => c.state === "running" || c.state === "queued");

/**
 * How long to wait before asking about a repository again: a minute while something runs there, else five.
 * GitHub allows 60 requests an hour without signing in, so when half are gone the rest are spread over the
 * time until the count starts again; with none left, the wait lasts until then. `requests` is what one refresh of
 * every repository takes.
 */
export function nextDelay({ active, remaining, resetAt, now, requests }) {
    const wanted = active ? MINUTE : 5 * MINUTE;
    if (remaining === null || resetAt === null || resetAt <= now || remaining > PLENTY) return wanted;
    const left = resetAt - now;
    if (remaining < requests) return left + 1000;
    return Math.max(wanted, Math.ceil((left * requests) / remaining));
}

export function ago(iso, now) {
    const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
    if (s < 60) return "just now";
    const [n, unit] = s < 3600 ? [s / 60, "minute"] : s < 86400 ? [s / 3600, "hour"] : [s / 86400, "day"];
    const whole = Math.floor(n);
    return `${whole} ${unit}${whole === 1 ? "" : "s"} ago`;
}

const LABELS = { passed: "Passed", failed: "Failed", running: "Running", queued: "Queued", cancelled: "Cancelled" };

/** The line at the top, from every repository: `{ checks, error }`, with `checks` null until it has loaded. */
export function overall(repos) {
    const checks = repos.flatMap((r) => r.checks ?? []);
    const count = (...states) => checks.filter((c) => states.includes(c.state)).length;
    const failed = count("failed");
    const active = count("running", "queued");
    const plural = (n) => `${n} check${n === 1 ? "" : "s"}`;
    if (failed) return { state: "failed", text: `${plural(failed)} failed${active ? `, ${active} running` : ""}` };
    if (repos.some((r) => !r.checks && !r.error)) return { state: "queued", text: "Loading the checks from GitHub…" };
    if (repos.some((r) => !r.checks)) return { state: "cancelled", text: "Some checks could not be loaded" };
    if (active) return { state: "running", text: `${plural(active)} running` };
    if (count("cancelled")) return { state: "cancelled", text: `No check failed, ${count("cancelled")} cancelled` };
    return { state: "passed", text: "All checks passed" };
}

function renderCheck(check, repo, now) {
    const when = check.finishedAt ?? check.startedAt;
    const verb = check.finishedAt ? "" : "started ";
    const time = when ? `${verb}<time datetime="${when}">${ago(when, now)}</time>` : "";
    const ref = [check.branch, check.commit].filter(Boolean).map((t) => `<code>${esc(t)}</code>`).join(" ");
    return (
        `<li class="status-check"><span class="status-pill status-${check.state}">${LABELS[check.state]}</span>` +
        `<a class="status-name" href="${esc(githubUrl(check.url, actionsUrl(repo)))}" target="_blank" rel="noreferrer">${esc(check.name)}</a>` +
        `<span class="status-meta">${ref} ${check.note ? esc(check.note) : time}</span></li>`
    );
}

/** One repository's card. After a failed refresh the last known checks stay, with a note. */
export function renderRepo({ title, repo, checks, error }, now) {
    const link = `<a href="${actionsUrl(repo)}" target="_blank" rel="noreferrer">`;
    let body;
    if (checks?.length) body = `<ul class="status-checks">${checks.map((c) => renderCheck(c, repo, now)).join("")}</ul>`;
    else if (checks) body = `<p class="status-note">No checks have run here yet.</p>`;
    else if (!error) body = `<p class="status-note">Loading…</p>`;
    else body = "";
    const note = error ? `<p class="status-note">${esc(error)} ${link}See the runs on GitHub →</a></p>` : "";
    return `<h2>${esc(title)} ${link}${esc(repo)}</a></h2>${body}${note}`;
}
