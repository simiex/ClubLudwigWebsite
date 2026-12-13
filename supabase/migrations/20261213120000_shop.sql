-- Shop (Simon, 13.12.2026: „Shop-Landingpage inkl. Stripe für meine Tapstitch-Produkte“).
--
-- Bestellungen schreibt nur der Stripe-Webhook (Edge Function `shop`, Weg stripe,
-- Service-Role), Widerrufe nur der Weg widerruf. Beide Tabellen ohne Lese-Regeln:
-- Mitglieder und anon sehen nichts. Admins lesen und pflegen über die
-- club_shop_*-Funktionen (Seite /intern/#shop) – jede prüft is_club_admin().
--
-- Tapstitch hat keine offene Schnittstelle: Simon bekommt bei jeder bezahlten
-- Bestellung einen Push, gibt sie in Tapstitch auf und setzt sie hier auf
-- „bestellt“ bzw. „versendet“ (mit Sendungsnummer → Mail an den Kunden).

create sequence if not exists public.shop_bestellnummer start 1001;

create table if not exists public.shop_bestellungen (
  id uuid primary key default gen_random_uuid(),
  nummer text not null unique default ('CL-' || nextval('public.shop_bestellnummer')::text),
  stripe_session text not null unique,
  payment_intent text,
  livemode boolean not null default false,
  status text not null default 'wartet'
    check (status in ('wartet', 'bezahlt', 'fehlgeschlagen', 'bestellt', 'versendet', 'erstattet', 'storniert')),
  email text,
  name text,
  telefon text,
  -- { name, line1, line2, postal_code, city, state, country }
  adresse jsonb,
  -- [{ name, menge, einzel_cent, summe_cent }]
  artikel jsonb not null default '[]'::jsonb,
  zwischensumme_cent integer,
  versand_cent integer,
  rabatt_cent integer not null default 0,
  summe_cent integer,
  waehrung text not null default 'eur',
  tapstitch text,
  sendung text,
  notiz text,
  mail_at timestamptz,
  versand_mail_at timestamptz,
  created_at timestamptz not null default now(),
  bezahlt_at timestamptz,
  bestellt_at timestamptz,
  versendet_at timestamptz,
  erstattet_at timestamptz
);
create index if not exists shop_bestellungen_pi on public.shop_bestellungen (payment_intent);
alter table public.shop_bestellungen enable row level security;
revoke all on public.shop_bestellungen from anon, authenticated;
revoke all on sequence public.shop_bestellnummer from anon, authenticated;

create table if not exists public.shop_widerrufe (
  id uuid primary key default gen_random_uuid(),
  eingang timestamptz not null default now(),
  name text not null,
  email text not null,
  nummer text not null,
  bestellung uuid references public.shop_bestellungen (id) on delete set null,
  -- Stimmt die E-Mail mit der Bestellung überein? (nur zur Info für Simon)
  email_passt boolean,
  umfang text not null default 'alles' check (umfang in ('alles', 'teil')),
  artikel text,
  nachricht text,
  erledigt_at timestamptz
);
create index if not exists shop_widerrufe_email on public.shop_widerrufe (lower(email), eingang);
alter table public.shop_widerrufe enable row level security;
revoke all on public.shop_widerrufe from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Hilfen
-- ---------------------------------------------------------------------------
create or replace function public.shop_euro(p_cent integer)
returns text language sql immutable
set search_path to 'pg_catalog'
as $$ select replace(to_char(coalesce(p_cent, 0) / 100.0, 'FM999999990.00'), '.', ',') || ' €' $$;

-- Push an Simon (gleicher Weg wie club_kauf_push: pg_net direkt an Expo).
create or replace function public.shop_push(p_titel text, p_text text)
returns void language plpgsql security definer
set search_path to 'public', 'pg_catalog'
as $f$
declare
  v_simon constant uuid := 'fb8c976f-bbc6-4cc3-95ab-6a63b05642ff';
  v_ziel jsonb;
begin
  begin
    select jsonb_agg(jsonb_build_object('to', tok.token, 'sound', 'default', 'title', p_titel, 'body', p_text))
      into v_ziel
      from public.club_push_tokens tok where tok.user_id = v_simon;
    if v_ziel is not null then
      perform net.http_post(url := 'https://exp.host/--/api/v2/push/send', body := v_ziel,
        headers := jsonb_build_object('Content-Type', 'application/json', 'Accept', 'application/json'));
    end if;
  exception when others then
    raise warning 'Shop-Push: %', sqlerrm;
  end;
end;
$f$;

-- ---------------------------------------------------------------------------
-- Webhook (nur Service-Role)
-- ---------------------------------------------------------------------------
-- Legt die Bestellung an bzw. führt sie nach (Stripe schickt Ereignisse auch
-- doppelt und in beliebiger Reihenfolge). Ein Status geht nie zurück: was
-- bestellt, versendet oder erstattet ist, bleibt so.
create or replace function public.shop_bestellung_melden(p jsonb)
returns jsonb language plpgsql security definer
set search_path to 'public', 'pg_catalog'
as $f$
declare
  v_status text := p->>'status';
  v_id uuid;
  r public.shop_bestellungen;
begin
  if v_status not in ('wartet', 'bezahlt', 'fehlgeschlagen') then
    raise exception 'Status % gibt es hier nicht', v_status;
  end if;
  -- Je Checkout-Session nacheinander; erst nachsehen, dann anlegen – so zieht
  -- eine doppelte Meldung keine Bestellnummer (ein insert … on conflict täte das).
  perform pg_advisory_xact_lock(hashtext('shop:' || (p->>'session')));
  select id into v_id from public.shop_bestellungen where stripe_session = p->>'session';

  if v_id is null then
    insert into public.shop_bestellungen (
      stripe_session, payment_intent, livemode, status, email, name, telefon, adresse, artikel,
      zwischensumme_cent, versand_cent, rabatt_cent, summe_cent, waehrung, bezahlt_at)
    values (
      p->>'session', p->>'payment_intent', coalesce((p->>'livemode')::boolean, false), v_status,
      p->>'email', p->>'name', p->>'telefon', p->'adresse', coalesce(p->'artikel', '[]'::jsonb),
      (p->>'zwischensumme_cent')::int, (p->>'versand_cent')::int, coalesce((p->>'rabatt_cent')::int, 0),
      (p->>'summe_cent')::int, coalesce(p->>'waehrung', 'eur'),
      case when v_status = 'bezahlt' then now() end)
    returning * into r;
  else
    update public.shop_bestellungen b set
      payment_intent = coalesce(p->>'payment_intent', b.payment_intent),
      email = coalesce(p->>'email', b.email),
      name = coalesce(p->>'name', b.name),
      telefon = coalesce(p->>'telefon', b.telefon),
      adresse = coalesce(p->'adresse', b.adresse),
      artikel = case when jsonb_array_length(coalesce(p->'artikel', '[]'::jsonb)) > 0 then p->'artikel' else b.artikel end,
      zwischensumme_cent = coalesce((p->>'zwischensumme_cent')::int, b.zwischensumme_cent),
      versand_cent = coalesce((p->>'versand_cent')::int, b.versand_cent),
      rabatt_cent = coalesce((p->>'rabatt_cent')::int, b.rabatt_cent),
      summe_cent = coalesce((p->>'summe_cent')::int, b.summe_cent),
      -- Ein Status geht nie zurück: bestellt, versendet, erstattet bleiben.
      status = case when b.status in ('wartet', 'fehlgeschlagen') then v_status else b.status end,
      bezahlt_at = case
        when b.bezahlt_at is null and v_status = 'bezahlt' and b.status in ('wartet', 'fehlgeschlagen') then now()
        else b.bezahlt_at end
    where b.id = v_id
    returning * into r;
  end if;

  return jsonb_build_object(
    'id', r.id, 'nummer', r.nummer, 'status', r.status,
    'mail_noetig', r.status = 'bezahlt' and r.mail_at is null);
end;
$f$;

create or replace function public.shop_bestellung_mail_vermerken(p_id uuid, p_art text)
returns void language sql security definer
set search_path to 'public', 'pg_catalog'
as $$
  update public.shop_bestellungen set
    mail_at = case when p_art = 'bestaetigung' then coalesce(mail_at, now()) else mail_at end,
    versand_mail_at = case when p_art = 'versand' then now() else versand_mail_at end
  where id = p_id;
$$;

-- Erstattung aus Stripe (charge.refunded): voll → „erstattet“, teilweise → Notiz.
create or replace function public.shop_bestellung_erstattet(p_payment_intent text, p_erstattet_cent integer, p_voll boolean)
returns void language sql security definer
set search_path to 'public', 'pg_catalog'
as $$
  update public.shop_bestellungen set
    status = case when p_voll then 'erstattet' else status end,
    erstattet_at = case when p_voll then now() else erstattet_at end,
    notiz = case when p_voll then notiz
      else trim(both from coalesce(notiz, '') || ' · Teilweise erstattet: ' || public.shop_euro(p_erstattet_cent)) end
  where payment_intent = p_payment_intent;
$$;

-- Widerrufsfunktion: Eingang speichern. Höchstens 5 je Adresse und Tag.
create or replace function public.shop_widerruf_eintragen(p jsonb)
returns jsonb language plpgsql security definer
set search_path to 'public', 'pg_catalog'
as $f$
declare
  v_email text := lower(trim(p->>'email'));
  v_nummer text := upper(regexp_replace(trim(p->>'nummer'), '\s+', '', 'g'));
  v_best public.shop_bestellungen;
  r public.shop_widerrufe;
begin
  if (select count(*) from public.shop_widerrufe w
      where lower(w.email) = v_email and w.eingang > now() - interval '1 day') >= 5 then
    raise exception 'zu_viele';
  end if;
  if v_nummer ~ '^[0-9]+$' then v_nummer := 'CL-' || v_nummer; end if;
  select * into v_best from public.shop_bestellungen b where upper(b.nummer) = v_nummer;

  insert into public.shop_widerrufe (name, email, nummer, bestellung, email_passt, umfang, artikel, nachricht)
  values (left(trim(p->>'name'), 120), left(trim(p->>'email'), 200), left(v_nummer, 20), v_best.id,
    case when v_best.id is null then null else lower(coalesce(v_best.email, '')) = v_email end,
    case when p->>'umfang' = 'teil' then 'teil' else 'alles' end,
    nullif(left(trim(coalesce(p->>'artikel', '')), 600), ''),
    nullif(left(trim(coalesce(p->>'nachricht', '')), 1000), ''))
  returning * into r;

  return jsonb_build_object('id', r.id, 'eingang', r.eingang, 'nummer', r.nummer,
    'bestellung_gefunden', v_best.id is not null, 'artikel', v_best.artikel);
end;
$f$;

-- ---------------------------------------------------------------------------
-- Pushes an Simon
-- ---------------------------------------------------------------------------
create or replace function public.shop_bestellung_push()
returns trigger language plpgsql security definer
set search_path to 'public', 'pg_catalog'
as $f$
declare
  v_stueck integer;
begin
  if new.status = 'bezahlt' and (tg_op = 'INSERT' or old.status is distinct from 'bezahlt')
     and (tg_op = 'INSERT' or old.status in ('wartet', 'fehlgeschlagen')) then
    select coalesce(sum((a->>'menge')::int), 0) into v_stueck from jsonb_array_elements(new.artikel) a;
    perform public.shop_push(
      case when new.livemode then 'Neue Bestellung 🛍️' else 'TEST · Neue Bestellung' end,
      new.nummer || ' · ' || public.shop_euro(new.summe_cent) || ' · ' || v_stueck || ' Stück · '
        || coalesce(new.name, '') || ' – jetzt in Tapstitch aufgeben');
  elsif tg_op = 'UPDATE' and new.status = 'erstattet' and old.status is distinct from 'erstattet' then
    perform public.shop_push('Shop: erstattet', new.nummer || ' · ' || coalesce(new.name, ''));
  end if;
  return new;
end;
$f$;
drop trigger if exists shop_bestellung_push on public.shop_bestellungen;
create trigger shop_bestellung_push after insert or update of status on public.shop_bestellungen
  for each row execute function public.shop_bestellung_push();

create or replace function public.shop_widerruf_push()
returns trigger language plpgsql security definer
set search_path to 'public', 'pg_catalog'
as $f$
begin
  perform public.shop_push('Widerruf eingegangen ↩️',
    new.nummer || ' · ' || new.name || case when new.bestellung is null then ' · Nummer unbekannt' else '' end);
  return new;
end;
$f$;
drop trigger if exists shop_widerruf_push on public.shop_widerrufe;
create trigger shop_widerruf_push after insert on public.shop_widerrufe
  for each row execute function public.shop_widerruf_push();

-- ---------------------------------------------------------------------------
-- Intern (/intern/#shop) – nur Admins
-- ---------------------------------------------------------------------------
create or replace function public.club_shop_bestellungen(p_alle boolean default false)
returns jsonb language plpgsql stable security definer
set search_path to 'public', 'pg_catalog'
as $f$
begin
  if not public.is_club_admin() then raise exception 'Nicht berechtigt'; end if;
  return jsonb_build_object(
    'bestellungen', coalesce((
      select jsonb_agg(to_jsonb(b) - 'stripe_session' order by b.created_at desc)
      from (
        select * from public.shop_bestellungen b
        where p_alle or b.status in ('bezahlt', 'bestellt', 'wartet') or b.created_at > now() - interval '30 days'
        order by b.created_at desc limit 300
      ) b), '[]'::jsonb),
    'widerrufe', coalesce((
      select jsonb_agg(to_jsonb(w) order by w.eingang desc)
      from (
        select w.*, b.nummer as bestellnummer from public.shop_widerrufe w
        left join public.shop_bestellungen b on b.id = w.bestellung
        where p_alle or w.erledigt_at is null or w.eingang > now() - interval '30 days'
        order by w.eingang desc limit 100
      ) w), '[]'::jsonb),
    'offen', (select count(*) from public.shop_bestellungen where status = 'bezahlt')
      + (select count(*) from public.shop_widerrufe where erledigt_at is null));
end;
$f$;

-- Status, Tapstitch-Nummer, Sendungsnummer, Notiz setzen. Gibt die Zeile zurück
-- (die Edge Function `shop`, Weg intern, schickt damit die Versandmail).
create or replace function public.club_shop_bestellung_setzen(
  p_id uuid, p_status text default null, p_tapstitch text default null, p_sendung text default null, p_notiz text default null)
returns jsonb language plpgsql security definer
set search_path to 'public', 'pg_catalog'
as $f$
declare
  r public.shop_bestellungen;
begin
  if not public.is_club_admin() then raise exception 'Nicht berechtigt'; end if;
  if p_status is not null and p_status not in ('bezahlt', 'bestellt', 'versendet', 'storniert', 'erstattet') then
    raise exception 'Status % gibt es nicht', p_status;
  end if;
  update public.shop_bestellungen set
    status = coalesce(p_status, status),
    tapstitch = coalesce(nullif(trim(p_tapstitch), ''), tapstitch),
    sendung = coalesce(nullif(trim(p_sendung), ''), sendung),
    notiz = case when p_notiz is null then notiz else nullif(trim(p_notiz), '') end,
    bestellt_at = case when p_status = 'bestellt' and bestellt_at is null then now() else bestellt_at end,
    versendet_at = case when p_status = 'versendet' and versendet_at is null then now() else versendet_at end
  where id = p_id
  returning * into r;
  if r.id is null then raise exception 'Bestellung nicht gefunden'; end if;
  return to_jsonb(r) - 'stripe_session';
end;
$f$;

create or replace function public.club_shop_widerruf_erledigt(p_id uuid, p_erledigt boolean default true)
returns void language plpgsql security definer
set search_path to 'public', 'pg_catalog'
as $f$
begin
  if not public.is_club_admin() then raise exception 'Nicht berechtigt'; end if;
  update public.shop_widerrufe set erledigt_at = case when p_erledigt then now() end where id = p_id;
end;
$f$;

-- ---------------------------------------------------------------------------
-- Rechte: neue Funktionen bekommen sonst EXECUTE für PUBLIC.
-- ---------------------------------------------------------------------------
revoke all on function public.shop_euro(integer) from public, anon, authenticated;
revoke all on function public.shop_push(text, text) from public, anon, authenticated;
revoke all on function public.shop_bestellung_melden(jsonb) from public, anon, authenticated;
revoke all on function public.shop_bestellung_mail_vermerken(uuid, text) from public, anon, authenticated;
revoke all on function public.shop_bestellung_erstattet(text, integer, boolean) from public, anon, authenticated;
revoke all on function public.shop_widerruf_eintragen(jsonb) from public, anon, authenticated;
revoke all on function public.shop_bestellung_push() from public, anon, authenticated;
revoke all on function public.shop_widerruf_push() from public, anon, authenticated;
grant execute on function public.shop_bestellung_melden(jsonb) to service_role;
grant execute on function public.shop_bestellung_mail_vermerken(uuid, text) to service_role;
grant execute on function public.shop_bestellung_erstattet(text, integer, boolean) to service_role;
grant execute on function public.shop_widerruf_eintragen(jsonb) to service_role;

revoke all on function public.club_shop_bestellungen(boolean) from public, anon;
revoke all on function public.club_shop_bestellung_setzen(uuid, text, text, text, text) from public, anon;
revoke all on function public.club_shop_widerruf_erledigt(uuid, boolean) from public, anon;
grant execute on function public.club_shop_bestellungen(boolean) to authenticated;
grant execute on function public.club_shop_bestellung_setzen(uuid, text, text, text, text) to authenticated;
grant execute on function public.club_shop_widerruf_erledigt(uuid, boolean) to authenticated;
