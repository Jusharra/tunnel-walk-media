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
select stage into st from public.episodes where id=j.episode_id;
if st is distinct from 'producing' then raise exception 'Story and production approvals required'; end if;
if coalesce((s->>'pilot_mode')::boolean,false) then
 if j.episode_id::text is distinct from (s->>'pilot_episode_id') then raise exception 'Pilot episode only'; end if;
 if j.job_type not in ('script_draft','image_panel','character_sheet') then raise exception 'Pilot task not permitted'; end if;
 select count(*) into prior from public.production_jobs
 where episode_id=j.episode_id and job_type=j.job_type and provider=j.provider and id<>j.id
 and run_mode in ('anthropic_text','openai_media') and state in ('running','waiting_external','completed','needs_review','failed');
 if prior >= (case when j.job_type='image_panel' then coalesce((s->>'pilot_max_image_jobs')::integer,0)
 when j.job_type='character_sheet' then coalesce((s->>'pilot_max_character_jobs')::integer,0)
 else coalesce((s->>'pilot_max_text_jobs')::integer,0) end) then raise exception 'Pilot quota reached'; end if;
end if;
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
create or replace function public.character_workspace(task text default 'read', payload jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); member text; scope uuid; new_id uuid; n text:=trim(payload->>'name');
 cfg jsonb; day_limit numeric; month_limit numeric; spent_day numeric; spent_month numeric;
begin
 select role into member from public.admin_members where user_id=actor;
 if member is null then raise exception 'Staff only'; end if;
 if task='create' then
  if member not in ('owner','editor') then raise exception 'Editor permission required'; end if;
  scope:=(payload->>'universe')::uuid;
  if not exists(select 1 from public.universes where id=scope and status<>'archived')
   or coalesce(length(n),0) not between 1 and 130 or coalesce(length(trim(payload->>'look')),0) not between 8 and 2600
   then raise exception 'Choose a series, name and appearance'; end if;
  perform pg_advisory_xact_lock(hashtext(scope::text||lower(n)));
  if exists(select from public.world_entities where universe_id=scope and kind='character' and lower(trim(name))=lower(n))
   then raise exception 'Character already exists in this series'; end if;
  insert into public.world_entities(universe_id,name,slug,kind,role,look_notes,prompt_snippet)
   values(scope,n,'cast-'||gen_random_uuid(),'character',left(trim(payload->>'role'),300),trim(payload->>'look'),left(trim(payload->>'prompt'),2200))
   returning id into new_id;
  insert into public.workflow_events(event_type,detail) values ('character_created',jsonb_build_object('actor',actor,'entity_id',new_id));
 elsif task='budget' then
  if member<>'owner' or payload->>'confirm' is distinct from 'true' then raise exception 'Owner confirmation required'; end if;
  day_limit:=(payload->>'day')::numeric; month_limit:=(payload->>'month')::numeric;
  if day_limit is null or month_limit is null or day_limit<0 or month_limit<day_limit or month_limit::text in ('NaN','Infinity')
    then raise exception 'Enter nonnegative limits, daily no higher than monthly'; end if;
  perform pg_advisory_xact_lock(hashtext('tunnel_walk_ai_budget_v1'));
  update public.app_settings set value=value||jsonb_build_object('daily_estimated_usd',day_limit,'monthly_estimated_usd',month_limit),updated_at=now()
   where key='production_engine' and (value->>'daily_estimated_usd')::numeric=(payload->>'oldDay')::numeric and (value->>'monthly_estimated_usd')::numeric=(payload->>'oldMonth')::numeric;
  if not found then raise exception 'Budget changed. Refresh and review.'; end if;
  insert into public.workflow_events(event_type,detail) values ('owner_budget_limits',jsonb_build_object('actor',actor,'day',day_limit,'month',month_limit));
 elsif task is distinct from 'read' then raise exception 'Unknown action';
 end if;
 select value into cfg from public.app_settings where key='production_engine';
 select coalesce(sum(estimated_cost_usd) filter(where started_at>=date_trunc('day',now())),0),coalesce(sum(estimated_cost_usd),0)
 into spent_day,spent_month from public.production_jobs where started_at>=date_trunc('month',now())
 and run_mode in ('anthropic_text','openai_media') and state in ('running','waiting_external','completed','needs_review','failed');
 return jsonb_build_object('id',new_id,'day',cfg->'daily_estimated_usd','month',cfg->'monthly_estimated_usd','today',spent_day,'used',spent_month,
 'series',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'title',title) order by title),'[]') from public.universes where status<>'archived'));
end $$;
revoke all on function public.character_workspace(text,jsonb) from public,anon;
grant execute on function public.character_workspace(text,jsonb) to authenticated;
