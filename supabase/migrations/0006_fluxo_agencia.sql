-- Fluxo de agência: objetivos ligados a métricas e notas internas.
-- Só acrescenta colunas com valor por defeito; nenhum dado existente muda.

-- Objetivos: objetivo de negócio, métrica que o mede, rede e ponto de partida.
alter table goals add column if not exists kind text not null default '';
alter table goals add column if not exists metric text not null default '';
alter table goals add column if not exists platform text not null default '';
alter table goals add column if not exists baseline numeric;

-- Comentários só da equipa: nunca aparecem no link do cliente nem dos criativos.
alter table comments add column if not exists internal boolean not null default false;
