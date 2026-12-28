import type { CheckRequest, CuffFile, FormatRequest, RunMode, RunRequest, WorkerEvent } from "./types";
import {
    createStdinBuffer,
    interactiveStdinSupported,
    openStdinChannel,
    provideLine,
    type StdinChannel,
} from "./stdinChannel";

export interface RunOptions {
    entryPath: string;
    files: CuffFile[];
    stdin?: string;
    mode?: RunMode;
    timeoutMs?: number;
    // false: input() reads the end of input instead of asking the person (for programs run in a page,
    // where there is no console to type into). Default: ask, when the page allows it.
    interactive?: boolean;
}

export interface RunCallbacks {
    onStdout?: (text: string) => void;
    onStderr?: (text: string) => void;
    // Fired when the running program calls input() and is now blocked
    // waiting for a line — only ever fires when isInteractive is true.
    onStdinRequest?: () => void;
    // Fired once if the interactive channel turned out not to actually work
    // in the worker (see stdinChannel.ts) — the run continues, with this and
    // any further input() in it treated as end-of-input.
    onStdinUnavailable?: () => void;
    onDone?: (result: { success: boolean; error: string; exitStatus: number | null; elapsedMs: number }) => void;
    onFatal?: (message: string) => void;
}

const DEFAULT_TIMEOUT_MS = 8000;
const TOOL_TIMEOUT_MS = 10000;

export interface FormatResult {
    success: boolean;
    // The formatted source; empty when success is false.
    text: string;
    // Why the source was not formatted (a syntax error with its source line, or a failed check).
    error: string;
}

// Every run gets a fresh worker (a fresh engine), so nothing one program did can leak into the next. Making
// one means fetching and compiling the engine, so one is kept ready ahead of time: the page asks for it
// with prewarm(), and a new one is made, when the page is idle, after each run that used the last.
let spareWorker: Worker | null = null;
let refillScheduled = false;

function createWorker(): Worker {
    return new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
}

function takeWorker(): Worker {
    const worker = spareWorker ?? createWorker();
    spareWorker = null;
    worker.onerror = null;
    return worker;
}

function makeSpare(): void {
    if (spareWorker) return;
    const worker = createWorker();
    // A spare that fails to start is dropped; the next run makes its own worker and reports the error.
    worker.onerror = () => {
        worker.terminate();
        if (spareWorker === worker) spareWorker = null;
    };
    spareWorker = worker;
}

function whenIdle(fn: () => void): void {
    // Safari has no requestIdleCallback.
    if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(fn, { timeout: 2000 });
    else setTimeout(fn, 200);
}

function scheduleSpare(): void {
    if (spareWorker || refillScheduled) return;
    refillScheduled = true;
    whenIdle(() => {
        refillScheduled = false;
        makeSpare();
    });
}

// Formatting and checking run nothing, so unlike a run they need no fresh engine: one worker serves every request.
type ToolRequest = FormatRequest | CheckRequest;
type ToolAnswer = Extract<WorkerEvent, { type: "formatted" | "checked" }>;
let toolWorker: Worker | null = null;
let nextToolId = 1;
const pendingTools = new Map<number, { resolve: (answer: ToolAnswer) => void; reject: (e: Error) => void; timer: number }>();

function dropToolWorker(reason: string): void {
    toolWorker?.terminate();
    toolWorker = null;
    for (const [id, p] of pendingTools) {
        window.clearTimeout(p.timer);
        p.reject(new Error(reason));
        pendingTools.delete(id);
    }
}

function askTool(kind: ToolRequest["kind"], source: string, tooSlow: string): Promise<ToolAnswer> {
    return new Promise((resolve, reject) => {
        const id = nextToolId++;
        const timer = window.setTimeout(() => dropToolWorker(tooSlow), TOOL_TIMEOUT_MS);
        pendingTools.set(id, { resolve, reject, timer });
        const request: ToolRequest = { id, kind, source };
        getToolWorker().postMessage(request);
    });
}

function getToolWorker(): Worker {
    if (toolWorker) return toolWorker;
    const worker = createWorker();
    worker.onmessage = (event: MessageEvent<WorkerEvent>) => {
        const e = event.data;
        const p = pendingTools.get(e.id);
        if (!p) return;
        if (e.type === "formatted" || e.type === "checked") {
            window.clearTimeout(p.timer);
            pendingTools.delete(e.id);
            p.resolve(e);
        } else if (e.type === "fatal") {
            dropToolWorker(e.message);
        }
    };
    worker.onerror = (event: ErrorEvent) => dropToolWorker(event.message || "The engine could not be started.");
    toolWorker = worker;
    return worker;
}

export class CuffEngine {
    private worker: Worker | null = null;
    private nextId = 1;
    private activeId: number | null = null;
    private callbacks: RunCallbacks | null = null;
    private timeoutHandle: number | undefined;
    private timeoutMs = DEFAULT_TIMEOUT_MS;
    private stdinChannel: StdinChannel | null = null;

