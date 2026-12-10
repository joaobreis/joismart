import { createHmac, timingSafeEqual } from 'node:crypto';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).end();
  }

  const {
    MERCADO_PAGO_WEBHOOK_SECRET: segredo, MERCADO_PAGO_TEST_ACCESS_TOKEN: token,
    MERCADO_PAGO_TEST_EMAIL: emailTeste, SUPABASE_SERVICE_ROLE_KEY: chave,
    VITE_SUPABASE_URL: supabaseUrl,
  } = process.env;
  if (!segredo || !token || !emailTeste || !chave || !supabaseUrl) return res.status(503).end();

  const id = req.query?.['data.id'];
  const requestId = req.headers['x-request-id'];
  const assinatura = req.headers['x-signature'];
  if (typeof id !== 'string' || !/^\d{1,24}$/.test(id) ||
      typeof requestId !== 'string' || !requestId || typeof assinatura !== 'string') {
    return res.status(401).end();
  }
  const ts = assinatura.match(/(?:^|,)\s*ts=(\d+)\s*(?=,|$)/)?.[1];
  const v1 = assinatura.match(/(?:^|,)\s*v1=([0-9a-f]{64})\s*(?=,|$)/i)?.[1];
  if (!ts || !v1) return res.status(401).end();
  const manifesto = `id:${id};request-id:${requestId};ts:${ts};`;
  const esperado = createHmac('sha256', segredo).update(manifesto).digest();
  if (!timingSafeEqual(esperado, Buffer.from(v1, 'hex'))) return res.status(401).end();
  if (req.body?.type !== 'payment') return res.status(200).end();

  try {
    const resposta = await fetch(`https://api.mercadopago.com/v1/payments/${id}`, {
      headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000),
    });
    if (!resposta.ok) return res.status(502).end();
    const pagamento = await resposta.json();
    if (pagamento.status !== 'approved' || pagamento.live_mode !== false || pagamento.currency_id !== 'BRL' ||
        typeof pagamento.external_reference !== 'string' ||
        !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(pagamento.external_reference) ||
        !Number.isFinite(pagamento.transaction_amount) || pagamento.transaction_amount <= 0) {
      return res.status(200).end();
    }

    const registro = await fetch(new URL('/rest/v1/rpc/registrar_pagamento_teste', supabaseUrl), {
      method: 'POST',
      headers: { apikey: chave, Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_pedido: pagamento.external_reference, p_pagamento: id,
        p_valor: pagamento.transaction_amount, p_email_teste: emailTeste.trim() }),
      signal: AbortSignal.timeout(8000),
    });
    return res.status(registro.ok ? 200 : 502).end();
  } catch {
    return res.status(502).end();
  }
}
