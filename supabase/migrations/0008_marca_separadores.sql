-- Marca em separadores: perfil (guardrails, provas, referências), sinais do público,
-- palavras-chave, regras de reaproveitamento, fontes verificadas, ideias pontuadas,
-- brief de campanha e ficha competitiva.
-- Só acrescenta colunas com valor por defeito; nenhum dado existente muda.
alter table brands add column if not exists profile jsonb not null default '{}'::jsonb;
alter table brands add column if not exists signals jsonb not null default '[]'::jsonb;
alter table brands add column if not exists keywords jsonb not null default '[]'::jsonb;
alter table brands add column if not exists repurpose jsonb not null default '[]'::jsonb;
alter table brands add column if not exists sources jsonb not null default '[]'::jsonb;
alter table ideas add column if not exists score jsonb not null default '{}'::jsonb;
alter table ideas add column if not exists stage text not null default '';
alter table ideas add column if not exists signal text not null default '';
alter table ideas add column if not exists pov boolean not null default false;
alter table projects add column if not exists brief jsonb not null default '{}'::jsonb;
alter table projects add column if not exists start text not null default '';
alter table competitors add column if not exists brief jsonb not null default '{}'::jsonb;
