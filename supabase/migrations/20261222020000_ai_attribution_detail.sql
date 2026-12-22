-- Detalle del canal "ai": qué asistente y si el clic fue de pago. Solo añade; no toca filas ni informes.
-- Las reservas anteriores quedan a null: su plataforma no se puede recuperar.
alter table public.booking_sources
 add column ai_platform text check(ai_platform in ('chatgpt','gemini','claude','perplexity','copilot')),
 add column traffic_type text check(traffic_type in ('paid','organic','unknown')),
 add column attribution_method text check(attribution_method in ('utm','referrer','click_id')),
 add column campaign_id text check(campaign_id ~ '^[A-Za-z0-9_-]{1,80}$'),
 add column ad_id text check(ad_id ~ '^[A-Za-z0-9_-]{1,80}$'),
 add constraint booking_sources_detail_ai check(channel='ai' or num_nonnulls(ai_platform,traffic_type,attribution_method,campaign_id,ad_id)=0),
 add constraint booking_sources_detail_complete check(num_nonnulls(ai_platform,traffic_type,attribution_method) in (0,3)),
 add constraint booking_sources_method_traffic check(
  (attribution_method is distinct from 'click_id' or (traffic_type='paid' and ai_platform='chatgpt')) and
  (attribution_method is distinct from 'referrer' or traffic_type='unknown')),
 add constraint booking_sources_ids_paid check((campaign_id is null and ad_id is null) or traffic_type is not distinct from 'paid');

-- Encuesta: separar "la IA me lo recomendó" (ai) de "ya os conocía" (ai_known).
alter table public.booking_discovery drop constraint booking_discovery_channel_check,
 add constraint booking_discovery_channel_check check(channel in ('maps','search','ai','ai_known','instagram','tiktok','friends','street','returning','other'));
