export type Role = "cliente" | "criativo";

export type PostStatus =
  | "Ideia"
  | "Briefing"
  | "Em produção"
  | "Revisão interna"
  | "Para aprovação"
  | "Alterações pedidas"
  | "Rejeitado"
  | "Aprovado"
  | "Agendado"
  | "Publicado";

/** ok = aprovado, chg = aprovado com alterações, no = rejeitado. */
export type Approval = "" | "ok" | "chg" | "no";

export interface BrandLinks {
  site?: string;
  instagram?: string;
  facebook?: string;
  tiktok?: string;
  linkedin?: string;
  youtube?: string;
  x?: string;
  /** Ficha da marca no Google Maps, para as avaliações. */
  google?: string;
  /** Página das avaliações dessa ficha. */
  googleReviews?: string;
}

/** Estado de cada ligação externa (Meta, TikTok, Slack...). Preparado para conectores futuros. */
export interface Connection {
  provider: "meta" | "tiktok" | "linkedin" | "slack";
  status: "por_ligar" | "ligado" | "erro";
  account?: string;
  updated_at?: string;
}

export interface Brand {
  id: string;
  name: string;
  color: string;
  handle: string;
  logo_url: string;
  links: BrandLinks;
  sector: string;
  positioning: string;
  audience: string;
  tone: string;
  pillars: string[];
  hashtags: string;
  visual: string;
  palette: string[];
  fonts: string;
  dos: string;
  donts: string;
  strategy: string;
  goals: string;
  frequency: string;
  competitors: string;
  opportunities: string;
  working: string;
  notworking: string;
  notes: string;
  /** Brand voice: traços com descrição e exemplo, palavras a usar e a evitar */
  voice_traits: VoiceTrait[];
  words_use: string;
  words_avoid: string;
  /** Detalhe de cada pilar (o nome é o de `pillars`) */
  pillar_details: PillarDetail[];
  /** Público-alvo em personas */
  personas: Persona[];
  /** Customer journey: uma linha por fase */
  journey: JourneyStage[];
  connections: Connection[];
  /** País do mercado (ISO, ex.: PT) para concorrentes e tendências */
  country: string;
  /** Estratégia: objetivo principal e secundário, o ângulo para ganhar, redes em foco e ritmo semanal. */
  objective?: string;
  objective2?: string;
  wedge?: string;
  channels?: ChannelPlan[];
  rhythm?: RhythmSlot[];
  /** Percentagem do calendário deixada livre para conteúdo reativo. */
  reactive?: number;
  /** Perfil da marca: essência, provas, guardrails, referências (migração 0008). */
  profile?: BrandProfile;
  /** Sinais do público: dúvidas, objeções, pedidos, nas palavras deles. */
  signals?: AudienceSignal[];
  /** Palavras-chave por pilar (pesquisa no Instagram). */
  keywords?: KeywordSet[];
  /** O que muda de rede para rede ao reaproveitar uma ideia. */
  repurpose?: RepurposeRule[];
  /** Fontes verificadas para factos e números usados no conteúdo. */
  sources?: SourceEntry[];
  /** Página Estratégia: temas, posição em cada tema, ganchos, voz, objetivo e sinais tratados (migração 0010). */
  strat?: StrategyState;
  placeholder: boolean;
  created_at: string;
}

