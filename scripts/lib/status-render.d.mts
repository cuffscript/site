// Types for status-render.mjs, which src/statusPage.ts imports.
export interface StatusRepo {
    title: string;
    repo: string;
    branch?: string;
    ignore?: string[];
    deploy?: string;
}
export interface StatusCheck {
    name: string;
    state: "passed" | "failed" | "running" | "queued" | "cancelled";
    url: string;
    branch: string;
    commit: string;
    startedAt: string | null;
    finishedAt: string | null;
    note?: string;
}
export interface StatusResult {
    checks: StatusCheck[] | null;
    error: string | null;
}
export declare function actionsUrl(repo: string): string;
export declare function runsUrl(repo: StatusRepo): string;
export declare function requestUrls(repo: StatusRepo): string[];
export declare function deployCheck(checkRuns: unknown[], repo: StatusRepo): StatusCheck;
export declare function latestChecks(runs: unknown[], options?: { ignore?: string[] }): StatusCheck[];
export declare function isActive(checks: StatusCheck[]): boolean;
export declare function nextDelay(o: {
    active: boolean;
    remaining: number | null;
    resetAt: number | null;
    now: number;
    requests: number;
}): number;
export declare function ago(iso: string, now: number): string;
export declare function overall(repos: StatusResult[]): { state: StatusCheck["state"]; text: string };
export declare function renderRepo(repo: StatusRepo & StatusResult, now: number): string;
