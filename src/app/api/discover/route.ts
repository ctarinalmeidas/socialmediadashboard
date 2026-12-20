import { withBudget } from "@/lib/apify";
import { phaseConfirm, phaseSiteCheck, phaseSites, type SiteFound, type SiteHit } from "@/lib/rival-sites";
import { bdSpend, bdTake } from "@/lib/brightdata";
import { NextResponse } from "next/server";
import { requireTeam } from "@/lib/server";
import { apiError, aiReady, NO_AI } from "@/lib/claude-run";
import { fitWords, phaseJudge, phasePlan, phaseSearch, phaseVerify, type Candidate, type Checked, type Plan, type Rival } from "@/lib/rival-discovery";
import { reviewRivals } from "@/lib/rivals-review";
import { phaseMarket, phaseNames, phaseShelf, type MarketData, type ShelfName } from "@/lib/rival-market";
import type { Brand } from "@/lib/types";

export const maxDuration = 300;

export type Proposed = Rival;

interface Body {
  phase?: "review" | "plan" | "market" | "shelf" | "names" | "sites" | "sitecheck" | "confirm" | "search" | "verify" | "judge";
  shelves?: MarketData["shelves"]; shop?: MarketData["shop"]; advertisers?: string[]; names?: ShelfName[]; tagOwners?: string[];
  sites?: SiteHit[]; found?: SiteFound[];
  brand?: Partial<Brand>; brand_id?: string;
  plan?: Plan; round?: number; exclude?: string[]; related?: string[];
  candidates?: Candidate[]; checked?: Checked[]; adPages?: string[]; fbFound?: string[];
}

/**
 * Concorrentes nas redes, uma etapa por pedido (ver `src/lib/rival-discovery.ts` e `src/lib/rivals-review.ts`).
 * O painel encadeia as etapas em `src/lib/rivals-client.ts`: review → plan → market → shelf → names → sitecheck → confirm → judge
 * (procura pelo mercado: SEO, anúncios, Shopping e prateleiras, `src/lib/rival-market.ts`), depois sites → sitecheck → confirm → judge (procura pelos sites do nicho),
 * e só se faltarem concorrentes, search → verify → judge (contas do Instagram). Em rondas até haver concorrentes.
 */
async function handlePOST(req: Request) {
  const auth = await requireTeam(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const body = (await req.json().catch(() => ({}))) as Body;
  const phase = body.phase ?? "review";
  try {
    if (phase === "review") {
      const id = body.brand_id ?? body.brand?.id;
      if (!id) return NextResponse.json({ error: "Falta a marca." }, { status: 400 });
      return NextResponse.json(await reviewRivals(id));
    }
    const brand = body.brand;
    if (!brand?.name) return NextResponse.json({ error: "Falta a marca." }, { status: 400 });
    if (phase === "plan") {
      if (!aiReady()) return NextResponse.json({ error: NO_AI }, { status: 503 });
      return NextResponse.json({ plan: await phasePlan(brand) });
    }
    if (!body.plan) return NextResponse.json({ error: "Falta o plano de pesquisa." }, { status: 400 });
    const spent = async <T,>(x: T) => { if (brand.id) await bdSpend(brand.id, bdTake()).catch(() => undefined); return NextResponse.json(x); };
    if (phase === "market") return spent(await phaseMarket(brand, body.plan, body.exclude ?? []));
    if (phase === "shelf") return spent(await phaseShelf(brand, body.plan, body.shelves ?? [], body.shop ?? [], body.advertisers ?? []));
    if (phase === "names") return spent(await phaseNames(brand, body.plan, body.names ?? [], body.exclude ?? []));
    if (phase === "sites") return spent(await phaseSites(brand, body.plan, body.round ?? 1, body.exclude ?? []));
    if (phase === "sitecheck") return spent(await phaseSiteCheck(brand, body.plan, body.sites ?? []));
    if (phase === "confirm") return spent(await phaseConfirm(brand, body.plan, body.found ?? []));
    if (phase === "search") return NextResponse.json(await phaseSearch(brand, body.plan, body.round ?? 1, body.exclude ?? [], body.related ?? [], body.tagOwners ?? []));
    if (phase === "verify") return NextResponse.json(await phaseVerify(brand, body.candidates ?? [], body.plan?.core ?? [], fitWords(body.plan)));
    if (phase === "judge") return NextResponse.json({ competitors: await phaseJudge(brand, body.plan, body.checked ?? [], body.adPages ?? [], body.fbFound ?? []) });
    return NextResponse.json({ error: "Etapa desconhecida." }, { status: 400 });
  } catch (e) {
    const { error, status } = apiError(e);
    return NextResponse.json({ error }, { status });
  }
}

export const POST = (req: Request) => withBudget(270_000, () => handlePOST(req));
