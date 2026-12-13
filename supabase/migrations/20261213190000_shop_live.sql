-- Shop live (Simon, 13.12.2026: „Live-View … wo man sieht, wer grade von wo auf dem Shop ist.
-- Wie bei Shopify im Admin Panel.“) – Seite /intern/#live.
--
-- Weg eines Pulses: Shopseite (src/scripts/shop.ts) → Cloudflare Worker /shop/puls
-- (worker/index.ts, legt den ungefähren Ort aus request.cf dazu: Land, Stadt, Region,
-- Koordinaten auf zwei Stellen, und das Gerät) → shop_puls() mit dem öffentlichen
-- Schlüssel (anon, wie club_los_zaehlen – steht in anon-zusperren.sql der App).
-- Kein Cookie, kein Speicher im Browser, keine IP: Jeder Seitenaufruf bekommt eine
-- Zufallsnummer, die nur im Speicher der offenen Seite lebt.
--
-- Beide Tabellen sind UNLOGGED (kurzlebig, schont das Disk-IO – CLAUDE.md der App) und
-- ohne Lese-Regeln. Lesen nur Admins über club_shop_live(). pg_cron löscht nach 36 Std.

create unlogged table if not exists public.shop_live (
  id uuid primary key,
  seite text not null,
  land text,
  stadt text,
  region text,
  lat real,
  lon real,
  geraet text,
  quelle text,
  neu boolean not null default false,
  stueck integer not null default 0,
  cent integer not null default 0,
  kasse_at timestamptz,
  start timestamptz not null default now(),
  zuletzt timestamptz not null default now(),
  weg boolean not null default false
);
create index if not exists shop_live_zuletzt on public.shop_live (zuletzt);
create index if not exists shop_live_start on public.shop_live (start);
alter table public.shop_live enable row level security;
revoke all on public.shop_live from anon, authenticated;

create unlogged table if not exists public.shop_live_ereignis (
  id bigserial primary key,
  at timestamptz not null default now(),
  art text not null check (art in ('seite', 'korb', 'kasse')),
  live uuid,
  seite text,
  stadt text,
  land text,
  quelle text,
  neu boolean not null default false,
  stueck integer,
  cent integer
);
create index if not exists shop_live_ereignis_at on public.shop_live_ereignis (at);
alter table public.shop_live_ereignis enable row level security;
revoke all on public.shop_live_ereignis from anon, authenticated;
revoke all on sequence public.shop_live_ereignis_id_seq from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Ein Puls (vom Worker, anon)
-- p: { id, seite, stueck, cent, weg, kasse, neu, quelle, land, stadt, region, lat, lon, geraet }
-- ---------------------------------------------------------------------------
create or replace function public.shop_puls(p jsonb)
returns void language plpgsql security definer
set search_path to 'public', 'pg_catalog'
as $f$
declare
  v_id uuid;
  v_alt public.shop_live;
  v_seite text := left(coalesce(p->>'seite', ''), 120);
  v_stueck integer := least(greatest(coalesce((p->>'stueck')::integer, 0), 0), 999);
  v_cent integer := least(greatest(coalesce((p->>'cent')::integer, 0), 0), 10000000);
  v_weg boolean := coalesce((p->>'weg')::boolean, false);
  v_kasse boolean := coalesce((p->>'kasse')::boolean, false);
  v_lat real;
  v_lon real;
