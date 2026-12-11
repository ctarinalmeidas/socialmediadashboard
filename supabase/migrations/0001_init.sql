-- Painel de social media: esquema inicial
-- Corre no Supabase: SQL Editor > New query > colar > Run

-- ---------------------------------------------------------------
-- Equipa da agência (quem pode entrar no painel)
-- ---------------------------------------------------------------
create table if not exists public.team_members (
  email text primary key,
  name text default '',
  created_at timestamptz default now()
);

create or replace function public.is_team() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.team_members
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

-- ---------------------------------------------------------------
-- Dados
-- ---------------------------------------------------------------
create table if not exists public.brands (
  id text primary key,
  name text not null,
  color text not null default '#1d1d1f',
  handle text default '',
  logo_url text default '',
  links jsonb not null default '{}'::jsonb,
  sector text default '', positioning text default '', audience text default '', tone text default '',
  pillars text[] not null default '{}',
  hashtags text default '', visual text default '',
  palette text[] not null default '{}',
  fonts text default '', dos text default '', donts text default '', strategy text default '',
  goals text default '', frequency text default '', competitors text default '', opportunities text default '',
  working text default '', notworking text default '', notes text default '',
  connections jsonb not null default '[]'::jsonb,   -- estado das ligações (Meta, TikTok, LinkedIn…)
  placeholder boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.posts (
  id text primary key,
  brand_id text not null references public.brands(id) on delete cascade,
  title text not null default '',
  date text default '', time text default '',
  status text not null default 'Ideia',
  format text default '',
  platforms text[] not null default '{}',
  pillar text default '', objective text default '', kpi text default '',
  concept text default '', spec text default '',
  slides jsonb not null default '[]'::jsonb,       -- texto em cada imagem [{id, text}]
  script text default '', caption text default '', hashtags text default '',
  refs jsonb not null default '[]'::jsonb,         -- moodboard [{id, url, note}]
  moodboard_note text default '',
  owner text default '', due text default '', approve_by text default '',
  round int not null default 0,
  sent_at text default '',
  apr_visual text not null default '' check (apr_visual in ('', 'ok', 'chg')),
  apr_copy text not null default '' check (apr_copy in ('', 'ok', 'chg')),
  approved_at text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists posts_brand_idx on public.posts(brand_id);

create table if not exists public.versions (
  id text primary key,
  post_id text not null references public.posts(id) on delete cascade,
  url text not null,
  kind text not null default 'image',
  name text default '',
  n int not null default 1,
  note text default '',
  final boolean not null default false,
  by text default '',
  created_at timestamptz not null default now()
);
create index if not exists versions_post_idx on public.versions(post_id);

create table if not exists public.comments (
  id text primary key,
  post_id text not null references public.posts(id) on delete cascade,
  author text default '',
  role text not null check (role in ('cliente', 'equipa', 'criativo', 'sistema')),
  text text not null,
  created_at timestamptz not null default now()
);
create index if not exists comments_post_idx on public.comments(post_id);

-- Links partilháveis: o id é o token secreto do link
create table if not exists public.share_links (
  id text primary key,
  label text default '',
  role text not null check (role in ('cliente', 'criativo')),
  brand_id text not null references public.brands(id) on delete cascade,
  post_ids text[],                     -- null = todas as publicações dessa fase
  revoked boolean not null default false,
  expires_at text default '',
  created_at timestamptz not null default now()
);

create table if not exists public.brand_intel (
  id text primary key,
  brand_id text not null references public.brands(id) on delete cascade,
  sources text[] not null default '{}',
  summary text not null default '',
  proposal jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.strategy_messages (
  id text primary key,
  brand_id text not null references public.brands(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  created_at timestamptz not null default now()
);

-- Futuro: métricas vindas da Meta/TikTok/LinkedIn (uma linha por publicação e dia)
create table if not exists public.metrics (
  id bigserial primary key,
  brand_id text not null references public.brands(id) on delete cascade,
  post_id text references public.posts(id) on delete set null,
  provider text not null,              -- 'meta' | 'tiktok' | 'linkedin'
  external_id text,
  day date not null,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------
-- Segurança: só a equipa lê e escreve. Clientes e criativos
-- entram pelos links partilhados, através do servidor.
-- ---------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['brands','posts','versions','comments','share_links','brand_intel','strategy_messages','metrics'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists team_all on public.%I', t);
    execute format('create policy team_all on public.%I for all to authenticated using (public.is_team()) with check (public.is_team())', t);
  end loop;
end $$;

alter table public.team_members enable row level security;
drop policy if exists team_read on public.team_members;
create policy team_read on public.team_members for select to authenticated using (public.is_team());

-- Tempo real
do $$
declare t text;
begin
  foreach t in array array['brands','posts','versions','comments','share_links','brand_intel','strategy_messages'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

-- ---------------------------------------------------------------
-- Ficheiros: bucket "media" (grafismos, vídeos, referências, logos)
-- ---------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('media', 'media', true)
on conflict (id) do nothing;

drop policy if exists media_team_write on storage.objects;
create policy media_team_write on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and public.is_team());
drop policy if exists media_team_update on storage.objects;
create policy media_team_update on storage.objects for update to authenticated
  using (bucket_id = 'media' and public.is_team());
drop policy if exists media_team_delete on storage.objects;
create policy media_team_delete on storage.objects for delete to authenticated
  using (bucket_id = 'media' and public.is_team());
