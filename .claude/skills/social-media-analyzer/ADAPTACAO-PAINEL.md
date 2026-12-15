# Como esta skill se aplica ao painel

Origem: `alirezarezvani/claude-skills` (MIT, commit `3c34297`), via `oabdelmaksoud/agention`
(`upstream-import/claude-skills/references/marketing-skill/social-media-analyzer`). Ficheiros copiados sem alterações;
esta nota é a única coisa acrescentada.

## O que se usa
- Fluxo de análise: validar os dados antes de calcular (sem divisões por zero, contagens não negativas,
  período válido), métricas por publicação, agregado da conta, melhores e piores, recomendações.
- Categorias de ação por desempenho, aplicadas ao multiplicador face à mediana da PRÓPRIA conta
  (é o que o painel já mede em `outliers.ts`), não às percentagens absolutas da skill:
  - 1,5× ou mais: escalar e repetir
  - 1,0× a 1,5×: otimizar e alargar
  - 0,8× a 1,0×: testar melhorias
  - abaixo de 0,8×: rever ou deixar de fazer
- Alertas proativos que têm dados no painel: interações abaixo da mediana do setor; seguidores parados
  (`stats`); concorrente muito acima (publicações a 2,5× o habitual dele).
- Comunicação: cada leitura começa pela conclusão, diz o número em que se baseia e o grau de confiança
  (verificado com 4 ou mais publicações; indicativo com menos; hipótese sem dados).

## O que NÃO se usa (regra do painel: nada inventado)
- Valores em dólares por gosto, comentário, partilha, etc. ("Engagement Value Estimates") e o ROI calculado a
  partir deles: são estimativas sem fonte.
- Taxa de interação por alcance: o painel não tem alcance (sem acesso às contas). A taxa do painel é
  interações a dividir pelos seguidores; as tabelas da skill não são comparáveis com ela.
- Médias da indústria, horas e frequências "ideais" em `references/platform-benchmarks.md`: não citam fonte e
  os valores do Facebook nem batem certo entre o SKILL.md (0,07%) e o script (0,09%). Podem servir de
  ordem de grandeza ao Claude Code, nunca como número mostrado na app.
- CTR, CPC, CPM e ROAS: só existem com acesso às contas de anúncios.

Os scripts em `scripts/` são Python e não correm na app (Next.js). Servem de referência.
