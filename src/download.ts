import "./styles/base.css";
import { initColorScheme } from "./ui/colorScheme";
import { renderHeader } from "./ui/header";
import { initSmoothScroll } from "./ui/smoothScroll";
import { icons } from "./ui/icons";
import { scheduleHighlightCuffBlocks } from "./editor/staticHighlight";

initColorScheme();
initSmoothScroll();
renderHeader("download");
scheduleHighlightCuffBlocks();

const icon = document.getElementById("dl-icon");
if (icon) icon.innerHTML = icons.download;
