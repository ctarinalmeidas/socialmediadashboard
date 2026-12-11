-- Ficha estratégica da marca (brand voice, pilares, personas, customer journey)
-- e concorrentes com as últimas publicações (Instagram, via Meta Business Discovery).

alter table public.brands
  add column if not exists voice_traits jsonb not null default '[]'::jsonb,   -- [{id, trait, description, example}]
  add column if not exists words_use text default '',
  add column if not exists words_avoid text default '',
  add column if not exists pillar_details jsonb not null default '[]'::jsonb, -- [{name, description, share, examples}]
  add column if not exists personas jsonb not null default '[]'::jsonb,       -- [{id, name, age, description, needs, pains, channels}]
  add column if not exists journey jsonb not null default '[]'::jsonb;        -- [{stage, goal, content, channels, kpi}]

create table if not exists public.competitors (
  id text primary key,
  brand_id text not null references public.brands(id) on delete cascade,
  name text not null default '',
  instagram text default '',      -- username sem @
  tiktok text default '',
  website text default '',
  notes text default '',
  followers numeric,
  media_count numeric,
  synced_at text default '',
  sync_error text default '',
  created_at timestamptz not null default now()
);

create table if not exists public.competitor_posts (
  id text primary key,            -- id da publicação no Instagram
  competitor_id text not null references public.competitors(id) on delete cascade,
  brand_id text not null references public.brands(id) on delete cascade,
  platform text not null default 'Instagram',
  url text default '',
  caption text default '',
  media_type text default '',
  media_url text default '',
  posted_at text default '',
  likes numeric,
  comments numeric,
  fetched_at text default ''
);
create index if not exists competitor_posts_brand_idx on public.competitor_posts (brand_id, posted_at desc);

do $$
declare t text;
begin
  foreach t in array array['competitors','competitor_posts'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists team_all on public.%I', t);
    execute format('create policy team_all on public.%I for all to authenticated using (public.is_team()) with check (public.is_team())', t);
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;
