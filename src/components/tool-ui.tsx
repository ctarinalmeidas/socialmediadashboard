"use client";
import { useState } from "react";
import { Plug } from "lucide-react";
import { NO_CLAUDE } from "@/lib/use-tool";

type ToolState = { busy: boolean; error: string; setup?: boolean };

/** Estado comum das ferramentas: a trabalhar, erro, ou aviso de configuração quando falta a ligação ao Claude. */
export function ToolStatus({ t, busyText = "O Claude está a analisar. Pode demorar até um minuto." }: { t: ToolState; busyText?: string }) {
  return (
    <>
      {t.busy && <p className="tool-busy small" role="status"><span className="tool-dot" aria-hidden />{busyText}</p>}
      {t.error && <p className="small late-ink" role="alert" style={{ margin: 0 }}>{t.error}</p>}
      {t.setup && (
        <div className="tool-setup rise" role="status">
          <Plug aria-hidden />
          <div className="col" style={{ gap: 2 }}>
            <b className="small">Ligação ao Claude por configurar</b>
            <span className="small muted">{NO_CLAUDE}</span>
          </div>
        </div>
      )}
    </>
  );
}

/** Lista de propostas com caixa de seleção: tudo marcado por defeito, a pessoa tira o que não quer. */
export function Pick<T>({ items, render, onApply, applyLabel = "Aplicar selecionadas", keyOf }: { items: T[]; render: (x: T) => React.ReactNode; onApply: (chosen: T[]) => void; applyLabel?: string; keyOf: (x: T, i: number) => string }) {
  const [off, setOff] = useState<Set<string>>(new Set());
  const chosen = items.filter((x, i) => !off.has(keyOf(x, i)));
  return (
    <div className="col" style={{ gap: 8 }}>
      {items.map((x, i) => {
        const k = keyOf(x, i);
        return (
          <label key={k} className="proposal">
            <input type="checkbox" checked={!off.has(k)} onChange={() => setOff((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; })} />
            <div className="col" style={{ gap: 3, minWidth: 0 }}>{render(x)}</div>
          </label>
        );
      })}
      <div className="row"><span className="spacer" /><button className="btn primary sm" disabled={!chosen.length} onClick={() => onApply(chosen)}>{applyLabel} ({chosen.length})</button></div>
    </div>
  );
}
