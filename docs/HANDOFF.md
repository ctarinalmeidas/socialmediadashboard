# Dashboard de Social Media para agência: documento de passagem para o Claude Code

> **Nota (dez. 2026):** a secção 5 (Design) foi substituída: o visual passou a ser branco, vidro fosco e gradientes suaves, ao estilo de uma app de macOS. Ver `CLAUDE.md`.

> Cola este ficheiro na raiz do novo projeto (podes dar-lhe o nome `CLAUDE.md`) e junta também `prototipo-index.html` e `dados-exemplo-damatta.json`. Está escrito para o Claude Code perceber o produto, as decisões já tomadas e o que construir a seguir.

---

## 1. Contexto

- **Quem usa:** a Cat, social media manager numa agência de marketing digital em Portugal. A interface, os textos e as mensagens são em **português europeu** (você/tu informal na app, nunca português do Brasil).
- **Para que serve:** planear conteúdo de várias marcas/clientes, entregar briefs a designers e videógrafos, receber as versões dos grafismos e vídeos, e obter a aprovação dos clientes. Guarda ainda toda a informação de cada marca para construir a estratégia.
- **Não é** uma ferramenta de gestão de pessoas. A Cat recusou uma secção "Equipa" (quem faz o quê, horas). A colaboração é: **planear → briefar design/vídeo → rever → aprovação do cliente → publicar**.
- **Marca de exemplo:** Damatta (charcutaria tradicional portuguesa), do desafio de entrevista da Cat. Os dados estão em `dados-exemplo-damatta.json`.

## 2. Estado atual (protótipo)

O protótipo é **um único ficheiro HTML** (`prototipo-index.html`, cerca de 1060 linhas, JS vanilla e sem build) publicado como Claude Artifact. Usa APIs da plataforma de artifacts (`window.claude.use('db' | 'assets' | 'user' | 'sample' | 'mcp')`), que **não existem fora do claude.ai**. No Claude Code, a ideia é reconstruir com uma stack própria, usando o protótipo como especificação funcional e visual.

Mapeamento das APIs do protótipo para a nova stack:

| Protótipo (claude.ai) | Para que serve | Substituto sugerido |
|---|---|---|
| `db` (coleções em tempo real, `onSnapshot`) | todos os dados, sincronizados em tempo real | Supabase Postgres + Realtime (ou Firebase Firestore) |
| `assets.upload/delete`, servidos em `/_blob/<id>` | versões dos grafismos/vídeos, logos, brand books | Supabase Storage (ou S3/R2) |
| `user.id()`, `user.profiles()` | quem fez o quê (registo, comentários) | Supabase Auth (email/magic link, Google) |
| `sample.json(prompt, {images})` | o Claude preenche a ficha da marca e sugere ideias | Anthropic API no servidor (modelo `claude-sonnet-5-5` ou `claude-opus-5-5`) |
| `mcp.callTool('Apify', 'apify--rag-web-browser')` | ler o site e as redes a partir de um link | fetch do lado do servidor + extração de texto, ou Apify/Firecrawl via API |

## 3. Funcionalidades (todas existem no protótipo)

Menu lateral escuro com estas secções. Há um seletor "Trocar de marca" no topo (Todas as marcas ou uma marca), que filtra tudo.

**Geral**
1. **Visão geral:** saudação com o nome e um resumo ("Tens X publicações nos próximos 30 dias, Y à espera do cliente e Z em atraso").
   - Painel Produção: contagem por fase e as próximas entregas.
   - Cartão "Para onde vais": arco de momentum, com % prontas nos próximos 30 dias e estado Em dia, Atenção ou Atrasado.
   - Faixa "Esta semana": 7 dias; clicar num dia cria uma publicação.
   - Listas Em atraso e À espera do cliente, os projetos ativos e a última atividade.
