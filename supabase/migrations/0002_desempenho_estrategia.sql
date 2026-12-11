-- Desempenho, banco de ideias, tendências, projetos, objetivos e registo diário
-- Corre depois de 0001_init.sql

alter table public.posts
  add column if not exists project_id text default '',
  add column if not exists views numeric,
  add column if not exists reach numeric,
  add column if not exists likes numeric,
  add column if not exists comments numeric,
  add column if not exists saves numeric,
  add column if not exists shares numeric,
  add column if not exists clicks numeric,
  add column if not exists url text default '';

-- Seguidores por plataforma (registados à mão até haver ligação à Meta/TikTok)
create table if not exists public.stats (
  id text primary key,
  brand_id text not null references public.brands(id) on delete cascade,
  platform text not null,
  date text not null,
  followers numeric not null,
  created_at timestamptz not null default now()
);

create table if not exists public.ideas (
  id text primary key,
  brand_id text not null references public.brands(id) on delete cascade,
  title text not null,
  source text not null default 'Equipa',
  pillar text default '', format text default '', link text default '', notes text default '',
  used boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.trends (
  id text primary key,
  brand_id text not null references public.brands(id) on delete cascade,
  kind text not null default 'Tema' check (kind in ('Tema', 'Hashtag')),
  title text not null,
  heat text not null default 'Estável',
  platforms text default '', link text default '', notes text default '',
  created_at timestamptz not null default now()
);

create table if not exists public.projects (
  id text primary key,
  brand_id text not null references public.brands(id) on delete cascade,
  name text not null,
  type text default '',
  status text not null default 'Em curso',
  due text default '',
  description text default '',
  steps jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.goals (
  id text primary key,
  brand_id text not null references public.brands(id) on delete cascade,
  name text not null,
  current numeric,
  target numeric not null default 0,
  unit text default '',
  due text default '',
  description text default '',
  created_at timestamptz not null default now()
);

create table if not exists public.log (
  id text primary key,
  brand_id text default '',
  post_id text default '',
  text text not null,
  by text default '',
  created_at timestamptz not null default now()
);
create index if not exists log_created_idx on public.log(created_at desc);

do $$
declare t text;
begin
  foreach t in array array['stats','ideas','trends','projects','goals','log'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists team_all on public.%I', t);
    execute format('create policy team_all on public.%I for all to authenticated using (public.is_team()) with check (public.is_team())', t);
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;
