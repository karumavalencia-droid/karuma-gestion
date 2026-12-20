create function public.karuma_visit_key(t text) returns text language sql immutable strict set search_path='' as $$
 select case when n ~ '^[0-9]{8,15}$' and n !~ '^(.)\1+$' and n not in ('123456789','987654321') then n end
 from (select regexp_replace(regexp_replace(t,'[^0-9]','','g'),'^(0034|34)([6789][0-9]{8})$','\2') n) v
$$;
create index if not exists clientes_visit_key_idx on public.clientes_reservas(public.karuma_visit_key(telefono));
create view public.karuma_visits_verified with (security_invoker=true) as
 select public.karuma_visit_key(c.telefono) as k, count(distinct (r.fecha,r.servicio))::int as visits, max(r.fecha) as last_day
 from public.clientes_reservas c join public.reservas r on r.cliente_id=c.id
 where r.estado in ('Sentado','WalkIn','Finalizada') and (r.seated_at is not null or (r.estado='Finalizada' and r.finished_at is not null))
 and r.personas>0 and coalesce(trim(r.notas),'') not like '[BLOQUEO_MESA]%'
 and public.karuma_visit_key(c.telefono) is not null group by 1;
revoke all on public.karuma_visits_verified from public,anon,authenticated;
grant select on public.karuma_visits_verified to service_role;
create function public.karuma_refresh_guest() returns trigger language plpgsql security definer set search_path='' as $$
declare phone_key text;
begin
 for phone_key in select distinct public.karuma_visit_key(telefono) from public.clientes_reservas
 where id in (old.cliente_id,new.cliente_id) order by 1 loop
   if phone_key is null then continue; end if;
   perform pg_advisory_xact_lock(hashtextextended(phone_key,974));
   update public.clientes_reservas c set visitas=v.n, ultima_visita=v.d
   from (select coalesce(max(visits),0) n,max(last_day) d from public.karuma_visits_verified where k=phone_key) v
   where public.karuma_visit_key(c.telefono)=phone_key and (c.visitas,c.ultima_visita) is distinct from (v.n,v.d);
 end loop;
 return null;
end $$;
revoke all on function public.karuma_refresh_guest() from public,anon,authenticated;
create trigger karuma_refresh_guest after insert or delete or update of estado,seated_at,finished_at,cliente_id,fecha,servicio,personas,notas on public.reservas for each row execute function public.karuma_refresh_guest();
create or replace function public.reserva_historial_dia(p_fecha date)
returns table(reserva_id uuid,visitas integer,anterior boolean) language sql stable security invoker set search_path='' as $$
 select r.id,coalesce(v.visits,0),coalesce(v.visits,0)>0
 from public.reservas r join public.clientes_reservas c on c.id=r.cliente_id
 left join public.karuma_visits_verified v on v.k=public.karuma_visit_key(c.telefono)
 where r.fecha=p_fecha and r.personas>0 and public.karuma_visit_key(c.telefono) is not null
 and coalesce(trim(r.notas),'') not like '[BLOQUEO_MESA]%';
$$;
with actual as (
 select c.id,coalesce(v.visits,0) n,v.last_day d from public.clientes_reservas c
 left join public.karuma_visits_verified v on v.k=public.karuma_visit_key(c.telefono)
)
update public.clientes_reservas c set visitas=a.n,ultima_visita=a.d from actual a
where c.id=a.id and (c.visitas,c.ultima_visita) is distinct from (a.n,a.d);