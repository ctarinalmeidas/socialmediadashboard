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

/** Cor oficial de cada rede, para os círculos dos canais. */
export const NET_COLOR: Record<string, string> = {
  Instagram: "#d62976", Facebook: "#1877f2", TikTok: "#111111", LinkedIn: "#0a66c2", X: "#000000", YouTube: "#ff0033", Pinterest: "#e60023",
};

/** Logótipo cheio de cada rede (o ícone que se reconhece nas apps). */
export function NetLogo({ name, size = 20 }: { name: string; size?: number }) {
  const p = { width: size, height: size, viewBox: "0 0 24 24", "aria-hidden": true, fill: "currentColor" } as const;
  switch (name) {
    case "Instagram":
      return (
        <svg {...p} fill="none" stroke="currentColor" strokeWidth={2}>
          <rect x="3" y="3" width="18" height="18" rx="5" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="17.3" cy="6.7" r="1.1" fill="currentColor" stroke="none" />
        </svg>
      );
    case "Facebook":
      return <svg {...p}><path d="M13.5 21v-7.5h2.6l.4-3h-3V8.6c0-.9.3-1.5 1.6-1.5h1.6V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.9 1.4-3.9 4v2.2H7.9v3h2.6V21z" /></svg>;
    case "TikTok":
      return <svg {...p}><path d="M16.6 3c.3 2.2 1.6 3.6 3.9 3.8v3c-1.4.1-2.6-.3-3.9-1.1v5.6c0 3.6-2.7 5.9-5.9 5.9-3.3 0-5.6-2.6-5.4-5.7.2-3 2.8-5.3 6.1-5v3.1c-1.6-.3-3 .6-3.1 2.1-.1 1.4 1 2.5 2.4 2.5 1.5 0 2.6-1 2.6-2.9V3z" /></svg>;
    case "LinkedIn":
      return <svg {...p}><path d="M4.5 9h3.2v11H4.5zM6.1 3.8a1.9 1.9 0 1 1 0 3.8 1.9 1.9 0 0 1 0-3.8zM10 9h3.1v1.5h.1c.4-.8 1.5-1.7 3.1-1.7 3.3 0 3.9 2.2 3.9 5V20H17v-5.4c0-1.3 0-3-1.8-3s-2.1 1.4-2.1 2.9V20H10z" /></svg>;
    case "X":
      return <svg {...p}><path d="M17.8 3h3.1l-6.8 7.7L22 21h-6.2l-4.9-6.4L5.3 21H2.2l7.2-8.3L1.8 3h6.4l4.4 5.8zm-1.1 16.2h1.7L7.4 4.7H5.6z" /></svg>;
    case "YouTube":
      return <svg {...p}><path d="M21.6 7.2a2.5 2.5 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.5 2.5 0 0 0 2.4 7.2C2 8.8 2 12 2 12s0 3.2.4 4.8a2.5 2.5 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.5 2.5 0 0 0 1.8-1.8c.4-1.6.4-4.8.4-4.8s0-3.2-.4-4.8zM10 15V9l5.2 3z" /></svg>;
    case "Pinterest":
      return <svg {...p}><path d="M12 2a10 10 0 0 0-3.6 19.3c-.1-.8-.2-2 0-2.9l1.2-5s-.3-.6-.3-1.5c0-1.4.8-2.5 1.8-2.5.9 0 1.3.7 1.3 1.5 0 .9-.6 2.2-.9 3.4-.2 1 .5 1.9 1.6 1.9 1.9 0 3.3-2 3.3-4.8 0-2.5-1.8-4.3-4.4-4.3-3 0-4.8 2.3-4.8 4.6 0 .9.4 1.9.8 2.4.1.1.1.2.1.3l-.3 1.2c0 .2-.2.3-.4.2-1.4-.7-2.2-2.7-2.2-4.3 0-3.5 2.5-6.7 7.3-6.7 3.8 0 6.8 2.7 6.8 6.4 0 3.8-2.4 6.9-5.8 6.9-1.1 0-2.2-.6-2.6-1.3l-.7 2.7c-.3 1-1 2.2-1.4 2.9A10 10 0 1 0 12 2z" /></svg>;
    default:
      return <PlatformIcon name={name} size={size} />;
  }
}