2. **Produção:** quadro com 5 colunas.
   - Colunas:
     - Por briefar (Ideia/Briefing)
     - Design (Em produção e formato não vídeo)
     - Vídeo (Em produção e formato de vídeo: Reel, Vídeo, TikTok, Stories, Live)
     - Revisão interna
     - No cliente (Para aprovação/Alterações pedidas)
   - Em cada cartão: o que falta ao brief (conceito, formato, data de entrega, texto na imagem ou guião, legenda), a data de entrega, a última versão e os comentários do cliente.
   - Ações por cartão: Completar brief, Entregar a design/vídeo (copia o brief), Carregar versão, Pronto para revisão, Devolver, Enviar ao cliente, Copiar mensagem ao cliente.
   - KPIs: Em produção (design/vídeo), Entregas em atraso, Entregas esta semana, Briefs incompletos.
   - Botão "Copiar link para design e vídeo".
3. **Registo diário:** strip de 30 dias; cada dia mostra tudo o que mudou e quem mudou. Coleção `log`.

**Análise**
4. **Desempenho:** métricas introduzidas à mão por publicação (visualizações, alcance, gostos, comentários, guardados, partilhas, cliques) e registos de seguidores por plataforma.
   - Mostra gráficos por plataforma, o que resulta e o que não resulta, e um filtro de 7, 30 ou 90 dias.
   - **Regra:** nunca inventar resultados. Sem números reais, a secção fica vazia com instruções. Futuro: Meta API.

**Estratégia**
5. **Calendário:** três vistas.
   - Mês: grelha com chips coloridos pela marca.
   - Pipeline: colunas por estado, com filtro Design ou Vídeo.
   - Lista: tabela.
6. **Banco de ideias:** cada ideia tem origem (Equipa, Cliente, Tendência, Comentários, Concorrência), pilar, formato e link. Tem filtro e "Passar para o calendário".
7. **Tendências:** temas e hashtags a acompanhar, com intensidade (Quente/Morno/A crescer…).
8. **Projetos:** campanhas e rubricas com passos (checklist), prazo e estado (Em curso, Em dia, Em risco, Em pausa, Concluído).
9. **Objetivos:** valor atual e meta com unidade, prazo, barra de progresso e linha temporal.
10. **Marcas:** ficha completa por marca (ver o modelo de dados).
    - Mostra logo, paleta (amostras de cor), ficheiros (brand book, logos, fotos) e uma % de preenchimento.
    - **"Preencher com Claude":**
      1. Assistente com os links (site, Instagram, Facebook, TikTok, LinkedIn), texto colado e até 8 prints.
      2. O Claude devolve uma proposta campo a campo. Os campos já preenchidos vêm desmarcados, para não apagar nada.
      3. A Cat escolhe o que aplicar.
      4. Cria também ideias e registos de seguidores (só números visíveis).
    - **"Sugerir ideias com Claude":** 6 ideias novas a partir da ficha, sem repetir as publicações recentes.
    - **"Nova marca a partir de links".**

**Cliente**
11. **Vista do cliente:** o link `#cliente-<brandId>` entra em modo cliente (sem menu) e mostra só essa marca.
    - Cada publicação aparece como um post de Instagram: avatar/logo, @handle, imagem ou vídeo da versão final, legenda e hashtags.
    - **O visual e o texto são aprovados em separado.** Com os dois aprovados, o estado passa a Aprovado; um "Alterar" passa-o a Alterações pedidas.
    - Conversa por publicação (coleção `comments`, papel cliente/equipa, mais mensagens de sistema).
    - Filtros: Por aprovar, Aprovadas, Todas. Há "Aprovar todas", que pede confirmação.
    - KPIs: à espera de aprovação (e quantas já com o prazo passado), alterações pedidas, aprovadas, próxima publicação.

**Editor de publicação** (painel lateral):
- **Campos:** marca, estado, título, data, hora, formato, pilar, plataformas, responsável, projeto, objetivo, KPI, legenda, hashtags.
- **Brief:** conceito, especificações, data de entrega, texto na imagem, guião, referências.
- **Aprovação:** prazo "Aprovar até".
- **Versões:** arrastar e largar para carregar; V1, V2…; marcar como final; nota por versão; pré-visualização.
- **Resultados:** visualizações, alcance, gostos, comentários, guardados, partilhas, cliques e link da publicação.
- **Conversa** com o cliente.
- **Botões:**
  - Guardar
  - **Enviar para aprovação:** passa o estado a Para aprovação, limpa as aprovações, incrementa a ronda, guarda `sentAt`, põe o prazo em 2 dias se estiver vazio e copia a mensagem para o cliente.
  - Copiar brief (texto pronto para email ou WhatsApp)
  - Duplicar
  - Apagar

