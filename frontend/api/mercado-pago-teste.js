import { createHmac, timingSafeEqual } from 'node:crypto';

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const idPagamento = /^\d{1,24}$/;
const origem = 'https://joismart.com.br';

const assinarRetorno = (id, expira, segredo) => createHmac('sha256', segredo)
  .update(`checkout-teste:${id}:${expira}`).digest();

function retornoValido(id, expira, assinatura, segredo) {
  return typeof id === 'string' && uuid.test(id) && typeof expira === 'string' && /^\d{13}$/.test(expira) &&
    Number(expira) >= Date.now() && typeof assinatura === 'string' && /^[0-9a-f]{64}$/.test(assinatura) &&
    timingSafeEqual(assinarRetorno(id, expira, segredo), Buffer.from(assinatura, 'hex'));
}

async function recuperarRetorno(req, res, { id, token, totalCentavos }) {
  const { preferenciaId, pagamentoId } = req.body;
  const segredo = process.env.MERCADO_PAGO_WEBHOOK_SECRET;
  if (!segredo) return res.status(503).end();
  if (typeof pagamentoId !== 'string' || !idPagamento.test(pagamentoId) ||
      typeof preferenciaId !== 'string' || !/^\d{1,24}-[0-9a-f-]{36}$/i.test(preferenciaId)) {
    return res.status(400).end();
  }
  const opcoes = { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000) };
  const [checkout, operacao] = await Promise.all([
    fetch(`https://api.mercadopago.com/checkout/preferences/${preferenciaId}`, opcoes),
    fetch(`https://api.mercadopago.com/v1/payments/${pagamentoId}`, opcoes),
  ]);
  if (!checkout.ok || !operacao.ok) return res.status(502).end();
  const [preferencia, pagamento] = await Promise.all([checkout.json(), operacao.json()]);
  if (preferencia.id !== preferenciaId || preferencia.external_reference !== id ||
      String(pagamento.id) !== pagamentoId || pagamento.external_reference !== id ||
      pagamento.status !== 'approved' || pagamento.currency_id !== 'BRL' ||
      Math.round(pagamento.transaction_amount * 100) !== totalCentavos ||
      !Number.isSafeInteger(preferencia.collector_id) || preferencia.collector_id !== pagamento.collector_id) {
    return res.status(404).end();
  }
  const url = new URL(preferencia.back_urls?.success);
  if (url.origin !== origem || url.pathname !== '/api/mercado-pago-teste' || url.username || url.password ||
      url.searchParams.get('retorno') !== '1' || url.searchParams.get('pedido') !== id ||
      !retornoValido(id, url.searchParams.get('expira'), url.searchParams.get('assinatura'), segredo)) {
    return res.status(410).end();
  }
  url.searchParams.set('payment_id', pagamentoId);
  return res.status(200).json({ url: url.href });
}

async function sincronizarPagamento({ id, totalCentavos, token, emailTeste, supabaseUrl, pagamentoId }) {
  const chave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!chave) throw new Error('Credencial de servidor indisponível');

  const busca = new URL('https://api.mercadopago.com/v1/payments/search');
  busca.searchParams.set('external_reference', id);
  busca.searchParams.set('status', 'approved');
  busca.searchParams.set('sort', 'date_approved');
  busca.searchParams.set('criteria', 'desc');
  const headers = { Authorization: `Bearer ${token}` };
  const pagamentos = await fetch(pagamentoId ? `https://api.mercadopago.com/v1/payments/${pagamentoId}` : busca,
    { headers, signal: AbortSignal.timeout(5000) });
  if (!pagamentos.ok) {
    console.error('Sincronização de pagamento de teste: busca falhou', { http: pagamentos.status });
    throw new Error('Consulta ao Mercado Pago indisponível');
  }
  const resposta = await pagamentos.json();
  const resultados = pagamentoId ? [resposta] : resposta.results;
  const pagamento = resultados.find(item => item.external_reference === id && item.status === 'approved' &&
    item.currency_id === 'BRL' && Number.isFinite(item.transaction_amount) &&
    Math.round(item.transaction_amount * 100) === totalCentavos && idPagamento.test(String(item.id)) &&
    (!pagamentoId || String(item.id) === pagamentoId));
  if (!pagamento) return false;

  if (pagamento.live_mode !== false) {
    const perfil = await fetch('https://api.mercadopago.com/users/me', { headers, signal: AbortSignal.timeout(5000) });
    if (!perfil.ok) throw new Error('Perfil do vendedor indisponível');
    const vendedor = await perfil.json();
    if (!Number.isSafeInteger(vendedor.id) || vendedor.id !== pagamento.collector_id ||
        !Array.isArray(vendedor.tags) || !vendedor.tags.includes('test_user')) {
      return false;
    }
  }

  const registro = await fetch(new URL('/rest/v1/rpc/registrar_pagamento_teste', supabaseUrl), {
    method: 'POST',
    headers: { apikey: chave, Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_pedido: id, p_pagamento: String(pagamento.id),
      p_valor: pagamento.transaction_amount, p_email_teste: emailTeste.trim() }),
    signal: AbortSignal.timeout(5000),
  });
  if (!registro.ok) throw new Error('Registro no Supabase indisponível');
  const pago = await registro.json() === true;
  if (pago) console.info('Sincronização de pagamento de teste: pagamento registrado', { pagamentoId: String(pagamento.id) });
  return pago;
}