export interface RefPost { id: string; url: string; why: string }
export interface BrandProfile {
  /** O que a marca é, numa frase que um estranho percebe. */
  oneLiner?: string;
  /** Opiniões fortes da marca (ponto de vista). */
  pov?: string[];
  /** Provas: factos, números, clientes, prémios. Só reais. */
  proof?: string[];
  /** Chamadas à ação que a marca quer usar. */
  ctas?: string[];
  /** Palavras proibidas. */
  banned?: string[];
  /** Alegações que não pode fazer (legais, saúde, preço…). */
  noClaims?: string[];
  /** Temas a evitar. */
  avoid?: string[];
  emoji?: string;
  hashtagPolicy?: string;
  /** Política de IA e conteúdos sintéticos. */
  aiPolicy?: string;
  /** Acessibilidade: texto alternativo, legendas em vídeo. */
  access?: string;
  loves?: RefPost[];
  hates?: RefPost[];
  /** Campo "Nome" do perfil no Instagram, com a palavra-chave. */
  nameField?: string;
  /** Da análise de concorrentes. */
  opportunity?: string;
  threat?: string;
}
export type SignalKind = "duvida" | "objecao" | "pedido" | "elogio" | "queixa";
export interface AudienceSignal { id: string; kind: SignalKind; text: string; source: string; date: string; count: number; segment?: string }
export interface KeywordSet { id: string; pillar: string; primary: string; cluster: string[]; hashtags: string[] }
export interface RepurposeRule { platform: string; hook: string; format: string; length: string; cta: string; register: string }
export interface SourceEntry { id: string; claim: string; source: string; url: string; date: string; checked: boolean; note: string }
export interface VoiceTrait { id: string; trait: string; description: string; example: string }
export interface PillarDetail { name: string; description: string; share: number | null; examples: string }
export interface Persona {
  id: string; name: string; age: string; description: string;
  /** O que deseja (o resultado) */
  needs: string;
  /** O que o impede */
  pains: string;
  /** Onde está e em que modo */
  channels: string;
  /** Quem decide a compra, quem segue e partilha, ou os dois */
  role?: "" | "decide" | "segue" | "ambos";
  /** O que está a tentar conseguir (trabalho a fazer) */
  job?: string;
  objections?: string;
  beliefs?: string;
  level?: "" | "iniciante" | "intermédio" | "especialista";
  /** Frases reais do público, uma por linha */
  language?: string;
  /** De onde vêm as frases (comentários, avaliações, reuniões…) */
  source?: string;
  /** confirmado = com fonte; vazio = hipótese por validar */
  evidence?: "" | "confirmado";
}
/** Tema de conteúdo encontrado nas publicações públicas (da marca e dos concorrentes). */
export interface StratTheme { name: string; description: string; posts: string[]; signals: string[] }
export type Stance = "atacar" | "defender" | "evitar" | "";
/** Porque é que uma publicação fora do normal funcionou (por id da publicação pública). */
export interface WhyItWorked { hook: string; pattern: string; tags: string[]; replicate: string }
export interface Hook { id: string; text: string; pattern: string; source: string; post_id: string; created_at: string }
/** Voz: 4 réguas (0 a 100): formal→próxima, séria→divertida, técnica→simples, contida→entusiasta. */
export interface VoiceAxes { target: number[]; measured: { id: string; name: string; kind: "marca" | "concorrente"; axes: number[] }[]; sample?: string; pick?: string }
/** Auditoria da marca a partir dos links (site e redes) e das publicações públicas. */
export type AuditAreaId = "perfil" | "voz" | "publico" | "pilares" | "formatos" | "conversao";
export interface AuditQuote { text: string; source: string }
export interface AuditArea { area: AuditAreaId; score: number; verdict: string; works: string[]; fails: string[]; evidence: AuditQuote[] }
export interface AuditChange { id: string; area: AuditAreaId; change: string; why: string; how: string; effort: "baixo" | "medio" | "alto"; impact: "baixo" | "medio" | "alto" }
export interface Audit {
  oneLiner: string;
  offer: string[];
  areas: AuditArea[];
  voiceSite: number[];
  voicePosts: number[];
  voiceTraits: { trait: string; quote: string; source: string }[];
  audience: { segment: string; evidence: string; source: string; confirmed: boolean }[];
  pillars: { name: string; description: string; posts: string[] }[];
  goals: { goal: string; evidence: string }[];
  changes: AuditChange[];
  sources: string[];
}
/** Plano para chegar a um segmento: onde está, o que o faz parar, como saber que chegámos. */
export interface Reach {
  priority: "primario" | "secundario" | "fora";
  where: { kind: "pesquisa" | "hashtag" | "conta" | "comunidade" | "local" | "formato"; value: string; why: string; on?: boolean }[];
  hooks: string[];
  proof: string;
}
export interface SiteKnowledge { at: string; sources: string[]; facts: { area: string; text: string; url: string }[] }
/** Um cartão dos quadros "Tipo de conteúdo" e "Linha gráfica". `key` liga-o ao dado (dimensão e valor); os escritos pela equipa começam por "own:". */
export interface BoardItem { key: string; name: string; lane: "mais" | "manter" | "menos" | "usar" | "testar" | "evitar" }
export interface StrategySnapshot { pillars: { name: string; share: number | null; description?: string; examples?: string }[]; tone: number[] | null; mix: BoardItem[]; visual: BoardItem[] }
export interface StrategyVersion { id: string; at: string; label: string; changes: string[]; data: StrategySnapshot }
export interface StrategyState {
  audit?: Audit;
  /** Datas em que a estratégia mudou, para comparar o antes e o depois na Analítica. */
  milestones?: { id: string; date: string; label: string }[];
  /** Auditorias anteriores (só as notas), para ver a evolução. */
  auditHistory?: { at: string; scores: { area: string; score: number }[] }[];
  auditAt?: string;
  voiceAt?: string;
  /** A marca já chegou com estratégia e a equipa dispensou a auditoria. */
  auditSkip?: boolean;
  /** Última procura automática de concorrentes nas redes (repete-se de 30 em 30 dias). */
  rivalsAt?: string;
  /** Versão da regra de seleção de concorrentes já aplicada (ver `RIVALS_RULE` em `rivals-client.ts`). */
  rivalsRule?: number;
  /** Concorrentes retirados pela equipa (nome e @): a procura automática não os volta a propor. */
  rivalsRemoved?: string[];
  /** O que a última auditoria conseguiu ler de facto: páginas e resultados de pesquisa, com o estado de cada uma. */
  readLog?: { url: string; status: "lida" | "leitor" | "bloqueada" | "vazia" | "falhou" | "apify"; chars: number; kind: "pagina" | "pesquisa"; query?: string }[];
  /** Decisão sobre cada mudança proposta na auditoria. */
  changes?: Record<string, "aceite" | "depois" | "feito">;
  reach?: Record<string, Reach>;
  /** Traços de voz escolhidos ("é X, não é Y"). */
  traits?: { trait: string; not: string; example: string }[];
  themes?: StratTheme[];
  themesAt?: string;
  stance?: Record<string, Stance>;
  why?: Record<string, WhyItWorked>;
  hooks?: Hook[];
  voice?: VoiceAxes;
  /** Sinais do passo Adaptar já tratados: aplicado, em teste ou ignorado. */
  handled?: Record<string, "apply" | "test" | "skip">;
  /** Oportunidades de conteúdo já tratadas: concluída ou descartada (as restantes estão abertas). */
  opps?: Record<string, "feita" | "descartada">;
  /** O que o site diz da marca (sobre, história, produtos…), por área, com a página de origem. Entra no contexto do modelo. */
  siteKnowledge?: SiteKnowledge;
  /** Palavras-chave específicas do nicho, da auditoria inicial (`keywords-shared.ts`). */
  keywords?: import("./keywords-shared").BrandKeywords;
  /** Blogs do setor: os que a equipa não quer seguir e os que acrescentou (`blogs-shared.ts`). */
  blogs?: import("./blogs-shared").BlogPrefs;
  /** Produtos e serviços: os retirados e os acrescentados pela equipa (`products-shared.ts`). */
  products?: import("./products-shared").ProductPrefs;
  /** Resumo dos produtos e serviços lidos no site; entra no contexto do modelo. A ficha completa está em `insights` `products-<marca>`. */
  catalog?: import("./products-shared").Catalog;
  /** Construtor da Estratégia: o que se faz mais, se mantém ou se reduz (tipo de conteúdo) e a linha gráfica (`builder.ts`). */
  mix?: BoardItem[];
  visual?: BoardItem[];
  /** Versões guardadas da estratégia, da mais recente para a mais antiga. */
  versions?: StrategyVersion[];
  /** Propostas da leitura da manhã (Visão geral): aplicada ao plano ou continuar como está. Chave = título. */
  proposals?: Record<string, "aplicada" | "continuar">;
}
export interface ChannelPlan { platform: string; role: "foco" | "manter" | "fora"; perWeek: number | null; why: string }
export interface RhythmSlot { id: string; day: number; platform: string; pillar: string; format: string; series: string }
export interface JourneyStage { stage: string; goal: string; content: string; channels: string; kpi: string }

