/* Ícones simples das plataformas (desenhados à mão, traço igual ao do resto da interface). */
export function PlatformIcon({ name, size = 15 }: { name: string; size?: number }) {
  const p = { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  switch (name) {
    case "Instagram":
      return (
        <svg {...p} style={{ color: "#d62976" }}>
          <rect x="3" y="3" width="18" height="18" rx="5" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="17.3" cy="6.7" r="0.8" fill="currentColor" stroke="none" />
        </svg>
      );
    case "Facebook":
      return (
        <svg {...p} style={{ color: "#1877f2" }}>
          <circle cx="12" cy="12" r="9" />
          <path d="M13.5 21v-7h2.3l.4-2.8h-2.7V9.5c0-.8.3-1.4 1.4-1.4h1.4V5.7c-.3 0-1.1-.1-2-.1-2 0-3.3 1.2-3.3 3.4v2.2H8.7V14H11v7" />
        </svg>
      );
    case "TikTok":
      return (
        <svg {...p}>
          <path d="M14 3v11.5a3.5 3.5 0 1 1-3.5-3.5" />
          <path d="M14 3c.4 2.6 2.2 4.3 5 4.5" />
        </svg>
      );
    case "X":
      return (
        <svg {...p}>
          <path d="M4.5 4h4L19.5 20h-4z" />
          <path d="M19.5 4l-6.8 7.6M11.3 12.4L4.5 20" />
        </svg>
      );
    case "LinkedIn":
      return (
        <svg {...p} style={{ color: "#0a66c2" }}>
          <rect x="3" y="3" width="18" height="18" rx="3" />
          <path d="M8 10v7M8 7v.01M12 17v-4a2 2 0 0 1 4 0v4M12 10v7" />
        </svg>
      );
    case "YouTube":
      return (
        <svg {...p} style={{ color: "#ff0033" }}>
          <rect x="2.5" y="5.5" width="19" height="13" rx="4" />
          <path d="M10.5 9.5v5l4-2.5z" fill="currentColor" />
        </svg>
      );
    case "Pinterest":
      return (
        <svg {...p} style={{ color: "#e60023" }}>
          <circle cx="12" cy="12" r="9" />
          <path d="M11 9.5c0-1.4 1.2-2.5 2.6-2.3 1.5.2 2.4 1.6 2 3.1-.4 1.6-1.8 2.6-3.2 2.2M12.2 11.5 10 21" />
        </svg>
      );
    default:
      return (
        <svg {...p}>
          <circle cx="12" cy="12" r="9" />
        </svg>
      );
  }
}

import { Clapperboard, Image as ImageIcon, SquareStack, Type } from "lucide-react";

export function FormatIcon({ format }: { format: string }) {
  const Icon =
    format === "Carrossel" ? SquareStack
    : ["Reel", "Vídeo", "TikTok", "Stories", "Live"].includes(format) ? Clapperboard
    : format.startsWith("Texto") ? Type
    : ImageIcon;
  return <Icon />;
}
