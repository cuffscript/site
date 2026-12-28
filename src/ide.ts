import siteConfig from "./siteConfig.json";
import "./styles/base.css";
import "./styles/ide.css";
import { icons } from "./ui/icons";
import { EditorManager } from "./ide/editorManager";
import { ConsoleView } from "./ide/console";
import { ProblemList } from "./ide/problemList";
import { TabBar } from "./ide/tabs";
import { initResizeHandle } from "./ide/resizer";
import { CuffEngine } from "./engine/engine";
import { loadProject, saveProject, buildShareUrl, type ProjectState } from "./ide/state";
import { EXAMPLES } from "./examples";
import type { RunMode } from "./engine/types";
import { undo, redo, selectAll, toggleComment, undoDepth, redoDepth } from "@codemirror/commands";
import { openSearchPanel } from "@codemirror/search";
import { releaseId } from "../scripts/lib/site-links.mjs";
import { openSuggestions, setLibraryFunctions } from "./editor/assist";
import { attachContextMenu, showContextMenu, type MenuItem } from "./ui/contextMenu";

function el<T extends HTMLElement>(id: string): T {
    const found = document.getElementById(id);
    if (!found) throw new Error(`missing element #${id}`);
    return found as T;
}

const exampleSelect = el<HTMLSelectElement>("example-select");
const runBtn = el<HTMLButtonElement>("run-btn");
const stopBtn = el<HTMLButtonElement>("stop-btn");
const astBtn = el<HTMLButtonElement>("ast-btn");
const formatBtn = el<HTMLButtonElement>("format-btn");
const bytecodeBtn = el<HTMLButtonElement>("bytecode-btn");
const runStatus = el<HTMLElement>("run-status");
const shareBtn = el<HTMLButtonElement>("share-btn");
const downloadBtn = el<HTMLButtonElement>("download-btn");
const tabBarEl = el<HTMLElement>("tab-bar");
const editorHost = el<HTMLElement>("editor-host");
const consoleEl = el<HTMLElement>("console");
const stdinInput = el<HTMLTextAreaElement>("stdin-input");

runBtn.innerHTML = `${icons.play}<span>Run</span>`;
stopBtn.innerHTML = `${icons.stop}<span>Stop</span>`;
formatBtn.innerHTML = `${icons.format}<span>Format</span>`;
astBtn.innerHTML = `${icons.tree}<span>View AST</span>`;
bytecodeBtn.innerHTML = `${icons.chip}<span>View bytecode</span>`;
bytecodeBtn.hidden = !siteConfig.viewBytecode;
shareBtn.innerHTML = `${icons.link}<span>Share link</span>`;
downloadBtn.innerHTML = `${icons.download}<span>Download</span>`;

for (const example of EXAMPLES) {
    const option = document.createElement("option");
    option.value = example.id;
    option.textContent = example.label;
    exampleSelect.appendChild(option);
}

// The version of the engine that runs here: the installed cuffscript-wasm package's (see vite.config.ts).
const engineVersion = el<HTMLAnchorElement>("engine-version");
engineVersion.textContent = `Engine ${__ENGINE_VERSION__}`;
engineVersion.href = `/changelog/#${releaseId(__ENGINE_VERSION__)}`;

const project: ProjectState = loadProject();
const consoleView = new ConsoleView(consoleEl);
const engine = new CuffEngine();
const editor = new EditorManager(editorHost, (source) => engine.check(source));
const problemList = new ProblemList(el("problems"), el("problem-count"), (problem) => editor.goTo(problem));
editor.onProblems((problems) => problemList.show(problems));
// Have the engine loaded by the time Run is pressed.
CuffEngine.prewarm();

const stdinDiagnostic = el<HTMLElement>("stdin-diagnostic");
function renderStdinDiagnostic(available: boolean): void {
    stdinDiagnostic.textContent = available
        ? "\u2713 This browser supports live input."
        : "\u2717 Live input isn't supported in this browser/deployment, so the contents of this tab are used.";
}
renderStdinDiagnostic(engine.isInteractive);

let saveTimer: number | undefined;
function scheduleSave(): void {
    if (saveTimer !== undefined) window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => saveProject(project), 400);
}

function renderTabs(): void {
    tabBar.render(editor.listPaths(), editor.currentPath);
}

function selectFile(path: string): void {
    editor.switchTo(path);
    project.activeFile = path;
    renderTabs();
    scheduleSave();
}

