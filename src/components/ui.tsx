"use client";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { STATUS_TONE } from "@/lib/constants";
import { safeUrl } from "@/lib/format";
import type { Brand, PostStatus } from "@/lib/types";

export function StatusChip({ status }: { status: PostStatus }) {
  return <span className={`chip t-${STATUS_TONE[status]}`}>{status}</span>;
}

export function BrandAvatar({ brand, size }: { brand?: Brand | null; size?: "lg" }) {
  if (!brand) return <span className={`avatar ${size ?? ""}`} style={{ background: "#1d1d1f" }}>✦</span>;
  const logo = brand.logo_url ? safeUrl(brand.logo_url) : null;
  return (
    <span
      className={`avatar ${size ?? ""}`}
      style={logo ? { backgroundImage: `url("${logo}")`, backgroundColor: "#fff" } : { background: brand.color }}
      aria-hidden
    >
      {logo ? "" : brand.name.slice(0, 1).toUpperCase()}
    </span>
  );
}

const ART_SETS = [
  ["#ffd2b8", "#cfe4d6", "#f8d3db"],
  ["#f9dcc4", "#dfe7f7", "#fbe7c6"],
  ["#d7eadf", "#ffe0cc", "#e7e0f7"],
  ["#f6d6dc", "#fde8d0", "#d4e6ee"],
];

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** Imagem/vídeo com recurso a arte gradiente quando ainda não há ficheiro. */
export function Media({
  url,
  kind,
  seed,
  className,
  style,
  children,
  controls,
}: {
  url?: string;
  kind?: "image" | "video" | "file";
  seed: string;
  className?: string;
  style?: React.CSSProperties;
  children?: React.ReactNode;
  controls?: boolean;
}) {
  const set = ART_SETS[hash(seed) % ART_SETS.length];
  const src = url ? safeUrl(url) : null;
  // Uma capa (imagem) de um vídeo ou reel mostra-se como imagem, mesmo com kind = "video".
  const isVideo = (kind === "video" && !(src && /\.(jpe?g|png|webp|avif|gif)(\?|$)/i.test(src))) || (src ? /\.(mp4|mov|webm)(\?|$)/i.test(src) : false);
  return (
    <div
      className={`art ${className ?? ""}`}
      style={{ ...style, ["--a1" as string]: set[0], ["--a2" as string]: set[1], ["--a3" as string]: set[2] }}
    >
      {src && (isVideo ? <video src={src} controls={controls} muted playsInline /> : <img src={src} alt="" referrerPolicy="no-referrer" loading="lazy" onError={(e) => { e.currentTarget.style.display = "none"; }} />)}
      {children}
    </div>
  );
}

/** Leva o foco para dentro de um diálogo ao abrir e devolve-o ao elemento anterior ao fechar. */
function useDialogFocus() {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const el = ref.current;
    const first = el?.querySelector<HTMLElement>("input, select, textarea, [contenteditable=true]") ?? el;
    first?.focus({ preventScroll: true });
    return () => prev?.focus?.({ preventScroll: true });
  }, []);
  return ref;
}

export function Sheet({ title, onClose, children, actions }: { title: React.ReactNode; onClose: () => void; children: React.ReactNode; actions?: React.ReactNode }) {
  const ref = useDialogFocus() as React.RefObject<HTMLElement>;
  const titleId = useId();
  useEffect(() => {
    const fn = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, [onClose]);
  return createPortal(
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="sheet" role="dialog" aria-modal="true" aria-labelledby={titleId} ref={ref} tabIndex={-1}>
        <div className="sheet-head">
          <h2 id={titleId} style={{ fontSize: 16 }}>{title}</h2>
          <span className="spacer" />
          {actions}
          <button className="btn ghost icon-btn" onClick={onClose} aria-label="Fechar">
            <X />
          </button>
        </div>
        <div className="sheet-body">{children}</div>
      </aside>
    </>,
    document.body,
  );
}

export function Modal({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  const ref = useDialogFocus();
  useEffect(() => {
    const fn = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, [onClose]);
  // num portal: assim nunca fica preso dentro de um bloco animado ou com overflow
  return createPortal(
    <>
      <div className="scrim" onClick={onClose} />
      <div className="modal" role="dialog" aria-modal="true" ref={ref as React.RefObject<HTMLDivElement>} tabIndex={-1}>
        {children}
      </div>
    </>,
    document.body,
  );
}

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: { v: T; label: React.ReactNode }[]; onChange: (v: T) => void }) {
  return (
    <div className="seg" role="group">
      {options.map((o) => (
        <button key={o.v} aria-pressed={value === o.v} onClick={() => onChange(o.v)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Botão que pede um segundo clique para confirmar (ações destrutivas). */
export function ConfirmButton({ children, confirmLabel = "Confirmar?", onConfirm, className = "btn", label }: { children: React.ReactNode; confirmLabel?: string; onConfirm: () => void; className?: string; label?: string }) {
  const [armed, setArmed] = useState(false);
  const t = useRef<ReturnType<typeof setTimeout>>(undefined);
  return (
    <button
      className={className}
      aria-label={armed ? confirmLabel : label}
      onClick={() => {
        if (armed) {
          clearTimeout(t.current);
          setArmed(false);
          onConfirm();
        } else {
          setArmed(true);
          t.current = setTimeout(() => setArmed(false), 3000);
        }
      }}
    >
      {armed ? confirmLabel : children}
    </button>
  );
}

/** Texto com **negrito** simples (para o texto em cada imagem). */
export function RichLine({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <span className="slide-text">
      {parts.map((p, i) => (p.startsWith("**") && p.endsWith("**") ? <strong key={i}>{p.slice(2, -2)} </strong> : <span key={i}>{p}</span>))}
    </span>
  );
}

/** Markdown muito simples para as respostas do Claude (títulos, listas, negrito). */
export function Markdown({ text }: { text: string }) {
  const blocks = text.split(/\n{2,}/);
  return (
    <div className="md">
      {blocks.map((b, i) => {
        const lines = b.split("\n");
        if (lines.every((l) => /^\s*([-*•]|\d+\.)\s+/.test(l))) {
          return (
            <ul key={i}>
              {lines.map((l, j) => (
                <li key={j}>
                  <RichLine text={l.replace(/^\s*([-*•]|\d+\.)\s+/, "")} />
                </li>
              ))}
            </ul>
          );
        }
        const h = b.match(/^#{1,4}\s+(.*)/);
        if (h && lines.length === 1) return <h3 key={i}>{h[1]}</h3>;
        return (
          <p key={i} className="pre">
            <RichLine text={b.replace(/^#{1,4}\s+/gm, "")} />
          </p>
        );
      })}
    </div>
  );
}

export function useCopy() {
  return async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  };
}
