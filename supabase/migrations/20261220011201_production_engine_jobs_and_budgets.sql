-- Production engine v1: durable draft jobs, cost guardrails and no auto-publishing.
alter table public.production_jobs
  add column if not exists run_mode text not null default 'prompt_preview',
  add column if not exists input_snapshot jsonb,
  add column if not exists prompt_text text,
  add column if not exists output_text text,
  add column if not exists model_id text,
  add column if not exists estimated_cost_usd numeric(12,4) not null default 0,
  add column if not exists usage_tokens jsonb,
  add column if not exists started_at timestamptz,
  add column if not exists completed_at timestamptz,
  add column if not exists requested_by uuid references auth.users(id);
alter table public.production_jobs
  add constraint production_jobs_run_mode_check check (run_mode in ('prompt_preview','openai_text'));
alter table public.production_jobs
  add constraint production_jobs_supported_job_type_check check (job_type in ('script_draft','storyboard_draft','video_prompt','continuity_review'));
alter table public.production_jobs
  add constraint production_jobs_estimated_cost_nonnegative check (estimated_cost_usd >= 0);
create index if not exists production_jobs_episode_newest on public.production_jobs(episode_id,created_at desc);

insert into public.app_settings(key,value) values(
'production_engine',
'{"ai_enabled":false,"worker_enabled":false,"max_job_estimated_usd":0.10,"daily_estimated_usd":1.00,"monthly_estimated_usd":10.00,"max_output_tokens":1200,"provider":"openai"}'::jsonb
) on conflict(key) do nothing;

-- A service-only, atomic reserve gate for any provider-billed text job.
-- Reservations are estimates, not a substitute for provider-side account spending limits.
create or replace function public.claim_ai_production_job(p_job_id uuid)
returns boolean
language plpgsql security invoker set search_path=''
as $$
declare
 v_job public.production_jobs%rowtype;
 v_settings jsonb;
 v_daily numeric;
 v_monthly numeric;
 v_max_job numeric;
 v_day_cap numeric;
 v_month_cap numeric;
begin
 perform pg_advisory_xact_lock(hashtext('tunnel_walk_ai_budget_v1'));
 select value into v_settings from public.app_settings where key='production_engine';
 if not coalesce((v_settings->>'ai_enabled')::boolean,false) then
   raise exception 'Paid AI production is disabled';
 end if;
 select * into v_job from public.production_jobs where id=p_job_id for update;
 if not found or v_job.run_mode<>'openai_text' or v_job.state<>'queued' then return false; end if;
 v_max_job := coalesce((v_settings->>'max_job_estimated_usd')::numeric,0);
 v_day_cap := coalesce((v_settings->>'daily_estimated_usd')::numeric,0);
 v_month_cap := coalesce((v_settings->>'monthly_estimated_usd')::numeric,0);
 if v_job.estimated_cost_usd<=0 or v_job.estimated_cost_usd > v_max_job then
   raise exception 'AI job exceeds per-job budget estimate';
 end if;
 select coalesce(sum(estimated_cost_usd),0) into v_daily
 from public.production_jobs where run_mode='openai_text'
   and state in ('running','waiting_external','completed','needs_review')
   and started_at >= date_trunc('day',now());
 select coalesce(sum(estimated_cost_usd),0) into v_monthly
 from public.production_jobs where run_mode='openai_text'
   and state in ('running','waiting_external','completed','needs_review')
   and started_at >= date_trunc('month',now());
 if v_daily+v_job.estimated_cost_usd > v_day_cap or v_monthly+v_job.estimated_cost_usd > v_month_cap then
   raise exception 'Estimated AI daily or monthly spending cap reached';
 end if;
 update public.production_jobs set state='running',attempts=attempts+1,
   started_at=now(), updated_at=now() where id=p_job_id;
 return true;
end
$$;
revoke all on function public.claim_ai_production_job(uuid) from public,anon,authenticated;
grant execute on function public.claim_ai_production_job(uuid) to service_role;
