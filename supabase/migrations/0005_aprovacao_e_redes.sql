-- Aprovação com três respostas e conteúdo por rede.
-- Aprovação com três respostas: aprovar (ok), aprovar com alterações (chg) e rejeitar (no).
-- O estado "Rejeitado" é texto livre em posts.status, por isso só as verificações mudam.
alter table posts drop constraint if exists posts_apr_visual_check;
alter table posts drop constraint if exists posts_apr_copy_check;
alter table posts add constraint posts_apr_visual_check check (apr_visual in ('', 'ok', 'chg', 'no'));
alter table posts add constraint posts_apr_copy_check check (apr_copy in ('', 'ok', 'chg', 'no'));

-- Cada rede pode ter tamanho, legenda e notas próprias; cada versão pode ser só de uma rede.
alter table posts add column if not exists variants jsonb not null default '[]'::jsonb;
alter table versions add column if not exists platform text not null default '';
