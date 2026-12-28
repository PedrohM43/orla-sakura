import fs from "node:fs";
import { Resvg } from "@resvg/resvg-js";
import pngToIco from "png-to-ico";
export async function icons() {
  const paths = [];
  for (const w of [16, 32, 48, 128, 256]) {
    const img = new Resvg(fs.readFileSync("assets/mark.svg"), {
      fitTo: { mode: "width", value: w },
    });
    const path = "dist/icon" + w + ".png";
    fs.writeFileSync(path, img.render().asPng());
    paths.push(path);
  }
  const ico = await pngToIco(paths);
  if (
    !fs.existsSync("assets/orla.ico") ||
    !ico.equals(fs.readFileSync("assets/orla.ico"))
  )
    fs.writeFileSync("assets/orla.ico", ico);
}
export function coast() {
  let seed = 497;
  const r = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const repeat = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join("");
  const p = (points, color, opacity = 1) =>
    `<path fill="${color}" opacity="${opacity}" d="M${points}Z"/>`;
  const wave = (x, y, w, h, c, o) =>
    p(
      `${x} ${y}l${w * 0.5} ${-h} ${w * 0.5} ${h} -${w * 0.7} ${h * 0.6}`,
      c,
      o,
    );
  const tree = (x, y, h, c) => {
    const side = (a) =>
      repeat(12, (i) => {
        const t = (i + 1) / 12;
        return `L${x + a * h * t * (0.13 + r() * 0.11)} ${y - h + t * h * 0.82}l${-a * h * t * 0.115} ${-h * 0.015}`;
      });
    return (
      [1, -1]
        .map((a) => p(`${x} ${y - h}${side(a)}L${x} ${y - h * 0.2}`, c))
        .join("") + p(`${x - 1} ${y + 2}v-${h * 0.9}h2v${h * 0.9}`, c)
    );
  };
  function ridge(pts, c, rough, trees = 0, rock = false) {
    let points = [],
      edge = "";
    for (let i = 1; i < pts.length; i++) {
      const [x, y] = pts[i - 1],
        [a, b] = pts[i];
      const n = Math.max(1, Math.ceil(Math.hypot(x - a, y - b) / 6));
      for (let j = 0; j < n; j++) {
        const q = j / n,
          X = x + (a - x) * q,
          Y = y + (b - y) * q + (r() - 0.5) * rough;
        points.push([X, Y]);
        if (
          trees &&
          r() > 0.28 &&
          Math.abs(a - x) > Math.abs(b - y) &&
          Y < pts.at(-1)[1] - 14
        )
          edge += tree(
            X,
            Y + 6,
            trees * (0.28 + r() * 0.8) * (1 + 0.25 * Math.sin(X / 20)),
            c,
          );
        if (rock && r() > 0.74)
          edge += p(
            `${X} ${Y}l${r() * 32} ${r() * 20} -${r() * 65} ${r() * 215}`,
            "#ffe5bf",
            r() * 0.085,
          );
      }
    }
    return (
      p([...points, pts.at(-1), [pts[0][0], pts.at(-1)[1]]].join(" "), c) + edge
    );
  }
  const birds = [
    [330, 351, 1.3],
    [383, 313, 0.87],
    [288, 294, 0.75],
    [439, 357, 0.8],
    [1210, 426, 0.65],
    [1244, 392, 0.5],
  ];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1800 1100" width="1800" height="1100">
 <defs>
 <linearGradient id="sky" x2="0" y2="1"><stop stop-color="#0c3245"/><stop offset=".36" stop-color="#266377"/><stop offset=".68" stop-color="#81b4ad"/><stop offset=".9" stop-color="#ffc58d"/><stop offset="1" stop-color="#ff9a6c"/></linearGradient>
 <linearGradient id="sea" x2="0" y2="1"><stop stop-color="#f7b487"/><stop offset=".12" stop-color="#86b4ac"/><stop offset=".35" stop-color="#3c9193"/><stop offset="1" stop-color="#073646"/></linearGradient>
 <radialGradient id="halo"><stop stop-color="#ffefaf" stop-opacity=".96"/><stop offset=".28" stop-color="#ffb76a" stop-opacity=".52"/><stop offset="1" stop-color="#ff8665" stop-opacity="0"/></radialGradient>
 <linearGradient id="sun" x2="0" y2="1"><stop stop-color="#fff9ce"/><stop offset="1" stop-color="#ffdf91"/></linearGradient>
 </defs>
 <path d="M0 0H1800V723H0Z" fill="url(#sky)"/>
 <ellipse cx="1330" cy="605" rx="710" ry="560" fill="url(#halo)"/>
 <circle cx="1330" cy="612" r="93" fill="url(#sun)"/>
 ${repeat(44, () => {
   const x = r() * 2000 - 180,
     y = 340 + r() * 330,
     w = 70 + r() * 320;
   return wave(x, y, w, r() * 7, "#ffdeb0", 0.03 + (0.24 * (y - 340)) / 330);
 })}
 ${repeat(100, () => `<circle cx="${r() * 1800}" cy="${r() * 320}" r="${r() * 1.3}" fill="#fff5cc" opacity="${r() * 0.6}"/>`)}
 ${birds.map(([x, y, s]) => `<path d="M-21 -4Q-8 -5 0 1Q7 -9 20 -8Q6 -5 0 6Q-9 -2 -21 -4" fill="#244f59" transform="translate(${x} ${y}) scale(${s})"/>`).join("")}
 ${ridge(
   [
     [0, 483],
     [118, 504],
     [227, 580],
     [330, 549],
     [500, 640],
     [603, 628],
     [710, 680],
     [856, 697],
     [942, 718],
   ],
   "#7c9790",
   7,
 )}
 ${ridge(
   [
     [1800, 505],
     [1700, 553],
     [1554, 571],
     [1440, 675],
     [1350, 686],
     [1270, 711],
     [1120, 717],
   ],
   "#cb9178",
   4,
 )}
 ${ridge(
   [
     [0, 475],
     [120, 569],
     [269, 610],
     [336, 600],
     [421, 648],
     [514, 669],
     [660, 681],
     [752, 728],
   ],
   "#568184",
   8,
   16,
 )}
 <path d="M0 716H1800V1100H0Z" fill="url(#sea)"/>
 ${repeat(960, () => {
   const t = r();
   return wave(
     r() * 1900 - 100,
     717 + 380 * t,
     10 + r() * (40 + t * 130),
     r() * (0.9 + t * 4),
     r() > 0.47 ? "#f6e2bf" : "#0d505e",
     r() * 0.22,
   );
 })}
 ${repeat(260, () => {
   const t = r(),
     x = 1330 + (r() + r() + r() - 1.5) * (90 + t * 175);
   return wave(
     x - 40,
     716 + t * 360,
     5 + r() * 85,
     1 + r() * 2,
     "#ffdf98",
     (1 - t) * r() * 0.9,
   );
 })}
 ${ridge(
   [
     [1800, 588],
     [1655, 583],
     [1516, 658],
     [1448, 680],
     [1420, 705],
     [1354, 723],
     [1330, 730],
   ],
   "#7c7770",
   6,
   19,
 )}
 ${ridge(
   [
     [0, 490],
     [132, 598],
     [216, 621],
     [287, 680],
     [389, 695],
     [466, 737],
     [569, 745],
     [599, 759],
   ],
   "#32636a",
   9,
   32,
 )}
 ${ridge(
   [
     [1800, 632],
     [1650, 612],
     [1584, 655],
     [1547, 694],
     [1501, 711],
     [1486, 740],
     [1402, 754],
     [1388, 762],
   ],
   "#345965",
   6,
   23,
 )}
 <g transform="translate(1514 649)">
 <path d="M-9 0L-6 -59H6L11 0" fill="#ffefc8"/><path d="M1 -59H6L11 0H4" fill="#ae6960"/>
 <path d="M-8 -24H8L7 -37H-7" fill="#b74b39"/>
 <path d="M-9 -59H9V-63H-9ZM-7 -75H7V-63H-7ZM-10 -75L0 -82L10 -75M-1 -81V-88H1V-81M-3 0V-10H1V0" fill="#193e48"/>
 <path d="M-5 -73H4V-65H-5" fill="#ffe690"/>
 <path d="M-35 0V-13H-10V0" fill="#fff2d3"/><path d="M-40 -13L-27 -23H-8V-13" fill="#ab4d36"/>
 </g>
 ${ridge(
   [
     [1800, 594],
     [1685, 628],
     [1610, 638],
     [1549, 649],
     [1520, 648],
     [1477, 650],
     [1461, 676],
     [1428, 705],
     [1422, 735],
     [1392, 775],
     [1342, 787],
     [1318, 800],
   ],
   "#214953",
   5,
   0,
   true,
 )}
 ${repeat(50, () => {
   const x = 1560 + r() * 240;
   return tree(x, 657 - (x - 1560) * 0.23, 16 + r() * 75, "#214953");
 })}
 ${ridge(
   [
     [0, 570],
     [54, 595],
     [110, 654],
     [140, 655],
     [218, 696],
     [302, 746],
     [334, 782],
     [406, 795],
     [458, 821],
     [508, 832],
   ],
   "#123f4c",
   9,
   74,
   true,
 )}
 <g transform="translate(733 833)"><path d="M-26 0H24L16 8H-16Z" fill="#102e3b"/><path d="M-19 -4H0V-62ZM4 -53V-5H20Z" fill="#fff1c8"/><path d="M2 -69V2" stroke="#183e49" stroke-width="2"/><path d="M-18 13L18 14L-3 17L14 19L-14 22" fill="#143d4a" opacity=".4"/></g>
 ${ridge(
   [
     [1800, 621],
     [1720, 687],
     [1653, 752],
     [1577, 768],
     [1533, 802],
     [1470, 837],
     [1436, 869],
     [1375, 891],
     [1353, 912],
   ],
   "#153b46",
   9,
   88,
   true,
 )}
 ${ridge(
   [
     [0, 623],
     [76, 718],
     [115, 778],
     [220, 819],
     [244, 855],
     [332, 898],
     [401, 906],
     [465, 933],
     [499, 965],
   ],
   "#0b2b39",
   11,
   133,
   true,
 )}
 ${ridge(
   [
     [1800, 763],
     [1661, 821],
     [1605, 897],
     [1556, 903],
     [1437, 987],
     [1355, 1034],
     [1190, 1108],
   ],
   "#0a2733",
   14,
   97,
 )}
 ${ridge(
   [
     [0, 840],
     [144, 903],
     [257, 979],
     [363, 991],
     [512, 1056],
     [731, 1109],
   ],
   "#071e2c",
   13,
   95,
 )}
 </svg>`;
  const img = new Resvg(svg, { fitTo: { mode: "width", value: 2400 } });
  fs.writeFileSync("dist/coast.png", img.render().asPng());
}
