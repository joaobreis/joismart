begin;

create function public.pode_administrar_pedidos()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.administradores_pedidos where usuario_id = auth.uid());
$$;

revoke all on function public.pode_administrar_pedidos() from public, anon;
grant execute on function public.pode_administrar_pedidos() to authenticated;

commit;