**Transversal**
- Pesquisa global (publicações, ideias, projetos), indicador "Live", toasts, tudo em tempo real.
- Estados da publicação, por ordem: Ideia, Briefing, Em produção, Revisão interna, Para aprovação, Alterações pedidas, Aprovado, Agendado, Publicado.
- Formatos: Carrossel, Reel, Imagem única, Stories, Vídeo, TikTok, Live, Texto / LinkedIn.
- Plataformas: Instagram, Facebook, TikTok, LinkedIn, YouTube, Pinterest.

## 4. Modelo de dados

Todas as coleções têm `id` (texto). As datas são `YYYY-MM-DD` e os instantes ISO 8601. Em SQL, cada coleção é uma tabela, e `brand` e `post` são chaves estrangeiras.

- **brands:**
  - Básico: `name`, `color` (hex), `colorSet` (bool: a cor foi escolhida à mão), `logo` (id de ficheiro), `created`.
  - Links: `url_site`, `url_ig`, `url_fb`, `url_tt`, `url_li`.
  - Identidade: `handle`, `sector`, `site` (outras redes), `positioning`, `audience`, `tone`, `dos`, `visual`, `palette` (hex separados por vírgula), `fonts`, `personas`.
  - Estratégia: `pillars` (separados por vírgula), `strategy`, `goals`, `frequency`, `opportunities`, `competitors`, `campaigns`, `hashtags`, `budget`.
  - Aprendizagens: `working`, `notworking` (uma ideia por linha).
  - Cliente: `contacts`, `assets`, `notes`.
- **posts:**
  - Básico: `brand`, `status`, `title`, `date`, `time`, `format`, `pillar`, `platforms[]`, `owner`, `project`, `goal`, `kpi`, `caption`, `tags`.
  - Brief: `concept`, `spec`, `due`, `onscreen`, `script`, `refs`.
  - Resultados: `views`, `reach`, `likes`, `comments`, `saves`, `shares`, `clicks`, `url`.
  - Aprovação:
    - `approveBy`, `sentAt`, `round`, `approvedAt`, `handedAt`
    - `aprVisual` e `aprCopy`, cada um com o valor `''`, `'ok'` ou `'chg'`
    - `clientComment` (legado)
- **versions:** `post`, `asset` (id de ficheiro), `type` (MIME), `name`, `n` (número da versão), `by`, `at`, `note`, `final` (bool).
- **comments:** `post`, `brand`, `by`, `role` ('cliente' | 'equipa'), `kind` ('msg' | 'sys'), `text`, `at`.
- **files:** `brand`, `asset`, `name`, `type`, `by`, `at`.
- **projects:** `brand`, `name`, `type`, `status`, `due`, `desc`, `steps[]` ({text, done}).
- **goals:** `brand`, `name`, `current`, `target`, `unit`, `due`, `desc`.
- **ideas:** `brand`, `title`, `source`, `pillar`, `format`, `link`, `notes`, `used` (bool), `created`, `byClaude` (bool).
- **trends:** `brand`, `kind` (Tema/Hashtag), `title`, `heat`, `platforms`, `link`, `notes`.
- **stats:** `brand`, `platform`, `date`, `followers`.
- **log:** `text`, `brand`, `post`, `by`, `at`. Lê-se ordenado por `at` desc, limitado a 600.
- **team:** `name`, `role`, `notes`, `user`. Já não aparece na interface; serve só para sugestões no campo Responsável.

## 5. Design (a Cat gosta deste visual: manter)

Inspiração: vídeos de TikTok de "AI dashboards / command center".

- **Paleta:** fundo lilás suave, menu lateral com itens em forma de pílula (o ativo é escuro), cartões brancos muito arredondados (18–24px) e sombras suaves.
- **Fontes:** **Space Grotesk** nos títulos e números, **DM Sans** no texto.
- **Cartões KPI** em quatro cores pastel: k1 lilás, k2 rosa, k3 verde, k4 creme.
- Pílula "Live" no topo, com um ponto verde quando está ligado.
- Cada marca tem uma cor própria, usada no chip, no cartão e no topo da ficha.
- Modo claro é o principal; o escuro é suportado via `prefers-color-scheme`.
- Desktop primeiro; a versão mobile tem de continuar a funcionar.
- Acessibilidade: botões reais, labels nos campos, foco visível e `prefers-reduced-motion`.

