-- Appli courses : base de données complète.
-- À coller en une fois dans Supabase > SQL Editor > Run (projet neuf).
-- Principe : chaque ligne appartient à un foyer, et la base refuse tout accès
-- à une personne qui n'est pas membre de ce foyer.

begin;

create schema if not exists prive;
revoke all on schema prive from public;
grant usage on schema prive to authenticated;

-- ---------- Tables ----------
create table public.profils (
  id uuid primary key references auth.users(id) on delete cascade,
  nom text not null check (char_length(nom) between 1 and 60)
);

create table public.foyers (
  id uuid primary key default gen_random_uuid(),
  nom text not null check (char_length(nom) between 1 and 60),
  cree_le timestamptz not null default now()
);

-- Une personne appartient à un seul foyer (user_id est la clé).
create table public.membres (
  user_id uuid primary key references public.profils(id) on delete cascade,
  foyer_id uuid not null references public.foyers(id) on delete cascade,
  role text not null default 'membre' check (role in ('responsable','membre')),
  rejoint_le timestamptz not null default now()
);
create index on public.membres (foyer_id);

create table public.invitations (
  code text primary key,
  foyer_id uuid not null references public.foyers(id) on delete cascade,
  cree_par uuid references public.profils(id) on delete set null,
  expire_le timestamptz not null default now() + interval '7 days',
  utilise_le timestamptz
);
create index on public.invitations (foyer_id);

-- Essais de code, pour bloquer quelqu'un qui en testerait beaucoup.
create table prive.essais_code (
  user_id uuid not null references auth.users(id) on delete cascade,
  essaye_le timestamptz not null default now()
);
create index on prive.essais_code (user_id, essaye_le);

create function prive.mon_foyer() returns uuid
language sql stable security definer set search_path = '' as $$
  select foyer_id from public.membres where user_id = (select auth.uid())
$$;

create table public.magasins (
  id uuid primary key default gen_random_uuid(),
  foyer_id uuid not null default prive.mon_foyer() references public.foyers(id) on delete cascade,
  nom text not null check (char_length(nom) between 1 and 60),
  unique (foyer_id, id)
);
create unique index magasins_nom on public.magasins (foyer_id, lower(nom));

create table public.produits (
  id uuid primary key default gen_random_uuid(),
  foyer_id uuid not null default prive.mon_foyer() references public.foyers(id) on delete cascade,
  nom text not null check (char_length(nom) between 1 and 80),
  format text not null default '' check (char_length(format) <= 40),
  unique (foyer_id, id)
);
create unique index produits_nom on public.produits (foyer_id, lower(nom), lower(format));

-- Les clés (foyer_id, …) empêchent de relier un produit ou un magasin d'un autre foyer.
create table public.stock (
  id uuid primary key default gen_random_uuid(),
  foyer_id uuid not null default prive.mon_foyer() references public.foyers(id) on delete cascade,
  produit_id uuid not null,
  quantite numeric(8,2) not null check (quantite > 0),
  peremption date,
  emplacement text not null default 'frigo' check (emplacement in ('frigo','congelateur','placard')),
  ajoute_par uuid default auth.uid() references public.profils(id) on delete set null,
  ajoute_le timestamptz not null default now(),
  foreign key (foyer_id, produit_id) references public.produits (foyer_id, id) on delete cascade
);
create index on public.stock (foyer_id, peremption);

create table public.prix (
  id uuid primary key default gen_random_uuid(),
  foyer_id uuid not null default prive.mon_foyer() references public.foyers(id) on delete cascade,
  produit_id uuid not null,
  magasin_id uuid not null,
  prix numeric(8,2) not null check (prix > 0),
  releve_le date not null default current_date,
  note_le timestamptz not null default now(),
  foreign key (foyer_id, produit_id) references public.produits (foyer_id, id) on delete cascade,
  foreign key (foyer_id, magasin_id) references public.magasins (foyer_id, id) on delete cascade
);
create index on public.prix (foyer_id, produit_id, magasin_id, releve_le desc);

