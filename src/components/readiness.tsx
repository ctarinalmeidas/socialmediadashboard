"use client";
import Link from "next/link";
import { isRival } from "@/lib/handles";
import { useStore } from "@/lib/store";
import { stratOf } from "@/lib/strategy";
import { PRODUCTS_ID, productPrefs, shownProducts, type ProductsData } from "@/lib/products-shared";
import type { Brand } from "@/lib/types";
import { Ring } from "./estrategia/hero";

type Item = { label: string; ok: boolean; href: string };

/** O que já está preenchido na base da marca e o que falta, com atalho para cada ponto. */
export function readiness(brand: Brand, db: ReturnType<typeof useStore>["db"]): Item[] {
  const st = stratOf(brand);
  const l = brand.links ?? {};
  const rivals = db.competitors.filter((c) => c.brand_id === brand.id && isRival(c));
  const own = db.competitors.find((c) => c.brand_id === brand.id && c.kind === "marca");
  const ownPosts = own ? db.competitor_posts.some((p) => p.competitor_id === own.id) : false;
  const sold = shownProducts(db.insights.find((i) => i.id === PRODUCTS_ID(brand.id))?.data as unknown as ProductsData | undefined, productPrefs(brand)).filter((p) => !p.gone);
  // O nome segue o que a marca vende; antes da recolha ainda não se sabe.
  const goods = sold.some((p) => p.kind === "produto"), services = sold.some((p) => p.kind === "servico");
  const offer = goods && services ? "Produtos e serviços" : services ? "Serviços" : goods ? "Produtos" : "Produtos ou serviços";
  return [
    { label: "Website", ok: !!l.site, href: "/marca?tab=ligacoes" },
    { label: "Redes sociais", ok: !!(l.instagram || l.facebook || l.tiktok || l.linkedin || l.youtube), href: "/marca?tab=ligacoes" },
    { label: "Posicionamento", ok: !!(brand.positioning || brand.profile?.oneLiner), href: "/marca" },
    { label: offer, ok: sold.length > 0, href: "/marca?tab=produtos" },
    { label: "Auditoria da marca", ok: !!(st.audit || st.auditSkip), href: "/marca?tab=auditoria" },
    { label: "Público-alvo", ok: !!brand.audience?.trim() || (brand.personas ?? []).some((p) => p.name), href: "/marca?tab=audiencia" },
    { label: "Tom de voz", ok: !!(st.voice?.target?.length || brand.voice_traits?.length), href: "/estrategia?passo=voz" },
    { label: "Pilares de conteúdo", ok: brand.pillars.length >= 3, href: "/estrategia?passo=pilares" },
    { label: "Estilo visual", ok: !!(brand.visual || brand.palette?.length), href: "/marca" },
    { label: "Concorrentes", ok: rivals.length > 0, href: "/concorrentes" },
    { label: "Dados públicos das redes", ok: ownPosts, href: "/marca?tab=publicacoes" },
  ];
}

export function BrandReadiness({ brand, compact = false, onTab }: { brand: Brand; compact?: boolean; /** Na própria página Marca, os atalhos mudam só o separador. */ onTab?: (tab: string) => void }) {
  const { db } = useStore();
  const items = readiness(brand, db);
  const done = items.filter((i) => i.ok).length;
  const pc = Math.round((done / items.length) * 100);
  if (compact && pc === 100) return null;
  const missing = items.filter((i) => !i.ok);
  return (
    <section className="ready-line" aria-label="Base da marca">
      <Ring size={34} segs={[{ label: "feito", value: pc || 0.001, color: "#1d1d1f" }, { label: "falta", value: 100 - pc, color: "transparent" }]} label={`Base da marca ${pc}% preenchida`} />
      <b>Base da marca {pc}%</b>
      {!missing.length ? <span className="small muted">Completa.</span> : (
        <span className="ready-miss"><span className="small muted">Por preencher:</span>
          {missing.map((i) => <Link key={i.label} href={i.href} onClick={(e) => { if (onTab && i.href.startsWith("/marca")) { e.preventDefault(); onTab(new URLSearchParams(i.href.split("?")[1]).get("tab") ?? "resumo"); } }}>{i.label}</Link>)}
        </span>
      )}
    </section>
  );
}
