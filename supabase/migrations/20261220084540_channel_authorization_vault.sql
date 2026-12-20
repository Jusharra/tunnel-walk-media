-- Only service-side OAuth exchange can write to the three designated Vault entries.
create function public.channel_authorization(channel text,credentials jsonb default null)
returns boolean language plpgsql security definer set search_path='' as $$
declare secret_id uuid; label text:='twm_channel_'||channel;
begin
 if channel is null or channel not in ('youtube','instagram','threads') then raise exception 'Unknown channel'; end if;
 perform pg_advisory_xact_lock(hashtext(label));
 select id into secret_id from vault.secrets where name=label;
 if credentials is null then return secret_id is not null; end if;
 if nullif(credentials->>'access_token','') is null then raise exception 'Missing access token'; end if;
 if secret_id is null then perform vault.create_secret(credentials::text,label);
 else perform vault.update_secret(secret_id,credentials::text);end if;
 return true;
end $$;
revoke all on function public.channel_authorization(text,jsonb) from public,anon,authenticated;
grant execute on function public.channel_authorization(text,jsonb) to service_role;