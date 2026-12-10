begin;

alter table public.pedidos
  add column pagamento_real_id text unique,
  add column pagamento_real_status text check (pagamento_real_status in ('pending', 'approved', 'rejected', 'cancelled', 'refunded', 'charged_back')),
  add column pagamento_real_atualizado_em timestamptz,
  add column checkout_real_preferencia text unique,
  add column checkout_real_url text,
  add column checkout_real_lease uuid,
  add column checkout_real_lease_ate timestamptz,
  add column situacao_entrega text check (situacao_entrega in ('em_producao', 'enviado', 'saiu_para_entrega', 'entregue', 'cancelado'));

create or replace function public.registrar_pagamento_teste(p_pedido uuid, p_pagamento text, p_valor numeric, p_email_teste text)
returns boolean language sql security definer set search_path = '' as $$
  with atualizado as (
    update public.pedidos p set pagamento_teste_id = p_pagamento from auth.users u
    where p.id = p_pedido and p.usuario_id = u.id and u.email_confirmed_at is not null
      and lower(u.email) = lower(p_email_teste) and p_pagamento ~ '^[0-9]+$' and p.subtotal + p.frete = p_valor
      and p.checkout_real_preferencia is null and p.checkout_real_lease is null
      and (p.pagamento_teste_id is null or p.pagamento_teste_id = p_pagamento)
    returning p.id
  ) select exists (select 1 from atualizado);
$$;

create function public.reservar_checkout_real(p_pedido uuid, p_usuario uuid, p_lease uuid)
returns boolean language sql set search_path = '' as $$
  with reserva as (
    update public.pedidos set checkout_real_lease = p_lease,
      checkout_real_lease_ate = now() + interval '45 seconds'
    where id = p_pedido and usuario_id = p_usuario and checkout_real_preferencia is null
      and pagamento_teste_id is null and pagamento_real_id is null and situacao_entrega is null
      and (checkout_real_lease_ate is null or checkout_real_lease_ate <= now())
    returning id
  ) select exists (select 1 from reserva);
$$;

create function public.finalizar_checkout_real(p_pedido uuid, p_lease uuid, p_preferencia text, p_url text)
returns boolean language sql set search_path = '' as $$
  with finalizado as (
    update public.pedidos set checkout_real_preferencia = p_preferencia, checkout_real_url = p_url,
      checkout_real_lease = null, checkout_real_lease_ate = null
    where id = p_pedido and checkout_real_lease = p_lease and checkout_real_preferencia is null
    returning id
  ) select exists (select 1 from finalizado);
$$;

create function public.registrar_pagamento_real(
  p_pedido uuid, p_preferencia text, p_pagamento text, p_valor numeric, p_status text, p_atualizado_em timestamptz
) returns boolean language sql set search_path = '' as $$
  with atualizado as (
    update public.pedidos set pagamento_real_id = p_pagamento, pagamento_real_status = p_status,
      pagamento_real_atualizado_em = p_atualizado_em
    where id = p_pedido and checkout_real_preferencia = p_preferencia and pagamento_teste_id is null
      and subtotal + frete = p_valor and p_pagamento ~ '^[0-9]+$' and p_atualizado_em is not null
      and (
        pagamento_real_id is null
        or (pagamento_real_id = p_pagamento and p_atualizado_em > pagamento_real_atualizado_em
          and (pagamento_real_status <> 'approved' or p_status in ('approved', 'refunded', 'charged_back'))
          and (pagamento_real_status not in ('refunded', 'charged_back') or p_status in ('refunded', 'charged_back')))
        or (pagamento_real_id <> p_pagamento and pagamento_real_status in ('pending', 'rejected', 'cancelled')
          and p_status = 'approved')
      )
    returning id
  ) select exists (select 1 from atualizado);
$$;

