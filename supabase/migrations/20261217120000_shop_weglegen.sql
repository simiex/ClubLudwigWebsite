-- Bestellungen im internen Bereich weglegen (Simon, 17.12.2026: „Bestellungen müssen sich weg drücken lassen“).
--
-- Weggelegte stehen nicht mehr in der Liste und zählen nicht mehr als offen; „auch weggelegte“
-- (p_alle) holt sie zurück, „Zurückholen“ nimmt das Weglegen zurück. Am Status ändert sich nichts.
-- Vorher verschwanden erledigte Bestellungen erst nach 30 Tagen von selbst – das entfällt, die
-- Liste zeigt alles, was nicht weggelegt ist.

alter table public.shop_bestellungen add column if not exists weggelegt_at timestamptz;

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
        where p_alle or b.weggelegt_at is null
        order by b.created_at desc limit 300
      ) b), '[]'::jsonb),
    'weggelegt', (select count(*) from public.shop_bestellungen where weggelegt_at is not null),
    'widerrufe', coalesce((
      select jsonb_agg(to_jsonb(w) order by w.eingang desc)
      from (
        select w.*, b.nummer as bestellnummer from public.shop_widerrufe w
        left join public.shop_bestellungen b on b.id = w.bestellung
        where p_alle or w.erledigt_at is null or w.eingang > now() - interval '30 days'
        order by w.eingang desc limit 100
      ) w), '[]'::jsonb),
    'offen', (select count(*) from public.shop_bestellungen where status = 'bezahlt' and weggelegt_at is null)
      + (select count(*) from public.shop_widerrufe where erledigt_at is null));
end;
$f$;

create or replace function public.club_shop_bestellung_weglegen(p_id uuid, p_weg boolean default true)
returns void language plpgsql security definer
set search_path to 'public', 'pg_catalog'
as $f$
begin
  if not public.is_club_admin() then raise exception 'Nicht berechtigt'; end if;
  update public.shop_bestellungen set weggelegt_at = case when p_weg then now() end where id = p_id;
end;
$f$;

revoke all on function public.club_shop_bestellung_weglegen(uuid, boolean) from public, anon;
grant execute on function public.club_shop_bestellung_weglegen(uuid, boolean) to authenticated;