-- Listes de course en plus de la liste principale (liste.liste_id vide = liste principale).
create table public.listes (
  id uuid primary key default gen_random_uuid(),
  foyer_id uuid not null default prive.mon_foyer() references public.foyers(id) on delete cascade,
  nom text not null check (char_length(trim(nom)) between 1 and 40),
  cree_le timestamptz not null default now(),
  unique (foyer_id, id)
);
create unique index listes_nom on public.listes (foyer_id, lower(trim(nom)));

create table public.liste (
  id uuid primary key default gen_random_uuid(),
  foyer_id uuid not null default prive.mon_foyer() references public.foyers(id) on delete cascade,
  produit_id uuid not null,
  quantite numeric(8,2) not null default 1 check (quantite > 0),
  coche boolean not null default false,
  ajoute_le timestamptz not null default now(),
  liste_id uuid,
  foreign key (foyer_id, produit_id) references public.produits (foyer_id, id) on delete cascade,
  constraint liste_liste_fk foreign key (foyer_id, liste_id) references public.listes (foyer_id, id) on delete cascade
);
create unique index liste_unique on public.liste (foyer_id, produit_id, liste_id) nulls not distinct;

-- Dépenses : créées à chaque achat rangé avec un prix, ou saisies à la main (ticket entier).
create table public.depenses (
  id uuid primary key default gen_random_uuid(),
  foyer_id uuid not null default prive.mon_foyer() references public.foyers(id) on delete cascade,
  libelle text not null check (char_length(libelle) between 1 and 120),
  montant numeric(10,2) not null check (montant > 0),
  magasin text not null default '' check (char_length(magasin) <= 60),
  jour date not null default current_date,
  ajoute_par uuid default auth.uid() references public.profils(id) on delete set null,
  ajoute_le timestamptz not null default now()
);
create index on public.depenses (foyer_id, jour);

-- ---------- Règles d'accès ----------
alter table public.profils enable row level security;
alter table public.foyers enable row level security;
alter table public.membres enable row level security;
alter table public.invitations enable row level security;
alter table public.magasins enable row level security;
alter table public.produits enable row level security;
alter table public.stock enable row level security;
alter table public.prix enable row level security;
alter table public.liste enable row level security;
alter table public.listes enable row level security;
alter table public.depenses enable row level security;
alter table prive.essais_code enable row level security;

revoke all on all tables in schema public from anon, authenticated;
grant select, update (nom) on public.profils to authenticated;
grant select, update (nom) on public.foyers to authenticated;
grant select on public.membres, public.invitations to authenticated;
grant select, insert, update, delete on
  public.magasins, public.produits, public.stock, public.prix, public.liste, public.listes, public.depenses to authenticated;

create policy lire on public.profils for select to authenticated
  using (id = (select auth.uid()) or id in
    (select user_id from public.membres where foyer_id = (select prive.mon_foyer())));
create policy modifier on public.profils for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy lire on public.foyers for select to authenticated
  using (id = (select prive.mon_foyer()));
create policy modifier on public.foyers for update to authenticated
  using (id = (select prive.mon_foyer())) with check (id = (select prive.mon_foyer()));
create policy lire on public.membres for select to authenticated
  using (foyer_id = (select prive.mon_foyer()));
create policy lire on public.invitations for select to authenticated
  using (foyer_id = (select prive.mon_foyer()));

create policy foyer on public.magasins for all to authenticated
  using (foyer_id = (select prive.mon_foyer())) with check (foyer_id = (select prive.mon_foyer()));
create policy foyer on public.produits for all to authenticated
  using (foyer_id = (select prive.mon_foyer())) with check (foyer_id = (select prive.mon_foyer()));
create policy foyer on public.stock for all to authenticated
  using (foyer_id = (select prive.mon_foyer())) with check (foyer_id = (select prive.mon_foyer()));
create policy foyer on public.prix for all to authenticated
  using (foyer_id = (select prive.mon_foyer())) with check (foyer_id = (select prive.mon_foyer()));
create policy foyer on public.listes for all to authenticated
  using (foyer_id = (select prive.mon_foyer())) with check (foyer_id = (select prive.mon_foyer()));
