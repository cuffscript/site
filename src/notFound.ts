// The 404 page (404.html): says which address was not found, and offers a search of the reference.
import "./styles/base.css";
import { decodeAddress } from "./ui/decode";

const path = document.getElementById("nf-path");
// textContent: the address is whatever someone typed or linked, never markup.
if (path) path.textContent = decodeAddress(window.location.pathname).slice(0, 200);
