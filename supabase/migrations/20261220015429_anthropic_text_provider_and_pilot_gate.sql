alter table public.production_jobs drop constraint if exists production_jobs_run_mode_check;
alter table public.production_jobs add constraint production_jobs_run_mode_check check (run_mode in ('prompt_preview','openai_text','anthropic_text','openai_media'));
create or replace function public.claim_ai_production_job(p_job_id uuid) returns boolean
language plpgsql security invoker set search_path='' as 'declare j public.production_jobs%rowtype; s jsonb; st text; spentday numeric; spentmonth numeric; prior integer;
begin
perform pg_advisory_xact_lock(hashtext(''tunnel_walk_ai_budget_v1''));
select value into s from public.app_settings where key=''production_engine'' for update;
if not coalesce((s->>''ai_enabled'')::boolean,false) then raise exception ''Paid AI disabled''; end if;
select * into j from public.production_jobs where id=p_job_id for update;
if not found or j.state <> ''queued'' or j.run_mode not in (''anthropic_text'',''openai_media'') then return false; end if;
select stage into st from public.episodes where id=j.episode_id;
if st is distinct from ''producing'' then raise exception ''Story and production approvals required''; end if;
if coalesce((s->>''pilot_mode'')::boolean,false) then
 if j.episode_id::text is distinct from (s->>''pilot_episode_id'') then raise exception ''Pilot episode only''; end if;
 if j.job_type not in (''script_draft'',''image_panel'') then raise exception ''Pilot task not permitted''; end if;
 select count(*) into prior from public.production_jobs
 where episode_id=j.episode_id and job_type=j.job_type and provider=j.provider and id<>j.id
 and run_mode in (''anthropic_text'',''openai_media'') and state in (''running'',''waiting_external'',''completed'',''needs_review'',''failed'');
 if prior >= (case when j.job_type=''image_panel'' then coalesce((s->>''pilot_max_image_jobs'')::integer,0)
 else coalesce((s->>''pilot_max_text_jobs'')::integer,0) end) then raise exception ''Pilot quota reached''; end if;
end if;
if j.job_type=''image_panel'' and not coalesce((s->>''image_enabled'')::boolean,false) then raise exception ''Images disabled''; end if;
if j.job_type=''voiceover'' and not coalesce((s->>''voice_enabled'')::boolean,false) then raise exception ''Voice disabled''; end if;
if j.estimated_cost_usd<=0 or j.estimated_cost_usd>coalesce((s->>''max_job_estimated_usd'')::numeric,0) then raise exception ''Job estimate limit reached''; end if;
select coalesce(sum(estimated_cost_usd),0) into spentday from public.production_jobs
 where run_mode in (''anthropic_text'',''openai_media'') and state in (''running'',''waiting_external'',''completed'',''needs_review'',''failed'')
 and started_at>=date_trunc(''day'',now());
select coalesce(sum(estimated_cost_usd),0) into spentmonth from public.production_jobs
 where run_mode in (''anthropic_text'',''openai_media'') and state in (''running'',''waiting_external'',''completed'',''needs_review'',''failed'')
 and started_at>=date_trunc(''month'',now());
if spentday+j.estimated_cost_usd>coalesce((s->>''daily_estimated_usd'')::numeric,0)
 or spentmonth+j.estimated_cost_usd>coalesce((s->>''monthly_estimated_usd'')::numeric,0) then raise exception ''Budget estimate cap reached''; end if;
update public.production_jobs set state=''running'',attempts=attempts+1,started_at=now(),updated_at=now() where id=p_job_id;
return true;
end;';
revoke all on function public.claim_ai_production_job(uuid) from public,anon,authenticated;
grant execute on function public.claim_ai_production_job(uuid) to service_role;
update public.app_settings set value=value||'{"text_provider":"anthropic","pilot_max_text_jobs":1}'::jsonb,updated_at=now() where key='production_engine';