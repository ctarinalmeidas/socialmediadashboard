# Notas para o Claude Code

@AGENTS.md

- Produto: painel de social media de uma agência em Portugal. Toda a interface e mensagens em **português europeu**.
- Documento de produto original: `docs/HANDOFF.md`; protótipo de referência: `docs/prototipo-index.html`.
- Visual: estilo app nativa de macOS. Branco, vidro fosco (`backdrop-filter`), gradientes suaves em pêssego, verde-sálvia e rosa; botão principal preto em pílula; fonte do sistema. Nada de roxos néon, brilhos ou ar "gerado por IA". Espaços sem imagem usam arte gradiente (`<Media>`), nunca fotos inventadas.
- Regra: nunca inventar métricas ou resultados. Sem dados reais, estado vazio.
- O Claude propõe, a pessoa decide: propostas de IA são revistas campo a campo antes de aplicar.
- Dados: `src/lib/types.ts` espelha `supabase/migrations/0001_init.sql` (mesmos nomes de colunas). Ao mudar um, muda o outro e volta a gerar `supabase/seed.sql` com `node scripts/seed-sql.ts` (troca temporariamente o import de `./types` para `./types.ts` em `src/lib/seed.ts`).
- Dois backends com a mesma interface (`src/lib/backend.ts`): demonstração (localStorage) e live (Supabase + Realtime + Storage).
- Links partilhados: regras em `src/lib/share.ts` (usadas no servidor e no modo demonstração). Cliente vê só estados de aprovação em diante e nunca o brief.
- Claude API: `src/lib/claude.ts` e `src/lib/claude-run.ts` (modelo `claude-opus-5-5`, fallbacks no servidor). Pesquisa de marca em `api/intel`, concorrentes em `api/discover`, panorama em `api/panorama`.
- Dados públicos das redes (sem login nas contas): Apify em `src/lib/apify.ts` e `src/lib/social-sync.ts`. A própria marca é uma linha de `competitors` com `kind = 'marca'` e id `self-<marca>`. Publicações fora do normal: `src/lib/outliers.ts`.
- Aprovação: uma resposta por publicação, `ok` (aprovar), `chg` (aprovar com alterações, comentário obrigatório) e `no` (rejeitar, estado "Rejeitado"). Regra em `src/lib/decide.ts`; caixa única `<DecisionBox>` usada no calendário, na publicação e no link do cliente.
- Conteúdo por rede: `posts.variants` (tamanho, legenda e notas por rede; vazio = usa a base) e `versions.platform`. Ajudas em `src/lib/posts.ts` (`variantOf`, `captionFor`, `finalFor`).
- Dados nunca se perdem numa atualização: as migrações em `supabase/migrations/` só acrescentam (novas tabelas, colunas com valor por defeito). Nunca `drop`, `truncate` nem renomear colunas com dados; o código lê campos novos com valor por defeito (`?? []`). O modo demonstração (localStorage) junta tabela a tabela com o seed.
- Pré-visualização por rede: `src/components/network-preview.tsx` (`NetworkPreview`, `NetSwitch`). Um só seletor de rede por página.
- Marca = arquivo + estratégia: separadores Estratégia (`brand-hub.tsx`, ligada a desempenho, concorrentes e calendário), Ficha da marca, Ligações. Concorrentes têm página própria (`/concorrentes`).
- Sem dados, as páginas de análise mostram lugares reservados (`<Placeholder>`), nunca números inventados.
- Fluxo de agência (ver `docs/auditoria-fluxo.md`): arranque da marca e objetivos/KPIs em Marca > Estratégia (`goals.tsx`, guardados em `projects` e `goals`); banco de ideias e datas-chave de Portugal no calendário (`ideas.tsx`, `src/lib/key-dates.ts`); envio em lote e lembretes em `send-approval.ts`; notas internas (`comments.internal`) nunca saem nos links partilhados.
- Ferramentas a partir das skills de social media: estratégia de redes e ritmo semanal em `strategy-builder.tsx` (colunas `brands.objective`, `objective2`, `wedge`, `channels`, `rhythm`, `reactive`, migração 0007); espaços por preencher no calendário em `rhythm-gaps.tsx`; verificação de legendas em `src/lib/caption-check.ts` e propostas do Claude em `api/caption` + `caption-assist.tsx`; segmentos do público em `brand-strategy.tsx` (campos extra em `Persona`); auditoria do perfil e diagnóstico do Instagram em `audit.tsx` (só dados públicos, indicativo).
- Acessibilidade: tudo o que se clica é botão ou link (ou tem `role`, `tabIndex` e Enter), botões só com ícone têm `aria-label`, diálogos levam o foco, `prefers-reduced-motion` respeitado, texto com contraste de pelo menos 4,5:1.
- Navegação: entra-se pela escolha da marca. Sem página de estratégia nem de links partilhados: partilha-se cada página com `<ShareButton>`; as aprovações vivem no calendário.
