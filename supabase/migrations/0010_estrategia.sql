-- Página Estratégia: temas das publicações públicas, posição em cada tema, ganchos guardados,
-- réguas de voz e sinais tratados. Só acrescenta (nunca apaga dados).
alter table brands add column if not exists strat jsonb not null default '{}'::jsonb;