/** Concorrente acompanhado por marca. */
export interface Competitor {
  id: string;
  brand_id: string;
  /** "marca" = conta da própria marca; "concorrente" = conta acompanhada (com redes confirmadas);
   *  "pendente" = concorrente sem redes confirmadas (não aparece); "excluido" = de outro país (não aparece nem volta). */
  kind: "marca" | "concorrente" | "pendente" | "excluido";
  name: string;
  instagram: string; // username sem @
  tiktok: string;
  facebook: string;
  website: string;
  notes: string;
  why: string;
  followers: number | null;
  tiktok_followers: number | null;
  media_count: number | null;
  synced_at: string;
  sync_error: string;
  /** Ficha competitiva escrita pela equipa (migração 0008). */
  brief?: { positioning?: string; message?: string; themes?: string; tone?: string; strong?: string; gap?: string };
  created_at: string;
}

/** Publicação recente de um concorrente (vinda da Meta, Business Discovery). */
export interface CompetitorPost {
  id: string; // id da publicação no Instagram
  competitor_id: string;
  brand_id: string;
  platform: string;
  url: string;
  caption: string;
  media_type: string;
  media_url: string;
  posted_at: string;
  handle: string;
  likes: number | null;
  comments: number | null;
  views: number | null;
  shares: number | null;
  fetched_at: string;
}

