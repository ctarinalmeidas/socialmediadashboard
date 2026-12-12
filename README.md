# Painel de social media · Digital Connection

App web para planear conteúdo de várias marcas, entregar briefs a designers e videógrafos e obter a aprovação dos clientes. Feita em Next.js + Supabase, pronta para a Vercel.

## O que tem

- **Entrar escolhendo a marca.** O primeiro ecrã pergunta em que marca vamos trabalhar. Nova marca: nome, links (site, Instagram, TikTok, Facebook) e país. O Claude lê os links e propõe a ficha campo a campo; tu escolhes o que entra.
- **Visão geral** da marca: o que está para sair, o que espera o cliente, o que está atrasado e o **Panorama**: números públicos da marca e dos concorrentes nos últimos 30 dias, publicações fora do normal (2,5× ou mais o habitual da própria conta), tendências do nicho (TikTok no país + pesquisa na web) e ideias que passam ao calendário com um clique.
- **Calendário** em lista (por semana: data, post, legenda, formato, aprovação) e em mês. Em cada linha: "Enviar para aprovação" e depois três respostas (aprovar, aprovar com alterações com comentário, rejeitar), com filtros por resposta. Cada publicação tem dois separadores: **Briefing** (referências, legenda por rede e o guia para o designer: ideia, o que entregar por rede com o tamanho certo, imagem a imagem) e **Aprovação** (pré-visualização realista de cada rede, legenda, ficheiros, resposta do cliente e comentários). Um único seletor de rede controla tudo o que muda de rede para rede.
- No calendário: **banco de ideias** por pilar (passa ao calendário com um clique), **datas-chave de Portugal** (feriados, datas comerciais e santos populares), **envio de várias publicações ao cliente** com um só link e prazo de resposta, e **lembrete ao cliente**. No link do cliente, "Aprovar todas". Na conversa, **notas internas** que o cliente nunca vê.
- Em **Marca > Estratégia**: **arranque da marca** (lista do onboarding) e **objetivos e KPIs** (objetivo de negócio, métrica, rede, ponto de partida, alvo e data; o valor atual vem do Desempenho). Também a **estratégia de redes** (objetivo principal e secundário, o ângulo da marca, cada rede em Foco, Manter ou Fora com publicações por semana) e, em **Marca > Conteúdo**, o **ritmo semanal** (dia, rede, pilar, formato e série, com espaço livre para tendências). O calendário mostra os espaços do ritmo ainda **por preencher** nas próximas 2 semanas, com "Criar".
- **Legendas**: verificação por rede (primeira linha antes do "…mais", hashtags, links, uma só chamada à ação, palavras que a marca evita, alegações proibidas, palavra-chave no início e números sem fonte confirmada) e **Propor legendas**: o Claude escreve 3 opções no tom da marca para o objetivo escolhido e recomenda uma; tu escolhes.
- **Segmentos do público** (Marca > Público): até 3, com o que querem conseguir, o que impede, objeções, papel (decide/segue) e as frases do público nas palavras deles, marcados como hipótese ou confirmados.
- **Partilhar** em cada página (calendário ou uma publicação): link para o cliente (vê o calendário com a versão final, a legenda e as hashtags; aprova, pede alterações ou comenta) ou para design e vídeo (vê os briefs, carrega versões e comenta). Ninguém precisa de conta.
- **Produção**: quadro Por briefar → Design → Vídeo → Revisão interna → No cliente.
- **Desempenho** e **Relatório em PDF** (com os objetivos e o estado de cada um: no caminho, em risco, fora do caminho) a partir dos números públicos da marca (gostos, comentários, partilhas, visualizações, seguidores), sem entrar nas contas. Alcance, guardados e público só aparecem se forem registados à mão. Inclui a **auditoria do perfil** (comparação com o período anterior, formatos publicados vs. o que rende, o que resultou e até 3 recomendações) e o **diagnóstico de crescimento no Instagram** (alcance, conversão em seguidores, envios e guardados, constância).
- **Marca** em 6 separadores ligados entre si ("Como tudo se liga" mostra o que falta em cada passo):
  - **Estratégia**: objetivo, redes em foco, face aos concorrentes, objetivos e KPIs, o que funciona.
  - **Identidade**: links, dados, essência e provas, voz, guardrails (o que não pode dizer), referências.
  - **Público**: segmentos, sinais do público (dúvidas, objeções, pedidos nas palavras deles, que passam a ideias) e customer journey.
  - **Conteúdo**: pilares, ritmo semanal, palavras-chave do Instagram, regras de rede para rede, banco de ideias pontuado com escada de testes, e factos com fonte confirmada.
  - **Campanhas**: brief (objetivo, KPI, segmento, mensagem, provas), peças que passam a publicações e resultados das publicações ligadas.
  - **Ligações**.
- **Concorrentes**: comparação com dados públicos e fichas competitivas (posicionamento, mensagem, temas, tom, o que fazem bem, lacuna); a maior oportunidade e ameaça aparecem na Estratégia.
- **Sem dados inventados.** Sem dados reais, cada bloco mostra o que falta ligar.

## Modo demonstração

Sem variáveis de ambiente a app arranca em modo demonstração: os dados ficam no browser (localStorage) e os links partilhados só funcionam nesse browser. Serve para ver e testar o desenho. Para trabalhar em equipa e em tempo real é preciso ligar o Supabase.

## Pôr no ar (passo a passo)

### 1. Supabase (base de dados, ficheiros, login, tempo real)
1. Cria uma conta em [supabase.com](https://supabase.com) e um projeto novo (região: Europa, por exemplo `eu-west`).
2. Em **SQL Editor**, corre por ordem os ficheiros de [`supabase/migrations/`](supabase/migrations) (0001 a 0008) e depois [`supabase/seed.sql`](supabase/seed.sql) (dados de exemplo).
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
| `APIFY_TOKEN` | apify.com → Settings → API & Integrations (dados públicos das redes e tendências) |
| `CRON_SECRET` | um texto aleatório longo (atualização automática todas as manhãs) |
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
src/app/(app)/        páginas da equipa (visão geral, calendário, publicação, produção, desempenho, relatório, marca)
src/app/s/[token]/    páginas públicas dos links partilhados (cliente / criativos)
src/app/api/          share (links), intel (ficha da marca), discover (concorrentes), panorama, competitors/sync (Apify), notify (Slack)
src/lib/              tipos, dados, regras de partilha, ligação ao Supabase e ao Claude
supabase/             esquema SQL com segurança por linha (RLS) e dados de exemplo
docs/                 documento de passagem e protótipo original
```

## Segurança

- A base de dados só aceita pedidos de emails da tabela `team_members` (RLS).
- Clientes e criativos nunca falam diretamente com a base de dados: o servidor valida o token do link e devolve só as publicações dessa marca e dessa fase. O cliente nunca recebe o brief.
- As chaves `service_role` e da Anthropic vivem só no servidor.
