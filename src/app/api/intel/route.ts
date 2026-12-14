import { withBudget } from "@/lib/apify";
import { NextResponse } from "next/server";
import { requireTeam } from "@/lib/server";
import { brandContext, FIELD_KEYS } from "@/lib/claude";
import { aiReady, apiError, NO_AI, research, structured } from "@/lib/claude-run";
import { BRAND_FIELDS } from "@/lib/constants";
import type { Brand } from "@/lib/types";

export const maxDuration = 300;

function cleanUrls(urls: unknown): string[] {
  if (!Array.isArray(urls)) return [];
  return urls
    .map((u) => String(u).trim())
    .filter((u) => /^https?:\/\/[^\s]+$/i.test(u))
    .slice(0, 8);
}

async function handlePOST(req: Request) {
  const auth = await requireTeam(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!aiReady()) return NextResponse.json({ error: NO_AI }, { status: 503 });

  const body = (await req.json().catch(() => ({}))) as { brand?: Partial<Brand>; urls?: string[]; notes?: string };
  const urls = cleanUrls(body.urls);
  if (!body.brand?.name || urls.length === 0) return NextResponse.json({ error: "Indica pelo menos um link (https://…)." }, { status: 400 });

  const ask =
        `Faz uma pesquisa de marca para a equipa de social media.\n\nLinks de partida:\n${urls.join("\n")}\n\n` +
        (body.notes ? `Notas da social media manager:\n${String(body.notes).slice(0, 4000)}\n\n` : "") +
        `O que já está na ficha da marca:\n${brandContext(body.brand)}\n\n` +
        "Abre os links (site e redes), procura informação pública relevante (sobre a empresa, produtos, presença nas redes, imprensa recente, concorrentes diretos) e escreve um relatório em markdown com estas secções: " +
        "Resumo da marca; Produtos e oferta; Público; Tom de voz e linha visual (o que se vê nas redes e no site); Presença nas redes (só o que viste: plataformas, frequência aparente, formatos, temas); Concorrência; Oportunidades para as redes sociais; Fontes (lista de URLs). " +
        "Se uma rede bloquear o acesso (Instagram e TikTok costumam bloquear), diz isso e usa o que encontrares noutras fontes.";

  try {
    const summary = await research(ask, 8);

    // Segundo passo: propostas campo a campo para a ficha (JSON garantido pelo esquema).
    const schema = {
      type: "object",
      additionalProperties: false,
      properties: Object.fromEntries(FIELD_KEYS.map((k) => [k, { type: "string" }])),
      required: FIELD_KEYS,
    };
    const fieldList = BRAND_FIELDS.map((f) => `${f.key}: ${f.label}`).join("\n");
    let proposal: Record<string, string> = {};
    try {
      proposal = await structured<Record<string, string>>(
          `A partir deste relatório, propõe o conteúdo de cada campo da ficha da marca ${body.brand.name}. ` +
          "Escreve frases curtas e utilizáveis. Para listas usa uma ideia por linha. palette: cores em hexadecimal separadas por vírgula, só se as viste. pillars: 3 a 5 pilares separados por vírgula. " +
          "working e notworking: só com base em evidência observada; se não houver, deixa vazio. Campo sem informação = string vazia.\n\n" +
          `Campos:\n${fieldList}\n\nRelatório:\n${summary}`,
        schema, { maxTokens: 8000 },
      );
    } catch {
      proposal = {};
    }
    const sources = [...new Set([...urls, ...(summary.match(/https?:\/\/[^\s)\]>]+/g) ?? [])])].slice(0, 30);
    return NextResponse.json({ summary, proposal, sources });
  } catch (e) {
    console.error(e);
    const { error, status } = apiError(e);
    return NextResponse.json({ error }, { status });
  }
}

export const POST = (req: Request) => withBudget(285_000, () => handlePOST(req));