/** Panorama da marca gerado pelo Claude a partir dos dados públicos recolhidos. */
export interface PanoramaItem { title: string; detail: string; post_ids?: string[]; source?: string; /** O dado em que se baseia (ex.: "Reels 3,4× no setor"). */ basis?: string }
export interface ContentDim { dim: string; works: string; weak: string; sector: string; post_ids: string[] }
/** Recomendação tirada de uma publicação da marca que resultou: o que se vê nela e o que repetir. */
export interface BrandRec { post_id: string; aspect: string; seen: string; rec: string }
export interface RivalRead { post_id: string; what: string; why: string; adapt: string; format: string; pillar: string }
export interface PanoramaData {
  summary: string;
  working: PanoramaItem[];
  not_working: PanoramaItem[];
  outliers: PanoramaItem[];
  trends: PanoramaItem[];
  ideas: PanoramaItem[];
  /** Proposta de mudança para a marca, a partir do que funciona e do que não funciona. */
  proposal?: { title: string; detail: string; basis: string };
  /** O que está a funcionar nas outras marcas (tipos de conteúdo e porquê), em 2 frases. */
  sector?: string;
  /** Análise de conteúdo das publicações (imagens e legendas): o que se repete nas que resultam e nas que ficam aquém. */
  content?: { summary: string; dims: ContentDim[] };
  /** Publicações populares da concorrência: o que são, porque resultaram e como adaptar à marca. */
  rivals?: RivalRead[];
  /** As 3 recomendações do Diagnóstico, cada uma a partir de uma publicação da marca acima do habitual. */
  recs?: BrandRec[];
  /** Publicações recomendadas (Visão geral): concretas, sobre o que a marca vende e apoiadas nos dados (`post-recs.ts`). */
  posts?: import("./post-recs").PostRec[];
  /** Porque não há publicações recomendadas nesta leitura (falta site, palavras-chave ou dados). */
  postsNote?: string;
  /** As recomendações foram escritas com o tom real da marca (`voice-shared.ts`). */
  postsVoice?: boolean;
  period: { from: string; to: string };
}
export interface Insight {
  id: string;
  brand_id: string;
  /** panorama = leitura das contas públicas; afinar = sugestões a partir dos resultados (dados noutro formato). */
  kind: "panorama" | "afinar" | "oportunidades" | "anuncios" | "gsc" | "ads" | "comments" | "assets" | "refresh" | "tool" | "trends" | "radar" | "rivals" | "tags" | "rivalpool" | "followers" | "rivalideas" | "blogs" | "note" | "report" | "products" | "brainstorm" | "voice" | "audience";
  data: PanoramaData;
  sources: string[];
  created_at: string;
}

