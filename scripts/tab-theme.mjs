// Paint the four-pixel accent on the active native tab. Everything below
// the tab meets the same Sakura surface as the side menu.
import fs from "node:fs";
import { Resvg } from "@resvg/resvg-js";
const tile = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="256">
 <rect width="16" height="256" fill="#100b18"/>
 <defs><linearGradient id="active" x1="0" y1="0" x2="0" y2="1">
   <stop stop-color="#68448e"/><stop offset=".58" stop-color="#452b60"/>
   <stop offset="1" stop-color="#100b18"/>
 </linearGradient></defs>
 <rect y="26" width="16" height="29" fill="url(#active)"/>
 <rect width="16" height="26" fill="#dfaaff"/>
</svg>`;
fs.writeFileSync("assets/sakura-tab.png", new Resvg(tile).render().asPng());
