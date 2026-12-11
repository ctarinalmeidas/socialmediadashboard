-- Relatórios por período (semana, mês ou datas à escolha) partilhados com o cliente.
-- Guardam uma fotografia dos números no momento em que foram gerados.

create table if not exists public.reports (
  id text primary key,
  brand_id text not null references public.brands(id) on delete cascade,
  title text not null default '',
  period_from text not null,
  period_to text not null,
  kpis jsonb not null default '[]',
  top jsonb not null default '[]',
  going_well text not null default '',
  going_badly text not null default '',
  next_steps text not null default '',
  published boolean not null default false,  -- só os publicados chegam ao link do cliente
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists reports_brand_idx on public.reports (brand_id, period_to desc);

alter table public.reports enable row level security;
drop policy if exists team_all on public.reports;
create policy team_all on public.reports for all to authenticated using (public.is_team()) with check (public.is_team());

do $$ begin
  alter publication supabase_realtime add table public.reports;
exception when duplicate_object then null; end $$;