/** Um slide, cena ou frame do criativo. `text` fica sempre preenchido (título a negrito + texto) para quem só lê esse campo. */
export interface Slide {
  id: string;
  text: string;
  title?: string;
  body?: string;
  visual?: string;
  time?: string;
  voice?: string;
  sticker?: string;
  /** Tipo de sticker do story (sondagem, pergunta, quiz…); vazio = deduz-se do texto. */
  stickerKind?: string;
  /** Opções da sondagem ou do quiz, emoji da barra, link ou data da contagem. */
  stickerOpts?: string[];
}

export interface Reference {
  id: string;
  url: string;
  note: string;
}

/** O que muda numa rede: tamanho, legenda e notas para o designer. Vazio = usa a base. */
export interface Variant {
  platform: string;
  ratio: string;
  caption: string;
  hashtags: string;
  note: string;
  /** Imagem própria nesta rede (tamanho e notas só dela). Sem isto usa a imagem da rede base. */
  img?: boolean;
}

export interface Post {
  id: string;
  brand_id: string;
  title: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  status: PostStatus;
  format: string;
  platforms: string[];
  pillar: string;
  objective: string;
  kpi: string;
  concept: string;
  spec: string;
  slides: Slide[];
  /** Uma entrada por rede que tenha tamanho ou legenda própria. */
  variants: Variant[];
  script: string;
  caption: string;
  hashtags: string;
  refs: Reference[];
  moodboard_note: string;
  owner: string;
  due: string;
  approve_by: string;
  round: number;
  sent_at: string;
  apr_visual: Approval;
  apr_copy: Approval;
  approved_at: string;
  project_id: string;
  /** Intenção: educar, entreter, inspirar, ligar ou promover (migração 0009). */
  intent?: string;
  /** Lugar guardado para conteúdo reativo (tendências, momentos). */
  reactive?: boolean;
  /** Publicação de onde esta foi reaproveitada. */
  origin_id?: string;
  /** Resultados (introduzidos à mão até haver ligação à Meta). null = sem dados. */
  views: number | null;
  reach: number | null;
  likes: number | null;
  comments: number | null;
  saves: number | null;
  shares: number | null;
  clicks: number | null;
  url: string;
  created_at: string;
  updated_at: string;
}

export interface Stat {
  id: string;
  brand_id: string;
  platform: string;
  date: string;
  followers: number;
  created_at: string;
}

export type IdeaSource = "Equipa" | "Cliente" | "Tendência" | "Comentários" | "Concorrência" | "Claude" | "Publicações recomendadas" | "Estratégia" | "Analítica" | "Blogs" | "Reuniões" | "Brainstorm";

/** Página onde a ideia foi guardada ("Equipa" e "Cliente": escrita à mão no banco). */
export type IdeaPage = "Visão geral" | "Estratégia" | "Analítica" | "Concorrentes" | "Tendências" | "Blogs" | "Reuniões" | "Brainstorm" | "Equipa" | "Cliente";
export interface IdeaOrigin { page: IdeaPage; section: string; href: string; why: string; url: string; at: string }

export interface Idea {
  id: string;
  brand_id: string;
  title: string;
  source: IdeaSource;
  pillar: string;
  format: string;
  link: string;
  notes: string;
  used: boolean;
  created_at: string;
  /**
   * Pontuação 1 a 3: encaixe no pilar, evidência do público, serve o objetivo, esforço (3 = pouco).
   * `from`: páginas de onde veio; `post`: publicação criada a partir da ideia (jsonb, sem migração; ver `idea-bank.ts`).
   */
  score?: { fit?: number; evidence?: number; goal?: number; effort?: number; from?: IdeaOrigin[]; post?: string };
  /** Degrau de teste: ideia, teste, carrossel, video, serie, posta de parte. */
  stage?: string;
  /** Sinal do público que deu origem à ideia. */
  signal?: string;
  /** Passa o filtro: só esta marca podia publicar isto. */
  pov?: boolean;
}

