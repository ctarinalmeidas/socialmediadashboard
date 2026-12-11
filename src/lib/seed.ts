import { demoCompetitors, demoData, DEMO_EXTRAS } from "./demo-data";
import { addDays, today } from "./format";
import type { Brand, DB, JourneyStage, Goal, Idea, Post, Project, Trend } from "./types";

const now = "2026-12-11T10:00:00.000Z";

export const JOURNEY_STAGES = ["Descoberta", "Consideração", "Compra", "Experiência", "Fidelização"];
export const emptyJourney = (): JourneyStage[] => JOURNEY_STAGES.map((stage) => ({ stage, goal: "", content: "", channels: "", kpi: "" }));

export function emptyBrand(id: string, name: string, color: string): Brand {
  return {
    id, name, color, handle: "", logo_url: "", links: {},
    sector: "", positioning: "", audience: "", tone: "", pillars: [], hashtags: "",
    visual: "", palette: [], fonts: "", dos: "", donts: "", strategy: "", goals: "",
    frequency: "", competitors: "", opportunities: "", working: "", notworking: "", notes: "",
    voice_traits: [], words_use: "", words_avoid: "", pillar_details: [], personas: [], journey: emptyJourney(),
    connections: [
      { provider: "meta", status: "por_ligar" },
      { provider: "tiktok", status: "por_ligar" },
      { provider: "linkedin", status: "por_ligar" },
    ],
    placeholder: false,
    created_at: now,
  };
}

export function emptyPost(id: string, brand_id: string, date: string): Post {
  return {
    id, brand_id, title: "", date, time: "", status: "Ideia", format: "Carrossel",
    platforms: ["Instagram"], pillar: "", objective: "", kpi: "", concept: "", spec: "",
    slides: [], script: "", caption: "", hashtags: "", refs: [], moodboard_note: "",
    owner: "", due: "", approve_by: "", round: 0, sent_at: "", apr_visual: "", apr_copy: "",
    approved_at: "", project_id: "", views: null, reach: null, likes: null, comments: null, saves: null,
    shares: null, clicks: null, url: "", created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
  };
}

const damatta: Brand = {
  ...emptyBrand("damatta", "Damatta", "#8a1c1c"),
  handle: "damatta",
  sector: "Charcutaria tradicional portuguesa (presunto e enchidos)",
  positioning:
    "A charcutaria de tradição portuguesa que reúne a família à mesa. Receitas passadas de geração em geração, seleção rigorosa da matéria-prima e pessoas a trabalhar nas salas de cura e de fumeiro.",
  audience:
    "Atual: responsável pelas compras do lar, adultos a partir dos 45 anos, com maior peso a partir dos 55.\nCampanha 2027: 25 a 40 anos que vivem longe de onde cresceram.",
  tone: "Caloroso, familiar e próximo. Trata o seguidor por você.",
  pillars: ["Educativo", "Comunidade", "Tradição", "Produto"],
  strategy: "2027: construir autoridade em charcutaria. Educar a partir da tradição da Damatta.",
  working: "Imagens de família e tradição geram muitos gostos\nO alcance aumentou com a estratégia de notoriedade",
  notworking:
    "Os seguidores quase não comentam nem fazem perguntas\nAs publicações não levam tráfego ao website\nPouco vídeo: o feed é sobretudo imagens e carrosséis",
  hashtags: "#damatta #charcutaria #presunto #sabeacasa",
  frequency: "3 publicações por semana.",
  visual: "Fundos escuros e luz quente.",
  palette: ["#8a1c1c", "#2b1d16", "#d9a066", "#f3e9dc"],
  dos: "Mostrar as pessoas e o processo.",
  opportunities: "1. Reforçar o vídeo.\n2. Fomentar a interação.\n3. Aprofundar o conteúdo sobre produtos.",
  competitors: "Meios de comunicação, entidades de consumidores e criadores de conteúdo.",
  goals: "Notoriedade, ligação, intenção de compra.",
  notes: "Campanha \"Damatta. Sabe a casa.\" Orçamento: 1.000 € para a campanha.",
  voice_traits: [
    { id: "vt1", trait: "Caloroso", description: "", example: "" },
    { id: "vt2", trait: "Familiar", description: "", example: "" },
    { id: "vt3", trait: "Próximo", description: "Trata o seguidor por você.", example: "" },
  ],
  personas: [
    { id: "pe1", name: "Quem faz as compras da casa", age: "45+ (maior peso a partir dos 55)", description: "Público atual: responsável pelas compras do lar.", needs: "", pains: "", channels: "Facebook, Instagram" },
    { id: "pe2", name: "Longe de casa", age: "25 a 40", description: "Público da campanha 2027: vive longe de onde cresceu.", needs: "", pains: "", channels: "Instagram" },
  ],
};

