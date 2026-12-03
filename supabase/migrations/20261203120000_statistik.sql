-- Interne Statistik (/intern/, Simon 3.12.2026): Herkunft der Neuen, Nutzung, Geld, Darstellung.
-- Nur Admins (is_club_admin), ohne Review-Konto. Nur Zahlen – keine Nachrichteninhalte.
-- Dazu die Korrektur an club_admin_mitglieder_stand: „aktiv“ zählt erst ab dem Anmeldetag – der erste
-- Health-Abgleich bringt Tage von vorher mit, sonst sah die Kurve früher zu hoch und zu flach aus.

-- 1) Korrektur: aktiv erst ab Anmeldung
do $$
declare v text;
begin
  select pg_get_functiondef('public.club_admin_mitglieder_stand(integer)'::regprocedure) into v;
  if v not like '%and l.date >= m.reg_tag%' then
    v := replace(v, 'where l.date > v_heute - v_tage and l.steps > 0',
                    'where l.date > v_heute - v_tage and l.steps > 0 and l.date >= m.reg_tag');
    if v not like '%and l.date >= m.reg_tag%' then raise exception 'Patch an club_admin_mitglieder_stand griff nicht'; end if;
    execute v;
  end if;
end $$;

-- Listenpreis brutto je Kauf (Apple; Google rund 20 % höher, siehe CLAUDE.md der App). Nur zur Einordnung.
create or replace function public.club_admin_listenpreis(p_produkt text, p_google boolean)
 returns numeric language sql immutable set search_path to 'public', 'pg_catalog'
as $$
  select case
    when p_produkt = 'de.clubludwig.app.premium.monat' then case when p_google then 3.59 else 2.99 end
    when p_produkt = 'de.clubludwig.app.premium.jahr' then case when p_google then 29.99 else 24.99 end
    when p_produkt like 'de.clubludwig.app.paket.%' or p_produkt like '%.neuwahl' then case when p_google then 5.99 else 4.99 end
    when p_produkt like 'de.clubludwig.app.rahmen.%' or p_produkt like 'de.clubludwig.app.outfit.%' then case when p_google then 4.79 else 3.99 end
    when p_produkt like 'de.clubludwig.app.banner.%' then case when p_google then 3.59 else 2.99 end
    else 0 end
$$;

create or replace function public.club_admin_statistik(p_wochen integer default 12)
 returns jsonb language plpgsql stable security definer set search_path to 'public', 'pg_catalog'
as $function$
declare
  v_heute date := (now() at time zone 'Europe/Berlin')::date;
  v_review uuid := public.club_reviewkonto_id();
  v_w int := greatest(4, least(coalesce(p_wochen, 12), 52));
  v_ab date;
