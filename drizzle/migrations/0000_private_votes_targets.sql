DROP POLICY IF EXISTS votes_public_read ON public.votes;
DROP POLICY IF EXISTS targets_public_read ON public.rank_targets;
REVOKE SELECT ON public.votes FROM anon, authenticated;
REVOKE SELECT ON public.rank_targets FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.rpc_my_votes(_visitor_key uuid)
RETURNS SETOF public.votes LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT * FROM public.votes WHERE voter_key = _visitor_key::text ORDER BY created_at DESC LIMIT 1000;
$$;
CREATE OR REPLACE FUNCTION public.rpc_my_targets(_visitor_key uuid)
RETURNS SETOF public.rank_targets LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT * FROM public.rank_targets WHERE owner_key = _visitor_key::text LIMIT 1000;
$$;
REVOKE EXECUTE ON FUNCTION public.rpc_my_votes(uuid) FROM public;
REVOKE EXECUTE ON FUNCTION public.rpc_my_targets(uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.rpc_my_votes(uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.rpc_my_targets(uuid) TO anon, authenticated, service_role;