function deleteFile(path: string): void {
    if (editor.listPaths().length <= 1) return;
    const wasActive = editor.currentPath === path;
    editor.removeFile(path);
    project.files = project.files.filter((f) => f.path !== path);
    if (wasActive) {
        const fallback = editor.listPaths()[0];
        if (fallback) {
            editor.switchTo(fallback);
            project.activeFile = fallback;
        }
    }
    renderTabs();
    scheduleSave();
}

const tabBar = new TabBar(tabBarEl, {
    onSelect: selectFile,
    onAdd: () => {
        const input = window.prompt("Enter a new file path (e.g. lib/util.cuff)", "lib/util.cuff");
        if (!input) return;
        let path = input.trim();
        if (!path) return;
        if (!path.endsWith(".cuff")) path += ".cuff";
        if (editor.hasFile(path)) {
            window.alert("That file path already exists.");
            return;
        }
        editor.addFile(path, "");
        project.files.push({ path, content: "" });
        editor.switchTo(path);
        project.activeFile = path;
        renderTabs();
        scheduleSave();
    },
    onContextMenu: (path, event) => {
        const only = editor.listPaths().length <= 1;
        showContextMenu(event.clientX, event.clientY, [
            { label: "Open", disabled: path === editor.currentPath, action: () => selectFile(path) },
            { label: "Download", action: () => downloadFile(path) },
            "separator",
            { label: only ? "Delete (the only file)" : "Delete", disabled: only, action: () => deleteFile(path) },
        ]);
    },
    onClose: deleteFile,
});

editor.onChange((path, content) => {
    const file = project.files.find((f) => f.path === path);
    if (file) file.content = content;
    scheduleSave();
});

function loadIntoEditor(next: ProjectState): void {
    project.files = next.files.map((f) => ({ ...f }));
    project.activeFile = next.activeFile;
    project.stdin = next.stdin;
    editor.loadProject(project.files, project.activeFile);
    project.activeFile = editor.currentPath;
    stdinInput.value = project.stdin;
    renderTabs();
    consoleView.clear();
    scheduleSave();
}

loadIntoEditor(project);

exampleSelect.addEventListener("change", () => {
    const id = exampleSelect.value;
    exampleSelect.value = "";
    if (!id) return;
    const example = EXAMPLES.find((e) => e.id === id);
    if (!example) return;
    loadIntoEditor({
        files: example.files.map((f) => ({ ...f })),
        activeFile: example.entryPath,
        stdin: "",
    });
});

stdinInput.addEventListener("input", () => {
    project.stdin = stdinInput.value;
    scheduleSave();
});

const paneTabs = document.querySelectorAll<HTMLElement>(".pane-tab");
const paneBodies: Record<string, HTMLElement> = {
    output: el("pane-output"),
    problems: el("pane-problems"),
    stdin: el("pane-stdin"),
};
paneTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
        const target = tab.dataset.pane ?? "output";
        paneTabs.forEach((t) => {
            t.classList.toggle("active", t === tab);
            t.setAttribute("aria-pressed", String(t === tab));
        });
        Object.entries(paneBodies).forEach(([key, body]) => body.classList.toggle("active", key === target));
    });
});

// Real-time interactive input (see engine.ts / stdinChannel.ts) answers
// input() inline in the console as the program runs — but since it depends
// on cross-origin isolation actually reaching this worker (not just this
// page), the pre-filled stdin tab stays available at all times as a
// guaranteed fallback rather than being hidden ahead of a run.

function setRunningUI(running: boolean): void {
    runBtn.hidden = running;
    stopBtn.hidden = !running;
    astBtn.disabled = running;
    bytecodeBtn.disabled = running;
    exampleSelect.disabled = running;
}

initResizeHandle(el("workspace"), el("editor-pane"), el("resize-handle"));

function runProgram(mode: RunMode): void {
    const files = editor.snapshotFiles();
    project.files = files;
    scheduleSave();

    consoleView.clear();
    setRunningUI(true);
    runStatus.textContent = "Running…";

    engine.run(
        { entryPath: editor.currentPath, files, stdin: project.stdin, mode },
        {
            onStdout: (text) => consoleView.stdout(text),
            onStderr: (text) => consoleView.stderr(text),
            onStdinRequest: () => {
                runStatus.textContent = "Waiting for input…";
                consoleView.requestInput((value) => engine.provideStdin(value));
            },
            onStdinUnavailable: () => {
                renderStdinDiagnostic(false);
                consoleView.status(
                    "Live input isn't available here, so the text in the Input (stdin) tab was used instead.",
                );
            },
            onDone: ({ success, error, exitStatus, elapsedMs }) => {
                setRunningUI(false);
                consoleView.cancelInput();
                const time = elapsedMs.toFixed(1);
                if (success && exitStatus !== null) {
                    runStatus.textContent = `Exited ${exitStatus} (${time}ms)`;
                    consoleView.status(`Program called exit(${exitStatus}) (${time}ms)`);
                } else if (success) {
                    runStatus.textContent = `Done (${time}ms)`;
                    consoleView.status(`Run finished (${time}ms)`);
                } else {
                    runStatus.textContent = `Error (${time}ms)`;
                    consoleView.report(error);
                    consoleView.status(`Run failed (${time}ms)`);
                }
            },
            onFatal: (message) => {
                setRunningUI(false);
                consoleView.cancelInput();
                runStatus.textContent = "Stopped";
                consoleView.status(message);
            },
        },
    );
}