const atelier: Brand = {
  ...emptyBrand("atelier-sal", "Atelier Sal", "#3d6b5c"),
  handle: "ateliersal",
  sector: "Cerâmica de autor (marca de exemplo)",
  tone: "Calmo, sensorial, artesanal.",
  pillars: ["Processo", "Produto", "Casa"],
  placeholder: true,
  ...DEMO_EXTRAS["atelier-sal"],
};

const lume: Brand = {
  ...emptyBrand("lume", "Lume Café", "#b5652b"),
  handle: "lumecafe",
  sector: "Café de especialidade (marca de exemplo)",
  tone: "Descontraído e curioso.",
  pillars: ["Origem", "Ritual", "Comunidade"],
  placeholder: true,
  ...DEMO_EXTRAS.lume,
};

const posts: Post[] = [
  {
    ...emptyPost("damatta-conservar", "damatta", "2027-01-05"),
    title: "Como conservar o presunto depois de aberto?",
    time: "11:00",
    status: "Para aprovação",
    format: "Carrossel",
    platforms: ["Instagram"],
    pillar: "Educativo",
    objective:
      "Aumentar a notoriedade e a autoridade da Damatta, com uma resposta útil a uma pergunta que se faz em todas as casas depois das festas: o que fazer com as sobras do Natal.",
    kpi: "Guardados e partilhas.",
    concept:
      "Um guia rápido para quem ficou com presunto do Natal: como guardá-lo para durar mais tempo. A capa faz a pergunta e cada imagem dá uma resposta.",
    spec: "Carrossel de 5 imagens, 4:5 (1080×1350)",
    slides: [
      { id: "s1", text: "**Ainda tem presunto do Natal?** 3 cuidados para o conservar depois de aberto" },
      { id: "s2", text: "**1. Tape o corte com gordura** Guarde as primeiras fatias de gordura branca e ponha-as por cima do corte. Assim o presunto não seca." },
      { id: "s3", text: "**2. Cubra com um pano de algodão** O algodão, ao contrário do plástico, deixa o presunto respirar e protege-o da humidade e dos insetos." },
      { id: "s4", text: "**3. Guarde num local fresco e seco** Até cerca de 25 °C, longe da luz direta e de mudanças bruscas de temperatura." },
      { id: "s5", text: "**Assim, o seu presunto dura até um mês.** Guarde estas dicas e partilhe-as com quem ficou encarregue da ceia." },
    ],
    caption:
      "Há presuntos que merecem durar bem mais do que o Natal. 🎄\n\nTapar o corte com a própria gordura, cobrir com um pano de algodão e guardar num sítio fresco e seco são três gestos simples que o mantêm saboroso durante cerca de um mês.\n\nGuarde este post e partilhe-o com o familiar encarregue da ceia.",
    hashtags: "#damatta #charcutaria #presunto",
    refs: [
      { id: "r1", url: "", note: "Mãos a cortar o presunto, árvore de Natal ao fundo, luz quente" },
      { id: "r2", url: "", note: "Detalhe da faca e da gordura sobre o corte" },
      { id: "r3", url: "", note: "Mãe e filho a cobrir o presunto com pano de algodão" },
    ],
    moodboard_note: "Fundos escuros, luz quente de fim de tarde, ambiente de casa depois das festas.",
    owner: "Design",
    due: "2026-12-29",
    approve_by: "2027-01-02",
    round: 1,
    sent_at: "2026-12-11T09:00:00.000Z",
  },
  {
    ...emptyPost("damatta-cura12", "damatta", "2027-01-07"),
    title: "Porque é que o presunto leva 12 meses a curar?",
    time: "18:00",
    status: "Em produção",
    format: "Reel",
    platforms: ["Instagram", "Facebook"],
    pillar: "Comunidade",
    objective: "Criar maior ligação com o consumidor, respondendo a uma pergunta real de um seguidor.",
    kpi: "Comentários com novas perguntas.",
    concept:
      "Primeiro episódio da rubrica “Ainda bem que pergunta”: um mestre de cura responde, na sala de cura, a uma pergunta deixada nos comentários.",
    spec: "Reel vertical 9:16, 30 a 40 segundos, legendas queimadas",
    script:
      "0–3 s: pergunta do seguidor em texto sobre o plano da sala de cura.\n3–25 s: o mestre de cura explica o tempo, o sal e o frio.\n25–35 s: plano das peças a curar. Remate: “Tem uma dúvida? Deixe-a nos comentários.”",
    slides: [
      { id: "s1", text: "**Porque é que o presunto leva 12 meses a curar?**" },
      { id: "s2", text: "Pergunta de @seguidor nos comentários" },
    ],
    caption:
      "Um seguidor perguntou-nos porque é que o presunto leva 12 meses a curar. Veja a resposta da nossa equipa de cura. Tem uma dúvida sobre presunto ou enchidos? Deixe-a nos comentários e responderemos num próximo post. 💬",
    hashtags: "#damatta #charcutaria #fumeiro",
    refs: [{ id: "r1", url: "", note: "Retrato do mestre de cura, avental, luz lateral" }],
    owner: "Vídeo",
    due: "2027-01-04",
    project_id: "damatta-rubrica",
  },
  {
    ...emptyPost("damatta-tabuas", "damatta", "2027-01-10"),
    title: "Há tábuas que guardam histórias de família",
    time: "10:00",
    status: "Briefing",
    format: "Imagem única",
    platforms: ["Instagram", "Facebook"],
    pillar: "Tradição",
    objective: "Estimular a intenção de compra.",
    kpi: "Cliques no link da bio.",
    concept: "Duas gerações à mesma mesa, cada uma com a sua tábua de enchidos Damatta.",
    spec: "Imagem única 4:5 (1080×1350)",
    caption:
      "Duas tábuas, duas gerações e o mesmo presunto Damatta. 🍖 A avó monta a sua como sempre fez. A neta dá-lhe um toque novo. Conheça os nossos presuntos e enchidos no link da bio.",
    hashtags: "#damatta #enchidosartesanais #gourmet",
    refs: [{ id: "r1", url: "", note: "Mesa de madeira vista de cima, duas tábuas, mãos de duas gerações" }],
    owner: "Design / fotografia",
    due: "2027-01-06",
  },
  {
    ...emptyPost("atelier-processo", "atelier-sal", "2027-01-06"),
    title: "Do barro à mesa em 30 segundos",
    time: "19:00",
    status: "Briefing",
    format: "Reel",
    pillar: "Processo",
    concept: "Timelapse de uma taça a ser torneada, vidrada e posta à mesa.",
    owner: "Vídeo",
    due: "2027-01-03",
  },
  {
    ...emptyPost("lume-origem", "lume", "2027-01-08"),
    title: "De onde vem o café desta semana",
    time: "09:00",
    status: "Ideia",
    format: "Carrossel",
    pillar: "Origem",
    concept: "Mapa e notas de prova do lote da semana.",
  },
];

