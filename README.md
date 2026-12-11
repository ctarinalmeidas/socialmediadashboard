# Painel de social media · Digital Connection

App web para planear conteúdo de várias marcas, entregar briefs a designers e videógrafos e obter a aprovação dos clientes. Feita em Next.js + Supabase, pronta para a Vercel.

## O que tem

- **Calendário** em lista (por semana, como na apresentação: data, post, legenda, formato, pilar) e em mês. Cada publicação abre o **briefing**: referências visuais e moodboard, legenda no formato do Instagram, conceito, objetivo, indicadores, formato e o texto de cada imagem.
- **Produção**: quadro Por briefar → Design → Vídeo → Revisão interna → No cliente, com o que falta a cada brief.
- **Versões**: os criativos carregam V1, V2… (arrastar e largar) e a equipa marca a final.
- **Aprovação do cliente** separada e mais leve: só a versão final, a legenda e as hashtags. O visual e o texto são aprovados em separado, com conversa por publicação.
- **Links partilhados** por marca e por papel (cliente ou design e vídeo), com escolha das publicações, validade e desativação. Quem abre não precisa de conta.
- **Trocar de marca** sempre no topo do menu. Há a Damatta e duas marcas de exemplo.
- **Ficha da marca** e **Inteligência e estratégia**: colas os links, o Claude pesquisa o site e as redes, propõe o conteúdo da ficha campo a campo (tu escolhes o que aplicar) e depois conversa contigo sobre estratégia com tudo o que sabe da marca.
- **Desempenho**: seguidores e novos seguidores, alcance, visualizações, interações (gostos, comentários, guardados, partilhas), taxa de interação, cliques, comparação com o período anterior, por plataforma, evolução dos seguidores, melhor altura para publicar, por formato e pilar, melhores e piores publicações, leitura automática e público (idade, género, cidades, quando houver ligação à Meta).
- **Relatório** por semana, mês, 3 meses ou datas à escolha, gerado automaticamente a partir dos resultados (resumo, indicadores, gráficos, publicações em destaque, o que corre bem e menos bem face à estratégia, próximos passos). Exporta em PDF (A4).
- **Registo diário**, **Banco de ideias**, **Tendências**, **Projetos** (com passos) e **Objetivos** (com linha temporal).
- **Dados fictícios**: as marcas de exemplo Atelier Sal e Lume Café têm resultados inventados (ids `demo-*`), sempre com o aviso "Dados fictícios", só para mostrar o painel a funcionar. A Damatta e as marcas reais nunca têm números inventados.
- **Integrações**: Slack (avisos no canal) já funciona com um webhook. Meta, TikTok e LinkedIn têm o lugar e o modelo de dados prontos (`brands.connections`, tabela `metrics`) para quando houver acessos.

## Modo demonstração

Sem variáveis de ambiente a app arranca em modo demonstração: os dados ficam no browser (localStorage) e os links partilhados só funcionam nesse browser. Serve para ver e testar o desenho. Para trabalhar em equipa e em tempo real é preciso ligar o Supabase.

## Pôr no ar (passo a passo)

### 1. Supabase (base de dados, ficheiros, login, tempo real)
1. Cria uma conta em [supabase.com](https://supabase.com) e um projeto novo (região: Europa, por exemplo `eu-west`).
2. Em **SQL Editor**, corre por ordem os ficheiros de [`supabase/migrations/`](supabase/migrations) (0001 e 0002) e depois [`supabase/seed.sql`](supabase/seed.sql) (dados de exemplo).
3. Ainda no SQL Editor, acrescenta os emails da equipa que podem entrar:
   ```sql
   insert into public.team_members (email, name) values ('o-teu-email@exemplo.pt', 'Cat');
   ```
4. Em **Project Settings → API**, copia o `Project URL`, a chave `anon` e a chave `service_role`.
5. Depois do deploy, em **Authentication → URL Configuration**, põe o endereço da Vercel em `Site URL` e acrescenta `https://<o-teu-site>/entrar` em `Redirect URLs`.

### 2. Anthropic (Claude)
Cria uma chave em [console.anthropic.com](https://console.anthropic.com) → API Keys. A pesquisa de marca usa pesquisa e leitura de páginas na web, que são cobradas à parte pela Anthropic.

### 3. Vercel (alojamento)
1. Em [vercel.com](https://vercel.com), **Add New → Project** e importa este repositório do GitHub.
2. Em **Environment Variables**, acrescenta:

| Variável | Onde a encontras |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | idem (`anon`) |
| `SUPABASE_SERVICE_ROLE_KEY` | idem (`service_role`, nunca a partilhes) |
| `ANTHROPIC_API_KEY` | Anthropic Console |
| `NEXT_PUBLIC_SITE_URL` | o endereço final, ex. `https://painel.vercel.app` |
| `SLACK_WEBHOOK_URL` (opcional) | Slack → Apps → Incoming Webhooks → canal |

3. **Deploy**. Cada PR passa a ter um link de pré-visualização automático.

## Desenvolvimento local

```bash
npm install
cp .env.example .env.local   # opcional: sem isto fica em modo demonstração
npm run dev
```

## Estrutura

```
src/app/(app)/        páginas da equipa (visão geral, calendário, publicação, produção, aprovações, marca, partilhar, integrações)
src/app/s/[token]/    páginas públicas dos links partilhados (cliente / criativos)
src/app/api/          share (links), intel (pesquisa de marca), strategy (conversa), notify (Slack)
src/lib/              tipos, dados, regras de partilha, ligação ao Supabase e ao Claude
supabase/             esquema SQL com segurança por linha (RLS) e dados de exemplo
docs/                 documento de passagem e protótipo original
```

## Segurança

- A base de dados só aceita pedidos de emails da tabela `team_members` (RLS).
- Clientes e criativos nunca falam diretamente com a base de dados: o servidor valida o token do link e devolve só as publicações dessa marca e dessa fase. O cliente nunca recebe o brief.
- As chaves `service_role` e da Anthropic vivem só no servidor.
