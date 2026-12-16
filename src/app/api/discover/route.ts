import { withBudget, apifyReady } from "@/lib/apify";
import { NextResponse } from "next/server";
import { requireTeam } from "@/lib/server";
import { apiError, aiReady, NO_AI } from "@/lib/claude-run";
import { phaseJudge, phasePlan, phaseSearch, phaseVerify, type Candidate, type Checked, type Plan, type Rival } from "@/lib/rival-discovery";
import { reviewRivals } from "@/lib/rivals-review";
import type { Brand } from "@/lib/types";

export const maxDuration = 300;

export type Proposed = Rival;

interface Body {
  phase?: "review" | "plan" | "search" | "verify" | "judge";
  brand?: Partial<Brand>; brand_id?: string;
  plan?: Plan; round?: number; exclude?: string[]; related?: string[];
  candidates?: Candidate[]; checked?: Checked[]; adPages?: string[]; fbFound?: string[];
}

/**
 * Concorrentes nas redes, uma etapa por pedido (ver `src/lib/rival-discovery.ts` e `src/lib/rivals-review.ts`).
 * O painel encadeia as etapas em `src/lib/rivals-client.ts`: review → plan → search → verify → judge, em rondas até haver concorrentes.
 */
async function handlePOST(req: Request) {
  const auth = await requireTeam(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!apifyReady) return NextResponse.json({ error: "Falta o APIFY_TOKEN para pesquisar concorrentes." }, { status: 503 });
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
    if (phase === "search") return NextResponse.json(await phaseSearch(brand, body.plan, body.round ?? 1, body.exclude ?? [], body.related ?? []));
    if (phase === "verify") return NextResponse.json(await phaseVerify(brand, body.candidates ?? [], body.plan?.core ?? []));
    if (phase === "judge") return NextResponse.json({ competitors: await phaseJudge(brand, body.plan, body.checked ?? [], body.adPages ?? [], body.fbFound ?? []) });
    return NextResponse.json({ error: "Etapa desconhecida." }, { status: 400 });
  } catch (e) {
    const { error, status } = apiError(e);
    return NextResponse.json({ error }, { status });
  }
}

export const POST = (req: Request) => withBudget(270_000, () => handlePOST(req));