const steps = (list: string[]) => list.map((text, i) => ({ id: `st${i + 1}`, text, done: false }));

const projects: Project[] = [
  {
    id: "damatta-sabeacasa", brand_id: "damatta", name: "Campanha “Damatta. Sabe a casa.”", type: "Campanha",
    status: "Em curso", due: "", description: "Há receitas que nos levam de volta a casa.",
    steps: steps([
      "Conceito e mensagem aprovados pelo cliente", "Guião do reel de 30 s", "Filmagem e edição do reel",
      "Stories com a pergunta e #sabeacasa", "Configurar promoção: prospeção e remarketing", "Lançamento", "Relatório de resultados",
    ]),
    created_at: now,
  },
  {
    id: "damatta-rubrica", brand_id: "damatta", name: "Rubrica “Ainda bem que pergunta”", type: "Rubrica",
    status: "Em curso", due: "2027-01-07", description: "A equipa de cura responde em vídeo às perguntas dos seguidores.",
    steps: steps([
      "Escolher o trabalhador que dá a cara", "Gravar o primeiro episódio (12 meses de cura)",
      "Recolher perguntas nos comentários", "Planear os episódios seguintes",
    ]),
    created_at: now,
  },
];

const goals: Goal[] = [
  { id: "damatta-alcance", brand_id: "damatta", name: "Alcançar 15.000 pessoas com a campanha", current: null, target: 15000, unit: "pessoas", due: "", description: "Notoriedade. Custo por mil impressões até 15 €. Prazo por definir.", created_at: now },
  { id: "damatta-receitas", brand_id: "damatta", name: "25 receitas partilhadas com #sabeacasa", current: null, target: 25, unit: "receitas", due: "", description: "Comunidade. Prazo por definir.", created_at: now },
];