    // True when the page is cross-origin isolated and can use
    // SharedArrayBuffer + Atomics — see public/_headers and vite.config.ts.
    get isInteractive(): boolean {
        return interactiveStdinSupported();
    }

    get isRunning(): boolean {
        return this.activeId !== null;
    }

    // Lays a source out in the house style, as the cufffmt formatter does. Rejects only when the
    // formatter cannot be reached; a source it refuses comes back with success false and the reason.
    async format(source: string): Promise<FormatResult> {
        const answer = await askTool("format", source, "Formatting took too long and was stopped.");
        if (answer.type !== "formatted") throw new Error("The formatter gave no answer.");
        return { success: answer.success, text: answer.text, error: answer.error };
    }

    // Looks a source through for mistakes without running it, as a run does before it starts, and gives the
    // engine's report on all of them ("" when there is none). Rejects only when the engine cannot be reached.
    async check(source: string): Promise<string> {
        const answer = await askTool("check", source, "Checking took too long and was stopped.");
        if (answer.type !== "checked") throw new Error("The check gave no answer.");
        return answer.report;
    }

    // Gets a worker with the engine loaded ready for the next run, when the page is idle.
    static prewarm(): void {
        scheduleSpare();
    }

    run(options: RunOptions, callbacks: RunCallbacks): void {
        this.halt();

        this.worker = takeWorker();
        this.worker.onmessage = (event: MessageEvent<WorkerEvent>) => this.handleMessage(event.data);
        this.worker.onerror = (event: ErrorEvent) => {
            callbacks.onFatal?.(event.message || "An unknown error occurred in the worker.");
            this.stop();
        };

        this.callbacks = callbacks;
        const id = this.nextId++;
        this.activeId = id;
        this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

        let stdinBuffer: SharedArrayBuffer | undefined;
        if (this.isInteractive && options.interactive !== false) {
            stdinBuffer = createStdinBuffer();
            this.stdinChannel = openStdinChannel(stdinBuffer);
        } else {
            this.stdinChannel = null;
        }

        const request: RunRequest = {
            id,
            mode: options.mode ?? "run",
            entryPath: options.entryPath,
            files: options.files,
            stdin: options.stdin ?? "",
            stdinBuffer,
        };

        this.armTimeout(id);
        this.worker.postMessage(request);
    }

    // Called by the UI once the person submits a line for a pending
    // onStdinRequest. Resumes the run timeout since computation continues.
    provideStdin(text: string): void {
        if (!this.stdinChannel || this.activeId === null) return;
        provideLine(this.stdinChannel, text);
        this.armTimeout(this.activeId);
    }

    stop(): void {
        const wasRunning = this.activeId !== null;
        this.halt();
        if (wasRunning) scheduleSpare();
    }

    private halt(): void {
        this.clearTimeoutHandle();
        this.worker?.terminate();
        this.worker = null;
        this.activeId = null;
        this.stdinChannel = null;
    }

    private armTimeout(id: number): void {
        this.clearTimeoutHandle();
        this.timeoutHandle = window.setTimeout(() => {
            if (this.activeId === id) {
                this.callbacks?.onFatal?.(
                    `Execution exceeded ${Math.round(this.timeoutMs / 1000)} seconds and was stopped automatically. Check for infinite loops.`,
                );
                this.stop();
            }
        }, this.timeoutMs);
    }

    private handleMessage(event: WorkerEvent): void {
        if (event.id !== this.activeId) return;
        switch (event.type) {
            case "stdout":
                this.callbacks?.onStdout?.(event.text);
                break;
            case "stderr":
                this.callbacks?.onStderr?.(event.text);
                break;
            case "stdin-request":
                // Paused until provideStdin() is called — no point counting
                // toward the run timeout while we wait on the person.
                this.clearTimeoutHandle();
                this.callbacks?.onStdinRequest?.();
                break;
            case "stdin-unavailable":
                this.stdinChannel = null;
                this.armTimeout(event.id);
                this.callbacks?.onStdinUnavailable?.();
                break;
            case "done":
                this.clearTimeoutHandle();
                this.activeId = null;
                scheduleSpare();
                this.callbacks?.onDone?.({
                    success: event.success,
                    error: event.error,
                    exitStatus: event.exitStatus,
                    elapsedMs: event.elapsedMs,
                });
                break;
            case "fatal":
                this.clearTimeoutHandle();
                this.activeId = null;
                scheduleSpare();
                this.callbacks?.onFatal?.(event.message);
                break;
        }
    }

    private clearTimeoutHandle(): void {
        if (this.timeoutHandle !== undefined) {
            window.clearTimeout(this.timeoutHandle);
            this.timeoutHandle = undefined;
        }
    }
}