// Format: the open file, laid out as the cufffmt formatter lays it out. A source the formatter refuses
// (a syntax error, or a result that fails its checks) is left as it is, and the status says why.
let formatting = false;
async function formatCurrentFile(): Promise<void> {
    if (formatting) return;
    formatting = true;
    formatBtn.disabled = true;
    runStatus.removeAttribute("title");
    try {
        const result = await engine.format(editor.getContent(editor.currentPath));
        if (!result.success) {
            const reason = result.error.trim();
            runStatus.textContent = `Not formatted: ${reason.split("\n")[0] ?? ""}`;
            runStatus.title = reason;
        } else if (editor.replaceCurrentText(result.text)) {
            runStatus.textContent = "Formatted";
        } else {
            runStatus.textContent = "Already formatted";
        }
    } catch (err) {
        runStatus.textContent = `Not formatted: ${err instanceof Error ? err.message : String(err)}`;
    } finally {
        formatting = false;
        formatBtn.disabled = false;
        editor.view.focus();
    }
}

formatBtn.addEventListener("click", () => void formatCurrentFile());
runBtn.addEventListener("click", () => runProgram("run"));
astBtn.addEventListener("click", () => runProgram("ast"));
bytecodeBtn.addEventListener("click", () => runProgram("bytecode"));
stopBtn.addEventListener("click", () => {
    engine.stop();
    consoleView.cancelInput();
    setRunningUI(false);
    runStatus.textContent = "Stopped";
    consoleView.status("Run stopped by the user.");
});

window.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
        event.preventDefault();
        if (!engine.isRunning) runProgram("run");
    } else if (event.shiftKey && event.altKey && !event.ctrlKey && !event.metaKey && event.code === "KeyF") {
        // Shift+Alt+F, as in the desktop IDE and VS Code. event.code: Alt changes event.key on macOS.
        event.preventDefault();
        void formatCurrentFile();
    }
});

function downloadFile(path: string): void {
    const content = editor.getContent(path);
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = path.split("/").pop() ?? "main.cuff";
    a.click();
    URL.revokeObjectURL(url);
}

downloadBtn.addEventListener("click", () => downloadFile(editor.currentPath));

// ---- Right-click menus: the editor, the output and the file tabs (Shift + right-click: the browser's own)

const MOD = /Mac|iPhone|iPad/.test(navigator.platform) ? "\u2318" : "Ctrl";
// The reference's index of functions (about 20 KB), for "Look up" in the menu: loaded when the page is idle,
// not with the IDE. Until it is there, the menu has no Look up item.
let FUNCTIONS: Record<string, { page: string; anchor: string | null }> = {};
let LIBRARIES = new Set<string>();
const loadReferenceIndex = () => {
    // How each function is called, for the parameter hints and the list of functions.
    void import("virtual:signatures").then(({ default: functions }) => setLibraryFunctions(functions), () => undefined);
    return import("./generated/reference/index.json").then(
        ({ default: index }) => {
            FUNCTIONS = index.functions;
            LIBRARIES = new Set(index.pages.flatMap((p) => (p.library ? [p.library] : [])));
        },
        () => undefined,
    );
};
if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(() => void loadReferenceIndex(), { timeout: 4000 });
else setTimeout(() => void loadReferenceIndex(), 2000);

function say(text: string): void {
    runStatus.textContent = text;
    runStatus.removeAttribute("title");
}

