import "./styles/base.css";
import { icons } from "./ui/icons";
import { scheduleHighlightCuffBlocks } from "./editor/staticHighlight";
import { renderNewsFeed } from "./newsFeed";
import { initRunnables } from "./ui/runnable";

scheduleHighlightCuffBlocks();
initRunnables();

const newsList = document.getElementById("news-list");
const newsState = document.getElementById("news-state");
if (newsList && newsState) {
    void renderNewsFeed(newsList, newsState);
}

// The page holds the year it was built in; a visitor sees the year it is now.
const year = document.getElementById("copyright-year");
if (year) year.textContent = String(new Date().getFullYear());

const iconTargets: Record<string, string> = {
    "icon-play": icons.play,
};

for (const [id, markup] of Object.entries(iconTargets)) {
    const el = document.getElementById(id);
    if (el) el.innerHTML = markup;
}
