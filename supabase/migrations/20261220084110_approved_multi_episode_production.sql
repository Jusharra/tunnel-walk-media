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
if j.job_type='character_sheet' then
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
end;$function$
;
update public.app_settings set value=value||'{"pilot_mode":false}'::jsonb,updated_at=now() where key='production_engine';
create function public.episode_draft(payload jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); scope uuid:=(payload->>'universe')::uuid; ep uuid:=(payload->>'id')::uuid;
 n text:=trim(payload->>'title'); story text:=trim(payload->>'story'); person uuid;
begin
 if not exists(select from public.admin_members where user_id=actor and role in ('owner','editor')) then raise exception 'Editor permission required'; end if;
 if coalesce(length(n),0) not between 1 and 150 or coalesce(length(story),0) not between 10 and 4000 then raise exception 'Title and story required'; end if;
 if ep is null then
   insert into public.episodes(universe_id,title,episode_number,slug,logline,stage)
    values(scope,n,(payload->>'number')::integer,'ep-'||gen_random_uuid(),story,'idea') returning id into ep;
 else
   update public.episodes set title=n,logline=story,content_version=content_version+1,updated_at=now()
    where id=ep and universe_id=scope and stage in ('idea','writing','awaiting_story_approval') and content_version=(payload->>'version')::int;
   if not found then raise exception 'Episode already approved or changed. Refresh and check the version.'; end if;
 end if;
 for person in select value::uuid from jsonb_array_elements_text(payload->'cast') loop
  if not exists(select from public.world_entities where id=person and universe_id=scope and kind='character') then raise exception 'Check cast and series';end if;
  insert into public.episode_entities(episode_id,entity_id) values(ep,person) on conflict do nothing;
 end loop;
 if payload->>'submit'='true' then update public.episodes set stage='awaiting_story_approval' where id=ep; end if;
 insert into public.workflow_events(episode_id,event_type,detail) values(ep,'episode_draft_saved',jsonb_build_object('actor',actor,'review',payload->'submit'));
 return ep;
end $$;
revoke all on function public.episode_draft(jsonb) from public,anon;
grant execute on function public.episode_draft(jsonb) to authenticated;