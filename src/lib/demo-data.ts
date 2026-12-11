/**
 * DADOS FICTÍCIOS. Só para as marcas de exemplo (Atelier Sal e Lume Café),
 * para mostrar como o painel de Desempenho funciona com números.
 * Nunca usar para marcas reais. Os ids começam por "demo-".
 */
import type { Brand, Competitor, CompetitorPost, Post, Stat } from "./types";

export const DEMO_BRANDS = ["atelier-sal", "lume"];
export const isDemoId = (id: string) => id.startsWith("demo-");

// gerador pseudo-aleatório determinístico (mesmos números em cada navegador)
function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
}
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

type Spec = { title: string; format: string; pillar: string; platforms: string[]; caption: string; boost: number };

const ATELIER: Spec[] = [
  { title: "Da roda ao forno: uma taça em 40 segundos", format: "Reel", pillar: "Processo", platforms: ["Instagram", "TikTok"], caption: "Do barro à taça, sem cortes.", boost: 2.4 },
  { title: "Nova coleção Maré", format: "Carrossel", pillar: "Produto", platforms: ["Instagram"], caption: "Seis peças, uma cor de mar.", boost: 1.3 },
  { title: "Mesa de domingo com peças Sal", format: "Imagem única", pillar: "Casa", platforms: ["Instagram", "Pinterest"], caption: "A mesa que pede mais tempo.", boost: 0.9 },
  { title: "Porque é que cada peça é diferente", format: "Carrossel", pillar: "Processo", platforms: ["Instagram"], caption: "Nenhuma é igual. É de propósito.", boost: 1.6 },
  { title: "Vidrados: antes e depois do forno", format: "Reel", pillar: "Processo", platforms: ["Instagram", "TikTok"], caption: "A cor só se revela no fim.", boost: 2.0 },
  { title: "Como cuidar da cerâmica artesanal", format: "Carrossel", pillar: "Casa", platforms: ["Instagram", "Pinterest"], caption: "Quatro cuidados simples.", boost: 1.4 },
  { title: "Peça da semana: jarra Duna", format: "Imagem única", pillar: "Produto", platforms: ["Instagram"], caption: "Feita para uma flor só.", boost: 0.7 },
  { title: "Um dia no atelier", format: "Stories", pillar: "Processo", platforms: ["Instagram"], caption: "Bastidores de terça-feira.", boost: 0.8 },
  { title: "Embalar uma encomenda", format: "Reel", pillar: "Produto", platforms: ["Instagram", "TikTok"], caption: "Papel, palha e um bilhete à mão.", boost: 1.8 },
  { title: "Paletas de cor para a mesa de inverno", format: "Carrossel", pillar: "Casa", platforms: ["Instagram", "Pinterest"], caption: "Tons quentes para dias frios.", boost: 1.1 },
  { title: "Falhas que guardamos", format: "Imagem única", pillar: "Processo", platforms: ["Instagram"], caption: "Nem tudo sai como planeado.", boost: 1.0 },
  { title: "Oficina aberta: inscrições", format: "Carrossel", pillar: "Casa", platforms: ["Instagram", "Facebook"], caption: "Dois sábados por mês, oito lugares.", boost: 1.2 },
];

const LUME: Spec[] = [
  { title: "Do grão à chávena: Etiópia Guji", format: "Reel", pillar: "Origem", platforms: ["Instagram", "TikTok"], caption: "Notas de pêssego e jasmim.", boost: 2.1 },
  { title: "Três métodos, o mesmo café", format: "Carrossel", pillar: "Ritual", platforms: ["Instagram"], caption: "V60, Aeropress ou prensa?", boost: 1.7 },
  { title: "Manhãs de sábado no Lume", format: "Imagem única", pillar: "Comunidade", platforms: ["Instagram", "Facebook"], caption: "A mesa grande está sempre cheia.", boost: 0.9 },
  { title: "Quem torra o nosso café", format: "Reel", pillar: "Origem", platforms: ["Instagram", "TikTok"], caption: "Conheçam o Rui.", boost: 2.6 },
  { title: "Guia rápido de moagem", format: "Carrossel", pillar: "Ritual", platforms: ["Instagram"], caption: "Fino, médio, grosso: quando usar.", boost: 1.9 },
  { title: "Novo croissant de amêndoa", format: "Imagem única", pillar: "Comunidade", platforms: ["Instagram"], caption: "Sai às 9h, acaba às 11h.", boost: 1.0 },
  { title: "Latte art em câmara lenta", format: "Reel", pillar: "Ritual", platforms: ["Instagram", "TikTok"], caption: "Respira fundo.", boost: 2.2 },
  { title: "Prova de cafés: quinta às 19h", format: "Stories", pillar: "Comunidade", platforms: ["Instagram"], caption: "Inscrições na loja.", boost: 0.6 },
  { title: "Colômbia Huila chegou", format: "Carrossel", pillar: "Origem", platforms: ["Instagram", "Facebook"], caption: "Caramelo, maçã e cacau.", boost: 1.3 },
  { title: "O nosso espresso em números", format: "Imagem única", pillar: "Ritual", platforms: ["Instagram"], caption: "18 g, 36 g, 28 segundos.", boost: 0.8 },
  { title: "Clientes da casa: a Joana", format: "Reel", pillar: "Comunidade", platforms: ["Instagram"], caption: "Há seis anos, todas as manhãs.", boost: 1.5 },
  { title: "Porque é que o café tem estações", format: "Carrossel", pillar: "Origem", platforms: ["Instagram"], caption: "Café também é fruta.", boost: 1.4 },
];

