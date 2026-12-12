"use client";
import { useState } from "react";
import { ClipboardCopy, ClipboardPaste, X } from "lucide-react";
import { useCopy } from "./ui";
import { useStore } from "@/lib/store";

type ToolState = { busy: boolean; error: string; manual: string; paste: (t: string) => unknown; cancelManual: () => void };

/** Estado comum das ferramentas: a trabalhar, erro, e o modo manual (copiar o pedido e colar a resposta). */
export function ToolStatus({ t, busyText = "O Claude está a trabalhar. Demora até um minuto." }: { t: ToolState; busyText?: string }) {
  const copy = useCopy();
  const { toast } = useStore();
  const [text, setText] = useState("");
  return (
    <>
      {t.busy && <p className="small muted" role="status" style={{ margin: 0 }}>{busyText}</p>}
      {t.error && <p className="small late-ink" role="alert" style={{ margin: 0 }}>{t.error}</p>}
      {t.manual && (
        <div className="manual col rise" style={{ gap: 8 }}>
          <div className="row" style={{ gap: 8 }}>
            <b className="small">Sem a chave da Anthropic: faz no Claude e cola aqui</b>
            <span className="spacer" />
            <button className="btn ghost icon-btn sm" aria-label="Fechar" onClick={t.cancelManual}><X /></button>
          </div>
          <ol className="small muted manual-steps">
            <li>Copia o pedido e cola-o numa conversa nova com o Claude.</li>
            <li>Copia a resposta inteira e cola-a em baixo.</li>
          </ol>
          <button className="btn sm" style={{ alignSelf: "flex-start" }} onClick={async () => { await copy(t.manual); toast("Pedido copiado. Cola-o no Claude."); }}><ClipboardCopy /> Copiar pedido</button>
          <textarea className="input" rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder="Cola aqui a resposta do Claude" aria-label="Resposta do Claude" />
          <button className="btn primary sm" style={{ alignSelf: "flex-start" }} disabled={!text.trim()} onClick={() => { if (t.paste(text)) setText(""); }}><ClipboardPaste /> Usar resposta</button>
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
