import { NextResponse } from "next/server";
import { requireTeam } from "@/lib/server";
import { brandContext } from "@/lib/claude";
import { apiError, research, structured, urlsIn } from "@/lib/claude-run";
import type { Brand } from "@/lib/types";

export const maxDuration = 300;

export interface Proposed { name: string; instagram: string; tiktok: string; facebook: string; website: string; why: string; source: string }

/** O Claude procura concorrentes diretos no mesmo país. Só propõe: a equipa escolhe quais acompanhar. */
export async function POST(req: Request) {
  const auth = await requireTeam(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: "Falta a chave da Anthropic (ANTHROPIC_API_KEY) na Vercel." }, { status: 503 });
  const body = (await req.json().catch(() => ({}))) as { brand?: Partial<Brand>; exclude?: string[] };
  if (!body.brand?.name) return NextResponse.json({ error: "Falta a marca." }, { status: 400 });
  const country = body.brand.country || "PT";
  try {
    const report = await research(
      `Encontra 6 a 10 concorrentes diretos desta marca nas redes sociais, no mesmo país (${country}).\n\n${brandContext(body.brand)}\n\n` +
      "Concorrente direto = vende o mesmo tipo de produto ou serviço ao mesmo público, no mesmo mercado. Inclui marcas grandes e pequenas, e páginas ou criadores que disputam a mesma atenção se forem muito relevantes. " +
      `Ignora estas, que já são acompanhadas: ${(body.exclude ?? []).join(", ") || "nenhuma"}. ` +
      "Para cada um indica o nome, as contas de Instagram, TikTok e Facebook e o site, só se as confirmaste numa fonte (nunca adivinhes um @), e uma frase sobre porque é concorrente. Termina com a lista de fontes.",
      8,
    );
    const schema = {
      type: "object", additionalProperties: false, required: ["competitors"],
      properties: {
        competitors: {
          type: "array",
          items: {
            type: "object", additionalProperties: false,
            required: ["name", "instagram", "tiktok", "facebook", "website", "why", "source"],
            properties: { name: { type: "string" }, instagram: { type: "string" }, tiktok: { type: "string" }, facebook: { type: "string" }, website: { type: "string" }, why: { type: "string" }, source: { type: "string" } },
          },
        },
      },
    };
    const out = await structured<{ competitors: Proposed[] }>(
      "Passa este relatório para a lista pedida. instagram e tiktok: só o nome de utilizador, sem @ nem link. facebook e website: URL completo. Campo sem informação confirmada = string vazia. source: o URL onde confirmaste.\n\n" + report,
      schema,
    );
    return NextResponse.json({ competitors: out.competitors.slice(0, 10), sources: urlsIn(report) });
  } catch (e) {
    const { error, status } = apiError(e);
    return NextResponse.json({ error }, { status });
  }
}
