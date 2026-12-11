-- Estratégia de canais e ritmo semanal da marca.
-- Só acrescenta colunas com valor por defeito; nenhum dado existente muda.
-- (As personas ganham campos novos dentro do jsonb que já existe, sem mudar a tabela.)
alter table brands add column if not exists objective text not null default '';
alter table brands add column if not exists objective2 text not null default '';
alter table brands add column if not exists wedge text not null default '';
alter table brands add column if not exists channels jsonb not null default '[]'::jsonb;
alter table brands add column if not exists rhythm jsonb not null default '[]'::jsonb;
alter table brands add column if not exists reactive integer not null default 20;
