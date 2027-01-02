/// <reference lib="webworker" />
export { };
declare const self: DedicatedWorkerGlobalScope;

import createCuffScriptModule from "cuffscript-wasm";
import type { CuffScriptModule, RunOutcome } from "cuffscript-wasm";
import type { CheckRequest, CuffFile, FormatRequest, RunRequest, WorkerEvent, WorkerRequest } from "./types";
import webPolicy from "./webPolicy.json";
import engineMeta from "../generated/engine-meta.json";
import { findBlockedDlcUsage, formatBlockedError, type BlockedDlcs } from "./dlcPolicy";
import { interactiveStdinSupported, openStdinChannel, requestLineBlocking, workerCanUseAtomicsWait, type StdinChannel } from "./stdinChannel";

let modulePromise: Promise<CuffScriptModule> | null = null;
let currentId = 0;
let stdinBytes: number[] = [];
let stdinPos = 0;
let interactiveChannel: StdinChannel | null = null;
// Emscripten's stdin device does not stop reading at "\n" the way a real
// terminal does: after input() is satisfied, the C stdio layer's underlying
// read() keeps calling this callback trying to fill its own buffer (often
// 1KB+), not just one line. Without this flag, that "extra" call looked
// exactly like a fresh input() request and triggered another full prompt —
// this is what caused the repeat-prompt bug. Once true, the *next* call is
// known to be that trailing over-read rather than a new request, so it
// answers with "nothing more right now" (undefined) instead of fetching
// another line — precisely how a real line-buffered tty behaves.
let justFinishedLine = false;

function post(event: WorkerEvent): void {
    self.postMessage(event);
}

function nextStdinByte(): number | null | undefined {
    if (stdinPos < stdinBytes.length) {
        const byte = stdinBytes[stdinPos++];
        justFinishedLine = stdinPos >= stdinBytes.length;
        return byte;
    }

    if (justFinishedLine) {
        justFinishedLine = false;
        return undefined;
    }

    if (!interactiveChannel) return null;

    // input() ran out of buffered bytes: ask the main thread for a line and
    // block this worker (not the main thread) until it arrives. If the
    // channel turns out not to actually work here (e.g. this worker didn't
    // inherit cross-origin isolation, so Atomics.wait throws), stop trying
    // for the rest of this run and behave like EOF instead of crashing it.
    try {
        post({ id: currentId, type: "stdin-request" });
        const line = requestLineBlocking(interactiveChannel);
        stdinBytes = Array.from(new TextEncoder().encode(line + "\n"));
        stdinPos = 0;
        return nextStdinByte();
    } catch {
        interactiveChannel = null;
        post({ id: currentId, type: "stdin-unavailable" });
        return null;
    }
}

// Libraries this IDE refuses to run (see dlcPolicy.ts / webPolicy.json).
const BLOCKED_DLCS: BlockedDlcs = webPolicy.blockedDlcs;
// The tag the engine itself prints for "library unavailable", so the message looks the same.
const DLC_UNAVAILABLE_TAG = engineMeta.errorCodes.find((e) => e.name === "DLCFeatureUnavailable")?.code ?? "E5";

// Only newer engine builds export cuffBytecode and cuffFormat.
type BytecodeModule = CuffScriptModule & { cuffBytecode?: (source: string, scriptDir: string, scriptFile: string) => RunOutcome };
type FormatModule = { cuffFormat?: (source: string) => { success: boolean; text: string; error: string } };

async function format(req: FormatRequest): Promise<void> {
    try {
        const mod = await loadModule();
        const cuffFormat = (mod as FormatModule).cuffFormat;
        const outcome = cuffFormat
            ? cuffFormat.call(mod, req.source)
            : { success: false, text: "", error: "This build of the engine has no formatter. Update the cuffscript-wasm package to 6.11.0 or later." };
        post({ id: req.id, type: "formatted", success: outcome.success, text: outcome.text, error: outcome.error });
    } catch (err) {
        post({ id: req.id, type: "fatal", message: err instanceof Error ? err.message : String(err) });
    }
}

async function check(req: CheckRequest): Promise<void> {
    try {
        const mod = await loadModule();
        const outcome = mod.cuffCheck(req.source);
        post({ id: req.id, type: "checked", report: outcome.success ? "" : outcome.error });
    } catch (err) {
        post({ id: req.id, type: "fatal", message: err instanceof Error ? err.message : String(err) });
    }
}

