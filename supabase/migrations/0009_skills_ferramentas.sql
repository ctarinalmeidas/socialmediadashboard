-- Ferramentas a partir das skills: intenção de cada publicação (equilíbrio do mês),
-- lugares reativos e a publicação de onde outra foi reaproveitada.
-- Só acrescenta colunas com valor por defeito; nenhum dado existente muda.
alter table posts add column if not exists intent text not null default '';
alter table posts add column if not exists reactive boolean not null default false;
alter table posts add column if not exists origin_id text not null default '';
