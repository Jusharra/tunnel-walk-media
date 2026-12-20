create or replace function public.review_episode(p_episode_id uuid,p_version integer,p_kind text,p_decision text,p_actor uuid,p_note text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_episode public.episodes%rowtype; v_role text; v_new_stage text;
begin
if p_actor is null or p_version < 1 or p_kind not in ('story','production','release') or p_decision not in ('approved','rejected','revision_requested') then raise exception 'Invalid review request'; end if;
select role into v_role from public.admin_members where user_id=p_actor;
if v_role is null or v_role not in ('owner','editor') then raise exception 'Not authorized to approve episodes'; end if;
select * into v_episode from public.episodes where id=p_episode_id for update;
if not found then raise exception 'Episode not found'; end if;
if v_episode.content_version <> p_version then raise exception 'Stale episode version'; end if;
if p_kind='story' and v_episode.stage <> 'awaiting_story_approval' then raise exception 'Episode not awaiting story review';
elsif p_kind='production' and v_episode.stage <> 'story_approved' then raise exception 'Episode not awaiting production approval';
elsif p_kind='release' and v_episode.stage <> 'awaiting_release_approval' then raise exception 'Episode not awaiting release review'; end if;
if p_decision='approved' then
 v_new_stage := case p_kind when 'story' then 'story_approved' when 'production' then 'producing' else 'release_approved' end;
elsif p_decision='rejected' then v_new_stage:='blocked';
else v_new_stage:=case p_kind when 'release' then 'qa' else 'writing' end; end if;
insert into public.editorial_approvals(episode_id,approval_kind,episode_version,decision,reviewer_id,review_note)
values(p_episode_id,p_kind,p_version,p_decision,p_actor,p_note);
update public.episodes set stage=v_new_stage,review_note=coalesce(p_note,review_note),updated_at=now() where id=p_episode_id;
insert into public.workflow_events(episode_id,event_type,detail)
values(p_episode_id,'episode_review',jsonb_build_object('kind',p_kind,'decision',p_decision,'actor',p_actor,'version',p_version));
return jsonb_build_object('episode_id',p_episode_id,'stage',v_new_stage,'decision',p_decision,'version',p_version);
end; $$;
revoke all on function public.review_episode(uuid,integer,text,text,uuid,text) from public,anon,authenticated;
grant execute on function public.review_episode(uuid,integer,text,text,uuid,text) to service_role;
