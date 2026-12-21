"use client";
/** Marca > Ficha > "Estrutura do post que funciona" (`src/lib/content-formula.ts`): a estrutura numa frase e, por parte, os exemplos reais. */
import { useMemo } from "react";
import { useStore } from "@/lib/store";
import { contentFormula, formulaRecipe, type ContentFormula, type FormulaExample, type FormulaPart } from "@/lib/content-formula";
import { publicAsPosts } from "@/lib/public-posts";
import { coverOf } from "@/lib/posts";
import { useContentTags } from "@/components/content-analysis";
import { Media } from "@/components/ui";
import type { Brand, Post } from "@/lib/types";

const x = (r: number) => `${r.toFixed(1).replace(".", ",")}×`;

function Example({ p, e, post }: { p: FormulaPart; e: FormulaExample; post?: Post }) {
  const { db } = useStore();
  if (p.key === "visual") {
    const c = post ? coverOf(post, db.versions) : null;
    return (
      <figure className="pf-ex-img">
        <Media url={c?.url} kind={c?.kind} seed={e.id} className="pf-thumb" />
        <figcaption>{x(e.rel)} o habitual</figcaption>
      </figure>
    );
  }
  return (
    <figure className={`pf-ex-txt ${p.key}`}>
      <p>{e.text}</p>
      <figcaption>{x(e.rel)} o habitual{p.key === "length" ? ` · ${e.chars} caracteres` : ""}</figcaption>
    </figure>
  );
}

export function ContentFormulaCard({ brand }: { brand: Brand }) {
  const { db } = useStore();
  const tags = useContentTags(brand);
  const own = useMemo(() => db.competitor_posts.filter((p) => p.competitor_id === `self-${brand.id}`), [db.competitor_posts, brand.id]);
  const saved = brand.strat?.contentFormula;
  const f: ContentFormula | null = useMemo(() => contentFormula(own, tags.data), [own, tags.data]) ?? (saved?.parts ? saved : null);
  const byId = useMemo(() => new Map(publicAsPosts(own, brand.id, db.posts).map((p) => [p.id, p])), [own, brand.id, db.posts]);
  return (
    <div className="card pad pf" id="estrutura">
      <div className="section-title">
        <h2>Estrutura do post que funciona</h2>
        {f && <span className="tiny muted">{f.n} publicações dos últimos {f.days} dias, afinada todos os dias</span>}
      </div>
      {!f ? (
        <p className="small muted" style={{ margin: 0 }}>{tags.busy ? `A ler ${tags.todo} publicações.` : "Aparece quando houver pelo menos 8 publicações públicas da marca com números e uma diferença clara no que rende."}</p>
      ) : (
        <>
          <p className="pf-recipe">{formulaRecipe(f)}</p>
          <div className="pf-rows">
            {f.parts.map((p) => (
              <section key={p.key} className="pf-row">
                <div className="pf-key">
                  <span className="pf-label">{p.label}</span>
                  <b>{p.value}</b>
                  <span className="pf-num">{x(p.ratio)} o habitual · {p.n} publicações</span>
                  {p.worse && <span className="pf-worse">Rende menos: {p.worse.value} ({x(p.worse.ratio)})</span>}
                </div>
                <div className={`pf-ex ${p.key}`}>{p.examples.map((e) => <Example key={e.id} p={p} e={e} post={byId.get(e.id)} />)}</div>
              </section>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
