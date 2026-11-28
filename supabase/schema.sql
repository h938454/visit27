-- =====================================================================================
set client_min_messages = warning;
-- Látogatási portál – adatbázisséma (Supabase / PostgreSQL 15+)
-- Egyetlen, IDEMPOTENS migráció: többször is lefuttatható a Supabase SQL-szerkesztőben.
-- Tartalmaz: táblák, CHECK-korlátok, RLS (aal2 + aktív tag), audit-napló triggerekkel,
--            meghívásos regisztráció („Before User Created” auth hook), belépésrögzítő RPC.
-- NEM tartalmaz tervadatot (az a seed/seed.sql-ben van, ami nem kerül a repóba).
-- =====================================================================================

create extension if not exists pgcrypto;

-- -------------------------------------------------------------------------------------
-- Táblák
-- -------------------------------------------------------------------------------------
create table if not exists public.members (
  id              uuid primary key default gen_random_uuid(),
  email           text not null unique,
  nev             text not null default '',
  szerep          text not null default 'olvaso',
  aktiv           boolean not null default true,
  user_id         uuid,
  utolso_belepes  timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  updated_by      uuid,
  constraint members_email_ck  check (email = lower(email) and char_length(email) between 3 and 254 and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  constraint members_nev_ck    check (char_length(nev) <= 120),
  constraint members_szerep_ck check (szerep in ('admin', 'szerkeszto', 'olvaso'))
);

create table if not exists public.settings (
  id          text primary key,
  ertek       jsonb not null,
  csak_admin  boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  updated_by  uuid,
  constraint settings_id_ck    check (id ~ '^[a-z0-9_]{1,40}$'),
  constraint settings_ertek_ck check (octet_length(ertek::text) <= 200000)
);

create table if not exists public.countries (
  id                text primary key,
  nev               text not null,
  kod               text not null default '',
  csoport           text not null default 'egyeb',
  nyilatkozat_2025  text not null default '',
  c769              text not null default '',
  egyeb_jel         text not null default '',
  megjegyzes        text not null default '',
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  updated_by        uuid,
  constraint countries_id_ck   check (id ~ '^[a-z0-9-]{1,60}$'),
  constraint countries_len_ck  check (char_length(nev) between 1 and 120 and char_length(kod) <= 8
                                      and char_length(nyilatkozat_2025) <= 300 and char_length(c769) <= 300
                                      and char_length(egyeb_jel) <= 1000 and char_length(megjegyzes) <= 2000),
  constraint countries_csop_ck check (csoport in ('krit', 'part', 'egyeb', 'tart'))
);

create table if not exists public.scoring (
  id          text primary key,
  kutatas     smallint not null default 1,
  hunren      smallint not null default 1,
  vallalati   smallint not null default 1,
  strategiai  smallint not null default 1,
  sorrend     integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  updated_by  uuid,
  constraint scoring_id_ck  check (char_length(id) between 1 and 120),
  constraint scoring_val_ck check (kutatas between 1 and 5 and hunren between 1 and 5 and vallalati between 1 and 5 and strategiai between 1 and 5)
);

create table if not exists public.visits (
  id                uuid primary key default gen_random_uuid(),
  tipus             text not null,
  sorszam           integer,
  datum             date not null,
  indulas_datum     date,
  cim               text not null,
  varos             text not null default '',
  orszag_id         text references public.countries(id) on update cascade on delete set null,
  regio             text not null default '',
  lat               double precision,
  lon               double precision,
  pont_kulcs        text references public.scoring(id) on update cascade on delete set null,
  cel               text not null default '',
  intezmenyek       text not null default '',
  cegek             text not null default '',
  miniszterium      text not null default '',
  miniszter         text not null default '',
  miniszter_forras  text not null default '',
  felelos           text not null default '',
  statusz           text not null default 'tervezett',
  megjegyzes        text not null default '',
  logisztika        text not null default '',
  program           jsonb not null default '[]'::jsonb,
  forrasok          jsonb not null default '[]'::jsonb,
  terkep            jsonb not null default '{}'::jsonb,
  rovid_cimke       text not null default '',
  created_at        timestamptz not null default now(),
  created_by        uuid,
  updated_at        timestamptz not null default now(),
  updated_by        uuid,
  constraint visits_tipus_ck   check (tipus in ('belfold', 'kulfold')),
  constraint visits_statusz_ck check (statusz in ('tervezett', 'egyeztetes', 'visszaigazolt', 'megtortent', 'elmaradt')),
  constraint visits_datum_ck   check (datum between date '2020-01-01' and date '2100-12-31'),
  constraint visits_indulas_ck check (indulas_datum is null or (indulas_datum <= datum and indulas_datum >= datum - 3)),
  constraint visits_geo_ck     check ((lat is null or lat between -90 and 90) and (lon is null or lon between -180 and 180)),
  constraint visits_len_ck     check (char_length(cim) between 1 and 200 and char_length(varos) <= 200 and char_length(regio) <= 120
                                      and char_length(cel) <= 4000 and char_length(intezmenyek) <= 4000 and char_length(cegek) <= 4000
                                      and char_length(miniszterium) <= 1000 and char_length(miniszter) <= 1000
                                      and char_length(miniszter_forras) <= 1000 and char_length(felelos) <= 200
                                      and char_length(megjegyzes) <= 8000 and char_length(logisztika) <= 4000 and char_length(rovid_cimke) <= 12),
  constraint visits_json_ck    check (jsonb_typeof(program) = 'array' and jsonb_typeof(forrasok) = 'array' and jsonb_typeof(terkep) = 'object'
                                      and octet_length(program::text) <= 30000 and octet_length(forrasok::text) <= 30000 and octet_length(terkep::text) <= 500)
);
create index if not exists visits_datum_ix on public.visits (datum);

create table if not exists public.commitments (
  id          uuid primary key default gen_random_uuid(),
  visit_id    uuid not null references public.visits(id) on delete cascade,
  szoveg      text not null,
  felelos     text not null default '',
  hatarido    date,
  kesz        boolean not null default false,
  f30         boolean not null default false,
  f90         boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  updated_by  uuid,
  constraint commitments_len_ck check (char_length(szoveg) between 1 and 1000 and char_length(felelos) <= 200)
);
create index if not exists commitments_visit_ix on public.commitments (visit_id);

create table if not exists public.contacts (
  id          uuid primary key default gen_random_uuid(),
  visit_id    uuid not null references public.visits(id) on delete cascade,
  nev         text not null,
  szervezet   text not null default '',
  szerep      text not null default '',
  email       text not null default '',
  telefon     text not null default '',
  megjegyzes  text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  updated_by  uuid,
  constraint contacts_len_ck check (char_length(nev) between 1 and 160 and char_length(szervezet) <= 200 and char_length(szerep) <= 160
                                    and char_length(email) <= 254 and char_length(telefon) <= 40 and char_length(megjegyzes) <= 1000)
);
create index if not exists contacts_visit_ix on public.contacts (visit_id);

create table if not exists public.audit_log (
  id       bigint generated always as identity primary key,
  ido      timestamptz not null default now(),
  user_id  uuid,
  email    text,
  tabla    text not null,
  sor_id   text,
  muvelet  text not null,
  regi     jsonb,
  uj       jsonb,
  constraint audit_muvelet_ck check (muvelet in ('INSERT', 'UPDATE', 'DELETE', 'LOGIN'))
);
create index if not exists audit_log_ido_ix on public.audit_log (ido desc);

-- -------------------------------------------------------------------------------------
-- Jogosultsági segédfüggvények (SECURITY DEFINER: a members táblát RLS nélkül olvassák)
-- -------------------------------------------------------------------------------------
create or replace function public.portal_aal2() returns boolean
language sql stable set search_path = '' as $$
  select coalesce((select auth.jwt()->>'aal'), '') = 'aal2'
$$;

create or replace function public.portal_email() returns text
language sql stable set search_path = '' as $$
  select lower(coalesce((select auth.jwt()->>'email'), ''))
$$;

create or replace function public.portal_szerep() returns text
language sql stable security definer set search_path = '' as $$
  select m.szerep from public.members m
   where m.aktiv and m.email = public.portal_email() and public.portal_email() <> ''
   limit 1
$$;

create or replace function public.portal_olvashat() returns boolean
language sql stable set search_path = '' as $$
  select public.portal_aal2() and public.portal_szerep() is not null
$$;

create or replace function public.portal_irhat() returns boolean
language sql stable set search_path = '' as $$
  select public.portal_aal2() and coalesce(public.portal_szerep() in ('admin', 'szerkeszto'), false)
$$;

create or replace function public.portal_admin() returns boolean
language sql stable set search_path = '' as $$
  select public.portal_aal2() and coalesce(public.portal_szerep() = 'admin', false)
$$;

-- -------------------------------------------------------------------------------------
-- updated_at / updated_by karbantartása (az optimista ütközéskezelés alapja)
-- -------------------------------------------------------------------------------------
create or replace function public.portal_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
  else
    new.created_at := old.created_at;
    -- csak a belépés rögzítése (utolso_belepes, user_id) ne számítson módosításnak
    if tg_table_name = 'members'
       and (to_jsonb(new) - 'utolso_belepes' - 'user_id' - 'updated_at' - 'updated_by')
         = (to_jsonb(old) - 'utolso_belepes' - 'user_id' - 'updated_at' - 'updated_by') then
      new.updated_at := old.updated_at;
      new.updated_by := old.updated_by;
      return new;
    end if;
  end if;
  new.updated_at := clock_timestamp();
  new.updated_by := auth.uid();
  return new;
end $$;

-- -------------------------------------------------------------------------------------
-- Audit-napló: csak beszúrás, triggerből
-- -------------------------------------------------------------------------------------
create or replace function public.portal_audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  r_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
begin
  if tg_op = 'UPDATE' and tg_table_name = 'members'
     and (r_new - 'utolso_belepes' - 'user_id' - 'updated_at' - 'updated_by')
       = (r_old - 'utolso_belepes' - 'user_id' - 'updated_at' - 'updated_by') then
    return null;  -- a belépés-rögzítést külön LOGIN sor naplózza
  end if;
  insert into public.audit_log (user_id, email, tabla, sor_id, muvelet, regi, uj)
  values (auth.uid(), nullif(public.portal_email(), ''), tg_table_name,
          coalesce(r_new->>'id', r_old->>'id'), tg_op, r_old, r_new);
  return null;
end $$;

create or replace function public.portal_audit_vedelem() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'Az audit-napló nem módosítható és nem törölhető.' using errcode = '42501';
end $$;

-- Legalább egy aktív admin mindig maradjon
create or replace function public.portal_utolso_admin() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (tg_op = 'DELETE' and old.szerep = 'admin' and old.aktiv)
     or (tg_op = 'UPDATE' and old.szerep = 'admin' and old.aktiv and (new.szerep <> 'admin' or not new.aktiv)) then
    if not exists (select 1 from public.members m where m.szerep = 'admin' and m.aktiv and m.id <> old.id) then
      raise exception 'Legalább egy aktív adminnak maradnia kell.' using errcode = '23514';
    end if;
  end if;
  return coalesce(new, old);
end $$;

create or replace function public.portal_email_kisbetu() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.email := lower(trim(new.email));
  return new;
end $$;

-- Triggerek (idempotens: drop if exists + create)
do $$
declare t text;
begin
  foreach t in array array['members', 'settings', 'countries', 'scoring', 'visits', 'commitments', 'contacts'] loop
    execute format('drop trigger if exists portal_touch on public.%I', t);
    execute format('create trigger portal_touch before insert or update on public.%I for each row execute function public.portal_touch()', t);
    execute format('drop trigger if exists portal_audit on public.%I', t);
    execute format('create trigger portal_audit after insert or update or delete on public.%I for each row execute function public.portal_audit()', t);
  end loop;
end $$;

drop trigger if exists portal_email_kisbetu on public.members;
create trigger portal_email_kisbetu before insert or update of email on public.members
  for each row execute function public.portal_email_kisbetu();
drop trigger if exists portal_utolso_admin on public.members;
create trigger portal_utolso_admin before update or delete on public.members
  for each row execute function public.portal_utolso_admin();

drop trigger if exists portal_audit_vedelem on public.audit_log;
create trigger portal_audit_vedelem before update or delete on public.audit_log
  for each row execute function public.portal_audit_vedelem();
drop trigger if exists portal_audit_vedelem_trunc on public.audit_log;
create trigger portal_audit_vedelem_trunc before truncate on public.audit_log
  for each statement execute function public.portal_audit_vedelem();

-- -------------------------------------------------------------------------------------
-- Jogok és RLS
-- -------------------------------------------------------------------------------------
revoke all on all tables in schema public from anon;
revoke all on public.audit_log from authenticated, anon, public;
grant select on public.audit_log to authenticated;
grant select, insert, update, delete on public.members, public.settings, public.countries, public.scoring,
  public.visits, public.commitments, public.contacts to authenticated;

alter table public.members     enable row level security;
alter table public.settings    enable row level security;
alter table public.countries   enable row level security;
alter table public.scoring     enable row level security;
alter table public.visits      enable row level security;
alter table public.commitments enable row level security;
alter table public.contacts    enable row level security;
alter table public.audit_log   enable row level security;

-- Adattáblák: olvasás = aal2 + aktív tag; írás = aal2 + admin/szerkesztő
do $$
declare t text;
begin
  foreach t in array array['countries', 'scoring', 'visits', 'commitments', 'contacts'] loop
    execute format('drop policy if exists portal_olvas on public.%I', t);
    execute format('drop policy if exists portal_beszur on public.%I', t);
    execute format('drop policy if exists portal_modosit on public.%I', t);
    execute format('drop policy if exists portal_torol on public.%I', t);
    execute format('create policy portal_olvas on public.%I for select to authenticated using ((select public.portal_olvashat()))', t);
    execute format('create policy portal_beszur on public.%I for insert to authenticated with check ((select public.portal_irhat()))', t);
    execute format('create policy portal_modosit on public.%I for update to authenticated using ((select public.portal_irhat())) with check ((select public.portal_irhat()))', t);
    execute format('create policy portal_torol on public.%I for delete to authenticated using ((select public.portal_irhat()))', t);
  end loop;
end $$;

-- Beállítások: olvasás minden tagnak; módosítás szerkesztőnek (a csak_admin sorokat csak admin);
-- új kulcs és törlés csak adminnak
drop policy if exists portal_olvas on public.settings;
drop policy if exists portal_beszur on public.settings;
drop policy if exists portal_modosit on public.settings;
drop policy if exists portal_torol on public.settings;
create policy portal_olvas on public.settings for select to authenticated using ((select public.portal_olvashat()));
create policy portal_beszur on public.settings for insert to authenticated with check ((select public.portal_admin()));
create policy portal_modosit on public.settings for update to authenticated
  using ((select public.portal_irhat()) and (not csak_admin or (select public.portal_admin())))
  with check ((select public.portal_irhat()) and (not csak_admin or (select public.portal_admin())));
create policy portal_torol on public.settings for delete to authenticated using ((select public.portal_admin()));

-- Tagok: az admin mindent lát és kezel; más tag csak a saját sorát látja
drop policy if exists portal_olvas on public.members;
drop policy if exists portal_beszur on public.members;
drop policy if exists portal_modosit on public.members;
drop policy if exists portal_torol on public.members;
create policy portal_olvas on public.members for select to authenticated
  using ((select public.portal_admin()) or ((select public.portal_aal2()) and email = (select public.portal_email())));
create policy portal_beszur on public.members for insert to authenticated with check ((select public.portal_admin()));
create policy portal_modosit on public.members for update to authenticated
  using ((select public.portal_admin())) with check ((select public.portal_admin()));
create policy portal_torol on public.members for delete to authenticated using ((select public.portal_admin()));

-- Audit-napló: csak admin olvassa; beszúrni, módosítani, törölni senki nem tud (csak a trigger ír bele)
drop policy if exists portal_olvas on public.audit_log;
create policy portal_olvas on public.audit_log for select to authenticated using ((select public.portal_admin()));

-- -------------------------------------------------------------------------------------
-- Belépés rögzítése (a kliens a sikeres aal2 után hívja). Visszaadja a saját szerepet.
-- -------------------------------------------------------------------------------------
create or replace function public.portal_belepes() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.members;
begin
  if not public.portal_aal2() then
    raise exception 'Kétlépcsős azonosítás (aal2) szükséges.' using errcode = '42501';
  end if;
  update public.members
     set utolso_belepes = now(), user_id = auth.uid()
   where aktiv and email = public.portal_email()
  returning * into m;
  if m.id is null then
    raise exception 'Nincs aktív tagság ehhez az e-mail-címhez.' using errcode = '42501';
  end if;
  insert into public.audit_log (user_id, email, tabla, sor_id, muvelet, regi, uj)
  values (auth.uid(), m.email, 'members', m.id::text, 'LOGIN', null, jsonb_build_object('szerep', m.szerep));
  return jsonb_build_object('email', m.email, 'nev', m.nev, 'szerep', m.szerep);
end $$;
revoke execute on function public.portal_belepes() from public, anon;
grant execute on function public.portal_belepes() to authenticated;

-- -------------------------------------------------------------------------------------
-- Meghívásos regisztráció: Before User Created auth hook
-- Bekapcsolás: Dashboard > Authentication > Hooks > Before User Created > Postgres > public.portal_before_user_created
-- -------------------------------------------------------------------------------------
create or replace function public.portal_before_user_created(event jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare e text := lower(trim(coalesce(event->'user'->>'email', '')));
begin
  if e <> '' and exists (select 1 from public.members m where m.aktiv and m.email = e) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object(
    'message', 'Ez a portál csak meghívással használható. Kérd az adminisztrátort, hogy vegyen fel tagként.',
    'http_code', 403));
end $$;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    execute 'grant usage on schema public to supabase_auth_admin';
    execute 'grant execute on function public.portal_before_user_created(jsonb) to supabase_auth_admin';
  end if;
end $$;
revoke execute on function public.portal_before_user_created(jsonb) from public, anon, authenticated;

-- A segédfüggvényeket az anon szerep ne hívhassa
revoke execute on function public.portal_szerep() from public, anon;
grant execute on function public.portal_szerep(), public.portal_olvashat(), public.portal_irhat(), public.portal_admin(),
  public.portal_aal2(), public.portal_email() to authenticated;
