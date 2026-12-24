/**
 * Publicações concretas a partir das Recomendações da concorrência (Cat, 21/12 16:22: "continua super genérico").
 * Cada recomendação de "Fazer mais" ou "Manter" passa a uma publicação proposta: o tema da marca, a primeira frase,
 * o que se vê na imagem e a estrutura, tiradas das publicações reais dos concorrentes e da marca que a sustentam.
 * Tipos e regras partilhados pelo servidor (`rival-ideas.ts`) e pelo cliente.
 */

export const RIVAL_IDEAS_ID = (brandId: string) => `rivalideas-${brandId}`;

/** Uma publicação usada como base (concorrente ou a própria marca). */
export interface IdeaSource { id: string; account: string; caption: string; angle: string; visual: string; ratio: number; format: string }

/** O que o cliente envia por recomendação. */
export interface IdeaAsk { key: string; /** Estável: tipo, pergunta e resposta. */ id: string; kind: "mais" | "manter"; question: string; value: string; action: string; why: string; sources: IdeaSource[] }

/** A publicação proposta para uma recomendação. */
export interface RivalIdea {
  /** Tema da marca (um produto, gama ou tema que a marca já trabalha). */
  theme: string;
  /** A ideia da publicação numa frase concreta. */
  title: string;
  /** A frase mais pequena que acompanha o título na peça. */
  sub?: string;
  /** Primeira frase da legenda ou do ecrã. */
  hook: string;
  /** O que se vê na imagem ou no vídeo. */
  visual: string;
  /** Partes da publicação, por ordem (capa, slides ou planos, legenda, fecho). */
  structure: string[];
  /** Publicações que serviram de base (ids). */
  basedOn: string[];
}

export interface RivalIdeasData { key: string; at: string; ideas: Record<string, RivalIdea>; /** Escritas com o tom real da marca. */ voice?: boolean }

/** Chave que muda quando as recomendações mudam: as ideias só se refazem nesse caso ou passados 7 dias. */
export const ideasKey = (asks: Pick<IdeaAsk, "id">[]) => asks.map((a) => a.id).join("|");

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();

/**
 * Validação do que o modelo devolve: o tema tem de ser um dos temas ou palavras-chave da marca, a abertura não leva o
 * nome da marca, a base tem de ser uma das publicações enviadas e nenhuma frase pode ter números que não existem nos dados.
 */
export function checkIdea(x: RivalIdea, o: { themes: string[]; brandName: string; sourceIds: string[]; facts: string }): RivalIdea | null {
  if (!x?.title || !x.hook || !x.visual) return null;
  const themes = o.themes.map(norm);
  const t = norm(x.theme ?? "");
  const theme = o.themes[themes.indexOf(t)] ?? o.themes.find((s) => t && (norm(s).includes(t) || t.includes(norm(s))));
  if (!theme) return null;
  if (o.brandName && norm(x.hook).includes(norm(o.brandName))) return null;
  const nums = (s: string) => s.replace(/(\d)[.\s\u00a0\u202f](\d{3})/g, "$1$2").match(/\d+(?:,\d+)?/g) ?? [];
  const ok = new Set(nums(o.facts));
  // Números pequenos de estrutura ("3 passos", "slide 2") são permitidos até 10.
  const clean = (s: string) => nums(s).every((n) => ok.has(n) || Number(n.replace(",", ".")) <= 10);
  const structure = (x.structure ?? []).map((s) => s.trim()).filter((s) => s && clean(s)).slice(0, 6);
  if (![x.title, x.sub ?? "", x.hook, x.visual].every(clean) || structure.length < 2) return null;
  const basedOn = (x.basedOn ?? []).filter((id) => o.sourceIds.includes(id));
  if (!basedOn.length) return null;
  return { theme, title: x.title.trim(), ...(x.sub?.trim() ? { sub: x.sub.trim() } : {}), hook: x.hook.trim(), visual: x.visual.trim(), structure, basedOn };
}