begin
  if not public.is_club_admin() then raise exception 'Nicht berechtigt'; end if;
  v_ab := date_trunc('week', v_heute)::date - (v_w - 1) * 7;

  return (
    with m as (
      select p.id, coalesce(nullif(trim(p.display_name), ''), p.username, 'Mitglied') as name,
             (p.created_at at time zone 'Europe/Berlin')::date as reg_tag
        from public.profiles p where v_review is null or p.id <> v_review
    ),
    wochen as (select (v_ab + 7 * i) as w from generate_series(0, v_w - 1) i),
    -- je Mitglied: wie kam es rein, und läuft es (3 Tage mit Schritten seit Anmeldung)?
    herkunft as (
      select m.id, m.reg_tag, date_trunc('week', m.reg_tag)::date as w,
             case when r.referrer_id is null then 'ohne'
                  when exists (select 1 from public.club_partner_codes c where c.partner_id = r.referrer_id) then 'partner'
                  else 'geworben' end as art,
             r.referrer_id,
             (select count(*) from public.step_logs l where l.user_id = m.id and l.steps > 0 and l.date >= m.reg_tag) >= 3 as laeuft
        from m left join lateral (select referrer_id from public.club_referrals r where r.referred_id = m.id order by r.created_at limit 1) r on true
    ),
    kaeufe as (
      select k.produkt, k.original_transaction_id like 'gp:%' as google,
             (k.gekauft_at at time zone 'Europe/Berlin')::date as tag, k.widerrufen_at is not null as erstattet
        from public.club_laden_kaeufe k
       where k.umgebung = 'Production' and (v_review is null or k.user_id <> v_review)
    ),
    abos as (
      select a.produkt, a.original_transaction_id like 'gp:%' as google, a.ablauf, a.widerrufen_at
        from public.club_premium_abo a
       where a.umgebung = 'Production' and (v_review is null or a.user_id <> v_review)
    ),
    dar as (
      select d.* from public.club_darstellung_stand d join m on m.id = d.user_id
       where d.at > now() - interval '30 days'
    )
    select jsonb_build_object(
      'stand', now(),
      'wochen', (select jsonb_agg(jsonb_build_object(
          'woche', wo.w,
          -- Herkunft der Neuen
          'neu_ohne', (select count(*) from herkunft h where h.w = wo.w and h.art = 'ohne'),
          'neu_geworben', (select count(*) from herkunft h where h.w = wo.w and h.art = 'geworben'),
          'neu_partner', (select count(*) from herkunft h where h.w = wo.w and h.art = 'partner'),
          -- Nutzung
          'duelle', (select count(*) from public.club_duels d where d.status in ('beendet', 'laufend')
                      and (d.start_at at time zone 'Europe/Berlin')::date >= wo.w and (d.start_at at time zone 'Europe/Berlin')::date < wo.w + 7),
          'duelle_chaos', (select count(*) from public.club_duels d where d.status in ('beendet', 'laufend') and d.chaos
                      and (d.start_at at time zone 'Europe/Berlin')::date >= wo.w and (d.start_at at time zone 'Europe/Berlin')::date < wo.w + 7),
          'duelle_2v2', (select count(*) from public.club_duels d where d.status in ('beendet', 'laufend') and d.art = '2v2'
                      and (d.start_at at time zone 'Europe/Berlin')::date >= wo.w and (d.start_at at time zone 'Europe/Berlin')::date < wo.w + 7),
          'duellanten', (select count(distinct t.user_id) from public.club_duels d join public.club_duel_teilnehmer t on t.duel_id = d.id
                      where d.status in ('beendet', 'laufend') and (v_review is null or t.user_id <> v_review)
                        and (d.start_at at time zone 'Europe/Berlin')::date >= wo.w and (d.start_at at time zone 'Europe/Berlin')::date < wo.w + 7),
          'ausschreibungen', (select count(*) from public.club_duell_ausschreibungen a
                      where (a.created_at at time zone 'Europe/Berlin')::date >= wo.w and (a.created_at at time zone 'Europe/Berlin')::date < wo.w + 7),
          'ausschreibungen_angenommen', (select count(*) from public.club_duell_ausschreibungen a where a.duel_id is not null
                      and (a.created_at at time zone 'Europe/Berlin')::date >= wo.w and (a.created_at at time zone 'Europe/Berlin')::date < wo.w + 7),
          'chat_club', (select count(*) from public.club_chat_messages c
                      where (c.created_at at time zone 'Europe/Berlin')::date >= wo.w and (c.created_at at time zone 'Europe/Berlin')::date < wo.w + 7),
          'chat_direkt', (select count(*) from public.club_direct_messages c
                      where (c.created_at at time zone 'Europe/Berlin')::date >= wo.w and (c.created_at at time zone 'Europe/Berlin')::date < wo.w + 7),
          'chat_gruppen', (select count(*) from public.club_gruppen_chat c
                      where (c.created_at at time zone 'Europe/Berlin')::date >= wo.w and (c.created_at at time zone 'Europe/Berlin')::date < wo.w + 7),
          'chat_duell', (select count(*) from public.club_duell_chat c where c.user_id is not null
                      and (c.created_at at time zone 'Europe/Berlin')::date >= wo.w and (c.created_at at time zone 'Europe/Berlin')::date < wo.w + 7),
          'gruppen_neu', (select count(*) from public.club_gruppen g
                      where (g.created_at at time zone 'Europe/Berlin')::date >= wo.w and (g.created_at at time zone 'Europe/Berlin')::date < wo.w + 7),
          'weg_gewaehlt', (select count(*) from public.club_weggefaehrte g join m on m.id = g.user_id
                      where (g.gewaehlt_am at time zone 'Europe/Berlin')::date >= wo.w and (g.gewaehlt_am at time zone 'Europe/Berlin')::date < wo.w + 7),
          -- Geld (Listenpreis brutto, nur Einmalkäufe – Abos stehen unten)
          'kaeufe', (select count(*) from kaeufe k where k.tag >= wo.w and k.tag < wo.w + 7 and not k.erstattet),
          'kaeufe_euro', (select coalesce(sum(public.club_admin_listenpreis(k.produkt, k.google)), 0) from kaeufe k
                      where k.tag >= wo.w and k.tag < wo.w + 7 and not k.erstattet)
        ) order by wo.w) from wochen wo),
      'werber', (select coalesce(jsonb_agg(x order by (x->>'geworben')::int desc, (x->>'laufen')::int desc), '[]'::jsonb) from (
          select jsonb_build_object('name', w.name, 'partner', bool_or(h.art = 'partner'),
                   'geworben', count(*), 'laufen', count(*) filter (where h.laeuft),
                   'zuletzt', max(h.reg_tag)) x
            from herkunft h join m w on w.id = h.referrer_id
           where h.art <> 'ohne' group by w.id, w.name) z),
      'herkunft_gesamt', (select jsonb_object_agg(art, n) from (select art, count(*) n from herkunft group by art) z),
      'herkunft_laufen', (select jsonb_object_agg(art, n) from (select art, round(100.0 * count(*) filter (where laeuft) / nullif(count(*), 0)) n
                            from herkunft where reg_tag < v_heute - 3 group by art) z),
      'weggefaehrten', (select jsonb_build_object(
          'gewaehlt', count(*),
          'mit_name', count(*) filter (where nullif(trim(g.name), '') is not null),
          'mit_outfit', count(*) filter (where nullif(g.outfit, '') is not null),
          'arten', (select jsonb_object_agg(art, n) from (select g2.art, count(*) n from public.club_weggefaehrte g2 join m on m.id = g2.user_id group by g2.art) z)
        ) from public.club_weggefaehrte g join m on m.id = g.user_id),
      'gruppen', (select jsonb_build_object('anzahl', count(*),
          'mitglieder', (select count(distinct gm.user_id) from public.club_gruppen_mitglieder gm))
        from public.club_gruppen),
      'advent', (select coalesce(jsonb_agg(jsonb_build_object('tag', z.tag, 'geoeffnet', z.n) order by z.tag), '[]'::jsonb)
                   from (select a.tag, count(*) n from public.club_advent_geoeffnet a join m on m.id = a.user_id group by a.tag) z),
      'geld', jsonb_build_object(
          'abos_aktiv', (select count(*) from abos where ablauf > now() and widerrufen_at is null),
          'abos_monat', (select count(*) from abos where ablauf > now() and widerrufen_at is null and produkt like '%.monat'),
          'abos_jahr', (select count(*) from abos where ablauf > now() and widerrufen_at is null and produkt like '%.jahr'),
          'abos_google', (select count(*) from abos where ablauf > now() and widerrufen_at is null and google),
          'abos_beendet', (select count(*) from abos where ablauf <= now() or widerrufen_at is not null),
          -- monatlicher Abo-Umsatz (Jahresabo / 12), Listenpreis brutto
          'mrr', (select coalesce(round(sum(case when produkt like '%.jahr' then public.club_admin_listenpreis(produkt, google) / 12
                                                 else public.club_admin_listenpreis(produkt, google) end), 2), 0)
                    from abos where ablauf > now() and widerrufen_at is null),
          'geschenkt', (select count(*) from public.club_premium_geschenk g join m on m.id = g.user_id where g.bis > now()),
          'premium_gesamt', (select count(*) from m where public.club_ist_premium(m.id)),
          'kaeufe_gesamt', (select count(*) from kaeufe where not erstattet),
          'kaeufe_euro', (select coalesce(sum(public.club_admin_listenpreis(produkt, google)), 0) from kaeufe where not erstattet),
          'erstattet', (select count(*) from kaeufe where erstattet) + (select count(*) from abos where widerrufen_at is not null),
          'produkte', (select coalesce(jsonb_agg(jsonb_build_object('produkt', produkt, 'ios', ios, 'android', android, 'euro', euro) order by ios + android desc), '[]'::jsonb)
                         from (select produkt, count(*) filter (where not google) ios, count(*) filter (where google) android,
                                      sum(public.club_admin_listenpreis(produkt, google)) euro
                                 from kaeufe where not erstattet group by produkt) z)
        ),
      'darstellung', jsonb_build_object(
          'gemeldet', (select count(*) from dar),
          'design', (select jsonb_object_agg(design, n) from (select design, count(*) n from dar group by design) z),
          'palette', (select jsonb_object_agg(modus, n) from (select modus, count(*) n from dar group by modus) z),
          'schrift', (select jsonb_object_agg(schrift, n) from (select schrift, count(*) n from dar group by schrift) z)
        )
    )
  );
end;
$function$;

revoke all on function public.club_admin_statistik(integer), public.club_admin_listenpreis(text, boolean) from public, anon;
grant execute on function public.club_admin_statistik(integer) to authenticated;
