begin;

alter table public.pedidos
  add column pagamento_teste_id text unique;

create function public.registrar_pagamento_teste(
  p_pedido uuid, p_pagamento text, p_valor numeric, p_email_teste text
) returns boolean
language sql security definer set search_path = ''
as $$
  with atualizado as (
    update public.pedidos as pedido
    set pagamento_teste_id = p_pagamento
    from auth.users as cliente
    where pedido.id = p_pedido
      and pedido.usuario_id = cliente.id
      and cliente.email_confirmed_at is not null
      and lower(cliente.email) = lower(p_email_teste)
      and p_pagamento ~ '^[0-9]+$'
      and pedido.subtotal + pedido.frete = p_valor
      and (pedido.pagamento_teste_id is null or pedido.pagamento_teste_id = p_pagamento)
    returning pedido.id
  )
  select exists (select 1 from atualizado);
$$;

revoke all on function public.registrar_pagamento_teste(uuid, text, numeric, text) from public, anon, authenticated;
grant execute on function public.registrar_pagamento_teste(uuid, text, numeric, text) to service_role;

commit;
