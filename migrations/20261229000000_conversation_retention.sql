-- Conversations expire seven days after their most recent activity.
-- Existing leads keep their contact details because the conversation FK uses ON DELETE SET NULL.
create index if not exists idx_leads_conversation on public.leads(conversation_id);

alter policy conversations_owner_read on public.conversations
  using (
    updated_at > now() - interval '7 days'
    and exists (select 1 from public.domains d where d.id = domain_id and d.user_id = auth.uid())
  );

create function public.purge_expired_conversations()
returns integer
language sql
volatile
set search_path = pg_catalog, public
as $$
  with expired as (
    delete from public.conversations
    where updated_at <= now() - interval '7 days'
    returning id
  )
  select count(*)::integer from expired;
$$;

revoke all on function public.purge_expired_conversations() from public, anon, authenticated;
grant execute on function public.purge_expired_conversations() to service_role;