function postsFor(brand: string, specs: Spec[], base: number, seed: number, make: (id: string, b: string, d: string) => Post, ref: Date): Post[] {
  const r = rng(seed);
  const out: Post[] = [];
  // 2 a 3 publicações por semana nos últimos ~90 dias
  let day = 88;
  let i = 0;
  while (day > 0) {
    const spec = specs[i % specs.length];
    const d = new Date(ref); d.setDate(d.getDate() - day);
    const video = ["Reel", "TikTok", "Vídeo"].includes(spec.format);
    const growth = 1 + (88 - day) / 160; // crescimento ligeiro ao longo do tempo
    const reach = Math.round(base * spec.boost * growth * (0.7 + r() * 0.6));
    const views = Math.round(reach * (video ? 1.8 + r() : 1.2 + r() * 0.3));
    const likes = Math.round(reach * (0.035 + r() * 0.03));
    const comments = Math.round(likes * (0.03 + r() * 0.05));
    const saves = Math.round(reach * (spec.format === "Carrossel" ? 0.02 + r() * 0.02 : 0.004 + r() * 0.008));
    const shares = Math.round(reach * (video ? 0.008 + r() * 0.01 : 0.002 + r() * 0.004));
    const clicks = Math.round(reach * (0.002 + r() * 0.006));
    const p = make(`demo-${brand}-${i}`, brand, iso(d));
    out.push({
      ...p,
      title: spec.title,
      time: ["09:30", "12:30", "18:00", "20:00"][Math.floor(r() * 4)],
      status: "Publicado",
      format: spec.format as Post["format"],
      platforms: spec.platforms,
      pillar: spec.pillar,
      caption: spec.caption,
      views, reach, likes, comments, saves, shares, clicks,
      created_at: d.toISOString(), updated_at: d.toISOString(),
    });
    day -= 2 + Math.floor(r() * 3);
    i++;
  }
  return out;
}

function statsFor(brand: string, series: { platform: string; start: number; perWeek: number }[], seed: number, ref: Date): Stat[] {
  const r = rng(seed);
  const out: Stat[] = [];
  for (const s of series) {
    let v = s.start;
    for (let w = 13; w >= 0; w--) {
      const d = new Date(ref); d.setDate(d.getDate() - w * 7);
      v += Math.round(s.perWeek * (0.5 + r()));
      out.push({ id: `demo-${brand}-${s.platform}-${w}`, brand_id: brand, platform: s.platform, date: iso(d), followers: v, created_at: d.toISOString() });
    }
  }
  return out;
}

export function demoData(make: (id: string, b: string, d: string) => Post, ref = new Date()) {
  return {
    posts: [
      ...postsFor("atelier-sal", ATELIER, 2600, 11, make, ref),
      ...postsFor("lume", LUME, 4200, 23, make, ref),
    ],
    stats: [
      ...statsFor("atelier-sal", [{ platform: "Instagram", start: 8400, perWeek: 120 }, { platform: "TikTok", start: 1900, perWeek: 90 }, { platform: "Pinterest", start: 650, perWeek: 15 }], 5, ref),
      ...statsFor("lume", [{ platform: "Instagram", start: 14800, perWeek: 160 }, { platform: "TikTok", start: 5200, perWeek: 210 }, { platform: "Facebook", start: 3100, perWeek: 10 }], 7, ref),
    ],
  };
}

/** Público FICTÍCIO das marcas de exemplo. Nas marcas reais vem da ligação à Meta. */
export const DEMO_AUDIENCE: Record<string, { age: [string, number][]; gender: [string, number][]; cities: [string, number][] }> = {
  "atelier-sal": {
    age: [["18–24", 9], ["25–34", 34], ["35–44", 31], ["45–54", 17], ["55+", 9]],
    gender: [["Mulheres", 72], ["Homens", 27], ["Outro", 1]],
    cities: [["Lisboa", 38], ["Porto", 21], ["Braga", 7], ["Coimbra", 6], ["Faro", 4]],
  },
  lume: {
    age: [["18–24", 22], ["25–34", 41], ["35–44", 21], ["45–54", 10], ["55+", 6]],
    gender: [["Mulheres", 54], ["Homens", 45], ["Outro", 1]],
    cities: [["Porto", 46], ["Vila Nova de Gaia", 12], ["Matosinhos", 9], ["Lisboa", 8], ["Braga", 5]],
  },
};