export interface Trend {
  id: string;
  brand_id: string;
  kind: "Tema" | "Hashtag";
  title: string;
  heat: "Em alta" | "A subir" | "Estável";
  platforms: string;
  link: string;
  notes: string;
  created_at: string;
}

export interface Project {
  id: string;
  brand_id: string;
  name: string;
  type: string;
  status: "Em curso" | "Em dia" | "Em risco" | "Em pausa" | "Concluído";
  due: string;
  description: string;
  steps: { id: string; text: string; done: boolean }[];
  created_at: string;
  start?: string;
  brief?: CampaignBrief;
}
export interface CampaignAsset { id: string; name: string; format: string; platform: string; must: boolean; postId?: string }
export interface CampaignBrief {
  summary?: string; objective?: string; kpi?: string; target?: number | null;
  segment?: string; stage?: string; message?: string;
  support?: { id: string; text: string; proof: string }[];
  channels?: string[]; assets?: CampaignAsset[]; learnings?: string;
}

export interface Goal {
  id: string;
  brand_id: string;
  name: string;
  current: number | null;
  target: number;
  unit: string;
  due: string;
  description: string;
  /** Objetivo de negócio: Notoriedade, Consideração, Conversão ou Fidelização. */
  kind?: string;
  /** Métrica que mede o objetivo (ver GOAL_METRICS). Vazio = valor atual escrito à mão. */
  metric?: string;
  /** Rede. Vazio = todas. */
  platform?: string;
  /** Ponto de partida. null = ainda por medir (objetivo de aprendizagem). */
  baseline?: number | null;
  created_at: string;
}

export interface LogEntry {
  id: string;
  brand_id: string;
  post_id: string;
  text: string;
  by: string;
  created_at: string;
}

export interface Version {
  id: string;
  post_id: string;
  url: string;
  kind: "image" | "video" | "file";
  name: string;
  n: number;
  note: string;
  final: boolean;
  /** Rede a que se destina; vazio = serve para todas. */
  platform: string;
  by: string;
  created_at: string;
}

export interface Comment {
  id: string;
  post_id: string;
  author: string;
  role: "cliente" | "equipa" | "criativo" | "sistema";
  text: string;
  /** Só a equipa vê. */
  internal?: boolean;
  created_at: string;
}

export interface ShareLink {
  id: string; // é também o token do link
  label: string;
  role: Role;
  brand_id: string;
  /** null = todas as publicações da marca que façam sentido para o papel */
  post_ids: string[] | null;
  revoked: boolean;
  expires_at: string;
  created_at: string;
}

export interface BrandIntel {
  id: string;
  brand_id: string;
  sources: string[];
  summary: string;
  proposal: Partial<Record<BrandField, string>>;
  created_at: string;
}

export interface StrategyMessage {
  id: string;
  brand_id: string;
  role: "user" | "assistant";
  content: string;
  created_at: string;
}

export type BrandField =
  | "sector"
  | "positioning"
  | "audience"
  | "tone"
  | "pillars"
  | "hashtags"
  | "visual"
  | "palette"
  | "fonts"
  | "dos"
  | "donts"
  | "strategy"
  | "goals"
  | "frequency"
  | "competitors"
  | "opportunities"
  | "working"
  | "notworking";

export interface DB {
  brands: Brand[];
  posts: Post[];
  versions: Version[];
  comments: Comment[];
  share_links: ShareLink[];
  brand_intel: BrandIntel[];
  strategy_messages: StrategyMessage[];
  stats: Stat[];
  ideas: Idea[];
  trends: Trend[];
  projects: Project[];
  goals: Goal[];
  log: LogEntry[];
  competitors: Competitor[];
  competitor_posts: CompetitorPost[];
  insights: Insight[];
}

export type TableName = keyof DB;
export type Row<T extends TableName> = DB[T][number];
