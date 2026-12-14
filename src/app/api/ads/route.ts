import { withBudget } from "@/lib/apify";
import { NextResponse } from "next/server";
import { requireTeam } from "@/lib/server";
import { apifyReady, metaAds, type MetaAd } from "@/lib/apify";
import { persistAdMedia } from "@/lib/persist-media";

export const maxDuration = 300;

type Acc = { name: string; facebook?: string; library: string };

/** Anúncios ativos na Meta Ad Library da marca e dos concorrentes escolhidos (dados públicos, sem login). */
async function handlePOST(req: Request) {
  const auth = await requireTeam(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!apifyReady) return NextResponse.json({ error: "Falta a chave gratuita do Apify (APIFY_TOKEN) nas variáveis da Vercel." }, { status: 503 });
  const body = (await req.json().catch(() => ({}))) as { accounts?: Acc[] };
  const accounts = (body.accounts ?? []).filter((a) => a?.name).slice(0, 8);
  if (!accounts.length) return NextResponse.json({ error: "Faltam contas para pesquisar." }, { status: 400 });
  const ads: MetaAd[] = [];
  const errors: { account: string; message: string }[] = [];
  // Três contas de cada vez, para caber na memória do plano gratuito do Apify.
  for (let i = 0; i < accounts.length; i += 3) {
    const batch = accounts.slice(i, i + 3);
    const res = await Promise.allSettled(batch.map((a) => (a.facebook ? metaAds(a.name, a.facebook, false) : metaAds(a.name, a.library, true))));
    res.forEach((r, j) => {
      if (r.status === "fulfilled") ads.push(...r.value);
      else errors.push({ account: batch[j].name, message: r.reason instanceof Error ? r.reason.message : "Não foi possível ler a biblioteca." });
    });
  }
  await persistAdMedia(ads);
  return NextResponse.json({ ads, errors, fetched_at: new Date().toISOString() });
}

export const POST = (req: Request) => withBudget(285_000, () => handlePOST(req));