/* ---------- Ficha estratégica e concorrentes FICTÍCIOS das marcas de exemplo ---------- */

type Extras = Pick<Brand, "voice_traits" | "words_use" | "words_avoid" | "pillar_details" | "personas" | "journey" | "audience" | "positioning" | "strategy" | "frequency">;

export const DEMO_EXTRAS: Record<string, Extras> = {
  lume: {
    positioning: "Café de especialidade de bairro no Porto: grão de origem única, torra própria e uma mesa grande onde toda a gente se conhece.",
    audience: "Jovens adultos urbanos do Porto que gostam de café bom sem pretensão, e vizinhos de longa data.",
    strategy: "Mostrar a origem e o ritual do café para justificar o preço, e transformar clientes em comunidade (provas, eventos, caras da casa).",
    frequency: "3 publicações por semana.",
    voice_traits: [
      { id: "lv1", trait: "Descontraído", description: "Fala como quem está ao balcão. Frases curtas, tu.", example: "Hoje há Guji. Vem provar." },
      { id: "lv2", trait: "Curioso", description: "Explica o porquê sem ser técnico demais.", example: "Sabias que o café é fruta? Tem estações." },
      { id: "lv3", trait: "Acolhedor", description: "Nomeia pessoas, celebra a vizinhança.", example: "A Joana vem cá há seis anos. Todas as manhãs." },
    ],
    words_use: "origem, torra, ritual, provar, vizinhança, mesa grande",
    words_avoid: "gourmet, premium, experiência única, barista artesanal",
    pillar_details: [
      { name: "Origem", description: "De onde vem o grão e quem o produz e torra.", share: 35, examples: "Série de origens, visita à torrefação" },
      { name: "Ritual", description: "Métodos, moagem, como preparar em casa.", share: 35, examples: "Guias rápidos, latte art" },
      { name: "Comunidade", description: "Clientes, eventos e o dia a dia do café.", share: 30, examples: "Clientes da casa, provas de quinta" },
    ],
    personas: [
      { id: "lp1", name: "Rita, a curiosa do café", age: "26 a 34", description: "Trabalha em remoto, procura sítios com bom café e onde possa ficar.", needs: "Saber o que há de novo, aprender a fazer em casa.", pains: "Cafés caros que não explicam porquê.", channels: "Instagram, TikTok" },
      { id: "lp2", name: "Sr. António, o vizinho", age: "55+", description: "Mora na rua há décadas, vem pelo café e pela conversa.", needs: "Horários, novidades da pastelaria.", pains: "Pouca paciência para termos técnicos.", channels: "Facebook" },
    ],
    journey: [
      { stage: "Descoberta", goal: "Ser o café de especialidade lembrado no bairro", content: "Reels de origem e latte art", channels: "Instagram, TikTok", kpi: "Alcance, novos seguidores" },
      { stage: "Consideração", goal: "Explicar o que nos torna diferentes", content: "Carrosséis de métodos e origens", channels: "Instagram", kpi: "Guardados, visitas ao perfil" },
      { stage: "Compra", goal: "Trazer à loja e vender grão", content: "Novidades, cabazes, horários", channels: "Instagram, Facebook", kpi: "Cliques no link, mensagens" },
      { stage: "Experiência", goal: "Que a visita seja partilhada", content: "Repost de clientes, stories ao vivo", channels: "Instagram Stories", kpi: "Menções, partilhas" },
      { stage: "Fidelização", goal: "Clientes que voltam e trazem amigos", content: "Provas de quinta, clientes da casa", channels: "Instagram, Facebook", kpi: "Inscrições, comentários" },
    ],
  },
  "atelier-sal": {
    positioning: "Cerâmica de autor feita à mão em Lisboa, peças únicas para a mesa do dia a dia.",
    audience: "Mulheres 30 a 45 que cuidam da casa como espaço de calma e compram menos, mas melhor.",
    strategy: "Mostrar o processo para dar valor ao feito à mão e levar à loja online e às oficinas.",
    frequency: "3 publicações por semana.",
    voice_traits: [
      { id: "av1", trait: "Calmo", description: "Ritmo lento, frases que respiram.", example: "A cor só se revela no fim." },
      { id: "av2", trait: "Sensorial", description: "Textura, peso, luz.", example: "Pesa na mão como uma pedra do rio." },
      { id: "av3", trait: "Honesto", description: "Mostra também o que corre mal.", example: "Nem tudo sai do forno como planeado." },
    ],
    words_use: "feito à mão, barro, vidrado, forno, mesa, tempo",
    words_avoid: "luxo, exclusivo, tendência, imperdível",
    pillar_details: [
      { name: "Processo", description: "Da roda ao forno, bastidores do atelier.", share: 45, examples: "Reels de roda, vidrados" },
      { name: "Produto", description: "Coleções e peças da semana.", share: 30, examples: "Coleção Maré, peça da semana" },
      { name: "Casa", description: "A peça em uso, cuidados, mesas.", share: 25, examples: "Mesa de domingo, cuidados" },
    ],
    personas: [
      { id: "ap1", name: "Inês, a casa como refúgio", age: "32 a 42", description: "Compra pouco e bem, segue contas de interiores.", needs: "Peças com história, ideias para a mesa.", pains: "Produtos iguais aos de todas as lojas.", channels: "Instagram, Pinterest" },
    ],
    journey: [
      { stage: "Descoberta", goal: "Ser descoberta por quem gosta de feito à mão", content: "Reels de processo", channels: "Instagram, TikTok, Pinterest", kpi: "Alcance, visualizações" },
      { stage: "Consideração", goal: "Dar valor ao preço", content: "Porque cada peça é diferente", channels: "Instagram", kpi: "Guardados" },
      { stage: "Compra", goal: "Vendas na loja online", content: "Peça da semana, coleções", channels: "Instagram", kpi: "Cliques no link" },
      { stage: "Experiência", goal: "Que a peça apareça em casa de quem comprou", content: "Embalagem, cuidados", channels: "Instagram Stories", kpi: "Menções" },
      { stage: "Fidelização", goal: "Clientes nas oficinas", content: "Oficinas de sábado", channels: "Instagram, Facebook", kpi: "Inscrições" },
    ],
  },
};