const ideas: Idea[] = [
  { id: "i1", brand_id: "damatta", title: "Como cortar um presunto", source: "Equipa", pillar: "Educativo", format: "Reel", link: "", notes: "Da direção 2027: escolher, cortar, conservar e servir.", used: false, created_at: "2026-12-11T15:45:00Z" },
  { id: "i2", brand_id: "damatta", title: "Como escolher um bom presunto", source: "Equipa", pillar: "Educativo", format: "Carrossel", link: "", notes: "Ajuda a decidir a compra.", used: false, created_at: "2026-12-11T15:45:01Z" },
  { id: "i3", brand_id: "damatta", title: "Como servir enchidos numa tábua", source: "Equipa", pillar: "Educativo", format: "Carrossel", link: "", notes: "", used: false, created_at: "2026-12-11T15:45:02Z" },
];

const trends: Trend[] = [
  { id: "h1", brand_id: "damatta", kind: "Hashtag", title: "#sabeacasa", heat: "Estável", platforms: "Instagram", link: "", notes: "", created_at: now },
  { id: "h2", brand_id: "damatta", kind: "Hashtag", title: "#charcutaria", heat: "Estável", platforms: "Instagram", link: "", notes: "", created_at: now },
  { id: "h3", brand_id: "damatta", kind: "Hashtag", title: "#presunto", heat: "Estável", platforms: "Instagram", link: "", notes: "", created_at: now },
];

const demo = demoData(emptyPost);
const demoComp = demoCompetitors();
const lastIg = (b: string) => demo.stats.filter((x) => x.brand_id === b && x.platform === "Instagram").sort((a, c) => a.date.localeCompare(c.date)).at(-1)?.followers ?? null;
const doneUpTo = (list: string[], n: number) => steps(list).map((x, i) => ({ ...x, done: i < n }));
// objetivos e projetos FICTÍCIOS das marcas de exemplo (ids demo-*)
const demoGoals: Goal[] = [
  { id: "demo-g-lume-ig", brand_id: "lume", name: "Chegar aos 18.000 seguidores no Instagram", current: lastIg("lume"), target: 18000, unit: "seguidores", due: addDays(today(), 80), description: "Dados fictícios.", created_at: now },
  { id: "demo-g-lume-prova", brand_id: "lume", name: "40 inscrições nas provas de café", current: 23, target: 40, unit: "inscrições", due: addDays(today(), 20), description: "Dados fictícios.", created_at: now },
  { id: "demo-g-atelier-ig", brand_id: "atelier-sal", name: "Chegar aos 11.000 seguidores no Instagram", current: lastIg("atelier-sal"), target: 11000, unit: "seguidores", due: addDays(today(), 110), description: "Dados fictícios.", created_at: now },
];
const demoProjects: Project[] = [
  { id: "demo-p-lume-origens", brand_id: "lume", name: "Série “De onde vem o teu café”", type: "Rubrica", status: "Em dia", due: addDays(today(), 25), description: "Um vídeo por origem, com quem a torra. Projeto fictício.", steps: doneUpTo(["Escolher as 4 origens", "Gravar com o Rui na torrefação", "Editar o episódio 1", "Publicar e medir guardados"], 2), created_at: now },
  { id: "demo-p-lume-natal", brand_id: "lume", name: "Campanha de Natal: cabaz Lume", type: "Campanha", status: "Em risco", due: addDays(today(), 6), description: "Projeto fictício.", steps: doneUpTo(["Fotografar o cabaz", "Carrossel com o conteúdo do cabaz", "Stories com contagem decrescente", "Anúncio de remarketing"], 1), created_at: now },
  { id: "demo-p-atelier-oficina", brand_id: "atelier-sal", name: "Oficinas de sábado", type: "Lançamento", status: "Em curso", due: addDays(today(), 30), description: "Projeto fictício.", steps: doneUpTo(["Definir datas e preço", "Reel do espaço", "Página de inscrições", "Publicação de lançamento"], 2), created_at: now },
];

export const SEED: DB = {
  brands: [damatta, atelier, lume],
  posts: [...posts, ...demo.posts],
  versions: [],
  comments: [
    {
      id: "c1",
      post_id: "damatta-conservar",
      author: "Sistema",
      role: "sistema",
      text: "Enviado ao cliente para aprovação (ronda 1).",
      created_at: "2026-12-11T09:00:00.000Z",
    },
  ],
  share_links: [],
  brand_intel: [],
  strategy_messages: [],
  stats: demo.stats,
  ideas,
  trends,
  projects: [...projects, ...demoProjects],
  goals: [...goals, ...demoGoals],
  log: [],
  competitors: demoComp.competitors,
  competitor_posts: demoComp.posts,
};
