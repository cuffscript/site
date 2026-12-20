export interface CuffFile {
    path: string;
    content: string;
}

export type RunMode = "run" | "ast" | "bytecode";

export interface RunRequest {
    id: number;
    mode: RunMode;
    entryPath: string;
    files: CuffFile[];
    stdin: string;
    // Present only when interactiveStdinSupported() — see stdinChannel.ts.
    // When present, worker.ts blocks on it instead of consuming `stdin`.
    stdinBuffer?: SharedArrayBuffer;
}

// Lays a source out in the house style (the package's cuffFormat, as the cufffmt formatter does). Nothing runs.
export interface FormatRequest {
    id: number;
    kind: "format";
    source: string;
}

export type WorkerRequest = RunRequest | FormatRequest;

export type WorkerEvent =
    | { id: number; type: "stdout"; text: string }
    | { id: number; type: "stderr"; text: string }
    | { id: number; type: "stdin-request" }
    // The worker discovered it can't actually use the interactive channel
    // it was given (e.g. it didn't inherit cross-origin isolation) — sent
    // once per run, right before falling back to treating input() as EOF.
    | { id: number; type: "stdin-unavailable" }
    | { id: number; type: "done"; success: boolean; error: string; exitStatus: number | null; elapsedMs: number }
    | { id: number; type: "fatal"; message: string }
    | { id: number; type: "formatted"; success: boolean; text: string; error: string };
