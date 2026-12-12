/**
 * Google Search Console sem OAuth: importa-se o CSV exportado em Desempenho > Exportar (gratuito).
 * Daqui saem oportunidades: páginas a perder tráfego, CTR abaixo do habitual do próprio site
 * para a mesma posição, pesquisas na 2.ª página (lacunas) e perguntas.
 */
export type GscRow = { key: string; kind: "consulta" | "pagina"; clicks: number; impressions: number; ctr: number; position: number; prevClicks: number | null };
export type GscOpp = { title: string; type: "perda_trafego" | "ctr_baixo" | "lacuna" | "pergunta"; evidence: string; potential: "alto" | "medio" | "baixo"; url: string };

function splitCsv(line: string): string[] {
  const out: string[] = []; let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
    else if ((c === "," || c === ";") && !q) { out.push(cur); cur = ""; }
    else cur += c;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}
const toNum = (s: string) => { const v = parseFloat(String(s ?? "").replace("%", "").replace(/\s/g, "").replace(",", ".")); return Number.isFinite(v) ? v : 0; };

export function parseGsc(text: string): GscRow[] {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return [];
  const head = splitCsv(lines[0]).map((h) => h.toLowerCase());
  const kind: GscRow["kind"] = /p[aá]gina|page/.test(head[0]) ? "pagina" : "consulta";
  const cols = (re: RegExp) => head.map((h, i) => (re.test(h) ? i : -1)).filter((i) => i >= 0);
  const clicks = cols(/cliq|clic|click/), imp = cols(/impress/), ctr = cols(/ctr/), pos = cols(/posi/);
  if (!clicks.length || !imp.length) return [];
  return lines.slice(1).map((l) => {
    const c = splitCsv(l);
    return {
      key: c[0], kind,
      clicks: toNum(c[clicks[0]]), impressions: toNum(c[imp[0]]),
      ctr: ctr.length ? toNum(c[ctr[0]]) : 0, position: pos.length ? toNum(c[pos[0]]) : 0,
      prevClicks: clicks.length > 1 ? toNum(c[clicks[1]]) : null,
    };
  }).filter((r) => r.key);
}

const med = (xs: number[]) => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const pct = (v: number) => `${v.toFixed(1).replace(".", ",")}%`;
const QUESTION = /^(como|o que|porque|porquê|qual|quais|quando|onde|quanto|quem|é possível|pode|posso|what|how|why|where|when|which)\b/i;

export function gscOpportunities(rows: GscRow[]): GscOpp[] {
  const out: GscOpp[] = [];
  // CTR esperado = mediana do próprio site para a mesma posição arredondada.
  const byPos = new Map<number, number[]>();
  for (const r of rows) if (r.impressions >= 20 && r.position > 0) { const k = Math.round(r.position); byPos.set(k, [...(byPos.get(k) ?? []), r.ctr]); }
  for (const r of rows) {
    const label = r.kind === "pagina" ? "A página" : "A pesquisa";
    if (r.prevClicks !== null && r.prevClicks >= 10 && r.clicks <= r.prevClicks * 0.7) {
      out.push({ title: `${label} "${r.key}" está a perder tráfego`, type: "perda_trafego", evidence: `${r.prevClicks} cliques no período anterior, ${r.clicks} agora (${Math.round((1 - r.clicks / r.prevClicks) * 100)}% menos).`, potential: r.prevClicks >= 50 ? "alto" : "medio", url: r.kind === "pagina" ? r.key : "" });
    }
    const exp = med(byPos.get(Math.round(r.position)) ?? []);
    if (r.impressions >= 100 && r.position > 0 && r.position <= 10 && exp > 0 && r.ctr < exp * 0.6) {
      out.push({ title: `CTR abaixo do habitual em "${r.key}"`, type: "ctr_baixo", evidence: `${r.impressions} impressões na posição ${r.position.toFixed(1).replace(".", ",")}, CTR de ${pct(r.ctr)} contra ${pct(exp)} no resto do site para a mesma posição.`, potential: r.impressions >= 1000 ? "alto" : "medio", url: r.kind === "pagina" ? r.key : "" });
    }
    if (r.kind === "consulta" && r.impressions >= 50 && r.position > 10) {
      out.push({ title: QUESTION.test(r.key) ? `Responder: "${r.key}"` : `Tema com procura sem resposta forte: "${r.key}"`, type: QUESTION.test(r.key) ? "pergunta" : "lacuna", evidence: `${r.impressions} impressões, posição média ${r.position.toFixed(1).replace(".", ",")}: a marca aparece pouco para uma pesquisa com procura.`, potential: r.impressions >= 500 ? "alto" : r.impressions >= 150 ? "medio" : "baixo", url: "" });
    } else if (r.kind === "consulta" && QUESTION.test(r.key) && r.impressions >= 30) {
      out.push({ title: `Pergunta do público: "${r.key}"`, type: "pergunta", evidence: `${r.impressions} impressões e ${r.clicks} cliques no Google.`, potential: r.impressions >= 300 ? "alto" : "medio", url: "" });
    }
  }
  const rank = { alto: 0, medio: 1, baixo: 2 } as const;
  return out.sort((a, b) => rank[a.potential] - rank[b.potential]).slice(0, 30);
}