-- A lista de administradores desta operação só pode ser alterada pelo banco.
create table public.administradores_pedidos (
  usuario_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.administradores_pedidos enable row level security;
revoke all on public.administradores_pedidos from public, anon, authenticated;
insert into public.administradores_pedidos (usuario_id)
  select id from public.profiles where role = 'admin';

create function public.listar_pedidos_admin(p_situacao text, p_busca text, p_offset integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare resultado jsonb;
begin
  if not exists (select 1 from public.administradores_pedidos where usuario_id = auth.uid()) then
    raise exception 'Acesso restrito à administração.' using errcode = '42501';
  end if;
  with pedidos as (
    select p.id, p.numero, p.criado_em, p.quantidade, p.subtotal, p.frete,
      p.endereco->>'nome' as nome, p.endereco->>'cidade' as cidade, p.endereco->>'uf' as uf, u.email,
      case when p.pagamento_real_status in ('refunded', 'charged_back') then p.pagamento_real_status
        else coalesce(p.situacao_entrega, case
        when p.pagamento_real_status = 'approved' then 'pago'
        when p.pagamento_teste_id is not null then 'pago_teste' else 'pendente' end) end as situacao
    from public.pedidos p join auth.users u on u.id = p.usuario_id
    where coalesce(p_busca, '') = '' or p.numero::text = btrim(p_busca, '# ')
      or strpos(lower(coalesce(p.endereco->>'nome', '')), lower(p_busca)) > 0
      or strpos(lower(coalesce(u.email, '')), lower(p_busca)) > 0
  ), filtrados as (
    select * from pedidos where coalesce(p_situacao, '') = '' or situacao = p_situacao
  ), pagina as (
    select * from filtrados order by numero desc limit 20 offset greatest(coalesce(p_offset, 0), 0)
  )
  select jsonb_build_object('total', (select count(*) from filtrados),
    'pedidos', coalesce((select jsonb_agg(to_jsonb(p) order by p.numero desc) from pagina p), '[]'::jsonb))
  into resultado;
  return resultado;
end;
$$;

create function public.detalhar_pedido_admin(p_pedido uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare resultado jsonb;
begin
  if not exists (select 1 from public.administradores_pedidos where usuario_id = auth.uid()) then
    raise exception 'Acesso restrito à administração.' using errcode = '42501';
  end if;
  select jsonb_build_object('numero', p.numero, 'endereco', p.endereco, 'itens', p.itens,
    'subtotal', p.subtotal, 'frete', p.frete, 'entrega_local', p.entrega_local, 'email', u.email,
    'situacao_entrega', p.situacao_entrega, 'pagamento_real_status', p.pagamento_real_status,
    'pagamento_teste', p.pagamento_teste_id is not null,
    'pode_cancelar', p.checkout_real_preferencia is null and p.checkout_real_lease is null and p.situacao_entrega is null
      and p.pagamento_teste_id is null)
  into resultado from public.pedidos p join auth.users u on u.id = p.usuario_id where p.id = p_pedido;
  return resultado;
end;
$$;

create function public.atualizar_entrega_admin(p_pedido uuid, p_situacao text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.administradores_pedidos where usuario_id = auth.uid()) then
    raise exception 'Acesso restrito à administração.' using errcode = '42501';
  end if;
  update public.pedidos set situacao_entrega = p_situacao where id = p_pedido and (
    (p_situacao = 'cancelado' and checkout_real_preferencia is null and checkout_real_lease is null
      and situacao_entrega is null and pagamento_teste_id is null)
    or (p_situacao in ('em_producao', 'enviado', 'saiu_para_entrega', 'entregue') and
      pagamento_real_status = 'approved' and situacao_entrega is distinct from 'cancelado')
  );
  return found;
end;
$$;

grant select (usuario_id, numero, situacao_entrega, pagamento_real_id, pagamento_real_status,
  pagamento_real_atualizado_em, checkout_real_preferencia, checkout_real_url, checkout_real_lease, checkout_real_lease_ate)
  on public.pedidos to service_role;
grant update (checkout_real_preferencia, checkout_real_url, checkout_real_lease, checkout_real_lease_ate,
  pagamento_real_id, pagamento_real_status, pagamento_real_atualizado_em) on public.pedidos to service_role;

revoke all on function public.reservar_checkout_real(uuid, uuid, uuid), public.finalizar_checkout_real(uuid, uuid, text, text),
  public.registrar_pagamento_real(uuid, text, text, numeric, text, timestamptz) from public, anon, authenticated;
grant execute on function public.reservar_checkout_real(uuid, uuid, uuid), public.finalizar_checkout_real(uuid, uuid, text, text),
  public.registrar_pagamento_real(uuid, text, text, numeric, text, timestamptz) to service_role;
revoke all on function public.listar_pedidos_admin(text, text, integer), public.detalhar_pedido_admin(uuid),
  public.atualizar_entrega_admin(uuid, text) from public, anon;
grant execute on function public.listar_pedidos_admin(text, text, integer), public.detalhar_pedido_admin(uuid),
  public.atualizar_entrega_admin(uuid, text) to authenticated;

commit;
