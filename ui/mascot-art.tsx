import { memo, type ReactNode } from "react";
import type { Mascot } from "../core/companion";

// Shared brushes and reusable parts of the six original Meu Muse illustrations.
// Mount once per new tab, even when the editor shows several characters.
export const MascotPaints = memo(function MascotPaints() {
  return (
    <svg aria-hidden="true" className="mascot-paints" width="0" height="0">
      <defs>
        <path
          id="oo-spark"
          d="M0 -12C1.6 -3.8 3.8 -1.5 12 0C3.8 1.4 1.6 3.8 0 12C-1.5 3.8 -3.8 1.4 -12 0C-3.8 -1.5 -1.5 -3.8 0 -12Z"
        />
        <path id="oo-moon" d="M9 -13A16 16 0 1 0 15 8A13.8 13.8 0 0 1 9 -13Z" />
        <linearGradient id="oo-gold" x1=".2" y1="0" x2=".7" y2="1">
          <stop stopColor="#fffbd0" />
          <stop offset=".3" stopColor="#ffd961" />
          <stop offset=".6" stopColor="#fd9036" />
          <stop offset="1" stopColor="#ffcb53" />
        </linearGradient>
        <linearGradient id="oo-night" x1=".2" y1="0" x2=".72" y2="1">
          <stop stopColor="#150e35" />
          <stop offset=".38" stopColor="#3b1b65" />
          <stop offset=".73" stopColor="#7d3aba" />
          <stop offset="1" stopColor="#ea68cd" />
        </linearGradient>
        <linearGradient id="oo-violet" x1=".24" y1="0" x2=".6" y2="1">
          <stop stopColor="#bb7be7" />
          <stop offset=".43" stopColor="#7934ae" />
          <stop offset="1" stopColor="#381765" />
        </linearGradient>
        <radialGradient id="oo-white" cx=".38" cy=".24" r=".75">
          <stop stopColor="#fffef0" />
          <stop offset=".55" stopColor="#fff4df" />
          <stop offset=".82" stopColor="#ffdbd6" />
          <stop offset="1" stopColor="#edacbd" />
        </radialGradient>
        <radialGradient id="oo-blush">
          <stop stopColor="#ff719e" stopOpacity=".76" />
          <stop offset="1" stopColor="#ff7da0" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="oo-light">
          <stop stopColor="#fffadc" stopOpacity=".94" />
          <stop offset=".34" stopColor="#ffd076" stopOpacity=".56" />
          <stop offset="1" stopColor="#ffaf57" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="oo-amethyst" x1=".32" y1="0" x2=".52" y2="1">
          <stop stopColor="#190e38" />
          <stop offset=".2" stopColor="#361052" />
          <stop offset=".56" stopColor="#6530bd" />
          <stop offset=".82" stopColor="#e574ff" />
          <stop offset="1" stopColor="#ffdbea" />
        </linearGradient>
        <linearGradient id="oo-amber" x1=".32" y1="0" x2=".52" y2="1">
          <stop stopColor="#370e32" />
          <stop offset=".35" stopColor="#a9331a" />
          <stop offset=".63" stopColor="#ef6514" />
          <stop offset=".84" stopColor="#ffb01d" />
          <stop offset="1" stopColor="#fff5a1" />
        </linearGradient>
        <linearGradient id="oo-ocean" x1=".32" y1="0" x2=".52" y2="1">
          <stop stopColor="#111031" />
          <stop offset=".34" stopColor="#123365" />
          <stop offset=".66" stopColor="#0683bd" />
          <stop offset=".87" stopColor="#16e3e5" />
          <stop offset="1" stopColor="#dcfff3" />
        </linearGradient>
        <linearGradient id="oo-rose" x1=".32" y1="0" x2=".52" y2="1">
          <stop stopColor="#480f39" />
          <stop offset=".3" stopColor="#781037" />
          <stop offset=".62" stopColor="#cb1350" />
          <stop offset=".85" stopColor="#fd528f" />
          <stop offset="1" stopColor="#ffcdce" />
        </linearGradient>
        <g id="oo-cheek">
          <ellipse rx="25" ry="12.5" fill="url(#oo-blush)" />
          <path
            d="m-7 2 3 -5m3 6 3 -5m4 5 3 -5"
            fill="none"
            stroke="#f96180"
            strokeWidth="1.25"
          />
        </g>
        <g id="oo-smile">
          <path
            d="M-12 -3Q-4 3 0 -4Q6 3 12 -3Q10 14 0 14Q-9 14 -12 -3Z"
            stroke="#6e2442"
            fill="#812347"
            strokeWidth="1.25"
          />
          <path d="M-9 5Q1 0 9 6Q5 13 0 13Q-6 13 -9 5Z" fill="#ff819a" />
        </g>
        <g id="oo-star">
          <path
            d="M0 -18 5 -5 17 0 5 5 0 18 -5 5 -17 0 -5 -5Z"
            fill="url(#oo-gold)"
            stroke="#823949"
            strokeWidth="1"
          />
          <path d="M0 -15 1 0 -13 0 -4 -4ZM0 1 13 0 4 4 0 14Z" fill="#fffece" />
          <path d="M0 -8 2 -2 8 0 2 2 0 8 -2 2 -8 0 -2 -2Z" fill="#fff8d7" />
        </g>
        <g id="oo-flower">
          <path
            id="oo-bloom"
            d="M0 2Q-17 -10 -6 -19L-1 -17L2 -21Q15 -19 8 -5Q4 1 0 2Z"
            fill="url(#oo-petal)"
            stroke="#ae4168"
            strokeWidth=".7"
          />
          <use href="#oo-bloom" transform="rotate(72)" />
          <use href="#oo-bloom" transform="rotate(144)" />
          <use href="#oo-bloom" transform="rotate(216)" />
          <use href="#oo-bloom" transform="rotate(288)" />
          <path
            d="M0 0 -2 -11M0 0 9 -4M0 0 7 7M0 0 -8 6M0 0 -10 -4"
            fill="none"
            stroke="#fff0a5"
            strokeWidth=".9"
          />
          <g fill="#ffe382">
            <circle r="3.6" />
            <circle cx="-2" cy="-11" r="1.3" />
            <circle cx="9" cy="-4" r="1.4" />
            <circle cx="7" cy="7" r="1.5" />
            <circle cx="-8" cy="6" r="1.4" />
            <circle cx="-10" cy="-4" r="1.3" />
          </g>
        </g>
        <linearGradient id="oo-petal" x1="0" y1="0" x2=".6" y2="1">
          <stop stopColor="#fff1dd" />
          <stop offset=".45" stopColor="#ffafca" />
          <stop offset="1" stopColor="#e34278" />
        </linearGradient>
        <radialGradient id="oo-fur" cx=".37" cy=".36" r=".74">
          <stop stopColor="#fff0e4" />
          <stop offset=".52" stopColor="#ffd7e9" />
          <stop offset=".81" stopColor="#ecaddf" />
          <stop offset="1" stopColor="#ae73c1" />
        </radialGradient>
        <linearGradient id="oo-tail" x1=".24" y1=".15" x2=".75" y2=".96">
          <stop stopColor="#ffefca" />
          <stop offset=".2" stopColor="#ffbce3" />
          <stop offset=".49" stopColor="#ca74ee" />
          <stop offset=".83" stopColor="#9c4fd9" />
          <stop offset="1" stopColor="#7438ae" />
        </linearGradient>
        <linearGradient id="oo-galaxy" x1=".22" y1="0" x2=".8" y2="1">
          <stop stopColor="#261148" />
          <stop offset=".43" stopColor="#66259a" />
          <stop offset=".68" stopColor="#c657ca" />
          <stop offset="1" stopColor="#ff9cc9" />
        </linearGradient>
        <g id="oo-cat-ear">
          <path
            d="M-5 8Q-34 -17 -27 -75Q-26 -88 -18 -87C-5 -85 26 -59 37 -31L41 -14Z"
            fill="url(#oo-fur)"
            stroke="#8e447e"
            strokeWidth="1.3"
          />
          <path
            d="M2 1C-13 -4 -28 -49 -21 -81C-3 -72 16 -43 26 -12Z"
            fill="url(#oo-galaxy)"
            stroke="#883b71"
            strokeWidth="1.15"
          />
          <path
            d="M-25 -68Q-27 -90 -16 -84L-2 -75Q-13 -81 -18 -81Q-24 -82 -25 -68Z"
            fill="#fff7bb"
          />
          <g fill="#fff4df">
            <use href="#oo-spark" transform="translate(-6 -47) scale(.83)" />
            <use href="#oo-spark" transform="translate(3 -27) scale(.38)" />
            <circle cx="-16" cy="-66" r=".85" />
            <circle cx="-16" cy="-30" r="1.2" />
            <circle cx="1" cy="-58" r="1.35" />
            <circle cx="9" cy="-38" r=".9" />
            <circle cx="-13" cy="-22" r=".7" />
          </g>
          <path
            d="M15 0Q-9 -1 -12 -19L-3 -17Q-13 -24 -12 -32Q-1 -32 7 -18L7 -27Q20 -25 20 -3Z"
            fill="url(#oo-fur)"
            stroke="#bd6da3"
            strokeWidth=".8"
          />
        </g>
        <g id="oo-cat-foot">
          <path
            d="M-16 0C-17 -19 15 -21 17 -2Q20 9 3 10Q-16 11 -16 0Z"
            fill="url(#oo-fur)"
            stroke="#a85c9b"
            strokeWidth="1.1"
          />
          <path
            d="M-6 2Q-7 6 -4 9M5 2Q4 6 6 9"
            fill="none"
            stroke="#a05a90"
            strokeWidth="1"
          />
        </g>
        <linearGradient id="oo-fire" x1=".3" y1="0" x2=".84" y2="1">
          <stop stopColor="#ffe48b" />
          <stop offset=".22" stopColor="#ffa447" />
          <stop offset=".54" stopColor="#ff6a26" />
          <stop offset=".86" stopColor="#cb302a" />
          <stop offset="1" stopColor="#95162c" />
        </linearGradient>
        <radialGradient id="oo-orange" cx=".33" cy=".17" r=".87">
          <stop stopColor="#ffca70" />
          <stop offset=".7" stopColor="#ff7627" />
          <stop offset="1" stopColor="#b42c25" />
        </radialGradient>
        <linearGradient id="oo-red" x1=".15" x2=".38" y2=".97">
          <stop stopColor="#fa6a43" />
          <stop offset=".5" stopColor="#cc1c20" />
          <stop offset="1" stopColor="#770f32" />
        </linearGradient>
        <g id="oo-comet">
          <path
            d="M-22 4Q-49 -39 -25 -99C-16 -124 16 -139 41 -128Q27 -124 26 -89Q39 -48 9 -10Q-3 -2 -22 4Z"
            fill="url(#oo-fire)"
            stroke="#8c3034"
            strokeWidth="1.8"
          />
          <path
            d="M-24 -99Q-6 -140 41 -128Q24 -124 26 -90L21 -101L15 -80L12 -89L-1 -72L1 -87L-15 -80L-9 -94Z"
            fill="url(#oo-white)"
          />
          <path
            d="M21 -88Q25 -30 -16 -6Q24 -22 27 -74Z"
            fill="#ad2131"
            opacity=".48"
          />
          <path
            d="M-26 -99Q-5 -136 37 -128"
            fill="none"
            stroke="#fff3b4"
            strokeWidth="3"
          />
          <path
            d="M-25 -65Q-17 -81 -5 -81L-15 -63L-11 -64Q-25 -46 -27 -25Z"
            fill="#ffd469"
            opacity=".53"
          />
        </g>
        <g id="oo-foxear">
          <path
            d="M-5 5C-20 -10 -35 -42 -37 -80Q-26 -89 5 -63Q38 -43 36 -24L39 -6Z"
            fill="url(#oo-orange)"
            stroke="#872e41"
            strokeWidth="1.7"
          />
          <path
            d="M-36 -80Q-20 -85 9 -61L-5 -66L-3 -58L-14 -61L-24 -45Z"
            fill="#532238"
          />
          <path
            d="M-28 -69Q-16 -2 13 -7L22 -31Q2 -58 -28 -69Z"
            fill="#7e2e43"
          />
          <path
            d="M12 -12Q-11 -15 -18 -51L-9 -46L-10 -54Q6 -50 9 -32L11 -41Q24 -35 24 -19Z"
            fill="url(#oo-white)"
          />
          <path
            d="M-36 -77Q-23 -86 3 -64"
            fill="none"
            stroke="#ffdb72"
            strokeWidth="2.6"
          />
        </g>
        <linearGradient id="oo-sea" x1=".27" y1="0" x2=".78" y2="1">
          <stop stopColor="#b7fbe3" />
          <stop offset=".35" stopColor="#5fd8d1" />
          <stop offset=".79" stopColor="#239cb4" />
          <stop offset="1" stopColor="#285688" />
        </linearGradient>
        <radialGradient id="oo-aqua" cx=".37" cy=".32" r=".71">
          <stop stopColor="#e0ffe6" />
          <stop offset=".48" stopColor="#99ebd9" />
          <stop offset=".85" stopColor="#50cbcb" />
          <stop offset="1" stopColor="#2283a2" />
        </radialGradient>
        <radialGradient id="oo-pearl" cx=".38" cy=".28" r=".76">
          <stop stopColor="#efffff" />
          <stop offset=".12" stopColor="#94fffe" />
          <stop offset=".47" stopColor="#23dbde" />
          <stop offset=".8" stopColor="#2a9be7" />
          <stop offset="1" stopColor="#c0f8fc" />
        </radialGradient>
        <linearGradient id="oo-fin" x1=".29" y1="0" x2=".6" y2="1">
          <stop stopColor="#347da6" />
          <stop offset=".42" stopColor="#59c4cc" />
          <stop offset=".82" stopColor="#a9f5df" />
          <stop offset="1" stopColor="#fff8c5" />
        </linearGradient>
        <g id="oo-wing">
          <path
            d="M10 5Q-17 -44 -37 -39Q-77 -32 -95 14Q-66 -3 -53 25Q-33 1 -24 29L6 26Z"
            fill="url(#oo-fin)"
            stroke="#265a78"
            strokeWidth="2"
          />
          <path
            d="M-53 23Q-54 -1 -37 -35Q-25 -5 -24 26M-37 -36Q-67 -25 -92 11"
            fill="none"
            stroke="#377998"
            strokeWidth="1.5"
          />
          <path
            d="M5 11Q-19 -37 -37 -34Q-59 -32 -83 -8Q-30 -75 6 -8Z"
            fill="#9ae7dc"
            stroke="#216b84"
            strokeWidth="1.6"
          />
          <path
            d="M-94 13Q-60 -40 -37 -41Q-16 -43 2 -16"
            fill="none"
            stroke="#ffedac"
            strokeWidth="2.1"
          />
          <g fill="#eafffc">
            <circle cx="-34" cy="-7" r="1" />
            <circle cx="-59" cy="-7" r="1.3" />
            <circle cx="-65" cy="-2" r="1" />
          </g>
        </g>
        <g id="oo-horn">
          <path
            d="M-13 7Q-23 -11 -10 -28Q0 -42 -4 -50Q14 -43 12 -29C13 -19 4 -16 9 -3Q1 10 -13 7Z"
            fill="url(#oo-white)"
            stroke="#964b58"
            strokeWidth="1.4"
          />
          <path
            d="M-15 -9Q-7 -16 6 -11M-10 -26Q-3 -29 9 -22M-4 -38Q4 -38 11 -33"
            fill="none"
            stroke="#d29075"
            strokeWidth="1.4"
          />
          <path d="M-13 -17Q-11 -23 -6 -28" stroke="#fffbd0" strokeWidth="3" />
        </g>
        <g id="oo-frill">
          <path
            d="M2 -17Q-16 -13 -33 -28Q-33 -18 -23 -11L-46 -12Q-29 -3 -28 9L-37 17Q-21 13 -13 30L0 18Z"
            fill="url(#oo-fin)"
            stroke="#276585"
            strokeWidth="1.5"
          />
          <path
            d="M-25 -9L-4 7L-29 10M-4 7L-15 24"
            stroke="#3b8c9f"
            strokeWidth="1.2"
            fill="none"
          />
        </g>
        <radialGradient id="oo-pink" cx=".4" cy=".26" r=".82">
          <stop stopColor="#fff5ea" />
          <stop offset=".4" stopColor="#ffd8e7" />
          <stop offset=".83" stopColor="#ffacca" />
          <stop offset="1" stopColor="#d76fa5" />
        </radialGradient>
        <linearGradient id="oo-coral" x1=".66" y1=".86" x2=".21" y2="0">
          <stop stopColor="#ce2e6a" />
          <stop offset=".44" stopColor="#ff5484" />
          <stop offset=".8" stopColor="#ffa190" />
          <stop offset="1" stopColor="#fff9ae" />
        </linearGradient>
        <radialGradient id="oo-bubble" cx=".43" cy=".48" r=".53">
          <stop stopColor="#c175ff" stopOpacity=".04" />
          <stop offset=".67" stopColor="#c0a4fc" stopOpacity=".27" />
          <stop offset=".87" stopColor="#ffb2d8" stopOpacity=".76" />
          <stop offset="1" stopColor="#fff9cf" />
        </radialGradient>
        <g id="oo-pop">
          <circle
            r="12"
            fill="url(#oo-bubble)"
            stroke="#ffddec"
            strokeWidth=".8"
          />
          <path
            d="M-7 -5Q-4 -10 1 -9"
            stroke="white"
            strokeWidth="2.4"
            fill="none"
          />
          <circle fill="#fff4d9" cx="6.5" cy="6" r="1.8" />
        </g>
        <g id="oo-gill">
          <path
            d="M0 7Q-36 15 -54 -7L-49 -5Q-68 -17 -60 -37Q-57 -26 -50 -25Q-56 -36 -51 -42Q-44 -22 -35 -23L-39 -34Q-21 -10 -10 -15L-16 -20Q-5 -18 3 -10Z"
            fill="url(#oo-coral)"
            stroke="#c45382"
            strokeWidth="1.3"
          />
          <path d="M3 -4Q-40 -1 -56 -29Q-42 -3 2 1Z" fill="#ffd3db" />
          <path
            d="M-58 -37Q-61 -18 -43 -8"
            fill="none"
            stroke="#ffdeb5"
            strokeWidth="2"
          />
        </g>
        <g id="oo-plume">
          <path
            d="M0 4Q-25 25 -32 60L-25 55L-28 64L-9 54L-12 63Q13 54 24 29L22 1Z"
            fill="url(#oo-indigo)"
            stroke="#261347"
            strokeWidth="1.6"
          />
          <path
            d="M-28 57Q-10 43 -3 21Q-9 42 -22 52M-13 53Q6 37 12 19Q7 41 -13 53"
            fill="#8e67d2"
          />
          <circle cx="-11" cy="33" r="1.8" fill="#ffdfaf" />
          <use
            href="#oo-spark"
            transform="translate(0 45) scale(.28)"
            fill="#f3c5ff"
          />
        </g>
        <radialGradient id="oo-indigo" cx=".27" cy=".18" r=".93">
          <stop stopColor="#986ad3" />
          <stop offset=".52" stopColor="#573998" />
          <stop offset=".85" stopColor="#2f215c" />
          <stop offset="1" stopColor="#151335" />
        </radialGradient>
        <linearGradient id="oo-pager" x1=".2" y1="0" x2=".8" y2="1">
          <stop stopColor="#ffe493" />
          <stop offset=".6" stopColor="#fff1cb" />
          <stop offset="1" stopColor="#db8152" />
        </linearGradient>
        <linearGradient id="oo-book" x1=".2" x2=".5" y2="1">
          <stop stopColor="#90304c" />
          <stop offset=".6" stopColor="#4d1c3f" />
          <stop offset="1" stopColor="#3b1945" />
        </linearGradient>
        <linearGradient id="oo-shell" x1=".15" x2=".67" y2="1">
          <stop stopColor="#ffedcf" />
          <stop offset=".21" stopColor="#fff8ff" />
          <stop offset=".53" stopColor="#f7e2f8" />
          <stop offset=".77" stopColor="#d2a3ef" />
          <stop offset="1" stopColor="#7863b3" />
        </linearGradient>
        <linearGradient id="oo-glass" x1=".25" y1="0" x2=".7" y2="1">
          <stop stopColor="#5a4279" />
          <stop offset=".31" stopColor="#241c4e" />
          <stop offset=".6" stopColor="#150f37" />
          <stop offset="1" stopColor="#48215b" />
        </linearGradient>
        <linearGradient id="oo-neon" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#fff4ff" />
          <stop offset=".24" stopColor="#ff9bfa" />
          <stop offset=".63" stopColor="#d558ff" />
          <stop offset="1" stopColor="#755aff" />
        </linearGradient>
        <g id="oo-headphone">
          <rect
            x="-13"
            y="-32"
            width="34"
            height="64"
            rx="17"
            fill="url(#oo-shell)"
            stroke="#48215b"
            strokeWidth="2"
          />
          <ellipse
            cx="-7"
            cy="0"
            rx="16"
            ry="28"
            fill="url(#oo-violet)"
            stroke="#7032a9"
            strokeWidth="2"
          />
          <ellipse
            cx="-10"
            rx="12"
            ry="22"
            fill="#342158"
            stroke="#f989fc"
            strokeWidth="3"
          />
          <path
            d="M-18 -1Q-15 -18 -9 -17"
            stroke="#fffaf6"
            strokeWidth="2.6"
            fill="none"
          />
          <ellipse cx="-10" rx="5" ry="10" fill="#ba66ef" opacity=".72" />
        </g>
        <path
          id="oo-heart"
          d="M0 12L-14 0C-26 -14 -8 -26 0 -14C8 -26 26 -14 14 0Z"
        />
        <path
          id="oo-digieye"
          d="M-15 6L-15 -1H-10V-6H-4V-10H5V-6H11V0H16V7H10V2H5V-2H-4V2H-9V6Z"
        />
      </defs>
    </svg>
  );
});