create policy foyer on public.liste for all to authenticated
  using (foyer_id = (select prive.mon_foyer())) with check (foyer_id = (select prive.mon_foyer()));

create policy foyer on public.depenses for all to authenticated
  using (foyer_id = (select prive.mon_foyer())) with check (foyer_id = (select prive.mon_foyer()));

-- ---------- Comptes et familles ----------
create function prive.nouveau_compte() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profils (id, nom) values (new.id,
    left(coalesce(nullif(trim(new.raw_user_meta_data->>'nom'), ''), 'Sans nom'), 60));
  return new;
end $$;
create trigger nouveau_compte after insert on auth.users
  for each row execute function prive.nouveau_compte();

create function public.creer_foyer(p_nom text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare f uuid;
begin
  if auth.uid() is null then raise exception 'non_connecte'; end if;
  if prive.mon_foyer() is not null then raise exception 'deja_en_famille'; end if;
  insert into public.foyers (nom) values (trim(p_nom)) returning id into f;
  insert into public.membres (user_id, foyer_id, role) values (auth.uid(), f, 'responsable');
  return f;
end $$;

-- 8 caractères tirés au hasard, sans 0/O ni 1/I/L. Un seul code valable à la fois.
create function public.nouveau_code() returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  f uuid := prive.mon_foyer();
  lettres constant text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  c text := ''; o int;
begin
  if f is null then raise exception 'pas_de_famille'; end if;
  while char_length(c) < 8 loop
    o := get_byte(decode(replace(gen_random_uuid()::text, '-', ''), 'hex'), 0);
    if o < 248 then c := c || substr(lettres, o % 31 + 1, 1); end if;
  end loop;
  delete from public.invitations where foyer_id = f and utilise_le is null;
  insert into public.invitations (code, foyer_id, cree_par) values (c, f, auth.uid());
  return c;
end $$;

-- Renvoie 'ok', 'invalide' ou 'trop_essais' (sans erreur, pour garder la trace de l'essai).
create function public.rejoindre_foyer(p_code text) returns text
language plpgsql security definer set search_path = '' as $$
declare f uuid; u uuid := auth.uid();
begin
  if u is null then raise exception 'non_connecte'; end if;
  if prive.mon_foyer() is not null then raise exception 'deja_en_famille'; end if;
  perform pg_advisory_xact_lock(hashtext(u::text));
  delete from prive.essais_code where essaye_le < now() - interval '1 hour';
  if (select count(*) from prive.essais_code where user_id = u) >= 10 then return 'trop_essais'; end if;
  insert into prive.essais_code (user_id) values (u);
  update public.invitations set utilise_le = now()
    where code = upper(regexp_replace(p_code, '[^A-Za-z0-9]', '', 'g'))
      and utilise_le is null and expire_le > now()
    returning foyer_id into f;
  if f is null then return 'invalide'; end if;
  insert into public.membres (user_id, foyer_id) values (u, f);
  return 'ok';
end $$;

create function prive.sortir(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare f uuid;
begin
  delete from public.membres where user_id = p_user returning foyer_id into f;
  if f is null then return; end if;
  if not exists (select 1 from public.membres where foyer_id = f) then
    delete from public.foyers where id = f;
  elsif not exists (select 1 from public.membres where foyer_id = f and role = 'responsable') then
    update public.membres set role = 'responsable' where user_id =
      (select user_id from public.membres where foyer_id = f order by rejoint_le limit 1);
  end if;
end $$;
revoke all on function prive.sortir(uuid) from public;
revoke all on function prive.nouveau_compte() from public;

create function public.quitter_foyer() returns void
language sql security definer set search_path = '' as $$ select prive.sortir(auth.uid()) $$;

create function public.retirer_membre(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.membres where user_id = auth.uid() and role = 'responsable')
     or not exists (select 1 from public.membres where user_id = p_user and foyer_id = prive.mon_foyer())
     or p_user = auth.uid() then raise exception 'interdit'; end if;
  perform prive.sortir(p_user);
  delete from public.invitations where foyer_id = prive.mon_foyer() and utilise_le is null;
end $$;

create function public.supprimer_mon_compte() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'non_connecte'; end if;
  perform prive.sortir(auth.uid());
  delete from auth.users where id = auth.uid();
end $$;

-- ---------- Produits, stock, prix, liste (soumis aux règles d'accès) ----------
create function public.trouver_produit(p_nom text, p_format text default '') returns uuid
language plpgsql set search_path = '' as $$
declare i uuid; n text := trim(p_nom); f text := trim(coalesce(p_format, ''));
begin
  insert into public.produits (nom, format) values (n, f)
    on conflict (foyer_id, lower(nom), lower(format)) do nothing;
  select id into i from public.produits where lower(nom) = lower(n) and lower(format) = lower(f);
  return i;
end $$;

create function public.noter_prix(p_produit uuid, p_magasin text, p_prix numeric, p_jour date default current_date) returns void
language plpgsql set search_path = '' as $$
declare m uuid; n text := trim(p_magasin);
begin
  insert into public.magasins (nom) values (n) on conflict (foyer_id, lower(nom)) do nothing;
  select id into m from public.magasins where lower(nom) = lower(n);
  insert into public.prix (produit_id, magasin_id, prix, releve_le) values (p_produit, m, p_prix, p_jour);
end $$;

create function public.ajouter_stock(p_nom text, p_format text, p_quantite numeric, p_peremption date,
  p_emplacement text, p_prix numeric default null, p_magasin text default null, p_liste uuid default null,
  p_jour date default current_date)
returns void language plpgsql set search_path = '' as $$
declare p uuid := public.trouver_produit(p_nom, p_format);
begin
  -- Même produit, même date, même endroit : on additionne. Date différente : ligne séparée.
  update public.stock set quantite = quantite + p_quantite
    where produit_id = p and peremption is not distinct from p_peremption and emplacement = p_emplacement;
  if not found then
    insert into public.stock (produit_id, quantite, peremption, emplacement)
      values (p, p_quantite, p_peremption, p_emplacement);
  end if;
  if p_prix is not null then
    if coalesce(trim(p_magasin), '') <> '' then
      perform public.noter_prix(p, p_magasin, p_prix, p_jour);
    end if;
    insert into public.depenses (libelle, montant, magasin, jour)
      values (trim(p_nom), round(p_prix * p_quantite, 2), coalesce(trim(p_magasin), ''), p_jour);
  end if;
  if p_liste is not null then delete from public.liste where id = p_liste; end if;
end $$;

-- p_delta relatif, pour que deux personnes puissent modifier en même temps.
create function public.changer_stock(p_id uuid, p_delta numeric) returns void
language plpgsql set search_path = '' as $$
begin
  delete from public.stock where id = p_id and quantite + p_delta <= 0;
  update public.stock set quantite = quantite + p_delta where id = p_id;
end $$;

create function public.ajouter_liste(p_nom text, p_format text default '', p_quantite numeric default 1, p_liste_id uuid default null) returns void
language plpgsql set search_path = '' as $$
begin
  insert into public.liste (produit_id, quantite, liste_id) values (public.trouver_produit(p_nom, p_format), p_quantite, p_liste_id)
    on conflict (foyer_id, produit_id, liste_id) do update
      set quantite = case when public.liste.coche then excluded.quantite else public.liste.quantite + excluded.quantite end,
          coche = false;
end $$;

revoke all on all functions in schema public from public, anon;
grant execute on function public.creer_foyer(text), public.nouveau_code(), public.rejoindre_foyer(text),
  public.quitter_foyer(), public.retirer_membre(uuid), public.supprimer_mon_compte(),
  public.trouver_produit(text, text), public.noter_prix(uuid, text, numeric, date),
  public.ajouter_stock(text, text, numeric, date, text, numeric, text, uuid, date),
  public.changer_stock(uuid, numeric), public.ajouter_liste(text, text, numeric, uuid) to authenticated;
revoke all on function prive.mon_foyer() from public;
grant execute on function prive.mon_foyer() to authenticated;

-- Mise à jour en direct chez les autres membres.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.stock, public.liste, public.listes, public.prix, public.membres, public.depenses;
  end if;
end $$;

commit;
