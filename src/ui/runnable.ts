// Runs the programs on a page in place. The build puts a bar under every code block that runs as it is
// (scripts/lib/markdown.mjs, scripts/lib/reference-pages.mjs):
//
//   <div class="runnable"><pre>...</pre><div class="runnable-bar"><a class="runnable-open" href="/ide/#p=...">
//
// The link is the IDE's share link for the program, so it is also what the Run button runs: one source for
// both, and a page without JavaScript still has a working "Open in IDE". The engine (WebAssembly, in a
// worker) is loaded once someone reaches for a Run button (hovers or focuses it), never with the page.
import { decodeProjectHash, type ProjectState } from "../ide/state";
import { icons } from "./icons";
import type { CuffEngine } from "../engine/engine";

let engineModule: Promise<typeof import("../engine/engine")> | null = null;

function loadEngine(): Promise<typeof import("../engine/engine")> {
    return (engineModule ??= import("../engine/engine"));
}

// Someone is about to press Run: start loading the engine now, so the run starts sooner.
function warmUp(): void {
    loadEngine().then((mod) => mod.CuffEngine.prewarm(), () => undefined);
}

export function initRunnables(root: ParentNode = document): void {
    root.querySelectorAll<HTMLElement>(".runnable").forEach(setUp);
}

function setUp(block: HTMLElement): void {
    const link = block.querySelector<HTMLAnchorElement>("a.runnable-open");
    const bar = block.querySelector<HTMLElement>(".runnable-bar");
    if (!link || !bar || bar.querySelector(".runnable-run")) return;
    const project = decodeProjectHash(new URL(link.href, window.location.href).hash);
    if (!project) return;

    const button = document.createElement("button");
    button.type = "button";
    button.className = "runnable-run";
    button.addEventListener("pointerenter", warmUp, { once: true });
    button.addEventListener("focus", warmUp, { once: true });
    bar.prepend(button);

    const result = document.createElement("div");
    result.className = "runnable-result";
    result.hidden = true;
    const output = document.createElement("pre");
    output.className = "runnable-output";
    output.setAttribute("aria-live", "polite");
    const status = document.createElement("p");
    status.className = "runnable-status";
    result.append(output, status);
    block.append(result);

    let engine: CuffEngine | null = null;
    let running = false;

    const setRunning = (value: boolean) => {
        running = value;
        button.innerHTML = value ? `${icons.stop}<span>Stop</span>` : `${icons.play}<span>Run</span>`;
        button.setAttribute("aria-label", value ? "Stop the program" : "Run this program here");
    };
    setRunning(false);

    // The engine hands over its output a line at a time, without the line feed (Emscripten's print).
    const write = (text: string, kind: "out" | "err") => {
        const line = text.endsWith("\n") ? text : `${text}\n`;
        if (kind === "out") {
            output.append(document.createTextNode(line));
        } else {
            const span = document.createElement("span");
            span.className = "runnable-stderr";
            span.textContent = line;
            output.append(span);
        }
    };
    const finish = (message: string, failed: boolean) => {
        setRunning(false);
        status.textContent = message;
        status.classList.toggle("runnable-status-error", failed);
        if (!output.textContent) output.textContent = failed ? "" : "(no output)";
    };

    // The ```output block the page shows under the program, if any: the live result takes its place.
    const documented = block.nextElementSibling instanceof HTMLPreElement && block.nextElementSibling.classList.contains("code-output") ? block.nextElementSibling : null;

    button.addEventListener("click", () => {
        if (running) {
            engine?.stop();
            finish("Stopped.", false);
            return;
        }
        if (documented) documented.hidden = true;
        result.hidden = false;
        output.textContent = "";
        status.textContent = "Starting the engine…";
        status.classList.remove("runnable-status-error");
        setRunning(true);
        void start(project);
    });

    async function start(p: ProjectState): Promise<void> {
        try {
            const mod = await loadEngine();
            engine ??= new mod.CuffEngine();
        } catch {
            finish("The engine could not be loaded. Open the program in the IDE instead.", true);
            return;
        }
        if (!running) return;
        status.textContent = "Running…";
        engine.run(
            { entryPath: p.activeFile, files: p.files, interactive: false },
            {
                onStdout: (text) => write(text, "out"),
                onStderr: (text) => write(text, "err"),
                onDone: ({ success, error, exitStatus, elapsedMs }) => {
                    const time = `${elapsedMs.toFixed(1)} ms`;
                    if (!success) {
                        write(error, "err");
                        finish(`Stopped with an error (${time}).`, true);
                    } else if (exitStatus !== null) finish(`Called exit(${exitStatus}) (${time}).`, exitStatus !== 0);
                    else finish(`Done (${time}).`, false);
                },
                onFatal: (message) => finish(message, true),
            },
        );
    }
}
