"use client";
import { useState } from "react";
import { Check, Sparkles, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { isLive, LIVE_HINT, postApi } from "@/lib/api-client";
import { checkCaption, GOALS } from "@/lib/caption-check";
import { Modal } from "./ui";
import type { Post } from "@/lib/types";

type Option = { angle: string; caption: string; hashtags: string; why: string };

/** O Claude propõe 3 legendas para a rede escolhida; a pessoa lê, compara e escolhe. Nada muda sem clicar em "Usar esta". */
export function CaptionAssist({ post, net, current, onApply }: { post: Post; net: string; current: string; onApply: (caption: string, hashtags: string) => void }) {
  const { brandOf, toast } = useStore();
  const [open, setOpen] = useState(false);
  const [goal, setGoal] = useState("guardados");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [opts, setOpts] = useState<Option[]>([]);
  const [rec, setRec] = useState(0);

  const run = async () => {
    if (!isLive) { setErr(LIVE_HINT); return; }
    setBusy(true); setErr("");
    try {
      const r = await postApi<{ options: Option[]; recommended: number }>("/api/caption", { brand: brandOf(post.brand_id), post, platform: net, goal, current });
      setOpts(r.options); setRec(r.recommended);
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };

  return (
    <>
      <button className="btn sm ghost" onClick={() => setOpen(true)}><Sparkles /> Propor legendas</button>
      {open && (
        <Modal onClose={() => setOpen(false)}>
          <div className="col" style={{ gap: 14, padding: 24 }}>
            <div className="row"><h2 style={{ fontSize: 17 }}>Legendas para o {net}</h2><span className="spacer" /><button className="btn ghost icon-btn" aria-label="Fechar" onClick={() => setOpen(false)}><X /></button></div>
            <p className="small muted" style={{ margin: 0 }}>O Claude escreve 3 opções no tom de voz da marca, com a primeira linha a prender e uma só chamada à ação. Escolhes a que serve, ou nenhuma.</p>
            <div className="col" style={{ gap: 6 }}>
              <span className="lbl" id="goal-l">Objetivo desta publicação</span>
              <div className="seg" role="radiogroup" aria-labelledby="goal-l">
                {GOALS.map((g) => <button key={g.v} role="radio" aria-checked={goal === g.v} onClick={() => setGoal(g.v)}>{g.label}</button>)}
              </div>
            </div>
            <button className="btn primary" style={{ alignSelf: "flex-start" }} onClick={run} disabled={busy}><Sparkles /> {busy ? "A escrever…" : opts.length ? "Pedir outras 3" : "Pedir 3 opções"}</button>
            {err && <p className="small late-ink" role="alert" style={{ margin: 0 }}>{err}</p>}
            {opts.length > 0 && (
              <ul className="cap-opts" aria-live="polite">
                {opts.map((o, i) => {
                  const issues = checkCaption(o.caption, o.hashtags, net).filter((c) => !c.ok);
                  return (
                    <li key={i} className={i === rec ? "rec" : ""}>
                      <div className="row" style={{ gap: 8 }}>
                        <b className="small">{o.angle}</b>
                        {i === rec && <span className="chip t-sage">Recomendada</span>}
                        <span className="spacer" />
                        <button className="btn sm" onClick={() => { onApply(o.caption, o.hashtags); toast("Legenda aplicada. Podes editá-la à vontade."); setOpen(false); }}><Check /> Usar esta</button>
                      </div>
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
        </Modal>
      )}
    </>
  );
}
