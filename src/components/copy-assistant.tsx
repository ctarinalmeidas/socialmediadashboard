"use client";
import { useState } from "react";
import { Check, Sparkles, Wand2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { useTool } from "@/lib/use-tool";
import { brandCheck, checkCaption, firstLine, GOALS } from "@/lib/caption-check";
import { Seg, Sheet } from "./ui";
import { ToolStatus } from "./tool-ui";
import type { Post } from "@/lib/types";

type Tab = "rever" | "melhorar" | "alternativas" | "ganchos";
type Review = { score: number; verdict: string; good: { point: string; quote: string }[]; fixes: { area: string; quote: string; problem: string; fix: string }[]; levers: { name: string; how: string; honest: boolean }[] };
type Better = { caption: string; hashtags: string; changes: { before: string; after: string; why: string }[] };
type Options = { options: { angle: string; caption: string; hashtags: string; why: string }[]; recommended: number };
type Hooks = { hooks: { type: string; line: string; why: string }[] };

const AREA: Record<string, string> = {
  voz: "Voz", gancho: "Gancho", clareza: "Clareza", "porque-importa": "Porque importa", prova: "Prova", especificidade: "Especificidade",
  "emoção": "Emoção", "chamada-à-ação": "Chamada à ação", rede: "Regras da rede", "regras-da-marca": "Regras da marca", "sinais-de-IA": "Ar de IA",
};

/**
 * Assistente de copy, ao lado da legenda (skills copy-editing, copywriting, caption-writer, hook-writer,
 * brand-review, marketing-psychology). Quatro separadores, sempre com as regras da marca:
 * Rever (o que está certo e errado), Melhorar (a mesma legenda afinada), Alternativas (3 ângulos) e Ganchos (só a primeira linha).
 */
export function CopyAssistant({ post, net, current, onApply }: { post: Post; net: string; current: string; onApply: (caption: string, hashtags: string) => void }) {
  const { brandOf, toast } = useStore();
  const brand = brandOf(post.brand_id);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("rever");
  const [goal, setGoal] = useState("guardados");
  const [focus, setFocus] = useState("");
  const review = useTool<Review>("copy-rever");
  const better = useTool<Better>("copy-melhorar");
  const options = useTool<Options>("copy-alternativas");
  const hooks = useTool<Hooks>("copy-ganchos");
  const hashtags = post.variants.find((v) => v.platform === net && (v.caption || v.hashtags))?.hashtags ?? post.hashtags;
  const base = { brand, platform: net, title: post.title, format: post.format, pillar: post.pillar, concept: post.concept, slides: post.slides.map((s) => s.text).join(" | "), caption: current, hashtags, goal: GOALS.find((g) => g.v === goal)?.label ?? "" };
  const local = checkCaption(current, hashtags, net, brandCheck(brand));
  const use = (caption: string, tags: string) => { onApply(caption, tags); toast("Legenda aplicada. Podes editá-la à vontade."); };
  const swapHook = (line: string) => {
    const rest = current.trim().split("\n").slice(1).join("\n");
    use(rest ? `${line}\n${rest}` : line, hashtags);
  };

  return (
    <>
      <button className="btn sm ghost" onClick={() => setOpen(true)}><Sparkles /> Assistente de copy</button>
      {open && (
        <Sheet title={`Assistente de copy · ${net}`} onClose={() => setOpen(false)}>
          <Seg value={tab} onChange={setTab} options={[{ v: "rever", label: "Rever" }, { v: "melhorar", label: "Melhorar" }, { v: "alternativas", label: "Alternativas" }, { v: "ganchos", label: "Ganchos" }]} />
          <div className="col" style={{ gap: 6 }}>
            <span className="lbl" id="ca-goal">Objetivo desta publicação</span>
            <div className="seg" role="radiogroup" aria-labelledby="ca-goal" style={{ flexWrap: "wrap" }}>
              {GOALS.map((g) => <button key={g.v} role="radio" aria-checked={goal === g.v} onClick={() => setGoal(g.v)}>{g.label}</button>)}
            </div>
          </div>

          {tab === "rever" && (
            <div className="col" style={{ gap: 12 }}>
              {!current.trim() ? <p className="small muted">Escreve a legenda e volta aqui. Ou pede alternativas.</p> : (
                <>
                  <div className="col" style={{ gap: 6 }}>
                    <b className="small">Verificação rápida</b>
                    <ul className="ca-list">{local.map((c) => <li key={c.text} className={c.ok ? "ok" : "no"}><span aria-hidden>{c.ok ? "✓" : "•"}</span> {c.text}</li>)}</ul>
                  </div>
                  <button className="btn primary sm" style={{ alignSelf: "flex-start" }} disabled={review.busy} onClick={() => review.run(base)}><Sparkles className={review.busy ? "spin" : ""} /> {review.data ? "Rever outra vez" : "Rever com o Claude"}</button>
                  <ToolStatus t={review} />
                  {review.data && (
                    <div className="col rise" style={{ gap: 12 }}>
                      <div className="row" style={{ gap: 10 }}><span className={`score s${review.data.score >= 8 ? "hi" : review.data.score >= 6 ? "mid" : "lo"}`}>{review.data.score}/10</span><span className="small">{review.data.verdict}</span></div>
                      {review.data.good.length > 0 && <div className="col" style={{ gap: 6 }}><b className="small">O que está certo para a {brand?.name}</b><ul className="ca-list">{review.data.good.map((g) => <li key={g.point} className="ok"><span aria-hidden>✓</span> <span>{g.point}{g.quote && <em className="muted"> “{g.quote}”</em>}</span></li>)}</ul></div>}
                      {review.data.fixes.length > 0 && (
                        <div className="col" style={{ gap: 8 }}>
                          <b className="small">O que mudar</b>
                          {review.data.fixes.map((f, i) => (
                            <div key={i} className="sugg">
                              <div className="row wrap" style={{ gap: 6 }}><span className="chip">{AREA[f.area] ?? f.area}</span>{f.quote && <span className="small muted">“{f.quote}”</span>}</div>
                              <span className="small">{f.problem}</span>
                              <span className="small"><b>Sugestão:</b> {f.fix}</span>
                            </div>
                          ))}
                          <button className="btn sm" style={{ alignSelf: "flex-start" }} onClick={() => { setFocus(review.data!.fixes.map((f) => f.problem).join(" ")); setTab("melhorar"); }}><Wand2 /> Corrigir tudo em Melhorar</button>
                        </div>
                      )}
                      {review.data.levers.length > 0 && <div className="col" style={{ gap: 6 }}><b className="small">Alavancas de persuasão</b><ul className="ca-list">{review.data.levers.map((l) => <li key={l.name} className={l.honest ? "ok" : "no"}><span aria-hidden>{l.honest ? "✓" : "!"}</span> <span><b>{l.name}</b>: {l.how}{!l.honest && " (pode enganar o leitor: evita)"}</span></li>)}</ul></div>}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {tab === "melhorar" && (
            <div className="col" style={{ gap: 10 }}>
              <p className="small muted" style={{ margin: 0 }}>A mesma legenda, afinada: mantém a mensagem e as tuas palavras boas, tira o que soa a IA e respeita as regras da marca e da rede.</p>
              <input className="input" value={focus} onChange={(e) => setFocus(e.target.value)} placeholder="Foco (opcional): mais curta, mais calorosa, chamada à ação mais clara…" aria-label="Foco" />
              <button className="btn primary sm" style={{ alignSelf: "flex-start" }} disabled={better.busy || !current.trim()} onClick={() => better.run({ ...base, focus })}><Wand2 className={better.busy ? "spin" : ""} /> Melhorar</button>
              <ToolStatus t={better} />
              {better.data && (
                <div className="col rise" style={{ gap: 10 }}>
                  <div className="cap-opt-text">{better.data.caption}</div>
                  {better.data.hashtags && <div className="hash small">{better.data.hashtags}</div>}
                  <button className="btn sm" style={{ alignSelf: "flex-start" }} onClick={() => use(better.data!.caption, better.data!.hashtags)}><Check /> Usar esta versão</button>
                  <b className="small">O que mudou</b>
                  <ul className="ca-list">{better.data.changes.map((c, i) => <li key={i}><span aria-hidden>→</span> <span><s className="muted">{c.before}</s> {c.after} <em className="tiny muted">{c.why}</em></span></li>)}</ul>
                </div>
              )}
            </div>
          )}

          {tab === "alternativas" && (
            <div className="col" style={{ gap: 10 }}>
              <p className="small muted" style={{ margin: 0 }}>Três legendas com ângulos diferentes, para o objetivo escolhido. Escolhes uma, ou nenhuma.</p>
              <button className="btn primary sm" style={{ alignSelf: "flex-start" }} disabled={options.busy} onClick={() => options.run(base)}><Sparkles className={options.busy ? "spin" : ""} /> {options.data ? "Pedir outras 3" : "Pedir 3 alternativas"}</button>
              <ToolStatus t={options} />
              {options.data && (
                <ul className="cap-opts rise">
                  {options.data.options.map((o, i) => {
                    const issues = checkCaption(o.caption, o.hashtags, net, brandCheck(brand)).filter((c) => !c.ok);
                    return (
                      <li key={i} className={i === options.data!.recommended ? "rec" : ""}>
                        <div className="row" style={{ gap: 8 }}><b className="small">{o.angle}</b>{i === options.data!.recommended && <span className="chip t-sage">Recomendada</span>}<span className="spacer" /><button className="btn sm" onClick={() => use(o.caption, o.hashtags)}><Check /> Usar esta</button></div>
                        <div className="cap-opt-text">{o.caption}</div>
                        {o.hashtags && <div className="hash small">{o.hashtags}</div>}
                        <span className="tiny muted">{o.why}</span>
                        {issues.length > 0 && <span className="tiny late-ink">{issues.map((c) => c.text).join(" ")}</span>}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {tab === "ganchos" && (
            <div className="col" style={{ gap: 10 }}>
              <p className="small muted" style={{ margin: 0 }}>Só a primeira linha muda. {current.trim() ? <>Atual: “{firstLine(current)}”</> : "Ainda sem legenda: o gancho escolhido começa a legenda."}</p>
              <button className="btn primary sm" style={{ alignSelf: "flex-start" }} disabled={hooks.busy} onClick={() => hooks.run(base)}><Sparkles className={hooks.busy ? "spin" : ""} /> {hooks.data ? "Outros ganchos" : "Propor ganchos"}</button>
              <ToolStatus t={hooks} />
              {(brand?.strat?.hooks ?? []).length > 0 && (
                <div className="col" style={{ gap: 6 }}>
                  <span className="lbl">Ganchos guardados na Estratégia</span>
                  <span className="tiny muted">Publicações fora do normal (da marca ou de concorrentes). Usa o padrão; o Claude adapta-o quando carregas em Propor ganchos.</span>
                  <ul className="cap-opts">
                    {(brand?.strat?.hooks ?? []).slice(0, 8).map((h) => (
                      <li key={h.id}>
                        <div className="row" style={{ gap: 8 }}><span className="chip t-sky">{h.pattern}</span><span className="tiny muted">{h.source}</span></div>
                        <div className="cap-opt-text">{h.text}</div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {hooks.data && (
                <ul className="cap-opts rise">
                  {hooks.data.hooks.map((h, i) => (
                    <li key={i}>
                      <div className="row" style={{ gap: 8 }}><span className="chip">{h.type}</span><span className="spacer" /><button className="btn sm" onClick={() => swapHook(h.line)}><Check /> Usar</button></div>
                      <div className="cap-opt-text">{h.line}</div>
                      <span className="tiny muted">{h.why}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </Sheet>
      )}
    </>
  );
}
