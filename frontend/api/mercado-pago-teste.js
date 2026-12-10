async function sincronizarPagamento({ id, totalCentavos, token, emailTeste, supabaseUrl, res }) {
  const chave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!chave) return res.status(503).end();

  const busca = new URL('https://api.mercadopago.com/v1/payments/search');
  busca.searchParams.set('external_reference', id);
  busca.searchParams.set('status', 'approved');
  busca.searchParams.set('sort', 'date_approved');
  busca.searchParams.set('criteria', 'desc');
  const headers = { Authorization: `Bearer ${token}` };
  const pagamentos = await fetch(busca, { headers, signal: AbortSignal.timeout(5000) });
  if (!pagamentos.ok) {
    console.error('Sincronização de pagamento de teste: busca falhou', { http: pagamentos.status });
    return res.status(502).end();
  }
  const { results } = await pagamentos.json();
  const pagamento = results.find(item => item.external_reference === id && item.status === 'approved' &&
    item.currency_id === 'BRL' && Number.isFinite(item.transaction_amount) &&
    Math.round(item.transaction_amount * 100) === totalCentavos && /^\d{1,24}$/.test(String(item.id)));
  if (!pagamento) return res.status(200).json({ pago: false });

  if (pagamento.live_mode !== false) {
    const perfil = await fetch('https://api.mercadopago.com/users/me', { headers, signal: AbortSignal.timeout(5000) });
    if (!perfil.ok) return res.status(502).end();
    const vendedor = await perfil.json();
    if (!Number.isSafeInteger(vendedor.id) || vendedor.id !== pagamento.collector_id ||
        !Array.isArray(vendedor.tags) || !vendedor.tags.includes('test_user')) {
      return res.status(200).json({ pago: false });
    }
  }

  const registro = await fetch(new URL('/rest/v1/rpc/registrar_pagamento_teste', supabaseUrl), {
    method: 'POST',
    headers: { apikey: chave, Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_pedido: id, p_pagamento: String(pagamento.id),
      p_valor: pagamento.transaction_amount, p_email_teste: emailTeste.trim() }),
    signal: AbortSignal.timeout(5000),
  });
  if (!registro.ok) return res.status(502).end();
  const pago = await registro.json() === true;
  if (pago) console.info('Sincronização de pagamento de teste: pagamento registrado', { pagamentoId: String(pagamento.id) });
  return res.status(200).json({ pago });
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).end();
  }

  const { MERCADO_PAGO_TEST_ACCESS_TOKEN: token, MERCADO_PAGO_TEST_EMAIL: emailTeste,
    VITE_SUPABASE_URL: supabaseUrl, VITE_SUPABASE_PUBLISHABLE_KEY: apikey } = process.env;
  const authorization = req.headers.authorization;
  if (!authorization?.startsWith('Bearer ')) return res.status(401).end();
  if (!token || !emailTeste || !supabaseUrl || !apikey) {
    return req.method === 'GET' ? res.status(200).json({ disponivel: false }) : res.status(503).end();
  }

  try {
    const headers = { apikey, Authorization: authorization };
    const auth = await fetch(new URL('/auth/v1/user', supabaseUrl), { headers, signal: AbortSignal.timeout(8000) });
    if (!auth.ok) return res.status(401).end();
    const usuario = await auth.json();
    const autorizado = Boolean(usuario.email_confirmed_at) &&
      usuario.email?.toLowerCase() === emailTeste.trim().toLowerCase();
    if (req.method === 'GET') return res.status(200).json({ disponivel: autorizado });
    if (!autorizado) return res.status(403).end();

    const id = req.body?.pedidoId;
    if (typeof id !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) {
      return res.status(400).end();
    }
    const consulta = new URL('/rest/v1/pedidos', supabaseUrl);
    consulta.searchParams.set('select', 'numero,subtotal,frete,pagamento_teste_id');
    consulta.searchParams.set('id', 'eq.' + id);
    consulta.searchParams.set('usuario_id', 'eq.' + usuario.id);
    const resposta = await fetch(consulta, { headers, signal: AbortSignal.timeout(8000) });
    if (!resposta.ok) return res.status(502).end();
    const [pedido] = await resposta.json();
    if (!pedido) return res.status(404).end();
    const sincronizar = req.body?.acao === 'sincronizar';
    if (pedido.pagamento_teste_id) {
      return sincronizar ? res.status(200).json({ pago: true }) : res.status(409).end();
    }

    const totalCentavos = Math.round(Number(pedido.subtotal) * 100) + Math.round(Number(pedido.frete) * 100);
    if (!Number.isSafeInteger(totalCentavos) || totalCentavos <= 0) return res.status(422).end();
    if (sincronizar) return await sincronizarPagamento({ id, totalCentavos, token, emailTeste, supabaseUrl, res });
    const retorno = 'https://joismart.com.br/pedido/' + id;
    const preferencia = await fetch('https://api.mercadopago.com/checkout/preferences', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        external_reference: id,
        items: [{ title: 'JoiSmart · Pedido de teste #' + pedido.numero, quantity: 1, currency_id: 'BRL', unit_price: totalCentavos / 100 }],
        back_urls: { success: retorno, pending: retorno, failure: retorno },
      }),
      signal: AbortSignal.timeout(12000),
    });
    if (!preferencia.ok) return res.status(502).end();

    const checkout = await preferencia.json();
    const url = new URL(checkout.sandbox_init_point);
    if (url.protocol !== 'https:' || url.username || url.password ||
        !['sandbox.mercadopago.com.br', 'sandbox.mercadopago.com'].includes(url.hostname)) {
      return res.status(502).end();
    }
    return res.status(200).json({ url: url.href });
  } catch {
    return res.status(502).end();
  }
}