## 6. Decisões e regras

1. Os textos da interface são em português europeu.
2. **Nunca inventar métricas ou resultados.** Sem dados reais, mostrar um estado vazio com instruções.
3. O Claude propõe e a Cat decide: as propostas de IA são sempre revistas, campo a campo, antes de serem aplicadas.
4. Tudo em tempo real e colaborativo: várias pessoas na mesma marca ao mesmo tempo.
5. Trocar de marca tem de ser rápido, sempre visível no topo do menu.
6. Escapar todo o conteúdo do utilizador, e só abrir links `https`.
7. Ações destrutivas (apagar, aprovar todas) pedem confirmação com um segundo clique.

## 7. O que falta (roadmap, por prioridade)

1. **Acesso por cliente.** É a maior lacuna do protótipo: quem tem o link vê todas as marcas.
   - Precisa de autenticação e papéis: `admin` (agência), `producao` (design/vídeo: só a Produção e as marcas atribuídas) e `cliente` (só a vista do cliente da sua marca).
   - No Supabase: Row Level Security por `brand_id`, com convites por email ou magic link para clientes.
2. **Ler links automaticamente:** endpoint no servidor que recebe URLs, obtém o HTML, extrai o texto e os metadados (og:title, description, cores do CSS) e chama a Anthropic API com o mesmo prompt do protótipo (função `runWizard`).
   - O Instagram e o TikTok bloqueiam scraping simples: usar Apify ou prints.
3. **Meta (Instagram/Facebook):** puxar seguidores e métricas por publicação.
   - Usar a Instagram Graph API (conta Business/Creator ligada a uma Página do Facebook), com OAuth da Meta e um token por marca.
   - Confirmar na documentação atual da Meta as permissões e a App Review necessárias.
   - Alternativa sem app própria: Supermetrics.
4. **Slack:** notificações em canal quando um cliente aprova ou pede alterações, um brief é entregue ou uma entrega está atrasada.
   - Primeiro passo: Incoming Webhooks.
   - Depois: uma app Slack com links de volta ao dashboard.
5. Notificações por email ao cliente quando há algo para aprovar, e lembrete no prazo "Aprovar até".
6. Agendamento/publicação direta (Meta Content Publishing API) e exportação do calendário (PDF/CSV) para enviar ao cliente.

## 8. Stack sugerida

- **Next.js** (App Router) + TypeScript + Tailwind, ou React + Vite.
- **Supabase**: Postgres, Realtime, Storage, Auth e RLS.
- **Anthropic SDK** nas rotas de servidor, com a chave só em variáveis de ambiente.
- Deploy em **Vercel**.

## 9. Como começar no Claude Code (prompt sugerido)

> Lê o HANDOFF.md, o prototipo-index.html e o dados-exemplo-damatta.json.
>
> Quero reconstruir este dashboard como uma app Next.js + Supabase, mantendo o design e todas as funcionalidades do protótipo.
>
> 1. Começa por propor o esquema SQL (com RLS para os papéis admin, producao e cliente) e a estrutura de pastas. Espera pela minha aprovação.
> 2. Depois implementa por esta ordem:
>    - auth e marcas
>    - publicações e calendário
>    - Produção e versões (Storage)
>    - vista do cliente com aprovação
>    - Preencher com Claude
>    - o resto
> 3. Importa os dados de exemplo como seed. Textos sempre em português europeu.

## 10. Ficheiros deste pacote

- `HANDOFF.md`: este documento.
- `prototipo-index.html`: o protótipo completo, que serve de referência de comportamento e visual. Abre-se diretamente no browser em modo local (sem dados e sem guardar).
- `dados-exemplo-damatta.json`: dados de exemplo (marca Damatta, 3 publicações, projetos, objetivos, ideias, tendências).
- `prints/`: capturas do protótipo em modo claro.