begin
  begin
    v_id := (p->>'id')::uuid;
  exception when others then
    return;
  end;
  if v_id is null or v_seite !~ '^/shop(/|$)' then return; end if;
  begin
    v_lat := round((p->>'lat')::numeric, 2);
    v_lon := round((p->>'lon')::numeric, 2);
    if v_lat not between -90 and 90 or v_lon not between -180 and 180 then v_lat := null; v_lon := null; end if;
  exception when others then
    v_lat := null; v_lon := null;
  end;

  select * into v_alt from public.shop_live where id = v_id;

  if v_alt.id is null then
    if v_weg then return; end if;
    -- Bremse gegen Fluten: höchstens 300 neue Seitenaufrufe je Minute.
    if (select count(*) from public.shop_live where start > now() - interval '1 minute') >= 300 then return; end if;
    insert into public.shop_live (id, seite, land, stadt, region, lat, lon, geraet, quelle, neu, stueck, cent, kasse_at)
    values (
      v_id, v_seite,
      nullif(upper(left(p->>'land', 2)), ''), nullif(left(p->>'stadt', 60), ''), nullif(left(p->>'region', 60), ''),
      v_lat, v_lon,
      case when p->>'geraet' in ('mobil', 'tablet', 'desktop') then p->>'geraet' end,
      nullif(left(p->>'quelle', 40), ''),
      coalesce((p->>'neu')::boolean, false),
      v_stueck, v_cent,
      case when v_kasse then now() end);
    insert into public.shop_live_ereignis (art, live, seite, stadt, land, quelle, neu, stueck, cent)
    values ('seite', v_id, v_seite, nullif(left(p->>'stadt', 60), ''), nullif(upper(left(p->>'land', 2)), ''),
      nullif(left(p->>'quelle', 40), ''), coalesce((p->>'neu')::boolean, false), v_stueck, v_cent);
    return;
  end if;

  -- Höchstens ein Puls je 5 s, außer es ändert sich etwas.
  if not v_weg and not (v_kasse and v_alt.kasse_at is null) and v_stueck = v_alt.stueck and v_cent = v_alt.cent
     and v_alt.zuletzt > now() - interval '5 seconds' and not v_alt.weg then
    return;
  end if;

  update public.shop_live set
    stueck = v_stueck,
    cent = v_cent,
    kasse_at = case when v_kasse and kasse_at is null then now() else kasse_at end,
    zuletzt = now(),
    weg = v_weg
  where id = v_id;

  if v_stueck > v_alt.stueck then
    insert into public.shop_live_ereignis (art, live, seite, stadt, land, stueck, cent)
    values ('korb', v_id, v_alt.seite, v_alt.stadt, v_alt.land, v_stueck - v_alt.stueck, v_cent);
  end if;
  if v_kasse and v_alt.kasse_at is null then
    insert into public.shop_live_ereignis (art, live, seite, stadt, land, stueck, cent)
    values ('kasse', v_id, v_alt.seite, v_alt.stadt, v_alt.land, v_stueck, v_cent);
  end if;
end;
$f$;
revoke all on function public.shop_puls(jsonb) from public, authenticated;
grant execute on function public.shop_puls(jsonb) to anon, service_role;