function Eyes({
  color,
  at,
}: {
  color: string;
  at: [number, number, number, number, number];
}) {
  const [x, y, x2, y2, k] = at;
  return (
    <>
      {[false, true].map((right) => (
        <g
          key={Number(right)}
          transform={
            "translate(" +
            (right ? x2 : x) +
            " " +
            (right ? y2 : y) +
            ") scale(" +
            (right ? -k : k) +
            " " +
            k +
            ")"
          }
        >
          <g className="blink">
            <path
              fill="#381333"
              d="M-18 -8C-17 -14 -14 -18 -9 -21Q6 -31 18 -14Q21 -9 23 -7Q19 -8 16 -12Q22 -3 18 10Q13 20 0 20Q-13 20 -18 12Q-20 8 -26 8L-20 4Q-21 -3 -18 -8Z"
            />
            <path
              d="M-17 3Q-16 -15 -4 -19C12 -24 23 -2 16 11Q12 19 0 19C-8 19 -18 16 -17 3Z"
              fill="#fff6ef"
            />
            <g className={right ? "aim mirrored" : "aim"}>
              <ellipse
                className="iris"
                rx="15.1"
                ry="18.7"
                fill={"url(#oo-" + color + ")"}
                stroke="#341236"
                strokeWidth=".9"
              />
              <ellipse cy="-4" rx="8" ry="12.7" fill="#1d0a34" opacity=".65" />
              <path
                d="M-13 5Q2 -2 13 7Q8 19 -3 18Q-12 17 -13 5Z"
                fill="#ffe5d5"
                opacity=".21"
              />
              <path
                d="M-8 13Q-2 20 7 14"
                stroke="#fff3cf"
                opacity=".64"
                strokeWidth="2"
                fill="none"
              />
              <ellipse
                cx="-6"
                cy="-10.6"
                rx="6"
                ry="2.3"
                transform="rotate(-24 -6 -11)"
                opacity=".28"
                fill="#f2c8ff"
              />
              <use
                href="#oo-spark"
                transform="translate(5 -7) rotate(-11) scale(.57)"
                fill="#fffff4"
              />
              <circle cx="-8" cy="5" r="2.65" fill="#ffeefd" />
              <circle cx="10" cy="7" r="1.7" fill="#fff3ce" />
              <use
                href="#oo-spark"
                transform="translate(2 5) scale(.27)"
                fill="#ffe7fc"
              />
            </g>
            <path
              d="M-20 -4Q-18 -20 -3 -22Q10 -25 19 -10C9 -21 0 -20 -6 -18Q-15 -15 -20 -4Z"
              fill="#2e0c2c"
            />
            <path d="M-17 -10Q-21 -9 -24 -14Q-23 -7 -19 -7Z" fill="#321335" />
          </g>
          <path
            className="closed-eye"
            d="M-18 4Q0 -13 17 4"
            fill="none"
            stroke="#3c1337"
            strokeWidth="4.5"
          />
        </g>
      ))}
    </>
  );
}

