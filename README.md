# Painel de social media · Digital Connection

App web para planear conteúdo de várias marcas, entregar briefs a designers e videógrafos e obter a aprovação dos clientes. Feita em Next.js + Supabase, pronta para a Vercel.

## O que tem

- **Escolha da marca** à entrada. Nova marca: site e redes; a auditoria inicial recolhe os dados públicos, propõe a ficha e encontra concorrentes.
- **Visão geral**: ponto de situação, a semana, diagnóstico de desempenho, destaques do setor e publicações recomendadas.
- **Estratégia**: auditoria, público, tom de voz, pilares, objetivos e revisão de resultados.
- **Calendário**: lista e mês, gerar calendário, banco de ideias, datas-chave e envio ao cliente. Cada publicação tem Briefing e Aprovação do cliente, com pré-visualização por rede e exportação em PDF ou PNG.
- **Criação**: quadro de produção. **Campanhas**: brief, peças e resultados.
- **Analítica**, **Relatórios mensais** guardados por marca (só para a equipa) e em PDF, **Concorrentes** (orgânico e Paid Media), **Tendências** e **Blogs** do setor, com dados públicos e sem entrar nas contas.
- **Marca**: ficha e ligações.
- **Partilhar**: links para o cliente (aprova, pede alterações, comenta) ou para design e vídeo (vê o briefing, carrega ficheiros). Ninguém precisa de conta.
- **Sem dados inventados.** Sem dados reais, cada bloco mostra o que falta.

## Modo demonstração

Sem variáveis de ambiente a app arranca em modo demonstração: os dados ficam no browser (localStorage) e os links partilhados só funcionam nesse browser. Serve para ver e testar o desenho. Para trabalhar em equipa e em tempo real é preciso ligar o Supabase.

## Pôr no ar (passo a passo)

### 1. Supabase (base de dados, ficheiros, login, tempo real)
1. Cria uma conta em [supabase.com](https://supabase.com) e um projeto novo (região: Europa, por exemplo `eu-west`).
2. Em **SQL Editor**, corre por ordem os ficheiros de [`supabase/migrations/`](supabase/migrations) (0001 a 0010).
3. Ainda no SQL Editor, acrescenta os emails da equipa que podem entrar:
   ```sql
   insert into public.team_members (email, name) values ('o-teu-email@exemplo.pt', 'Cat');
   ```
4. Em **Project Settings → API**, copia o `Project URL`, a chave `anon` e a chave `service_role`.
5. Depois do deploy, em **Authentication → URL Configuration**, põe o endereço da Vercel em `Site URL` e acrescenta `https://<o-teu-site>/entrar` em `Redirect URLs`.

### 2. Gemini (nível gratuito)
Cria uma chave em [aistudio.google.com](https://aistudio.google.com) → Get API key. É o modelo usado por defeito. Se existir `ANTHROPIC_API_KEY` (opcional e pago), a app usa o Claude em vez do Gemini.

### 3. Vercel (alojamento)
1. Em [vercel.com](https://vercel.com), **Add New → Project** e importa este repositório do GitHub.
2. Em **Environment Variables**, acrescenta:

| Variável | Onde a encontras |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | idem (`anon`) |
| `SUPABASE_SERVICE_ROLE_KEY` | idem (`service_role`, nunca a partilhes) |
| `GEMINI_API_KEY` | Google AI Studio |
| `NEXT_PUBLIC_SITE_URL` | o endereço final, ex. `https://painel.vercel.app` |
| `APIFY_TOKEN` | apify.com → Settings → API & Integrations (dados públicos das redes e tendências) |
| `BRIGHTDATA_API_KEY` (opcional) | brightdata.com (redes sociais, 5000 registos grátis por mês) |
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
src/app/(app)/        páginas da equipa
src/app/s/[token]/    páginas públicas dos links partilhados (cliente / criativos)
src/app/api/          rotas do servidor (recolha de dados, análises, partilha, avisos)
src/components/       componentes das páginas
src/lib/              tipos, dados, regras de partilha, ligação ao Supabase, aos modelos e às fontes públicas
supabase/migrations/  esquema SQL com segurança por linha (RLS); só acrescenta, nunca se apaga
```

## Segurança

- A base de dados só aceita pedidos de emails da tabela `team_members` (RLS).
- Clientes e criativos nunca falam diretamente com a base de dados: o servidor valida o token do link e devolve só as publicações dessa marca e dessa fase. O cliente nunca recebe o brief.
- As chaves `service_role` e dos modelos vivem só no servidor.
