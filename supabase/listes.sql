-- Appli course : plusieurs listes de course.
-- À coller une seule fois dans Supabase, SQL Editor, puis Run. Rien n'est effacé, et le relancer est sans danger.
begin;

create table if not exists public.listes (
  id uuid primary key default gen_random_uuid(),
  foyer_id uuid not null default prive.mon_foyer() references public.foyers(id) on delete cascade,
  nom text not null check (char_length(trim(nom)) between 1 and 40),
  cree_le timestamptz not null default now(),
  unique (foyer_id, id)
);
create unique index if not exists listes_nom on public.listes (foyer_id, lower(trim(nom)));

-- Chaque famille ne voit que ses listes.
alter table public.listes enable row level security;
revoke all on public.listes from anon, authenticated;
grant select, insert, update, delete on public.listes to authenticated;
drop policy if exists foyer on public.listes;
create policy foyer on public.listes for all to authenticated
  using (foyer_id = (select prive.mon_foyer())) with check (foyer_id = (select prive.mon_foyer()));

-- liste_id vide = liste principale : les produits déjà notés y restent.
alter table public.liste add column if not exists liste_id uuid;
alter table public.liste drop constraint if exists liste_liste_fk;
alter table public.liste add constraint liste_liste_fk
  foreign key (foyer_id, liste_id) references public.listes (foyer_id, id) on delete cascade;
alter table public.liste drop constraint if exists liste_foyer_id_produit_id_key;
create unique index if not exists liste_unique on public.liste (foyer_id, produit_id, liste_id) nulls not distinct;

drop function if exists public.ajouter_liste(text, text, numeric);
create or replace function public.ajouter_liste(p_nom text, p_format text default '', p_quantite numeric default 1,
  p_liste_id uuid default null) returns void
language plpgsql set search_path = '' as $$
begin
  insert into public.liste (produit_id, quantite, liste_id)
    values (public.trouver_produit(p_nom, p_format), p_quantite, p_liste_id)
    on conflict (foyer_id, produit_id, liste_id) do update
      set quantite = case when public.liste.coche then excluded.quantite else public.liste.quantite + excluded.quantite end,
          coche = false;
end $$;
revoke all on function public.ajouter_liste(text, text, numeric, uuid) from public, anon;
grant execute on function public.ajouter_liste(text, text, numeric, uuid) to authenticated;

-- Mise à jour en direct chez les autres membres.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'listes') then
    alter publication supabase_realtime add table public.listes;
  end if;
end $$;
notify pgrst, 'reload schema';

commit;
select 'Plusieurs listes : installation réussie' as resultat;
