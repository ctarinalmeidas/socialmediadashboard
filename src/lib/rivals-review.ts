import "server-only";
import { admin } from "./server";
import { instagramFull, secondsLeft, type IgFull } from "./apify";
import { countryName, countryOf } from "./country-check";
import { findSocials } from "./find-socials";
import { fbUrl, igHandle, isManual, ttHandle } from "./handles";
import { activeKw } from "./keywords-shared";
import { fitLine, offMarket, productFit } from "./rival-fit";
import type { Brand, Competitor } from "./types";

/**
 * Revisão dos concorrentes que já estão na lista (regra da Cat, 16/12: só concorrentes do país da marca e sempre com redes):
 * - concorrentes só com nome: procura e confirma as redes (`findSocials`); sem redes confirmadas passam a `pendente`
 *   (deixam de aparecer) e voltam a ser procurados passados 3 dias;
 * - concorrentes com Instagram: abre o perfil e confirma o país; de outro país passam a `excluido` (deixam de aparecer
 *   e não voltam a ser propostos). Cada conta é confirmada de 30 em 30 dias.
 * - concorrentes com publicações recolhidas (regra da Cat, 20/12): fora do mercado (sindicatos, protestos, política, media…)
 *   ou com menos de 30% das últimas publicações sobre os produtos da marca passam a `excluido`, com o motivo.
 *   Os acrescentados à mão pela equipa ficam sempre.
 * O registo do que já foi visto fica em insights (`kind = 'rivals'`, id `rivals-<marca>`).
 */

export const NOT_FOUND = "Sem redes confirmadas";
const DAY = 864e5;
type Log = Record<string, string>;

export interface ReviewResult { valid: number; pending: number; excluded: { name: string; reason: string }[]; found: { name: string; instagram: string; facebook: string; tiktok: string }[]; have: string[] }

export const hasSocial = (c: Pick<Competitor, "instagram" | "facebook" | "tiktok">) => Boolean(c.instagram || c.facebook || c.tiktok);

async function readLog(brandId: string): Promise<Log> {
  const { data } = await admin().from("insights").select("data").eq("id", `rivals-${brandId}`).maybeSingle();
  return ((data?.data ?? {}) as { checked?: Log }).checked ?? {};
}
async function writeLog(brandId: string, checked: Log) {
  await admin().from("insights").upsert({ id: `rivals-${brandId}`, brand_id: brandId, kind: "rivals", data: { checked }, sources: [], created_at: new Date().toISOString() });
}

/** Procura as redes dos concorrentes sem redes (até o tempo deixar). Usada aqui e na atualização diária. */
export async function resolveBare(brand: Brand, list: Competitor[], checked: Log, max = 4): Promise<{ found: ReviewResult["found"]; tried: number }> {
  const sb = admin();
  const now = new Date().toISOString();
  const cc = (brand.country || "PT").toUpperCase();
  const hints = [brand.sector, ...(brand.pillars ?? [])].filter(Boolean) as string[];
  const bare = list.filter((c) => (c.kind === "concorrente" || c.kind === "pendente") && !hasSocial(c)
    && !(checked[`find:${c.id}`] && Date.now() - Date.parse(checked[`find:${c.id}`]) < 3 * DAY));
  const found: ReviewResult["found"] = [];
  let tried = 0;
  for (const c of bare.slice(0, max)) {
    if (secondsLeft() < 100) break;
    tried++;
    checked[`find:${c.id}`] = now;
    try {
      const f = await findSocials(c, cc, hints);
      const ok = Boolean(f.instagram || f.facebook || f.tiktok);
      const patch: Partial<Competitor> = ok
        ? { kind: "concorrente", instagram: igHandle(f.instagram), facebook: f.facebook ? fbUrl(f.facebook) : "", tiktok: ttHandle(f.tiktok), website: c.website || f.website, sync_error: "", why: c.why && f.proof.length && !c.why.includes("Provas:") ? `${c.why} Provas: ${f.proof.join("; ")}.` : c.why }
        : { kind: "pendente", website: c.website || f.website, sync_error: `${NOT_FOUND}: sem Instagram, Facebook ou TikTok de ${countryName(cc)} com este nome.`, synced_at: now };
      await sb.from("competitors").update(patch).eq("id", c.id);
      Object.assign(c, patch);
      if (ok) found.push({ name: c.name, instagram: c.instagram, facebook: c.facebook, tiktok: c.tiktok });
    } catch { /* tenta outra vez na próxima revisão */ }
  }
  return { found, tried };
}

