"use client";
/** Marca > Ficha > "Estrutura que funciona" (`src/lib/content-formula.ts`): a publicação que mais rende, elemento a elemento, com publicações reais. */
import { useMemo } from "react";
import { useStore } from "@/lib/store";
import { contentFormula, type ContentFormula, type FormulaExample, type FormulaPart } from "@/lib/content-formula";
import { publicAsPosts } from "@/lib/public-posts";
import { PostMock, useContentTags } from "@/components/content-analysis";
import type { Brand, Post } from "@/lib/types";

const x = (r: number) => `${r.toFixed(1).replace(".", ",")}×`;

function Parts({ parts }: { parts: FormulaPart[] }) {
  return (
    <dl className="sf-parts">
      {parts.map((p) => (
        <div key={p.key}>
          <dt>{p.label}</dt>
          <dd><b>{p.value}</b><span>{x(p.ratio)} o habitual · {p.n} publicações</span></dd>
        </div>
      ))}
    </dl>
  );
}

function Posts({ list, total, byId, brand }: { list: FormulaExample[]; total: number; byId: Map<string, Post>; brand: Brand }) {
  const { db } = useStore();
  const posts = list.map((e) => ({ e, post: byId.get(e.id) })).filter((y): y is { e: FormulaExample; post: Post } => !!y.post);
  if (!posts.length) return null;
  return (
    <div className="sf-posts">
      {posts.map(({ e, post }) => (
        <PostMock key={e.id} full brand={brand} versions={db.versions}
          e={{ post, rel: e.rel, hook: e.hook, angle: "", visual: "" }}
          note={`${x(e.rel)} o habitual · segue ${e.match} de ${total}`} />
      ))}
    </div>
  );
}

export function ContentFormulaCard({ brand }: { brand: Brand }) {
  const { db } = useStore();
  const tags = useContentTags(brand);
  const own = useMemo(() => db.competitor_posts.filter((p) => p.competitor_id === `self-${brand.id}`), [db.competitor_posts, brand.id]);
  const f: ContentFormula | null = useMemo(() => contentFormula(own, tags.data), [own, tags.data]) ?? brand.strat?.contentFormula ?? null;
  const byId = useMemo(() => new Map(publicAsPosts(own, brand.id, db.posts).map((p) => [p.id, p])), [own, brand.id, db.posts]);
  return (
    <div className="card pad sf" id="estrutura">
      <div className="section-title">
        <h2>Estrutura que funciona</h2>
        {f && <span className="tiny muted">{f.n} publicações dos últimos {f.days} dias, afinada todos os dias</span>}
      </div>
      {!f ? (
        <p className="small muted" style={{ margin: 0 }}>{tags.busy ? `A ler a imagem e a legenda de ${tags.todo} publicações.` : "Aparece quando houver pelo menos 8 publicações públicas da marca com números e uma diferença clara no que rende."}</p>
      ) : (
        <>
          <section className="sf-block">
            <h4>A seguir em cada publicação</h4>
            <Parts parts={f.best} />
            <Posts list={f.examples} total={f.best.length} byId={byId} brand={brand} />
          </section>
          {f.worst.length > 0 && (
            <section className="sf-block">
              <h4>A evitar</h4>
              <Parts parts={f.worst} />
              <Posts list={f.weak} total={f.worst.length} byId={byId} brand={brand} />
            </section>
          )}
          <p className="tiny muted" style={{ margin: 0 }}>Cada elemento compara as publicações que o têm com o habitual da conta na mesma rede. O Gerar calendário e as publicações recomendadas seguem esta estrutura, e cada publicação nova volta a afiná-la.</p>
        </>
      )}
    </div>
  );
}
