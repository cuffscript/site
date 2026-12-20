// /brand/: the logo and the symbol (the content is built by scripts/lib/brand.mjs).
import "./styles/base.css";
import { initColorScheme } from "./ui/colorScheme";
import { renderHeader } from "./ui/header";

initColorScheme();
renderHeader();