async function voltarDoCheckout(req, res, { token, emailTeste, supabaseUrl }) {
  const { pedido: id, expira, assinatura, payment_id: pagamentoId } = req.query;
  const segredo = process.env.MERCADO_PAGO_WEBHOOK_SECRET;
  const chave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (!segredo || !chave || !token || !emailTeste || !supabaseUrl) return res.status(503).end();
  if (!retornoValido(id, expira, assinatura, segredo)) {
    return res.status(403).end('Link de retorno inválido ou expirado. Acesse seu pedido pelo JoiSmart.');
  }

  const consulta = new URL('/rest/v1/pedidos', supabaseUrl);
  consulta.searchParams.set('select', 'subtotal,frete,pagamento_teste_id');
  consulta.searchParams.set('id', `eq.${id}`);
  let pago = false;
  let indisponivel = false;
  try {
    const resposta = await fetch(consulta, {
      headers: { apikey: chave, Authorization: `Bearer ${chave}` }, signal: AbortSignal.timeout(5000),
    });
    if (!resposta.ok) throw new Error('Pedido indisponível');
    const [pedido] = await resposta.json();
    if (!pedido) return res.status(404).end();
    pago = Boolean(pedido.pagamento_teste_id) || await sincronizarPagamento({
      id, token, emailTeste, supabaseUrl,
      totalCentavos: Math.round(Number(pedido.subtotal) * 100) + Math.round(Number(pedido.frete) * 100),
      pagamentoId: typeof pagamentoId === 'string' && idPagamento.test(pagamentoId) ? pagamentoId : undefined,
    });
  } catch {
    indisponivel = true;
    console.error('Retorno do checkout de teste: verificação indisponível');
  }
  const status = pago ? 'Pago (teste)' : indisponivel ? 'Não foi possível verificar agora' : 'Aguardando pagamento';
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'");
  return res.status(indisponivel ? 502 : 200).end(`<!doctype html><html lang="pt-BR"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1"><title>${status} | JoiSmart</title>
    <style>body{font:1rem system-ui;background:#fafafb;color:#20182e;margin:0;padding:2rem 1rem}main{max-width:29rem;margin:3rem auto;background:white;border:1px solid #ececef;border-radius:1rem;padding:1.5rem}a{color:#563395}</style>
    <main><p>JoiSmart</p><h1>${status}</h1><a href="/pedido/${id}">Ver detalhes do pedido</a></main></html>`);
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).end();
  }

  const { MERCADO_PAGO_TEST_ACCESS_TOKEN: token, MERCADO_PAGO_TEST_EMAIL: emailTeste,
    VITE_SUPABASE_URL: supabaseUrl, VITE_SUPABASE_PUBLISHABLE_KEY: apikey } = process.env;
  if (req.method === 'GET' && req.query?.retorno === '1') {
    return voltarDoCheckout(req, res, { token, emailTeste, supabaseUrl });
  }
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
    if (typeof id !== 'string' || !uuid.test(id)) {
      return res.status(400).end();
    }
    const consulta = new URL('/rest/v1/pedidos', supabaseUrl);
    consulta.searchParams.set('select', 'numero,subtotal,frete,pagamento_teste_id,checkout_real_preferencia');
    consulta.searchParams.set('id', 'eq.' + id);
    consulta.searchParams.set('usuario_id', 'eq.' + usuario.id);
    const resposta = await fetch(consulta, { headers, signal: AbortSignal.timeout(8000) });
    if (!resposta.ok) return res.status(502).end();
    const [pedido] = await resposta.json();
    if (!pedido) return res.status(404).end();
    if (pedido.checkout_real_preferencia) return res.status(409).end();
    const totalCentavos = Math.round(Number(pedido.subtotal) * 100) + Math.round(Number(pedido.frete) * 100);
    if (!Number.isSafeInteger(totalCentavos) || totalCentavos <= 0) return res.status(422).end();
    if (req.body?.acao === 'recuperar-retorno') return await recuperarRetorno(req, res, { id, token, totalCentavos });
    const sincronizar = req.body?.acao === 'sincronizar';
    if (pedido.pagamento_teste_id) {
      return sincronizar ? res.status(200).json({ pago: true }) : res.status(409).end();
    }

    if (sincronizar) {
      const pago = await sincronizarPagamento({ id, totalCentavos, token, emailTeste, supabaseUrl });
      return res.status(200).json({ pago });
    }
    const segredo = process.env.MERCADO_PAGO_WEBHOOK_SECRET;
    if (!segredo) return res.status(503).end();
    const expira = String(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const retorno = new URL('/api/mercado-pago-teste', origem);
    retorno.search = new URLSearchParams({ retorno: '1', pedido: id, expira,
      assinatura: assinarRetorno(id, expira, segredo).toString('hex') }).toString();
    const preferencia = await fetch('https://api.mercadopago.com/checkout/preferences', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        external_reference: id,
        items: [{ title: 'JoiSmart · Pedido de teste #' + pedido.numero, quantity: 1, currency_id: 'BRL', unit_price: totalCentavos / 100 }],
        back_urls: { success: retorno.href, pending: retorno.href, failure: retorno.href },
        auto_return: 'approved',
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