const COMP: Record<string, { name: string; instagram: string; followers: number; posts: [string, string, number, number][] }[]> = {
  lume: [
    { name: "Grão Norte (fictício)", instagram: "graonorte.exemplo", followers: 21400, posts: [
      ["Nova origem: Quénia Nyeri. Notas de groselha e limão.", "CAROUSEL_ALBUM", 812, 34], ["Bastidores da torra de sábado.", "VIDEO", 1290, 51], ["Workshop de V60 dia 18, 6 lugares.", "IMAGE", 402, 22], ["O nosso espresso da casa mudou.", "IMAGE", 655, 40],
    ] },
    { name: "Casa Moagem (fictício)", instagram: "casamoagem.exemplo", followers: 9800, posts: [
      ["Brunch de domingo com pão da casa.", "IMAGE", 540, 18], ["Como guardar o café em casa: 3 dicas.", "CAROUSEL_ALBUM", 377, 12], ["Música ao vivo esta sexta.", "VIDEO", 610, 25],
    ] },
  ],
  "atelier-sal": [
    { name: "Barro Lento (fictício)", instagram: "barrolento.exemplo", followers: 15200, posts: [
      ["Coleção de inverno: tons de terra.", "CAROUSEL_ALBUM", 920, 41], ["Time-lapse de uma jarra na roda.", "VIDEO", 2100, 77], ["Mercado de Natal no Príncipe Real.", "IMAGE", 480, 19],
    ] },
    { name: "Oficina Terra (fictício)", instagram: "oficinaterra.exemplo", followers: 6100, posts: [
      ["Oficina para principiantes: janeiro.", "IMAGE", 233, 15], ["As nossas canecas lado a lado.", "CAROUSEL_ALBUM", 390, 9],
    ] },
  ],
};

export function demoCompetitors(ref = new Date()) {
  const competitors: Competitor[] = [];
  const posts: CompetitorPost[] = [];
  for (const [brand, list] of Object.entries(COMP)) {
    list.forEach((c, ci) => {
      const id = `demo-c-${brand}-${ci}`;
      competitors.push({ id, brand_id: brand, name: c.name, instagram: c.instagram, tiktok: "", website: "", notes: "Concorrente fictício (marca de exemplo).", followers: c.followers, media_count: 300 + ci * 120, synced_at: ref.toISOString(), sync_error: "", created_at: ref.toISOString() });
      c.posts.forEach(([caption, media_type, likes, comments], pi) => {
        const d = new Date(ref); d.setHours(d.getHours() - (pi * 31 + ci * 9 + 5));
        posts.push({ id: `demo-cp-${brand}-${ci}-${pi}`, competitor_id: id, brand_id: brand, platform: "Instagram", url: "", caption, media_type, media_url: "", posted_at: d.toISOString(), likes, comments, fetched_at: ref.toISOString() });
      });
    });
  }
  return { competitors, posts };
}
