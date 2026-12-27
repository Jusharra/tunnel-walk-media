CREATE OR REPLACE FUNCTION public.claim_ai_production_job(p_job_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$declare j public.production_jobs%rowtype; s jsonb; st text; spentday numeric; spentmonth numeric; prior integer;
begin
perform pg_advisory_xact_lock(hashtext('tunnel_walk_ai_budget_v1'));
select value into s from public.app_settings where key='production_engine' for update;
if not coalesce((s->>'ai_enabled')::boolean,false) then raise exception 'Paid AI disabled'; end if;
select * into j from public.production_jobs where id=p_job_id for update;
if not found or j.state <> 'queued' or j.run_mode not in ('anthropic_text','openai_media') then return false; end if;
if j.job_type='character_profile' then
 if j.episode_id is not null or j.run_mode<>'anthropic_text' or j.provider<>'anthropic'
   or s->>'text_provider' is distinct from 'anthropic'
   or j.estimated_cost_usd is distinct from (s->>'max_job_estimated_usd')::numeric
   or not exists(select from public.admin_members m where m.user_id=j.requested_by and m.role='owner')
   or not exists(select from public.universes u where u.id::text=j.input_snapshot->>'universe_id' and u.status<>'archived')
   then raise exception 'Owner, active series, and current profile estimate required'; end if;
 if j.input_snapshot->>'entity_id' is not null and not exists(
  select from public.world_entities w where w.id::text=j.input_snapshot->>'entity_id'
    and w.universe_id::text=j.input_snapshot->>'universe_id' and w.kind='character'
    and w.status<>'archived' and w.canonical_version=j.input_version
 ) then raise exception 'Character canon changed. Refresh and try again'; end if;
elsif j.job_type='video_prompt' and j.run_mode='openai_media' then
 if j.provider<>'openai' or j.model_id is distinct from 'gpt-6.3-astra'
  or j.estimated_cost_usd is distinct from 0.05::numeric
  or j.input_snapshot->>'source' is distinct from 'astra_game_scene'
  or not exists(select from public.admin_members m where m.user_id=j.requested_by and m.role='owner')
  or not exists(
   select from public.storyboard_shots sh join public.episodes e on e.id=sh.episode_id
   where sh.id::text=j.input_snapshot->>'shot_id' and e.id=j.episode_id
    and sh.episode_version=j.input_version and e.content_version=j.input_version
    and sh.status<>'stale' and e.stage in ('producing','qa')
    and exists(select from public.script_reviews r where r.episode_id=e.id and r.decision='approved' and r.reviewed_script=e.script)
  ) then raise exception 'Owner and an approved current storyboard scene are required'; end if;
elsif j.job_type='character_sheet' then
 if j.episode_id is not null or not exists (
  select 1 from public.character_designs d join public.world_entities w on w.id=d.entity_id
  join public.admin_members m on m.user_id=j.requested_by and m.role='owner'
  where d.generation_job_id=j.id and d.id::text=j.input_snapshot->>'design_id'
    and d.entity_id::text=j.input_snapshot->>'entity_id' and d.status='draft'
    and d.asset_id is null and w.kind='character' and w.status<>'archived'
    and w.canonical_version=d.source_canon_version and j.input_version=w.canonical_version
    and j.prompt_text=d.prompt_text
 ) then raise exception 'Owner and current character brief required'; end if;
else
if not exists(select from public.episodes e where e.id=j.episode_id and e.stage='producing' and e.content_version=j.input_version)
 then raise exception 'Current episode with story and production approvals required'; end if;
 if not exists(select from public.admin_members m where m.user_id=j.requested_by and m.role in ('owner','editor','producer'))
 then raise exception 'Production permission required'; end if;
 if j.job_type='script_draft' and j.run_mode='anthropic_text' and j.provider='anthropic' then
  if j.estimated_cost_usd is distinct from (s->>'max_job_estimated_usd')::numeric then raise exception 'Check script estimate';end if;
 elsif j.job_type='image_panel' and j.run_mode='openai_media' and j.provider='openai' then
  if j.estimated_cost_usd is distinct from (s->>'image_estimate_usd')::numeric or not exists(
    select from public.storyboard_shots sh where sh.job_id=j.id and sh.episode_id=j.episode_id and sh.episode_version=j.input_version and sh.id::text=j.input_snapshot->>'storyboard_shot_id'
  ) then raise exception 'Current reference-guided storyboard required'; end if;
 else raise exception 'Unsupported paid task'; end if;
end if;
if j.job_type in ('image_panel','character_sheet') and not coalesce((s->>'image_enabled')::boolean,false) then raise exception 'Images disabled'; end if;
if j.job_type='voiceover' and not coalesce((s->>'voice_enabled')::boolean,false) then raise exception 'Voice disabled'; end if;
if j.job_type='character_sheet' and (j.run_mode<>'openai_media' or j.provider<>'openai' or j.estimated_cost_usd is distinct from coalesce((s->>'image_estimate_usd')::numeric,0)) then raise exception 'Character pilot estimate/provider invalid';end if;
if j.estimated_cost_usd<=0 or j.estimated_cost_usd>coalesce((s->>'max_job_estimated_usd')::numeric,0) then raise exception 'Job estimate limit reached'; end if;
select coalesce(sum(estimated_cost_usd),0) into spentday from public.production_jobs
 where run_mode in ('anthropic_text','openai_media') and state in ('running','waiting_external','completed','needs_review','failed')
 and started_at>=date_trunc('day',now());
select coalesce(sum(estimated_cost_usd),0) into spentmonth from public.production_jobs
 where run_mode in ('anthropic_text','openai_media') and state in ('running','waiting_external','completed','needs_review','failed')
 and started_at>=date_trunc('month',now());
if spentday+j.estimated_cost_usd>coalesce((s->>'daily_estimated_usd')::numeric,0)
 or spentmonth+j.estimated_cost_usd>coalesce((s->>'monthly_estimated_usd')::numeric,0) then raise exception 'Budget estimate cap reached'; end if;
update public.production_jobs set state='running',attempts=attempts+1,started_at=now(),updated_at=now() where id=p_job_id;
return true;
end;$function$;
