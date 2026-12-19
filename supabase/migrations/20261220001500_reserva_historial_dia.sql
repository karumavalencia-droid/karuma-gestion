create or replace function public.reserva_historial_dia(p_fecha date)
returns table(reserva_id uuid, visitas integer, anterior boolean)
language sql stable security invoker set search_path = '' as $$
  with phones as materialized (
    select id, regexp_replace(regexp_replace(telefono, '[^0-9]', '', 'g'), '^(0034|34)([6789][0-9]{8})$', '\2') tel
    from public.clientes_reservas
  ), today_rows as (
    select r.id,r.fecha,r.hora_inicio,r.created_at,p.tel
    from public.reservas r join phones p on p.id=r.cliente_id
    where r.fecha=p_fecha and r.personas>0 and p.tel ~ '^[0-9]{8,15}$'
      and p.tel !~ '^(.)\1+$' and p.tel not in ('123456789','987654321')
      and coalesce(r.notas,'') not like '[BLOQUEO_MESA]%'
  )
  select t.id,
    count(distinct (h.fecha,h.servicio)) filter (
      where h.estado in ('Sentado','WalkIn','Finalizada')
      and (h.seated_at is not null or h.finished_at is not null)
      and coalesce(h.seated_at,h.finished_at) < least(now(), (t.fecha+t.hora_inicio) at time zone 'Europe/Madrid')
      and (h.fecha,h.hora_inicio)<(t.fecha,t.hora_inicio)
    )::integer,
    coalesce(bool_or(h.created_at<t.created_at and h.origen is distinct from 'walkin'),false)
  from today_rows t join phones p on p.tel=t.tel
  left join public.reservas h on h.cliente_id=p.id and h.id<>t.id and h.personas>0
    and coalesce(h.notas,'') not like '[BLOQUEO_MESA]%'
  group by t.id
$$;
revoke all on function public.reserva_historial_dia(date) from public, anon, authenticated;
grant execute on function public.reserva_historial_dia(date) to service_role;
