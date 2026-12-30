import type { Link } from "../core/settings";

export function Tile({ link: l }: { link: Link }) {
  if (l.icon === "wiki") return <span className="wiki">W</span>;
  if (l.icon === "youtube")
    return (
      <svg viewBox="0 0 36 36">
        <rect x="1" y="6" width="34" height="24" rx="7" fill="#ff0033" />
        <path d="M15 12L25 18L15 24Z" fill="white" />
      </svg>
    );
  if (l.icon === "gmail")
    return (
      <svg viewBox="0 0 36 36">
        <path fill="#4285f4" d="M2 12L8 15V30H4Q2 30 2 28" />
        <path fill="#34a853" d="M34 12L28 15V30H32Q34 30 34 28" />
        <path fill="#ea4335" d="M8 6L18 14L28 6V14L18 22L8 14" />
        <path fill="#fbbc04" d="M28 6Q34 3 34 9V13L28 17" />
        <path fill="#c5221f" d="M8 6Q2 3 2 9V13L8 17" />
      </svg>
    );
  if (l.icon === "github")
    return (
      <svg className="gh-icon" fill="#17191e" viewBox="0 0 24 24">
        <path d="M12 .7A11.5 11.5 0 0 0 8.4 23c.58.11.8-.25.8-.56v-2.2c-3.26.7-3.94-1.4-3.94-1.4-.53-1.32-1.3-1.68-1.3-1.68-1.07-.72.08-.7.08-.7 1.19.08 1.8 1.21 1.8 1.21 1.04 1.8 2.74 1.28 3.41.98.1-.76.4-1.28.74-1.58-2.6-.3-5.33-1.28-5.33-5.8 0-1.29.46-2.35 1.2-3.17-.12-.3-.52-1.49.12-3.1 0 0 .98-.32 3.2 1.2a11.2 11.2 0 0 1 5.84 0c2.22-1.52 3.2-1.2 3.2-1.2.64 1.61.24 2.8.12 3.1.74.82 1.2 1.88 1.2 3.17 0 4.54-2.74 5.5-5.35 5.8.42.37.8 1.09.8 2.18v3.19c0 .32.21.68.8.56A11.5 11.5 0 0 0 12 .7Z" />
      </svg>
    );
  if (l.icon === "reddit")
    return (
      <svg viewBox="0 0 36 36">
        <circle cx="18" cy="18" r="17" fill="#ff4500" />
        <g fill="white">
          <ellipse cx="18" cy="21" rx="11" ry="8" />
          <circle cx="8" cy="18" r="3.5" />
          <circle cx="28" cy="18" r="3.5" />
          <circle cx="26" cy="9" r="2.5" />
          <path
            d="M18 14L20 7L25 9"
            stroke="white"
            strokeWidth="1.6"
            fill="none"
          />
        </g>
        <g fill="#ff4500">
          <circle cx="13.5" cy="20" r="2" />
          <circle cx="22.5" cy="20" r="2" />
          <path d="M13 24Q18 26 23 24Q18 30 13 24" />
        </g>
      </svg>
    );
  return <strong>{l.title[0].toUpperCase()}</strong>;
}
