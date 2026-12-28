import { useId } from "react";

export function Wave() {
  return (
    <svg
      className="orla-wave"
      viewBox="0 0 48 28"
      aria-hidden="true"
      fill="none"
    >
      <path
        stroke="currentColor"
        strokeWidth="7"
        strokeLinecap="round"
        d="M4 18C9.5 6 17 5 24 13.5S38 22 44 10"
      />
    </svg>
  );
}
export function AppIcon({ id, name }: { id: string; name: string }) {
  const uid = useId();
  if (id === "whatsapp")
    return (
      <svg viewBox="0 0 32 32" aria-hidden="true">
        <path
          d="M4.3 28.1 6 22.2a12.7 12.7 0 1 1 4.3 4.2l-6 1.7z"
          fill="none"
          stroke="#28e36f"
          strokeWidth="2.6"
          strokeLinejoin="round"
        />
        <path
          fill="#28e36f"
          d="M11.6 8.7c-.8 0-1.1.1-1.7.7-2.2 2.4-1.6 5.1 1.9 9.2 3.6 4.3 10.2 6.6 11.9 2.2.4-1.2.2-1.4-.3-1.7l-3.4-1.6c-.5-.2-.7.1-1.1.6l-1 1.2c-.3.2-.5.3-1.2-.1a11.2 11.2 0 0 1-4.4-4c-.3-.6-.2-.8.3-1.3.6-.7 1.2-1.3 1-2-.2-.5-.8-2.3-1.2-2.9-.2-.3-.4-.4-.8-.3Z"
        />
      </svg>
    );
  if (id === "instagram")
    return (
      <svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <defs>
          <radialGradient id={uid} cx="24%" cy="104%" r="114%">
            <stop stopColor="#ffcf55" offset="0" />
            <stop stopColor="#ff6264" offset=".34" />
            <stop stopColor="#ff207f" offset=".64" />
            <stop stopColor="#9a5aff" offset="1" />
          </radialGradient>
        </defs>
        <g stroke={"url(#" + uid + ")"} strokeWidth="3.1">
          <rect x="3.3" y="3.3" width="25.4" height="25.4" rx="7.4" />
          <circle cx="16" cy="16" r="6" />
        </g>
        <circle cx="23.8" cy="8.5" r="1.8" fill="#e73aaf" />
      </svg>
    );
  if (id === "discord")
    return (
      <svg aria-hidden="true" viewBox="0 0 32 32">
        <path
          fill="#7885ff"
          fillRule="evenodd"
          d="M7.1 6.8A21 21 0 0 1 12 5l1 2c2-.3 4-.3 6 0l1-2c1.8.4 3.6 1 5 1.8 3.4 4.8 5.3 10.1 5.4 15.8A23.9 23.9 0 0 1 23 27l-1.8-2.8c1-.3 1.9-.8 2.8-1.4l-.8-.7a17.2 17.2 0 0 1-14.4 0l-.8.7c.9.6 1.8 1.1 2.8 1.4L9 27c-2.8-1-5.2-2.4-7.4-4.4C1.9 16.7 3.6 11.5 7.1 6.8ZM8.7 16.5a2.65 3.05 0 1 0 5.3 0 2.65 3.05 0 0 0-5.3 0Zm9.3 0a2.65 3.05 0 1 0 5.3 0 2.65 3.05 0 0 0-5.3 0Z"
        />
      </svg>
    );
  if (id === "x")
    return (
      <svg aria-hidden="true" viewBox="0 0 32 32">
        <path
          fillRule="evenodd"
          fill="currentColor"
          d="M3 4h7l7.1 9.5L25.3 4h2.9l-9.8 11.2L29 29h-7.2l-7.7-10L5.4 29H2.5l10.3-11.7Zm4.4 2L23 27h2L9.3 6Z"
        />
      </svg>
    );
  if (id === "telegram")
    return (
      <svg viewBox="0 0 32 32" aria-hidden="true">
        <path
          fill="#36baff"
          d="M3.1 14.5 27.6 4.4c1.7-.7 2.5.1 2.1 2.1L25.6 26c-.3 1.7-1.1 2.1-2.8 1.1l-7-5-3.6 3.4c-.4.4-.9.6-1.4.5l.6-6.9L24 7.8c.4-.4.1-.7-.6-.2L8 17.4l-5.2-1.6c-1.2-.4-1.2-.9.3-1.3Z"
        />
      </svg>
    );
  if (id === "muse")
    return (
      <svg viewBox="0 0 32 32" aria-hidden="true">
        <defs>
          <linearGradient id={uid} x1="0" y1="0" x2="0.5" y2="1">
            <stop stopColor="#f1ddff" />
            <stop offset="1" stopColor="#ba75ff" />
          </linearGradient>
        </defs>
        <path
          d="M16 0C17.6 11.1 20.9 14.4 32 16 21 17.6 17.6 21 16 32 14.4 21 11.1 17.6 0 16 11.1 14.4 14.4 11.1 16 0Z"
          fill={"url(#" + uid + ")"}
        />
      </svg>
    );
  return (
    <span className="custom-app-letter">
      {Array.from(name.trim())[0]?.toUpperCase() ?? "•"}
    </span>
  );
}
