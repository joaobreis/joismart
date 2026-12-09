begin;

create table public.pedidos (
  id uuid primary key,
  numero bigint generated always as identity unique not null,
  usuario_id uuid not null references auth.users(id) on delete restrict,
  criado_em timestamptz not null default now(),
  endereco jsonb not null,
  itens jsonb not null,
  quantidade integer not null check (quantidade > 0),
  subtotal numeric(12,2) not null check (subtotal > 0),
  frete numeric(12,2) not null check (frete >= 0),
  entrega_local boolean not null
);

create index pedidos_usuario_criado_idx on public.pedidos (usuario_id, criado_em desc, numero desc);
alter table public.pedidos enable row level security;
revoke all on public.pedidos from public, anon, authenticated;
grant select on public.pedidos to authenticated;
create policy pedidos_proprios on public.pedidos
  for select to authenticated using (usuario_id = (select auth.uid()));

create function public.criar_pedido(p_id uuid, p_itens jsonb, p_endereco jsonb)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  cliente uuid := auth.uid();
  cep text := p_endereco->>'cep';
  qtd integer;
  unidade numeric;
  combo numeric;
  frete_base numeric;
  frete_adicional numeric;
  entrega_local boolean;
  entrada jsonb;
  placa public.placas%rowtype;
  destino1 text;
  destino2 text;
  itens_validados jsonb := '[]'::jsonb;
  pedido_id uuid;
begin
  if cliente is null or p_id is null then
    raise exception 'Entre na sua conta para criar o pedido.';
  end if;

  select id into pedido_id from public.pedidos where id = p_id and usuario_id = cliente;
  if found then return pedido_id; end if;

  if jsonb_typeof(p_itens) is distinct from 'array' then
    raise exception 'Informe os itens do pedido.';
  end if;
  qtd := jsonb_array_length(p_itens);
  if qtd not between 1 and 360 then
    raise exception 'Quantidade de plaquinhas inválida.';
  end if;

  if coalesce(cep, '') !~ '^[0-9]{8}$'
     or coalesce(p_endereco->>'telefone', '') !~ '^[0-9]{10,11}$'
     or coalesce(p_endereco->>'uf', '') !~ '^[A-Za-z]{2}$'
     or length(btrim(coalesce(p_endereco->>'nome', ''))) not between 1 and 120
     or length(btrim(coalesce(p_endereco->>'logradouro', ''))) not between 1 and 160
     or length(btrim(coalesce(p_endereco->>'numero', ''))) not between 1 and 20
     or length(btrim(coalesce(p_endereco->>'bairro', ''))) not between 1 and 80
     or length(btrim(coalesce(p_endereco->>'cidade', ''))) not between 1 and 80
     or length(coalesce(p_endereco->>'complemento', '')) > 80 then
    raise exception 'Confira os dados de entrega.';
  end if;

  for entrada in select value from jsonb_array_elements(p_itens) loop
    select * into placa from public.placas
    where id = (entrada->>'placaId')::bigint and ativo;
    if not found then raise exception 'Uma plaquinha não está mais disponível.'; end if;

    destino1 := btrim(coalesce(entrada->>'destino1', ''));
    destino2 := btrim(coalesce(entrada->>'destino2', ''));
    if not (case upper(placa.tipo_destino)
      when 'GOOGLE' then length(destino1) <= 300 and destino1 ~* '^https?://[^[:space:]]{3,}$'
      when 'CARDAPIO' then length(destino1) <= 300 and destino1 ~* '^https?://[^[:space:]]{3,}$'
      when 'INSTAGRAM' then destino1 ~ '^@?[A-Za-z0-9._]{1,30}$'
      when 'PIX' then length(destino1) between 4 and 77 and length(destino2) between 1 and 120
      when 'WIFI' then length(destino1) between 1 and 32 and length(destino2) between 8 and 63
      else false end) then
      raise exception 'Confira o destino de cada plaquinha.';
    end if;

    itens_validados := itens_validados || jsonb_build_object(
      'codigo', placa.codigo, 'nome', placa.nome, 'cor', placa.cor,
      'tipo', upper(placa.tipo_destino), 'destino1', destino1,
      'destino2', case when upper(placa.tipo_destino) in ('PIX', 'WIFI') then nullif(destino2, '') end
    );
  end loop;

  select
    max(valor::numeric) filter (where chave = 'PRECO_UNIT'),
    max(valor::numeric) filter (where chave = 'PRECO_COMBO3'),
    max(valor::numeric) filter (where chave = 'FRETE_BASE'),
    max(valor::numeric) filter (where chave = 'FRETE_POR_PLACA')
  into unidade, combo, frete_base, frete_adicional
  from public.config where chave in ('PRECO_UNIT','PRECO_COMBO3','FRETE_BASE','FRETE_POR_PLACA');

  entrega_local := cep::integer between 89200000 and 89239999;
  if unidade is null or unidade <= 0 or combo is null or combo <= 0
     or (not entrega_local and (frete_base is null or frete_adicional is null
                               or frete_base < 0 or frete_adicional < 0)) then
    raise exception 'Os preços da loja estão indisponíveis.';
  end if;

  insert into public.pedidos (id, usuario_id, endereco, itens, quantidade, subtotal, frete, entrega_local)
  values (p_id, cliente, jsonb_build_object(
    'nome', btrim(p_endereco->>'nome'), 'telefone', p_endereco->>'telefone',
    'cep', cep, 'logradouro', btrim(p_endereco->>'logradouro'), 'numero', btrim(p_endereco->>'numero'),
    'bairro', btrim(p_endereco->>'bairro'), 'cidade', btrim(p_endereco->>'cidade'),
    'uf', upper(p_endereco->>'uf'), 'complemento', btrim(p_endereco->>'complemento')
  ), itens_validados, qtd, round((qtd / 3) * combo + (qtd % 3) * unidade, 2),
  case when entrega_local then 0 else round(frete_base + frete_adicional * (qtd - 1), 2) end, entrega_local)
  on conflict (id) do nothing;

  select id into pedido_id from public.pedidos where id = p_id and usuario_id = cliente;
  if pedido_id is null then raise exception 'Não foi possível criar o pedido.'; end if;
  return pedido_id;
end;
$$;

revoke all on function public.criar_pedido(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.criar_pedido(uuid, jsonb, jsonb) to authenticated;
commit;
