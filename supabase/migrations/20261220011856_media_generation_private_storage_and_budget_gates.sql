-- Media generation extends the existing jobs/approvals, no second backend.
alter table public.production_jobs drop constraint if exists production_jobs_run_mode_check;
alter table public.production_jobs add constraint production_jobs_run_mode_check check (run_mode in ('prompt_preview','openai_text','openai_media'));
alter table public.production_jobs drop constraint if exists production_jobs_supported_job_type_check;
alter table public.production_jobs add constraint production_jobs_supported_job_type_check
 check (job_type in ('script_draft','storyboard_draft','video_prompt','continuity_review','image_panel','voiceover'));
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('production-private','production-private',false,15728640,array['image/png','image/jpeg','audio/mpeg'])
on conflict (id) do nothing;
-- No storage.objects policies: service-only writes and authorized signed URLs.
update public.app_settings
set value=value||'{"image_enabled":false,"voice_enabled":false,"max_job_estimated_usd":0.50,"daily_estimated_usd":2,"monthly_estimated_usd":10,"image_estimate_usd":0.15,"voice_estimate_usd":0.05}'::jsonb,
    updated_at=now()
where key='production_engine';
create or replace function public.claim_ai_production_job(p_job_id uuid)
returns boolean language plpgsql security invoker set search_path='' as $$
declare j public.production_jobs%rowtype; s jsonb; spent_day numeric; spent_month numeric;
begin
 perform pg_advisory_xact_lock(hashtext('tunnel_walk_ai_budget_v1'));
 select value into s from public.app_settings where key='production_engine';
 if not coalesce((s->>'ai_enabled')::boolean,false) then raise exception 'Paid AI generation is disabled'; end if;
 select * into j from public.production_jobs where id=p_job_id for update;
 if not found or j.run_mode not in ('openai_text','openai_media') or j.state <> 'queued' then return false; end if;
 if (j.job_type='image_panel' and not coalesce((s->>'image_enabled')::boolean,false))
 or (j.job_type='voiceover' and not coalesce((s->>'voice_enabled')::boolean,false)) then
  raise exception 'This media generator is disabled';
 end if;
 if j.estimated_cost_usd <= 0 or j.estimated_cost_usd > coalesce((s->>'max_job_estimated_usd')::numeric,0) then
   raise exception 'Job exceeds estimated per-job budget';
 end if;
 select coalesce(sum(estimated_cost_usd),0) into spent_day from public.production_jobs
  where run_mode in ('openai_text','openai_media') and state in ('running','waiting_external','needs_review','completed')
   and started_at >= date_trunc('day',now());
 select coalesce(sum(estimated_cost_usd),0) into spent_month from public.production_jobs
  where run_mode in ('openai_text','openai_media') and state in ('running','waiting_external','needs_review','completed')
   and started_at >= date_trunc('month',now());
 if spent_day+j.estimated_cost_usd>coalesce((s->>'daily_estimated_usd')::numeric,0)
 or spent_month+j.estimated_cost_usd>coalesce((s->>'monthly_estimated_usd')::numeric,0) then
   raise exception 'Estimated daily/monthly AI allowance reached';
 end if;
 update public.production_jobs set state='running',attempts=attempts+1,started_at=now(),updated_at=now() where id=p_job_id;
 return true;
end; $$;
revoke all on function public.claim_ai_production_job(uuid) from public,anon,authenticated;
grant execute on function public.claim_ai_production_job(uuid) to service_role;
create index if not exists media_assets_episode_created_idx on public.media_assets (episode_id,created_at desc);
