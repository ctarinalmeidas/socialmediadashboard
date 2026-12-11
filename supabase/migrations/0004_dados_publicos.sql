-- Dados públicos sem login nas contas das marcas (Apify) e painel de tendências.
-- competitors passa a guardar também as contas da própria marca (kind = 'marca').

alter table public.brands
  add column if not exists country text default 'PT';

alter table public.competitors
  add column if not exists kind text not null default 'concorrente', -- 'marca' | 'concorrente'
  add column if not exists facebook text default '',
  add column if not exists tiktok_followers numeric,
  add column if not exists why text default '';                      -- porque é concorrente (proposto pelo Claude)

alter table public.competitor_posts
  add column if not exists handle text default '',
  add column if not exists views numeric,
  add column if not exists shares numeric;

-- Panorama da marca: o que funciona, posts fora do normal, tendências do nicho (gerado pelo Claude a partir dos dados recolhidos)
create table if not exists public.insights (
  id text primary key,
  brand_id text not null references public.brands(id) on delete cascade,
  kind text not null default 'panorama',
  data jsonb not null default '{}'::jsonb,
  sources jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists insights_brand_idx on public.insights (brand_id, created_at desc);

do $$
begin
  alter table public.insights enable row level security;
  drop policy if exists team_all on public.insights;
  create policy team_all on public.insights for all to authenticated using (public.is_team()) with check (public.is_team());
  begin
    alter publication supabase_realtime add table public.insights;
  exception when duplicate_object then null;
  end;
end $$;