-- ---------------------------------------------------------------------------
-- Intern (/intern/#live) – nur Admins
-- ---------------------------------------------------------------------------
create or replace function public.club_shop_live()
returns jsonb language plpgsql stable security definer
set search_path to 'public', 'pg_catalog'
as $f$
declare
  v_heute timestamptz := date_trunc('day', now() at time zone 'Europe/Berlin') at time zone 'Europe/Berlin';
begin
  if not public.is_club_admin() then raise exception 'Nicht berechtigt'; end if;
  return jsonb_build_object(
    'jetzt', now(),
    -- Wer gerade da ist: Seite offen und sichtbar, letzter Puls vor höchstens 70 s.
    'da', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', left(l.id::text, 8), 'seite', l.seite, 'land', l.land, 'stadt', l.stadt, 'region', l.region,
        'lat', l.lat, 'lon', l.lon, 'geraet', l.geraet, 'quelle', l.quelle, 'neu', l.neu,
        'stueck', l.stueck, 'cent', l.cent, 'kasse', l.kasse_at is not null,
        'seit', l.start, 'zuletzt', l.zuletzt) order by l.start)
      from public.shop_live l
      where not l.weg and l.zuletzt > now() - interval '70 seconds'), '[]'::jsonb),
    'fuenf_min', (select count(*) from public.shop_live where zuletzt > now() - interval '5 minutes'),
    'ereignisse', coalesce((
      select jsonb_agg(x.e order by x.at desc)
      from (
        (select jsonb_build_object('art', e.art, 'at', e.at, 'seite', e.seite, 'stadt', e.stadt, 'land', e.land,
                  'quelle', e.quelle, 'neu', e.neu, 'stueck', e.stueck, 'cent', e.cent) as e, e.at
         from public.shop_live_ereignis e
         where e.at > now() - interval '12 hours'
         order by e.at desc limit 60)
        union all
        (select jsonb_build_object('art', 'bestellung', 'at', coalesce(b.bezahlt_at, b.created_at), 'nummer', b.nummer,
                  'cent', b.summe_cent, 'stadt', b.adresse->>'city', 'land', b.adresse->>'country',
                  'stueck', (select coalesce(sum((a->>'menge')::integer), 0) from jsonb_array_elements(b.artikel) a),
                  'test', not b.livemode, 'status', b.status) as e,
                coalesce(b.bezahlt_at, b.created_at) as at
         from public.shop_bestellungen b
         where b.created_at > now() - interval '12 hours' and b.status not in ('fehlgeschlagen', 'storniert')
         order by b.created_at desc limit 20)
      ) x), '[]'::jsonb),
    'heute', jsonb_build_object(
      'aufrufe', (select count(*) from public.shop_live where start >= v_heute),
      'besuche', (select count(*) from public.shop_live where start >= v_heute and neu),
      'korb', (select count(*) from public.shop_live_ereignis where at >= v_heute and art = 'korb'),
      'kasse', (select count(*) from public.shop_live_ereignis where at >= v_heute and art = 'kasse'),
      'bestellungen', (select count(*) from public.shop_bestellungen
                       where livemode and created_at >= v_heute and status not in ('wartet', 'fehlgeschlagen', 'storniert')),
      'umsatz_cent', (select coalesce(sum(summe_cent), 0) from public.shop_bestellungen
                      where livemode and created_at >= v_heute and status not in ('wartet', 'fehlgeschlagen', 'storniert', 'erstattet')),
      'test', (select count(*) from public.shop_bestellungen where not livemode and created_at >= v_heute)),
    -- Seitenaufrufe je Stunde (Berlin) heute, 0–23
    'stunden', (
      select jsonb_agg(coalesce(n, 0) order by h)
      from generate_series(0, 23) h
      left join (
        select extract(hour from start at time zone 'Europe/Berlin')::integer as std, count(*) as n
        from public.shop_live where start >= v_heute group by 1
      ) s on s.std = h),
    'quellen', coalesce((
      select jsonb_agg(jsonb_build_object('name', q, 'n', n) order by n desc)
      from (select coalesce(quelle, 'direkt') as q, count(*) as n from public.shop_live
            where start >= v_heute and neu group by 1 order by 2 desc limit 8) q), '[]'::jsonb),
    'geraete', coalesce((
      select jsonb_object_agg(coalesce(geraet, 'unbekannt'), n)
      from (select geraet, count(*) as n from public.shop_live where start >= v_heute and neu group by 1) g), '{}'::jsonb),
    'orte', coalesce((
      select jsonb_agg(jsonb_build_object('stadt', stadt, 'land', land, 'lat', lat, 'lon', lon, 'n', n) order by n desc)
      from (select stadt, land, avg(lat)::real as lat, avg(lon)::real as lon, count(*) as n from public.shop_live
            where start >= v_heute and neu group by stadt, land order by 5 desc limit 40) o), '[]'::jsonb),
    'seiten', coalesce((
      select jsonb_agg(jsonb_build_object('seite', seite, 'n', n) order by n desc)
      from (select seite, count(*) as n from public.shop_live where start >= v_heute group by 1 order by 2 desc limit 10) s), '[]'::jsonb)
  );
end;
$f$;
revoke all on function public.club_shop_live() from public, anon;
grant execute on function public.club_shop_live() to authenticated;

-- Aufräumen: stündlich alles, was älter als 36 Std. ist.
create or replace function public.shop_live_aufraeumen()
returns void language sql security definer
set search_path to 'public', 'pg_catalog'
as $f$
  delete from public.shop_live where zuletzt < now() - interval '36 hours';
  delete from public.shop_live_ereignis where at < now() - interval '36 hours';
$f$;
revoke all on function public.shop_live_aufraeumen() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'shop-live-aufraeumen';
select cron.schedule('shop-live-aufraeumen', '17 * * * *', 'select public.shop_live_aufraeumen()');