// A layer is an independent SVG viewport. Walking limbs and accessories can
// be composited without rebuilding the geometry of the entire drawing.
function Layer({
  name,
  pivot,
  children,
}: {
  name?: string;
  pivot?: [number, number];
  children: ReactNode;
}) {
  return (
    <svg
      className={name ? "mascot-layer " + name : "mascot-layer"}
      style={
        pivot
          ? { transformOrigin: pivot[0] / 3 + "% " + pivot[1] / 3 + "%" }
          : undefined
      }
      viewBox="0 0 300 300"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

function Nox() {
  return (
    <>
      <Layer>
        {" "}
        <path
          d="M110 156Q47 178 28 262L45 253L38 269Q59 269 75 253L69 261Q100 269 150 268Q192 271 226 264L221 252Q243 269 261 266L255 251L273 257Q267 187 193 154Z"
          fill="url(#oo-indigo)"
          stroke="#200e39"
          strokeWidth="2"
        />
      </Layer>
      <Layer name="plume" pivot={[64, 208]}>
        {" "}
        <g transform="translate(54 200)">
          <g>
            <use href="#oo-plume" />
          </g>
        </g>
      </Layer>
      <Layer name="plume far" pivot={[238, 208]}>
        {" "}
        <g transform="translate(248 200) scale(-1 1)">
          <g>
            <use href="#oo-plume" />
          </g>
        </g>
      </Layer>
      <Layer>
        {" "}
        <path
          d="M50 207Q94 142 152 175Q203 144 251 212Q199 180 154 224Q90 181 50 207Z"
          fill="url(#oo-violet)"
          stroke="#ffb863"
          strokeWidth="2"
        />
        <path
          d="M79 188L129 242L151 249L226 191Q188 169 148 192L117 181Z"
          fill="url(#oo-indigo)"
        />
      </Layer>
      <span className="mascot-parts head">
        <Layer>
          {" "}
          <g transform="rotate(5 149 123)">
            <path
              d="M74 98C40 56 60 27 121 34Q182 31 218 62Q298 136 250 155Q232 168 200 162Z"
              fill="url(#oo-night)"
              stroke="#f6999e"
              strokeWidth="1.5"
            />
            <path
              d="M78 97Q71 87 67 67Q96 84 141 76Q195 63 225 100Q232 127 245 123Q244 139 227 143L238 146Q234 159 213 158L222 165Q198 187 145 187Q102 185 78 161L83 156Q63 151 58 141L69 138Q57 134 55 122Q64 129 72 115Z"
              fill="url(#oo-indigo)"
              stroke="#28113b"
              strokeWidth="1.6"
            />
            <path
              d="M144 115Q163 80 209 103C201 110 210 112 216 111C224 135 212 164 181 168L184 173L159 172L151 180L144 173L138 180L131 173Q99 173 82 147L89 150Q73 134 80 111L90 112Q81 105 82 98Q123 85 144 115Z"
              fill="url(#oo-shell)"
              stroke="#b289c9"
              strokeWidth="1.2"
            />
            <path
              d="M136 115Q110 91 79 104Q104 84 125 95L119 91Q137 96 145 115Q168 86 202 103Q173 98 155 124L145 134Z"
              fill="url(#oo-violet)"
              opacity=".86"
            />
            <Eyes color="amber" at={[113, 135, 181, 134, 1.15]} />
            <path
              d="M137 151Q147 139 156 149L147 165Z"
              fill="url(#oo-gold)"
              stroke="#79314c"
              strokeWidth="1.2"
            />
            <path d="M144 151L148 146L150 156Z" fill="#fff0b5" />
          </g>
        </Layer>
        <Layer name="witch-hat" pivot={[141, 91]}>
          {" "}
          <g transform="rotate(5 149 123)">
            {" "}
            <path
              d="M75 74Q93 40 148 14C181 -1 211 11 217 29Q251 45 247 70Q244 81 233 85Q238 70 218 59L205 54L222 102Q131 79 75 74Z"
              fill="url(#oo-indigo)"
              stroke="#462153"
              strokeWidth="1.8"
            />
            <path
              d="M91 61Q134 2 190 12Q151 18 128 58Z"
              fill="#9857c3"
              opacity=".61"
            />
            <path
              d="M180 17Q203 12 206 56L210 75L199 58Q192 38 180 17ZM214 31Q247 57 237 74Q238 56 221 54Z"
              fill="#24103f"
              opacity=".7"
            />
            <path
              d="M75 63Q137 39 205 77L220 106L68 80Z"
              fill="url(#oo-violet)"
              stroke="#ffd382"
              strokeWidth="1.55"
            />
            <path
              d="M30 78Q46 34 118 62Q223 92 260 132Q275 148 249 156Q267 139 225 123Q148 88 94 84Q52 81 47 109Q26 99 30 78Z"
              stroke="#543073"
              strokeWidth="1.7"
              fill="url(#oo-indigo)"
            />
            <path
              d="M36 68Q59 44 106 63Q208 89 255 130"
              stroke="#ffbf6a"
              strokeWidth="2.2"
              fill="none"
            />
            <path
              d="M137 20Q181 1 204 17"
              stroke="#ffc193"
              strokeWidth="2.6"
              fill="none"
            />
            <use
              href="#oo-moon"
              transform="translate(170 55) rotate(-4) scale(1.34)"
              fill="url(#oo-gold)"
              stroke="#74264b"
              strokeWidth="1"
            />
            <use
              href="#oo-spark"
              transform="translate(182 49) scale(.55)"
              fill="#fff7ad"
            />
            <use
              href="#oo-spark"
              transform="translate(58 71) scale(.42)"
              fill="#ffd09d"
            />
            <circle cx="72" cy="66" r="1.5" fill="#ffe0ab" />
          </g>
        </Layer>
      </span>
      <Layer>
        {" "}
        <use href="#oo-star" transform="translate(151 190) scale(.86)" />
      </Layer>
      <span className="mascot-parts book">
        <Layer>
          {" "}
          <path
            d="M65 209Q100 190 151 224Q190 193 234 209L221 266Q191 258 151 281Q113 258 83 269Z"
            fill="url(#oo-pager)"
            stroke="#70263e"
            strokeWidth="1.6"
          />
          <path
            d="M66 209Q103 200 151 226Q188 200 234 209M75 212Q90 204 143 226M157 224Q200 205 225 212"
            fill="none"
            stroke="#d18051"
            strokeWidth="1"
          />
          <path
            d="M65 211Q118 207 151 231Q184 209 235 211L222 268Q195 263 151 280Q111 265 80 269Z"
            fill="url(#oo-book)"
            stroke="#ffb064"
            strokeWidth="2.4"
          />
          <path
            d="M72 217Q105 214 141 234L142 273Q111 259 85 263ZM159 234Q195 214 228 217L216 262Q189 261 159 273Z"
            stroke="#e98d4b"
            strokeWidth="1.3"
            fill="none"
          />
          <path
            d="M145 238Q150 242 156 237M145 262Q150 266 156 261"
            stroke="#efae64"
            strokeWidth="2"
            fill="none"
          />
          <circle
            cx="189"
            cy="241"
            r="12"
            fill="none"
            stroke="#d98b47"
            strokeWidth="1.4"
          />
          <use href="#oo-star" transform="translate(189 241) scale(.56)" />
          <use
            href="#oo-moon"
            transform="translate(108 240) rotate(7) scale(.6)"
            fill="#ffd780"
          />
        </Layer>
        <Layer name="page-flip" pivot={[151, 227]}>
          {" "}
          <path
            d="M151 230Q178 190 222 194L213 204Q175 207 151 230Z"
            fill="#ffefd6"
            stroke="#cc8554"
            strokeWidth="1"
          />
        </Layer>
      </span>
      <Layer>
        {" "}
        <g fill="url(#oo-indigo)" stroke="#2c1540" strokeWidth="1.6">
          <path d="M86 198Q105 177 125 198Q132 213 118 207Q115 214 105 208Q99 216 90 209Q80 209 86 198Z" />
          <path d="M215 198Q199 178 176 198Q169 213 183 207Q188 214 197 208Q205 216 210 209Q222 213 215 198Z" />
        </g>
      </Layer>
      <Layer name="foot-near">
        {" "}
        <g fill="url(#oo-gold)" stroke="#762344" strokeWidth="1.2">
          {" "}
          <path d="M101 271Q84 272 84 260Q83 252 91 257Q95 244 103 256Q112 251 111 265Z" />{" "}
        </g>
      </Layer>
      <Layer name="foot-far">
        {" "}
        <g fill="url(#oo-gold)" stroke="#762344" strokeWidth="1.2">
          {" "}
          <path d="M198 271Q214 274 215 261Q215 252 208 256Q204 245 196 256Q186 252 187 265Z" />{" "}
        </g>
      </Layer>
      <Layer name="magic">
        {" "}
        <g>
          <use
            href="#oo-spark"
            transform="translate(127 181) scale(.51)"
            fill="#fff8c9"
          />
          <use
            href="#oo-spark"
            transform="translate(170 169) scale(.34)"
            fill="#fff6b5"
          />
        </g>
      </Layer>
    </>
  );
}

function Lume() {
  return (
    <>
      <Layer name="tail-cat" pivot={[168, 261]}>
        {" "}
        <path
          d="M152 257Q178 256 183 218C185 182 218 139 251 160Q245 160 242 165Q261 157 271 169L265 170Q294 184 282 217Q279 201 270 201C253 265 223 287 169 274Z"
          fill="url(#oo-tail)"
          stroke="#853c7c"
          strokeWidth="1.7"
        />
        <path
          d="M185 219Q189 169 231 158L220 170Q235 158 248 159Q236 163 231 177Q251 161 270 169Q253 169 242 181L260 176Q234 182 213 224Q215 211 222 199Q202 212 190 246Z"
          fill="#ffe8eb"
          opacity=".67"
        />
        <path
          d="M187 266Q223 260 239 230Q237 243 230 250Q256 239 265 210Q247 278 181 273Z"
          fill="#6826a6"
          opacity=".33"
        />
        <path
          d="M195 192Q213 157 236 158M250 171Q269 163 281 189"
          fill="none"
          stroke="#fff2c5"
          strokeWidth="2.4"
        />
      </Layer>
      <Layer>
        {" "}
        <path
          d="M80 204Q60 247 77 266Q85 278 125 278Q188 286 199 253C211 224 181 208 180 184Q120 153 92 177Z"
          fill="url(#oo-fur)"
          stroke="#8f4889"
          strokeWidth="1.7"
        />
        <ellipse
          cx="130"
          cy="236"
          rx="35"
          ry="41"
          fill="#fff0e5"
          opacity=".7"
        />
        <path
          d="M166 209Q185 234 158 275L171 274Q194 245 182 220L176 227Z"
          fill="#b56ec3"
          opacity=".48"
        />
      </Layer>
      <Layer name="foot-near">
        <use href="#oo-cat-foot" x="96" y="266" />
      </Layer>
      <Layer name="foot-far">
        <use href="#oo-cat-foot" x="169" y="266" />
      </Layer>
      <Layer>
        {" "}
        <path
          d="M155 211Q171 230 158 255Q153 266 141 268L120 267Q125 243 128 230"
          fill="url(#oo-fur)"
          stroke="#ae5b9e"
          strokeWidth="1.25"
        />
        <use href="#oo-cat-foot" transform="translate(135 268) scale(1.15)" />
        <g className="clasp">
          <path
            d="M79 179Q125 199 180 172L184 195L144 240Q97 216 77 193Z"
            fill="url(#oo-violet)"
            stroke="#421344"
            strokeWidth="2"
          />
          <path
            d="M84 187Q126 204 181 178L175 191Q118 211 87 195ZM146 235L158 209L178 195Z"
            fill="#351144"
            opacity=".66"
          />
          <path
            d="M96 202L140 232L171 201Q154 218 143 221Z"
            fill="#d578f4"
            opacity=".58"
          />
          <use href="#oo-star" transform="translate(143 213) scale(.93)" />
        </g>
      </Layer>
      <Layer name="head" pivot={[133, 173]}>
        {" "}
        <g transform="rotate(-7 132 124)">
          <g transform="translate(71 104) rotate(-5)">
            <g className="ear-left">
              <use href="#oo-cat-ear" />
            </g>
          </g>
          <g transform="translate(198 97) scale(-1 1) rotate(-8)">
            <g className="ear-right">
              <use href="#oo-cat-ear" />
            </g>
          </g>
          <path
            d="M60 96Q79 66 105 65Q121 48 148 60Q181 57 211 96Q216 104 228 94Q227 107 217 112Q224 126 238 122Q236 132 222 139Q231 142 237 153Q226 149 217 155Q212 184 151 191L140 195L133 192L117 195L119 192Q61 185 54 156L33 161Q37 151 48 143Q32 141 25 127Q41 132 46 118L40 119Q54 109 58 95Z"
            fill="url(#oo-fur)"
            stroke="#8e4780"
            strokeWidth="1.55"
          />
          <path
            d="M31 129Q52 132 57 106Q64 74 103 66Q76 70 62 100L67 101Q49 130 31 129ZM38 156Q52 142 69 144Q56 152 38 156Z"
            fill="#fff3c9"
          />
          <path
            d="M185 177Q209 167 217 152Q210 178 151 189L138 193L134 191L118 193L123 190Q94 190 76 176Q121 188 150 181L144 185Z"
            fill="#ba77b8"
            opacity=".5"
          />
          <path
            d="M99 68Q106 40 131 41L122 54Q148 33 166 59Q182 59 180 85L171 80Q173 94 152 100Q160 89 155 78Q146 111 120 97Q136 95 135 80Q130 59 97 88Z"
            fill="url(#oo-fur)"
            stroke="#ad5a9a"
            strokeWidth="1.1"
          />
          <path
            d="M96 85Q108 60 125 69Q136 70 136 85Q126 65 96 85ZM129 98Q152 92 150 67Q163 88 140 98Z"
            fill="#d37eba"
            opacity=".7"
          />
          <path
            d="M100 77Q112 44 134 55M135 47Q157 36 164 58"
            stroke="#fff0cf"
            strokeWidth="2.6"
            fill="none"
          />
          <path
            d="M76 104Q84 98 92 101M167 99Q176 96 182 103"
            fill="none"
            stroke="#8d4176"
            strokeWidth="1.6"
          />
          <use href="#oo-cheek" transform="translate(76 151) rotate(-8)" />
          <use href="#oo-cheek" transform="translate(188 150) scale(-1 1)" />
          <Eyes color="amethyst" at={[94, 130, 169, 129, 1.08]} />
          <path
            d="M125 139Q132 135 139 139Q136 146 132 145Q127 143 125 139Z"
            fill="#431832"
          />
          <path
            d="M132 146Q124 158 117 148M132 146Q140 157 147 147"
            fill="none"
            stroke="#431832"
            strokeWidth="2"
          />
        </g>
      </Layer>
      <Layer name="wave-paw" pivot={[97, 222]}>
        {" "}
        <path
          d="M101 231C81 245 61 208 49 192C29 161 66 146 79 172Q89 189 104 205C112 217 109 225 101 231Z"
          fill="url(#oo-fur)"
          stroke="#a85d98"
          strokeWidth="1.55"
        />
        <path
          d="M46 178Q48 160 65 162"
          stroke="#fff0c1"
          strokeWidth="3"
          fill="none"
        />
        <g
          transform="translate(65 183) rotate(-35)"
          fill="#f95e9d"
          stroke="#b52d68"
          strokeWidth=".85"
        >
          <ellipse cy="5" rx="9.3" ry="8.6" />
          <ellipse cx="-11" cy="-4" rx="3.5" ry="4.2" />
          <ellipse cx="-4.6" cy="-10" rx="3.9" ry="4.2" />
          <ellipse cx="4.4" cy="-10" rx="3.9" ry="4.2" />
          <ellipse cx="11" cy="-4" rx="3.5" ry="4.2" />
          <path
            d="M-6 4Q-4 1 1 1"
            fill="none"
            stroke="#ffc1cd"
            strokeWidth="1.3"
          />
        </g>
      </Layer>
    </>
  );
}

function Kitsu() {
  return (
    <>
      <Layer name="fan high" pivot={[187, 223]}>
        {" "}
        <g transform="translate(187 223) rotate(1) scale(1.07 1.3)">
          <g>
            <use href="#oo-comet" />
          </g>
        </g>
      </Layer>
      <Layer name="fan mid" pivot={[198, 254]}>
        {" "}
        <g transform="translate(198 254) rotate(21) scale(1.02 1.15)">
          <g>
            <use href="#oo-comet" />
          </g>
        </g>
      </Layer>
      <Layer name="fan low" pivot={[164, 270]}>
        {" "}
        <g transform="translate(164 270) rotate(46) scale(.93 .94)">
          <g>
            <use href="#oo-comet" />
          </g>
        </g>
      </Layer>
      <Layer>
        {" "}
        <path
          d="M81 181C89 214 44 230 71 263L71 266Q96 282 119 272Q178 285 184 254Q188 238 179 220L181 223Q166 203 153 178Z"
          fill="url(#oo-orange)"
          stroke="#792038"
          strokeWidth="1.8"
        />
        <path
          d="M75 239Q59 257 79 271L80 260L91 241Q119 220 151 241Q172 246 166 269Q190 257 170 236Q125 201 75 239Z"
          fill="url(#oo-white)"
        />
      </Layer>
      <Layer name="foot-near">
        {" "}
        <g fill="url(#oo-white)" stroke="#9c4046" strokeWidth="1.4">
          {" "}
          <path d="M82 252Q64 260 79 272Q103 280 107 268Q101 245 82 252Z" />{" "}
        </g>
      </Layer>
      <Layer name="foot-far">
        {" "}
        <g fill="url(#oo-white)" stroke="#9c4046" strokeWidth="1.4">
          {" "}
          <path d="M153 250Q137 250 143 274Q169 281 175 262Q170 250 153 250Z" />{" "}
        </g>
      </Layer>
      <Layer>
        {" "}
        <path
          d="M96 207Q85 230 98 254L103 271Q112 280 123 274L128 272Q145 283 150 265Q148 254 157 236Q161 221 151 207Z"
          fill="url(#oo-orange)"
          stroke="#8b2d40"
          strokeWidth="1.6"
        />
        <path
          d="M103 270L96 245L105 252L110 246L115 255L122 254L123 271L129 252L134 257L141 245L142 253L151 247L149 267Q145 282 124 274Q109 279 103 270Z"
          fill="#642339"
        />
        <path
          d="M91 193Q91 218 104 224L103 217Q109 233 121 243L121 238L127 246Q140 233 142 221L143 226Q165 209 151 194Z"
          fill="url(#oo-white)"
          stroke="#fcb875"
          strokeWidth="1.3"
        />
      </Layer>
      <Layer name="head" pivot={[120, 173]}>
        {" "}
        <g transform="rotate(-7 120 136)">
          <g transform="translate(59 105) rotate(-1)">
            <g className="ear-left">
              <use href="#oo-foxear" />
            </g>
          </g>
          <g transform="translate(179 100) scale(-1 1)">
            <g className="ear-right">
              <use href="#oo-foxear" />
            </g>
          </g>
          <path
            d="M47 99Q59 73 87 70L77 59Q89 57 99 66L94 54Q114 51 128 64Q171 57 194 95Q204 106 218 97Q217 108 202 113Q208 126 224 124L204 142L213 146Q195 157 180 159L184 165Q162 188 119 189Q78 191 52 172L57 163Q35 166 23 159Q33 144 36 142Q17 135 16 125Q32 127 40 116Q28 112 24 99Q40 107 47 99Z"
            fill="url(#oo-orange)"
            stroke="#873043"
            strokeWidth="1.6"
          />
          <path
            d="M24 159Q42 137 62 129Q70 90 109 80L118 69L131 80Q179 81 181 124Q192 143 221 125Q212 138 199 142L211 146Q194 155 177 159L183 165Q148 192 111 188Q83 186 54 172L62 159Q37 165 24 159Z"
            fill="url(#oo-white)"
          />
          <path
            d="M30 157L61 143L43 158L69 150L56 170L76 169Q125 197 183 164Q149 194 109 187Q74 184 54 172L60 161Z"
            fill="#f7b9b5"
            opacity=".58"
          />
          <path
            d="M108 83Q111 73 117 70Q127 77 122 89L117 103ZM109 100Q94 96 88 84Q103 84 109 100ZM126 100Q132 86 144 84Q139 95 126 100Z"
            fill="#e03529"
          />
          <path
            d="M73 109Q79 100 90 105M147 103Q158 99 164 107"
            fill="none"
            stroke="#e4642f"
            strokeWidth="2.8"
          />
          <use href="#oo-cheek" transform="translate(63 154) scale(.82)" />
          <use
            href="#oo-cheek"
            transform="translate(172 151) scale(-.85 .77)"
          />
          <Eyes color="amber" at={[83, 135, 154, 133, 1.04]} />
          <use href="#oo-smile" transform="translate(119 158) scale(1.13)" />
          <path d="M113 149Q118 145 125 149Q121 159 113 149Z" fill="#612139" />
          <path
            d="M49 98Q73 65 95 69L81 61Q88 64 104 65L98 55Q104 55 109 58"
            stroke="#ffe893"
            fill="none"
            strokeWidth="1.8"
          />
        </g>
      </Layer>
      <Layer>
        {" "}
        <path
          d="M80 186Q111 206 168 179"
          stroke="#721834"
          strokeWidth="11"
          fill="none"
        />
        <path
          d="M80 185Q111 205 168 178"
          stroke="#e03932"
          strokeWidth="6"
          strokeDasharray="5 4"
          fill="none"
        />
      </Layer>
      <Layer name="bell" pivot={[117, 192]}>
        {" "}
        <circle
          cx="125"
          cy="205"
          r="15"
          fill="url(#oo-gold)"
          stroke="#75213a"
          strokeWidth="1.4"
        />
        <path
          d="M111 201Q128 194 139 202"
          stroke="#ab4b20"
          strokeWidth="2.4"
          fill="none"
        />
        <path d="M125 206L125 218" stroke="#5e2131" strokeWidth="2.6" />
        <circle cx="125" cy="207" r="3.6" fill="#522136" />
        <ellipse cx="121" cy="194" rx="4" ry="2" fill="#ffffd7" />
        <path
          d="M84 194Q71 216 74 232L82 229L85 234L91 230Q83 217 88 196Z"
          fill="url(#oo-red)"
          stroke="#812735"
          strokeWidth="1.3"
        />
        <circle cx="86" cy="192" r="10" fill="url(#oo-red)" stroke="#81363b" />
        <path
          d="M80 185L92 198M92 185L81 198"
          stroke="#f15a33"
          strokeWidth="2"
        />
      </Layer>
    </>
  );
}

function Sora() {
  return (
    <>
      <span className="mascot-parts float-soar">
        <Layer name="sea-tail" pivot={[166, 244]}>
          {" "}
          <path
            d="M124 212Q122 244 155 261Q201 292 233 249L241 222Q218 251 197 250Q165 246 177 200Z"
            fill="url(#oo-sea)"
            stroke="#225582"
            strokeWidth="1.5"
          />
          <path d="M146 237Q169 277 216 261Q168 290 129 233Z" fill="#ffe8be" />
          <path
            d="M207 255Q212 236 223 231C230 208 252 224 260 198Q270 219 251 233Q260 230 266 222Q264 249 239 251L245 254Q228 263 207 255Z"
            fill="url(#oo-fin)"
            stroke="#335d82"
            strokeWidth="1.4"
          />
          <path
            d="M216 255Q244 243 254 224M225 254L249 246"
            stroke="#f2f9be"
            strokeWidth="1.6"
            fill="none"
          />
        </Layer>
        <Layer name="swing-wing" pivot={[107, 174]}>
          {" "}
          <g transform="translate(107 174) rotate(11)">
            <g>
              <use href="#oo-wing" />
            </g>
          </g>
        </Layer>
        <Layer name="swing-wing far" pivot={[190, 174]}>
          {" "}
          <g transform="translate(190 174) scale(-1 1) rotate(9)">
            <g>
              <use href="#oo-wing" />
            </g>
          </g>
        </Layer>
        <Layer>
          {" "}
          <path
            d="M113 150C126 186 88 211 130 239Q146 253 163 252Q193 243 188 195Q184 177 168 145Z"
            fill="url(#oo-sea)"
            stroke="#21527a"
            strokeWidth="1.75"
          />
          <path
            d="M115 170Q96 241 158 259L175 257Q144 221 156 192Z"
            fill="url(#oo-white)"
            stroke="#b79083"
            strokeWidth="1.1"
          />
          <path
            d="M116 205Q133 214 153 206M121 222Q142 229 155 219M135 241Q151 245 159 238"
            fill="none"
            stroke="#e7a887"
            strokeWidth="1.2"
          />
        </Layer>
        <Layer name="head" pivot={[134, 152]}>
          {" "}
          <g transform="rotate(-8 140 111)">
            <g transform="translate(83 108)">
              <g className="ear-left">
                <use href="#oo-frill" />
              </g>
            </g>
            <g transform="translate(204 102) scale(-1 1)">
              <g className="ear-right">
                <use href="#oo-frill" />
              </g>
            </g>
            <use href="#oo-horn" transform="translate(105 69) rotate(-24)" />
            <use
              href="#oo-horn"
              transform="translate(171 72) scale(-1 1) rotate(-23)"
            />
            <path
              d="M84 80Q92 52 134 55Q163 49 187 69Q213 88 201 123Q200 160 145 165Q80 173 74 137L76 116Q74 93 84 80Z"
              fill="url(#oo-aqua)"
              stroke="#24527b"
              strokeWidth="1.6"
            />
            <path
              d="M79 125Q84 117 109 117Q125 117 140 126Q176 124 197 111Q211 152 151 164Q106 171 83 152Q76 146 79 125Z"
              fill="#d5f4d9"
              opacity=".9"
            />
            <path
              d="M121 62Q111 45 135 30Q122 50 139 43Q158 29 169 40Q153 42 156 50L175 47Q164 60 149 61Q140 69 143 80Q129 77 123 64L117 74Q110 68 121 62Z"
              fill="url(#oo-sea)"
              stroke="#2f6b86"
              strokeWidth="1.3"
            />
            <path d="M126 60Q125 43 138 44Q130 49 133 68Z" fill="#eeffcb" />
            <path
              d="M183 84Q194 63 222 62Q213 82 188 89M86 81Q79 67 64 66Q64 81 81 86"
              fill="url(#oo-sea)"
              stroke="#346182"
              strokeWidth="1.4"
            />
            <path
              d="M93 85Q100 79 105 83M152 78Q157 73 164 76"
              fill="none"
              stroke="#37778c"
              strokeWidth="2.6"
            />
            <Eyes color="ocean" at={[99, 111, 159, 103, 0.91]} />
            <use href="#oo-cheek" transform="translate(84 133) scale(.57)" />
            <use
              href="#oo-cheek"
              transform="translate(180 125) scale(-.72 .78)"
            />
            <path
              d="M119 124L121 123M131 123L133 123"
              fill="none"
              stroke="#376280"
              strokeWidth="2.4"
            />
            <use href="#oo-smile" transform="translate(127 134) scale(1.19)" />
            <path
              d="M114 132L118 137L120 133L116 132M134 133L136 137L140 132"
              fill="#fff5ec"
            />
            <path
              d="M78 98Q82 77 98 70"
              fill="none"
              stroke="#fff0bb"
              strokeWidth="2"
            />
          </g>
        </Layer>
        <Layer name="orb">
          {" "}
          <circle
            cx="133"
            cy="188"
            r="22"
            fill="url(#oo-pearl)"
            stroke="#ccffff"
            strokeWidth="2"
          />
          <path
            d="M116 184Q119 174 130 171M135 207Q145 206 150 197"
            fill="none"
            stroke="#fff"
            strokeWidth="2.3"
          />
          <use
            href="#oo-spark"
            transform="translate(141 181) scale(.49)"
            fill="#f8ffff"
          />
        </Layer>
        <Layer>
          {" "}
          <g fill="url(#oo-aqua)" stroke="#2a6383" strokeWidth="1.4">
            <path d="M113 168Q92 167 94 187Q96 202 108 198Q115 197 111 189Q118 185 114 181Q120 173 113 168Z" />
            <path d="M163 169Q179 167 177 186Q172 201 155 198Q148 196 153 189Q146 186 150 181Q146 172 163 169Z" />
            <path d="M111 206Q93 193 83 210Q77 226 96 236Q119 239 120 222Z" />
            <path d="M178 202Q197 187 201 215Q201 237 173 238Q151 239 157 221Z" />
          </g>
          <g fill="#fff0ce" stroke="#9e8791" strokeWidth="1.2">
            <ellipse
              cx="98"
              cy="221"
              rx="17"
              ry="13"
              transform="rotate(41 98 221)"
            />
            <ellipse
              cx="172"
              cy="224"
              rx="17"
              ry="13"
              transform="rotate(-38 172 224)"
            />
          </g>
          <g fill="#ec8992">
            <ellipse cx="99" cy="223" rx="5.5" ry="5" />
            <circle cx="88" cy="217" r="2.6" />
            <circle cx="95" cy="211" r="2.6" />
            <circle cx="103" cy="213" r="2.6" />
            <ellipse cx="172" cy="227" rx="5.8" ry="5" />
            <circle cx="166" cy="218" r="2.6" />
            <circle cx="174" cy="215" r="2.6" />
            <circle cx="182" cy="219" r="2.6" />
          </g>
        </Layer>
      </span>
    </>
  );
}

function Mochi() {
  return (
    <>
      <Layer name="sea-tail" pivot={[166, 244]}>
        {" "}
        <path
          d="M158 251C209 249 204 202 234 193Q266 181 264 210Q290 216 285 244C246 211 231 283 169 272Z"
          fill="url(#oo-pink)"
          stroke="#c15380"
          strokeWidth="1.8"
        />
        <path
          d="M169 259C233 253 219 201 260 208Q268 210 275 222Q243 204 220 247Q195 265 169 266Z"
          fill="url(#oo-coral)"
          opacity=".69"
        />
        <path
          d="M193 259C238 254 244 212 280 235"
          fill="none"
          stroke="#fff0d9"
          strokeWidth="2"
        />
        <path
          d="M212 220Q234 181 256 197"
          fill="none"
          stroke="#ffebbc"
          strokeWidth="2.7"
        />
      </Layer>
      <Layer>
        {" "}
        <path
          d="M92 210Q59 218 71 254Q74 261 84 263Q70 279 98 280L123 271L162 273Q204 292 203 264Q220 236 199 216Q176 206 176 198L96 190Z"
          fill="url(#oo-pink)"
          stroke="#b54d7e"
          strokeWidth="1.8"
        />
        <path
          d="M85 232Q91 268 134 272Q174 271 189 236L172 213L95 206Z"
          fill="#fc86b0"
          opacity=".45"
        />
        <g fill="url(#oo-pink)" stroke="#c76392" strokeWidth="1.36">
          <path d="M94 200Q80 224 110 259Q128 276 135 259L132 231L119 207" />
          <path d="M169 200Q189 225 156 263Q137 276 132 259Q127 241 145 207" />
        </g>
        <path
          d="M116 256L121 266M124 255L128 265M150 257L144 266M140 256L138 264M89 269Q85 276 90 278M97 271Q96 275 99 278M185 268Q188 272 186 277M193 268Q199 275 194 277"
          stroke="#c5628c"
          strokeWidth="1.35"
          fill="none"
        />
      </Layer>
      <span className="mascot-parts head">
        <Layer name="gill" pivot={[93, 95]}>
          {" "}
          <g transform="rotate(-5 143 131)">
            {" "}
            <g transform="translate(96 91) rotate(24)">
              <g>
                <use href="#oo-gill" />
              </g>
            </g>
          </g>
        </Layer>
        <Layer name="gill g2" pivot={[73, 133]}>
          {" "}
          <g transform="rotate(-5 143 131)">
            {" "}
            <g transform="translate(73 127)">
              <g>
                <use href="#oo-gill" />
              </g>
            </g>
          </g>
        </Layer>
        <Layer name="gill g3" pivot={[76, 164]}>
          {" "}
          <g transform="rotate(-5 143 131)">
            {" "}
            <g transform="translate(75 158) rotate(-35) scale(.93)">
              <g>
                <use href="#oo-gill" />
              </g>
            </g>
          </g>
        </Layer>
        <Layer name="gill far" pivot={[197, 87]}>
          {" "}
          <g transform="rotate(-5 143 131)">
            {" "}
            <g transform="translate(199 93) scale(-1 1) rotate(24)">
              <g>
                <use href="#oo-gill" />
              </g>
            </g>
          </g>
        </Layer>
        <Layer name="gill g2 far" pivot={[221, 122]}>
          {" "}
          <g transform="rotate(-5 143 131)">
            {" "}
            <g transform="translate(222 129) scale(-1 1)">
              <g>
                <use href="#oo-gill" />
              </g>
            </g>
          </g>
        </Layer>
        <Layer name="gill g3 far" pivot={[224, 151]}>
          {" "}
          <g transform="rotate(-5 143 131)">
            {" "}
            <g transform="translate(221 158) scale(-.93 .93) rotate(-35)">
              <g>
                <use href="#oo-gill" />
              </g>
            </g>
          </g>
        </Layer>
        <Layer>
          {" "}
          <g transform="rotate(-5 143 131)">
            {" "}
            <path
              d="M61 143C59 99 98 63 148 66C200 66 238 102 235 152C231 191 194 210 147 211C97 210 59 190 61 143Z"
              fill="url(#oo-pink)"
              stroke="#b05184"
              strokeWidth="1.6"
            />
            <path
              d="M65 121C73 99 102 65 151 68Q188 68 212 92"
              stroke="#fff9ca"
              strokeWidth="2.2"
              fill="none"
            />
            <path
              d="M82 173Q128 191 179 180Q205 177 222 166C190 220 99 209 82 173Z"
              fill="#ffe3e4"
              opacity=".47"
            />
            <g fill="#fff8ed">
              <ellipse
                cx="125"
                cy="85"
                rx="7"
                ry="4"
                transform="rotate(-24 125 85)"
              />
              <circle r="2.2" cx="139" cy="81" />
              <ellipse cx="189" cy="89" rx="4" ry="2" />
            </g>
            <use
              href="#oo-cheek"
              transform="translate(88 165) scale(.86 .92)"
            />
            <use
              href="#oo-cheek"
              transform="translate(207 164) scale(-.86 .92)"
            />
            <Eyes color="rose" at={[109, 142, 187, 140, 1.02]} />
            <path
              d="M141 143L143 143M152 143L154 143"
              stroke="#ad5981"
              strokeWidth="2.2"
            />
            <use href="#oo-smile" transform="translate(148 157) scale(1.17)" />
            <use
              href="#oo-flower"
              transform="translate(95 83) scale(1.32) rotate(-14)"
            />
          </g>
        </Layer>
      </span>
      <Layer name="bubble">
        {" "}
        <g transform="translate(46 231)">
          <g>
            <use href="#oo-pop" />
          </g>
        </g>
      </Layer>
      <Layer name="bubble b2">
        {" "}
        <g transform="translate(226 63) scale(.82)">
          <g>
            <use href="#oo-pop" />
          </g>
        </g>
      </Layer>
      <Layer name="bubble b3">
        {" "}
        <g transform="translate(252 196) scale(.55)">
          <g>
            <use href="#oo-pop" />
          </g>
        </g>
      </Layer>
    </>
  );
}

function Byte() {
  return (
    <>
      <Layer name="hoverlight" pivot={[150, 274]}>
        {" "}
        <ellipse
          cx="149"
          cy="274"
          rx="60"
          ry="6"
          fill="#9255f3"
          opacity=".67"
        />
        <ellipse cx="149" cy="273" rx="31" ry="2.2" fill="#f7bfff" />
      </Layer>
      <span className="mascot-parts float-tech">
        <Layer>
          {" "}
          <path
            d="M136 243L144 267H157L167 244Z"
            fill="url(#oo-neon)"
            opacity=".68"
          />
          <path
            d="M102 204Q104 179 149 172Q194 171 197 207Q194 242 161 256Q122 255 102 204Z"
            fill="url(#oo-shell)"
            stroke="#631e65"
            strokeWidth="1.8"
          />
          <path
            d="M109 204Q120 183 146 188Q174 187 185 201Q175 210 169 237L159 249Q119 240 109 204Z"
            fill="#fbedff"
            opacity=".75"
          />
          <path
            d="M155 251Q168 236 177 218Q183 208 193 206Q187 227 179 236Q168 249 155 251Z"
            fill="#42306c"
          />
        </Layer>
        <Layer name="bot-heart" pivot={[146, 211]}>
          {" "}
          <g>
            <use
              href="#oo-heart"
              transform="translate(146 214) scale(1.23)"
              fill="url(#oo-neon)"
              stroke="#ac5be5"
              strokeWidth="1.3"
            />
            <ellipse
              cx="136"
              cy="198"
              rx="5"
              ry="2.35"
              transform="rotate(-28 136 198)"
              fill="#fff6d4"
            />
          </g>
        </Layer>
        <Layer name="hand" pivot={[108, 201]}>
          {" "}
          <g transform="translate(108 201)">
            <g>
              <path
                d="M-4 2C1 -18 -42 -41 -58 -35Q-70 -25 -58 -6C-47 15 -9 22 -4 2Z"
                fill="url(#oo-shell)"
                stroke="#59206a"
                strokeWidth="1.6"
              />
              <ellipse
                cx="-47"
                cy="-18"
                rx="14"
                ry="7.5"
                transform="rotate(39 -47 -18)"
                fill="#633494"
                stroke="#f6a7f2"
                strokeWidth="1.4"
              />
            </g>
          </g>
        </Layer>
        <Layer name="hand h2 far" pivot={[191, 197]}>
          {" "}
          <g transform="translate(191 197) scale(-1 1) rotate(-11)">
            <g>
              <path
                d="M-4 2C1 -18 -42 -41 -58 -35Q-70 -25 -58 -6C-47 15 -9 22 -4 2Z"
                fill="url(#oo-shell)"
                stroke="#59206a"
                strokeWidth="1.6"
              />
              <ellipse
                cx="-47"
                cy="-18"
                rx="14"
                ry="7.5"
                transform="rotate(39 -47 -18)"
                fill="#633494"
                stroke="#f6a7f2"
                strokeWidth="1.4"
              />
            </g>
          </g>
        </Layer>
        <span className="mascot-parts head">
          <Layer name="antenna" pivot={[200, 57]}>
            {" "}
            <g transform="rotate(-6 148 120)">
              {" "}
              <path d="M207 68L236 29" stroke="#3b205b" strokeWidth="8" />
              <path d="M207 66L236 27" stroke="#e58adf" strokeWidth="2.8" />
              <circle
                cx="236"
                cy="29"
                r="12"
                fill="url(#oo-neon)"
                stroke="#ffdaf1"
                strokeWidth="2.3"
              />
              <circle cx="232" cy="24" r="4.2" fill="white" />
            </g>
          </Layer>
          <Layer>
            {" "}
            <g transform="rotate(-6 148 120)">
              {" "}
              <path
                d="M49 121Q49 33 149 32Q247 33 249 119"
                fill="none"
                stroke="#2a1644"
                strokeWidth="18"
              />
              <path
                d="M48 121Q49 33 149 32Q247 33 249 119"
                fill="none"
                stroke="url(#oo-violet)"
                strokeWidth="13"
              />
              <path
                d="M50 88Q81 4 196 33"
                fill="none"
                stroke="#ffcfbd"
                strokeWidth="2.8"
              />
              <use
                href="#oo-headphone"
                transform="translate(46 124) scale(.93 1.02)"
              />
              <path
                d="M54 118Q54 48 146 46Q233 45 238 111L237 141Q236 187 148 185Q66 188 55 151Z"
                fill="url(#oo-shell)"
                stroke="#553079"
                strokeWidth="2"
              />
              <path
                d="M66 123C66 83 98 73 148 73Q218 72 220 124L217 144Q214 171 150 171Q70 172 67 143Z"
                fill="url(#oo-glass)"
                stroke="#9a5baf"
                strokeWidth="2.1"
              />
              <path
                d="M79 112Q96 73 167 79Q116 80 83 124Z"
                fill="#c083be"
                opacity=".22"
              />
              <path
                d="M95 66Q120 52 174 56"
                stroke="#fffdf3"
                strokeWidth="5.7"
                fill="none"
              />
              <path d="M70 95Q75 86 85 80" stroke="#ffb87b" strokeWidth="3.3" />
              <g className="leds">
                <g className="aim">
                  <g className="usual" fill="#65f9ff">
                    <use
                      href="#oo-digieye"
                      transform="translate(109 122) scale(1.23)"
                    />
                    <use
                      href="#oo-digieye"
                      transform="translate(178 122) scale(1.23)"
                    />
                  </g>
                  <g className="love" fill="#fb8eff">
                    <use
                      href="#oo-heart"
                      transform="translate(110 120) scale(.88)"
                    />
                    <use
                      href="#oo-heart"
                      transform="translate(178 120) scale(.88)"
                    />
                  </g>
                </g>
              </g>
              <path
                d="M136 139Q143 146 151 139"
                stroke="#844794"
                fill="none"
                strokeWidth="2.7"
              />
              <path
                d="M90 144L95 138M96 145L101 139M103 145L108 139M180 145L185 139M187 145L192 139M194 145L199 139"
                stroke="#eb85e2"
                strokeWidth="2.45"
              />
              <use
                href="#oo-headphone"
                transform="translate(243 125) scale(-1.14 1.2)"
              />
            </g>
          </Layer>
        </span>
      </span>
    </>
  );
}

const characters = {
  nox: Nox,
  lume: Lume,
  kitsu: Kitsu,
  sora: Sora,
  mochi: Mochi,
  byte: Byte,
};
export const MascotArt = memo(function MascotArt({
  id,
  animated = false,
}: {
  id: Mascot;
  animated?: boolean;
}) {
  const Drawing = characters[id];
  return (
    <span
      className="mascot-art"
      data-mascot={id}
      data-animated={animated}
      aria-hidden="true"
    >
      <span className="mascot-parts landing">
        <Drawing />
      </span>
    </span>
  );
});
