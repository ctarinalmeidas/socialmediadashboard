"use client";
import { Fragment } from "react";
import { ExternalLink, Plus, Trash2 } from "lucide-react";
import { AutoText } from "./brief";
import { ConfirmButton } from "./ui";
import { uid } from "@/lib/format";
import type { Brand, BrandProfile, RefPost } from "@/lib/types";

type P = { brand: Brand; save: (b: Brand) => void };

export const profileOf = (b: Brand): BrandProfile => b.profile ?? {};
const lines = (v: string) => v.split("\n").map((x) => x.trim()).filter(Boolean);

/** Campo de várias linhas guardado como lista (uma entrada por linha). */
export function Lines({ value, placeholder, onCommit, label }: { value?: string[]; placeholder: string; onCommit: (v: string[]) => void; label: string }) {
  return <AutoText editable value={(value ?? []).join("\n")} placeholder={placeholder} label={label} onCommit={(v) => onCommit(lines(v))} />;
}

function Box({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="card pad col" style={{ gap: 8 }}>
      <div className="section-title" style={{ marginBottom: 0 }}><h2>{title}</h2>{hint && <span className="tiny muted">{hint}</span>}</div>
      {children}
    </div>
  );
}

/**
 * Essência, provas, guardrails e referências (método da skill brand-profile):
 * as decisões que fazem o conteúdo soar a esta marca e a nenhuma outra.
 */
export function ProfileEssence({ brand, save }: P) {
  const pr = profileOf(brand);
  const set = (p: Partial<BrandProfile>) => save({ ...brand, profile: { ...pr, ...p } });
  return (
      <section id="essencia" className="col" style={{ gap: 12 }} aria-labelledby="essencia-h">
        <h2 className="sec-h" id="essencia-h">Essência</h2>
        <div className="card pad col" style={{ gap: 6 }}>
          <span className="lbl">O que a marca é, numa frase que um estranho percebe</span>
          <AutoText editable className="lead-text" value={pr.oneLiner ?? ""} label="O que a marca é" placeholder="Ex.: charcutaria portuguesa de tradição que cura presuntos há três gerações." onCommit={(oneLiner) => set({ oneLiner })} />
        </div>
        <div className="grid g2">
          <Box title="Ponto de vista" hint="opiniões fortes, uma por linha">
            <Lines value={pr.pov} label="Ponto de vista" placeholder="Ex.: um bom presunto não se apressa." onCommit={(pov) => set({ pov })} />
          </Box>
          <Box title="Provas" hint="só factos reais, um por linha">
            <Lines value={pr.proof} label="Provas" placeholder="Números, prémios, anos de casa, clientes que a marca pode citar." onCommit={(proof) => set({ proof })} />
          </Box>
        </div>
        <Box title="Chamadas à ação" hint="as que a marca quer usar, uma por linha">
          <Lines value={pr.ctas} label="Chamadas à ação" placeholder="Ex.: Guarde para a próxima tábua · Encontre-nos no supermercado mais perto" onCommit={(ctas) => set({ ctas })} />
        </Box>
      </section>
  );
}

/** Guardrails e referências: as regras que a verificação das legendas aplica. */
export function ProfileRules({ brand, save }: P) {
  const pr = profileOf(brand);
  const set = (p: Partial<BrandProfile>) => save({ ...brand, profile: { ...pr, ...p } });
  return (
    <>
      <section id="guardrails" className="col" style={{ gap: 12 }} aria-labelledby="guard-h">
        <div className="section-title" style={{ marginBottom: -4 }}><h2 className="sec-h" id="guard-h">Guardrails</h2><span className="tiny muted">a verificação das legendas avisa quando uma regra é quebrada, incluindo as palavras a evitar da Voz</span></div>
        <div className="grid g2">
          <Box title="Não pode afirmar" hint="legal, saúde, preço">
            <Lines value={pr.noClaims} label="Alegações proibidas" placeholder="Ex.: “saudável”, “o melhor de Portugal”" onCommit={(noClaims) => set({ noClaims })} />
          </Box>
          <Box title="Temas a evitar">
            <Lines value={pr.avoid} label="Temas a evitar" placeholder="Ex.: política, concorrentes pelo nome" onCommit={(avoid) => set({ avoid })} />
          </Box>
        </div>
        <div className="card pad kv">
          {([
            ["emoji", "Emojis", "Ex.: no máximo um, nunca no início"],
            ["hashtagPolicy", "Hashtags", "Ex.: 3 a 5, sempre #damatta"],
            ["aiPolicy", "Uso de IA", "Ex.: sem pessoas geradas por IA; imagens geradas só com indicação"],
            ["access", "Acessibilidade", "Ex.: texto alternativo em todas as imagens, legendas em todos os vídeos"],
          ] as const).map(([k, label, ph]) => (
            <Fragment key={k}>
              <div className="k">{label}</div>
              <div className="v"><AutoText editable value={pr[k] ?? ""} label={label} placeholder={ph} onCommit={(v) => set({ [k]: v })} /></div>
            </Fragment>
          ))}
        </div>
      </section>

      <section id="referencias" className="col" style={{ gap: 12 }} aria-labelledby="ref-h">
        <h2 className="sec-h" id="ref-h">Referências</h2>
        <div className="grid g2">
          <RefList title="Publicações que a marca adora" list={pr.loves ?? []} onChange={(loves) => set({ loves })} />
          <RefList title="Publicações que não quer ser" list={pr.hates ?? []} onChange={(hates) => set({ hates })} />
        </div>
      </section>
    </>
  );
}

function RefList({ title, list, onChange }: { title: string; list: RefPost[]; onChange: (l: RefPost[]) => void }) {
  const patch = (id: string, p: Partial<RefPost>) => onChange(list.map((x) => (x.id === id ? { ...x, ...p } : x)));
  return (
    <div className="card pad col" style={{ gap: 10 }}>
      <div className="section-title" style={{ marginBottom: 0 }}><h2>{title}</h2><span className="spacer" /><button className="btn sm" onClick={() => onChange([...list, { id: uid("rf"), url: "", why: "" }])}><Plus /> Referência</button></div>
      {list.length === 0 && <p className="small muted" style={{ margin: 0 }}>Um link e uma linha a dizer porquê. Mostra melhor do que qualquer adjetivo.</p>}
      {list.map((r) => (
        <div key={r.id} className="ref-row">
          <label className="sr-only" htmlFor={`u-${r.id}`}>Link</label>
          <input id={`u-${r.id}`} className="input sm" defaultValue={r.url} placeholder="https://" onBlur={(e) => e.target.value !== r.url && patch(r.id, { url: e.target.value.trim() })} />
          <label className="sr-only" htmlFor={`w-${r.id}`}>Porquê</label>
          <input id={`w-${r.id}`} className="input sm" defaultValue={r.why} placeholder="Porquê" onBlur={(e) => e.target.value !== r.why && patch(r.id, { why: e.target.value })} />
          {r.url ? <a className="btn ghost sm icon-btn" href={r.url} target="_blank" rel="noreferrer" aria-label="Abrir referência"><ExternalLink /></a> : <span />}
          <ConfirmButton className="btn ghost sm icon-btn" label="Apagar referência" confirmLabel="Apagar?" onConfirm={() => onChange(list.filter((x) => x.id !== r.id))}><Trash2 /></ConfirmButton>
        </div>
      ))}
    </div>
  );
}
