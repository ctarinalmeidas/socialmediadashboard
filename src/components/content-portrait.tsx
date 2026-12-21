"use client";
/** Marca > Ficha > "O que a marca publica": retrato do conteúdo atual (`src/lib/content-portrait.ts`). */
import { useMemo } from "react";
import { useStore } from "@/lib/store";
import { contentPortrait, type PortraitLine, type PortraitSection } from "@/lib/content-portrait";
import { useContentTags } from "@/components/content-analysis";
import type { Brand } from "@/lib/types";

const pc = (x: number) => `${Math.round(x * 100)}%`;
const ratioText = (r: number | null) => (r === null ? "" : r > 0.85 && r < 1.15 ? "o habitual" : `${r.toFixed(1).replace(".", ",")}× o habitual`);

function Line({ l }: { l: PortraitLine }) {
  return (
    <li>
      <span className="rt-name">{l.name}</span>
      <span className="cw-meter" aria-hidden><i style={{ width: `${Math.max(3, l.share * 100)}%` }} /></span>
      <span className="rt-pc">{pc(l.share)}</span>
      <span className="rt-r">{ratioText(l.ratio)}</span>
    </li>
  );
}

function Section({ s }: { s: PortraitSection }) {
  const ex = s.key === "subject" || s.key === "image" ? s.lines.filter((l) => l.examples?.length).slice(0, 3) : [];
  return (
    <section className="rt-sec">
      <h4>{s.title}</h4>
      <p>{s.text}</p>
      <ul className="rt-lines">{s.lines.slice(0, 6).map((l) => <Line key={l.name} l={l} />)}</ul>
      {ex.length > 0 && (
        <dl className="rt-ex">
          {ex.map((l) => <div key={l.name}><dt>{l.name}</dt><dd>{l.examples![0]}</dd></div>)}
        </dl>
      )}
    </section>
  );
}

export function ContentPortraitCard({ brand }: { brand: Brand }) {
  const { db } = useStore();
  const tags = useContentTags(brand);
  const live = useMemo(() => contentPortrait(db.competitor_posts.filter((p) => p.competitor_id === `self-${brand.id}`), tags.data), [db.competitor_posts, brand.id, tags.data]);
  const p = live ?? brand.strat?.contentPortrait ?? null;
  return (
    <div className="card pad rt" id="conteudo">
      <div className="section-title">
        <h2>O que a marca publica</h2>
        {p && <span className="tiny muted">{p.n} publicações públicas, últimos {p.days} dias, {p.perWeek.toFixed(1).replace(".", ",")} por semana</span>}
      </div>
      {!p ? (
        <p className="small muted" style={{ margin: 0 }}>{tags.busy ? `A ler a imagem e a legenda de ${tags.todo} publicações.` : "Aparece quando houver pelo menos 4 publicações públicas da marca recolhidas."}</p>
      ) : (
        <>
          <div className="rt-grid">{p.sections.map((s) => <Section key={s.key} s={s} />)}</div>
          {(p.repeats.length > 0 || p.gaps.length > 0) && (
            <div className="rt-sum">
              {p.repeats.length > 0 && <section className="rt-sec"><h4>O que se repete</h4><ul className="rt-list">{p.repeats.map((r) => <li key={r}>{r}</li>)}</ul></section>}
              {p.gaps.length > 0 && <section className="rt-sec"><h4>Por explorar</h4><ul className="rt-list">{p.gaps.map((r) => <li key={r}>{r}</li>)}</ul></section>}
            </div>
          )}
          <p className="tiny muted" style={{ margin: 0 }}>Assuntos, tipo, foco e imagem vêm da leitura de cada publicação; formato, copy e ritmo são contados. O rendimento compara cada grupo com o habitual da conta na mesma rede. Este retrato entra nas propostas do calendário, nas publicações recomendadas e em todas as análises.</p>
        </>
      )}
    </div>
  );
}
