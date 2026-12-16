"use client";
import { useStore } from "@/lib/store";
import { isRival } from "@/lib/handles";
import { AutoText } from "./brief";
import { profileOf } from "./brand-profile";
import type { Brand, Competitor } from "@/lib/types";

type BriefKey = keyof NonNullable<Competitor["brief"]>;
const FIELDS: [BriefKey, string, string][] = [
  ["positioning", "Posicionamento", "O que dizem ser, numa frase"],
  ["message", "Mensagem principal", "A frase ou ideia que mais repetem"],
  ["themes", "Temas", "Sobre o que publicam (3 a 5)"],
  ["tone", "Tom", "Como falam"],
  ["strong", "Fazem bem", "O que resulta para eles e podemos aprender"],
  ["gap", "Lacuna", "O que não fazem e o público quer"],
];

/**
 * Fichas competitivas (skill competitive-brief): para cada concorrente, posicionamento,
 * mensagem, temas, tom, o que fazem bem e a lacuna. Fecha com a maior oportunidade e a maior
 * ameaça, que aparecem também na Estratégia da marca.
 */
export function CompetitiveBriefs({ brand }: { brand: Brand }) {
  const { db, upsert } = useStore();
  const rivals = db.competitors.filter((c) => c.brand_id === brand.id && isRival(c));
  const pr = profileOf(brand);
  const setP = (p: Partial<typeof pr>) => upsert("brands", { ...brand, profile: { ...pr, ...p } });
  if (!rivals.length) return null;
  return (
    <section className="col" style={{ gap: 12 }} aria-labelledby="cb-h">
      <div className="section-title" style={{ marginBottom: -4 }}><h2 className="sec-h" id="cb-h">Fichas competitivas</h2><span className="tiny muted">o que se lê nas contas e no site deles; os números estão na comparação</span></div>
      <div className="grid g2">
        {rivals.map((c) => {
          const b = c.brief ?? {};
          return (
            <div key={c.id} className="card pad col" style={{ gap: 8 }}>
              <div className="section-title" style={{ marginBottom: 0 }}><h2>{c.name}</h2>{c.instagram && <span className="tiny muted">@{c.instagram}</span>}</div>
              <dl className="kv2 cb-kv">
                {FIELDS.map(([k, label, ph]) => (
                  <div key={k} style={{ display: "contents" }}>
                    <dt>{label}</dt>
                    <dd style={{ margin: 0 }}><AutoText editable label={`${label} de ${c.name}`} value={b[k] ?? ""} placeholder={ph} onCommit={(v) => upsert("competitors", { ...c, brief: { ...b, [k]: v } })} /></dd>
                  </div>
                ))}
              </dl>
            </div>
          );
        })}
      </div>
      <div className="card pad">
        <div className="section-title"><h2>Para a estratégia</h2><span className="tiny muted">aparece em Marca &gt; Estratégia</span></div>
        <div className="kv">
          <div className="k">Maior oportunidade</div><div className="v"><AutoText editable label="Maior oportunidade" value={pr.opportunity ?? ""} placeholder="O espaço que nenhum concorrente ocupa" onCommit={(opportunity) => setP({ opportunity })} /></div>
          <div className="k">Maior ameaça</div><div className="v"><AutoText editable label="Maior ameaça" value={pr.threat ?? ""} placeholder="O que um concorrente faz melhor" onCommit={(threat) => setP({ threat })} /></div>
        </div>
      </div>
    </section>
  );
}