/** Where the reference describes the word at `pos`, if it names a function or a library. */
function lookUp(pos: number): { label: string; url: string } | null {
    const state = editor.view.state;
    const word = state.wordAt(pos);
    if (!word) return null;
    const name = state.sliceDoc(word.from, word.to);
    const fn = Object.prototype.hasOwnProperty.call(FUNCTIONS, name) ? FUNCTIONS[name] : undefined;
    if (fn) return { label: name, url: `/reference/${fn.page}/${fn.anchor ? `#${fn.anchor}` : ""}` };
    const before = state.sliceDoc(Math.max(0, word.from - 4), word.from);
    if (before === "DLC:" && LIBRARIES.has(name)) return { label: `DLC:${name}`, url: `/reference/dlc/${name}/` };
    return null;
}

attachContextMenu(editorHost, (event) => {
    const view = editor.view;
    const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
    // A right-click outside the selection moves the cursor there first, as desktop editors do.
    if (pos !== null && !view.state.selection.ranges.some((r) => pos >= r.from && pos <= r.to)) {
        view.dispatch({ selection: { anchor: pos } });
    }
    view.focus();
    const sel = view.state.selection.main;
    const selected = view.state.sliceDoc(sel.from, sel.to);
    const ref = lookUp(pos ?? sel.head);
    const running = engine.isRunning;
    const items: MenuItem[] = [
        { label: "Cut", shortcut: `${MOD}+X`, disabled: sel.empty, action: () => {
            void navigator.clipboard.writeText(selected).then(
                () => view.dispatch(view.state.replaceSelection("")),
                () => say(`Cut with ${MOD}+X: this browser did not let the page use the clipboard.`),
            );
        } },
        { label: "Copy", shortcut: `${MOD}+C`, disabled: sel.empty, action: () => {
            void navigator.clipboard.writeText(selected).catch(() => say(`Copy with ${MOD}+C: this browser did not let the page use the clipboard.`));
        } },
        { label: "Paste", shortcut: `${MOD}+V`, action: () => {
            void navigator.clipboard.readText().then(
                (text) => {
                    view.dispatch(view.state.replaceSelection(text));
                    view.focus();
                },
                () => say(`Paste with ${MOD}+V: this browser did not let the page read the clipboard.`),
            );
        } },
        { label: "Select all", shortcut: `${MOD}+A`, action: () => selectAll(view) },
        "separator",
        { label: "Insert keyword or function…", shortcut: "Ctrl+Space", disabled: !sel.empty, action: () => openSuggestions(view) },
        "separator",
        { label: "Undo", shortcut: `${MOD}+Z`, disabled: undoDepth(view.state) === 0, action: () => undo(view) },
        { label: "Redo", shortcut: `${MOD}+Shift+Z`, disabled: redoDepth(view.state) === 0, action: () => redo(view) },
        { label: "Toggle comment", shortcut: `${MOD}+/`, action: () => toggleComment(view) },
        { label: "Find and replace", shortcut: `${MOD}+F`, action: () => openSearchPanel(view) },
        "separator",
        { label: "Run", shortcut: `${MOD}+Enter`, disabled: running, action: () => runProgram("run") },
        { label: "Format document", shortcut: "Shift+Alt+F", action: () => void formatCurrentFile() },
        { label: "View AST", disabled: running, action: () => runProgram("ast") },
    ];
    if (!bytecodeBtn.hidden) items.push({ label: "View bytecode", disabled: running, action: () => runProgram("bytecode") });
    if (ref) {
        items.push("separator", { label: `Look up ${ref.label} in the reference`, action: () => window.open(ref.url, "_blank", "noopener") });
    }
    return items;
});

attachContextMenu(consoleEl, () => {
    const selection = window.getSelection();
    const text = selection && consoleEl.contains(selection.anchorNode) ? selection.toString() : "";
    return [
        { label: "Copy", shortcut: `${MOD}+C`, disabled: !text, action: () => {
            void navigator.clipboard.writeText(text).catch(() => say(`Copy with ${MOD}+C: this browser did not let the page use the clipboard.`));
        } },
        { label: "Select all output", action: () => {
            const range = document.createRange();
            range.selectNodeContents(consoleEl);
            window.getSelection()?.removeAllRanges();
            window.getSelection()?.addRange(range);
        } },
        "separator",
        { label: "Clear output", action: () => consoleView.clear() },
    ];
});

shareBtn.addEventListener("click", async () => {
    const files = editor.snapshotFiles();
    const url = buildShareUrl({ files, activeFile: editor.currentPath, stdin: project.stdin });
    try {
        await navigator.clipboard.writeText(url);
        shareBtn.innerHTML = `${icons.link}<span>Copied!</span>`;
    } catch {
        window.prompt("Copy this link:", url);
    } finally {
        window.setTimeout(() => {
            shareBtn.innerHTML = `${icons.link}<span>Share link</span>`;
        }, 1500);
    }
});