function runBytecode(mod: CuffScriptModule, source: string, scriptDir: string, scriptFile: string): RunOutcome {
    const cuffBytecode = (mod as BytecodeModule).cuffBytecode;
    if (!cuffBytecode) return { success: false, error: "This build of the engine does not export cuffBytecode. Update the cuffscript-wasm package to a version that does.", exited: false, exitStatus: 0 };
    return cuffBytecode.call(mod, source, scriptDir, scriptFile);
}

function loadModule(): Promise<CuffScriptModule> {
    if (!modulePromise) {
        modulePromise = createCuffScriptModule({
            print: (text: string) => post({ id: currentId, type: "stdout", text }),
            printErr: (text: string) => post({ id: currentId, type: "stderr", text }),
            stdin: nextStdinByte,
        });
    }
    return modulePromise;
}

// Start loading the engine as soon as the worker exists, not when the first run arrives: workers are made
// ahead of time (see engine.ts), so the run finds it ready. A failure is reported by the run that awaits it.
loadModule().catch(() => undefined);

function removeTree(mod: CuffScriptModule, path: string): void {
    for (const entry of mod.FS.readdir(path)) {
        if (entry === "." || entry === "..") continue;
        const full = `${path}/${entry}`;
        const stat = mod.FS.stat(full);
        if (mod.FS.isDir(stat.mode)) {
            removeTree(mod, full);
            mod.FS.rmdir(full);
        } else {
            mod.FS.unlink(full);
        }
    }
}

function syncFiles(mod: CuffScriptModule, files: CuffFile[]): void {
    const root = "/project";
    if (mod.FS.analyzePath(root).exists) {
        removeTree(mod, root);
    } else {
        mod.FS.mkdirTree(root);
    }
    const encoder = new TextEncoder();
    for (const file of files) {
        const fullPath = `${root}/${file.path}`;
        const dir = fullPath.slice(0, fullPath.lastIndexOf("/"));
        if (dir && dir !== root) mod.FS.mkdirTree(dir);
        mod.FS.writeFile(fullPath, encoder.encode(file.content));
    }
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
    if ("kind" in event.data && event.data.kind === "format") {
        await format(event.data);
        return;
    }
    if ("kind" in event.data && event.data.kind === "check") {
        await check(event.data);
        return;
    }
    const req = event.data as RunRequest;
    currentId = req.id;
    stdinBytes = Array.from(new TextEncoder().encode(req.stdin));
    stdinPos = 0;
    interactiveChannel = req.stdinBuffer && interactiveStdinSupported() ? openStdinChannel(req.stdinBuffer) : null;
    if (interactiveChannel && !workerCanUseAtomicsWait()) {
        // Confirmed upfront, before any input() is even reached: this worker
        // didn't actually get real Atomics.wait support, so never pretend to
        // — no misleading "waiting for input" prompt that nothing answers.
        interactiveChannel = null;
        post({ id: req.id, type: "stdin-unavailable" });
    }

    const entryFile = req.files.find((f) => f.path === req.entryPath);
    if (!entryFile) {
        post({ id: req.id, type: "fatal", message: `entry file not found: ${req.entryPath}` });
        return;
    }

    if (req.mode !== "ast") {
        const usage = findBlockedDlcUsage(req.files, BLOCKED_DLCS);
        if (usage) {
            post({ id: req.id, type: "done", success: false, error: formatBlockedError(usage, DLC_UNAVAILABLE_TAG), exitStatus: null, elapsedMs: 0 });
            return;
        }
    }

    try {
        const mod = await loadModule();
        syncFiles(mod, req.files);
        const entryFull = `${"/project"}/${req.entryPath}`;
        const scriptDir = entryFull.slice(0, entryFull.lastIndexOf("/")) || "/project";

        const start = performance.now();
        const outcome =
            req.mode === "ast"
                ? mod.cuffDump(entryFile.content)
                : req.mode === "bytecode"
                  ? runBytecode(mod, entryFile.content, scriptDir, entryFull)
                  : mod.cuffRun(entryFile.content, scriptDir, entryFull);
        const elapsedMs = performance.now() - start;

        post({
            id: req.id,
            type: "done",
            success: outcome.success,
            error: outcome.error,
            // exit(status) ends the run as a success; the status is passed on so the console can show it.
            exitStatus: outcome.exited ? outcome.exitStatus : null,
            elapsedMs,
        });
    } catch (err) {
        post({ id: req.id, type: "fatal", message: err instanceof Error ? err.message : String(err) });
    }
};
