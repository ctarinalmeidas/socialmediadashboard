"use client";
import { useState } from "react";
import { Lightbulb, Plus, Trash2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { ConfirmButton } from "./ui";
import { uid } from "@/lib/format";
import type { AudienceSignal, Brand, SignalKind } from "@/lib/types";

export const SIGNAL_KINDS: { v: SignalKind; label: string; hint: string }[] = [
  { v: "duvida", label: "Dúvidas", hint: "o que perguntam: dá conteúdo educativo" },
  { v: "objecao", label: "Objeções", hint: "porque hesitam: o conteúdo responde antes de perguntarem" },
  { v: "pedido", label: "Pedidos", hint: "o que querem ver ou comprar" },
  { v: "elogio", label: "Elogios", hint: "o que já valorizam: prova e linguagem" },
  { v: "queixa", label: "Queixas", hint: "o que corre mal: cuidado no tom" },
];

/**
 * Sinais do público (skills audience-research e idea-generation): frases reais, tal e qual,
 * vindas de comentários, mensagens, avaliações e reuniões. São a matéria-prima das ideias
 * e a linguagem das legendas. Nunca se inventam.
 */
export function AudienceSignals({ brand, save }: { brand: Brand; save: (b: Brand) => void }) {
  const { db, upsert, toast } = useStore();
  const list = brand.signals ?? [];
  const set = (l: AudienceSignal[]) => save({ ...brand, signals: l });
  const [kind, setKind] = useState<SignalKind>("duvida");
  const [text, setText] = useState("");
  const [source, setSource] = useState("");
  const segments = (brand.personas ?? []).filter((p) => p.name);
  const [segment, setSegment] = useState("");
  const ideasFrom = (id: string) => db.ideas.filter((i) => i.signal === id).length;

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    set([{ id: uid("sg"), kind, text: text.trim(), source: source.trim(), segment, date: new Date().toISOString().slice(0, 10), count: 1 }, ...list]);
    setText("");
  };
  const toIdea = (s: AudienceSignal) => {
    const title = s.kind === "duvida" ? `Resposta: ${s.text}` : s.kind === "objecao" ? `Responder à objeção: ${s.text}` : s.text;
    upsert("ideas", { id: uid("i_"), brand_id: brand.id, title, source: "Comentários", pillar: "", format: "", link: "", notes: `Sinal do público (${s.source || "sem fonte"}), ouvido ${s.count}×.`, used: false, created_at: new Date().toISOString(), signal: s.id, score: { evidence: s.count >= 3 ? 3 : 2 } });
    toast("Passou ao banco de ideias, no separador Ideias.");
  };

  return (
    <section id="sinais" className="col" style={{ gap: 12 }} aria-labelledby="sinais-h">
      <div className="section-title" style={{ marginBottom: -4 }}>
        <h2 className="sec-h" id="sinais-h">Sinais do público</h2>
        <span className="tiny muted">frases reais, tal e qual. Alimentam as ideias e as legendas.</span>
      </div>
      <form className="card pad signal-add" onSubmit={add} aria-label="Acrescentar sinal">
        <label className="sr-only" htmlFor="sg-kind">Tipo</label>
        <select id="sg-kind" className="input" value={kind} onChange={(e) => setKind(e.target.value as SignalKind)}>
          {SIGNAL_KINDS.map((k) => <option key={k.v} value={k.v}>{k.label.slice(0, -1)}</option>)}
        </select>
        <label className="sr-only" htmlFor="sg-text">O que disseram</label>
        <input id="sg-text" className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="O que disseram, nas palavras deles. Ex.: “quanto tempo dura depois de aberto?”" />
        <label className="sr-only" htmlFor="sg-src">De onde veio</label>
        <input id="sg-src" className="input" value={source} onChange={(e) => setSource(e.target.value)} placeholder="De onde: comentário, DM, avaliação…" />
        {segments.length > 0 && (
          <>
            <label className="sr-only" htmlFor="sg-seg">Segmento</label>
            <select id="sg-seg" className="input" value={segment} onChange={(e) => setSegment(e.target.value)}>
              <option value="">Segmento</option>
              {segments.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </>
        )}
        <button className="btn primary" type="submit" disabled={!text.trim()}><Plus /> Guardar</button>
      </form>
      {list.length === 0 ? (
        <div className="card empty"><p>Ainda sem sinais. Uma vez por semana, copia para aqui as perguntas, objeções e pedidos que aparecem nos comentários e mensagens. Repetidos contam: carrega em +1.</p></div>
      ) : (
        <div className="grid g2">
          {SIGNAL_KINDS.map((k) => {
            const items = list.filter((s) => s.kind === k.v).sort((a, b) => b.count - a.count);
            if (!items.length) return null;
            return (
              <div key={k.v} className="card pad col" style={{ gap: 8 }}>
                <div className="section-title" style={{ marginBottom: 0 }}><h2>{k.label}</h2><span className="tiny muted">{k.hint}</span></div>
                <ul className="signal-list">
                  {items.map((s) => (
                    <li key={s.id}>
                      <div className="col" style={{ gap: 2, flex: 1, minWidth: 0 }}>
                        <span>“{s.text}”</span>
                        <span className="tiny muted">{[s.source, segments.find((p) => p.id === s.segment)?.name, s.count > 1 ? `ouvido ${s.count}×` : "", ideasFrom(s.id) ? `${ideasFrom(s.id)} ideia${ideasFrom(s.id) > 1 ? "s" : ""}` : ""].filter(Boolean).join(" · ")}</span>
                      </div>
                      <button className="btn ghost sm" onClick={() => set(list.map((x) => (x.id === s.id ? { ...x, count: x.count + 1 } : x)))} aria-label={`Ouvido outra vez: ${s.text}`}>+1</button>
                      <button className="btn ghost sm icon-btn" onClick={() => toIdea(s)} aria-label={`Passar a ideia: ${s.text}`} title="Passar a ideia"><Lightbulb /></button>
                      <ConfirmButton className="btn ghost sm icon-btn" label={`Apagar: ${s.text}`} confirmLabel="Apagar?" onConfirm={() => set(list.filter((x) => x.id !== s.id))}><Trash2 /></ConfirmButton>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