export async function reviewRivals(brandId: string): Promise<ReviewResult> {
  const sb = admin();
  const { data: brand } = await sb.from("brands").select("*").eq("id", brandId).maybeSingle();
  if (!brand) throw new Error("Marca não encontrada.");
  const b = brand as Brand;
  const cc = (b.country || "PT").toUpperCase();
  const { data } = await sb.from("competitors").select("*").eq("brand_id", brandId);
  const list = ((data ?? []) as Competitor[]).filter((c) => c.kind !== "marca");
  const checked = await readLog(brandId);
  const now = new Date().toISOString();
  const excluded: ReviewResult["excluded"] = [];

  // 1. País das contas do Instagram já acompanhadas
  const toCheck = list.filter((c) => c.kind === "concorrente" && c.instagram && !isManual(c) && !(checked[`pais:${c.id}`] && Date.now() - Date.parse(checked[`pais:${c.id}`]) < 30 * DAY)).slice(0, 20);
  if (toCheck.length && secondsLeft() > 150) {
    const profiles = await instagramFull(toCheck.map((c) => igHandle(c.instagram)), true).catch(() => [] as IgFull[]);
    const by = new Map(profiles.map((p) => [p.handle, p]));
    for (const c of toCheck) {
      const p = by.get(igHandle(c.instagram));
      if (!p) continue;
      checked[`pais:${c.id}`] = now;
      const v = countryOf(p, cc);
      if (v.verdict === "nao") {
        const reason = `conta de ${v.other || "outro país"}`;
        await sb.from("competitors").update({ kind: "excluido", sync_error: `Retirado automaticamente: ${reason}, não de ${countryName(cc)}.` }).eq("id", c.id);
        c.kind = "excluido" as Competitor["kind"];
        excluded.push({ name: c.name, reason });
      }
    }
  }

  // 1b. Mercado e conteúdo: as últimas publicações recolhidas têm de falar dos produtos da marca.
  const words = activeKw(b, ["nucleo", "nicho"], 40);
  const auto = list.filter((c) => c.kind === "concorrente" && !isManual(c));
  if (auto.length) {
    const { data: capRows } = await sb.from("competitor_posts").select("competitor_id, caption, posted_at").eq("brand_id", brandId).order("posted_at", { ascending: false }).limit(3000);
    const caps = new Map<string, string[]>();
    for (const r of (capRows ?? []) as { competitor_id: string; caption: string }[]) { const l = caps.get(r.competitor_id) ?? []; if (l.length < 12) l.push(r.caption ?? ""); caps.set(r.competitor_id, l); }
    for (const c of auto) {
      const off = offMarket(`${c.name} ${c.instagram} ${c.website}`);
      const mine = caps.get(c.id) ?? [];
      const fit = mine.length >= 6 ? productFit(mine, words) : null;
      const reason = off ? `fora do mercado (${off})` : fit && !fit.ok ? `só ${fitLine(fit)} da marca` : "";
      if (!reason) continue;
      await sb.from("competitors").update({ kind: "excluido", sync_error: `Retirado automaticamente: ${reason}.` }).eq("id", c.id);
      c.kind = "excluido" as Competitor["kind"];
      excluded.push({ name: c.name, reason });
    }
  }

  // 2. Redes dos concorrentes só com nome
  const { found } = await resolveBare(b, list, checked);
  await writeLog(brandId, checked);

  // Só conta quem já tem publicações recolhidas (ou entrou há menos de 3 dias e ainda espera a primeira recolha):
  // concorrentes com redes mas sem publicações não aparecem no painel, por isso a procura continua.
  const { data: postRows } = await sb.from("competitor_posts").select("competitor_id").eq("brand_id", brandId).limit(5000);
  const withPosts = new Set((postRows ?? []).map((r: { competitor_id: string }) => r.competitor_id));
  const fresh = (c: Competitor) => Date.now() - Date.parse(c.created_at || "") < 3 * 864e5;
  const valid = list.filter((c) => c.kind === "concorrente" && hasSocial(c) && (withPosts.has(c.id) || fresh(c)));
  const have = [...new Set(list.flatMap((c) => [c.name.toLowerCase(), igHandle(c.instagram)]).filter(Boolean))];
  return { valid: valid.length, pending: list.filter((c) => !hasSocial(c) && c.kind !== "excluido").length, excluded, found, have };
}
