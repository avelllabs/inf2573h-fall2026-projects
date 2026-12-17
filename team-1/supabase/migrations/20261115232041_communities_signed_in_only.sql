-- Community functions are for signed-in people only.
revoke execute on function public.join_community(text) from anon;
revoke execute on function public.community_impact() from anon;
