import "./styles/base.css";
import { initColorScheme } from "./ui/colorScheme";
import { renderHeader } from "./ui/header";
import { initSmoothScroll } from "./ui/smoothScroll";
import { icons } from "./ui/icons";
import { scheduleHighlightCuffBlocks } from "./editor/staticHighlight";
import siteConfig from "./siteConfig.json";

initColorScheme();
initSmoothScroll();
renderHeader();
scheduleHighlightCuffBlocks();

for (const id of ["dl-icon", "dl-vscode-icon"]) {
    const icon = document.getElementById(id);
    if (icon) icon.innerHTML = icons.download;
}

// The VS Code extension: its latest release from GitHub, so the button downloads the .vsix itself. Without
// an answer the button keeps its link to the releases page, which offers the same file.
interface Release {
    tag_name?: unknown;
    assets?: Array<{ name?: unknown; browser_download_url?: unknown }>;
}

async function linkVsix(): Promise<void> {
    const button = document.getElementById("dl-vscode") as HTMLAnchorElement | null;
    if (!button) return;
    try {
        const res = await fetch(`https://api.github.com/repos/${siteConfig.vscodeRepo}/releases/latest`, { headers: { Accept: "application/vnd.github+json" } });
        if (!res.ok) return;
        const release = (await res.json()) as Release;
        const asset = release.assets?.find((a) => typeof a.name === "string" && a.name.endsWith(".vsix"));
        const url = typeof asset?.browser_download_url === "string" ? asset.browser_download_url : "";
        // Only a file of that repository's releases: the answer is data, not a place to send people.
        if (!url.startsWith(`https://github.com/${siteConfig.vscodeRepo}/releases/download/`)) return;
        button.href = url;
        const file = document.getElementById("dl-vscode-file");
        if (file && typeof asset?.name === "string") file.textContent = asset.name;
        const version = document.getElementById("dl-vscode-version");
        if (version && typeof release.tag_name === "string" && /^v?\d+\.\d+\.\d+$/.test(release.tag_name)) {
            version.textContent = `Version ${release.tag_name.replace(/^v/, "")}`;
        }
    } catch {
        // offline, or GitHub's limit for unsigned requests: the releases page still works
    }
}

void linkVsix();
