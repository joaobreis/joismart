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
  if (!segredo || !token || !emailTeste || !chave || !supabaseUrl) {
    console.error('Webhook Mercado Pago: configuração incompleta');
    return res.status(503).end();
  }

  const id = req.query?.['data.id'];
  const requestId = req.headers['x-request-id'];
  const assinatura = req.headers['x-signature'];
  if (typeof id !== 'string' || !/^\d{1,24}$/.test(id) ||
      typeof requestId !== 'string' || !requestId || typeof assinatura !== 'string') {
    console.warn('Webhook Mercado Pago: dados de autenticação ausentes ou inválidos');
    return res.status(401).end();
  }
  const ts = assinatura.match(/(?:^|,)\s*ts=(\d+)\s*(?=,|$)/)?.[1];
  const v1 = assinatura.match(/(?:^|,)\s*v1=([0-9a-f]{64})\s*(?=,|$)/i)?.[1];
  if (!ts || !v1) {
    console.warn('Webhook Mercado Pago: formato de assinatura inválido');
    return res.status(401).end();
  }
  const manifesto = `id:${id};request-id:${requestId};ts:${ts};`;
  const esperado = createHmac('sha256', segredo).update(manifesto).digest();
  if (!timingSafeEqual(esperado, Buffer.from(v1, 'hex'))) {
    console.warn('Webhook Mercado Pago: assinatura divergente');
    return res.status(401).end();
  }
  if (req.body?.type !== 'payment') {
    console.info('Webhook Mercado Pago: tópico diferente de payment', { pagamentoId: id });
    return res.status(200).end();
  }

  let etapa = 'consulta ao Mercado Pago';
  try {
    const resposta = await fetch(`https://api.mercadopago.com/v1/payments/${id}`, {
      headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000),
    });
    if (!resposta.ok) {
      console.error('Webhook Mercado Pago: consulta de pagamento falhou', { pagamentoId: id, http: resposta.status });
      return res.status(502).end();
    }
    const pagamento = await resposta.json();
    const verificacoes = {
      aprovado: pagamento.status === 'approved',
      moedaBRL: pagamento.currency_id === 'BRL',
      referenciaValida: typeof pagamento.external_reference === 'string' &&
        /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(pagamento.external_reference),
      valorPositivo: Number.isFinite(pagamento.transaction_amount) && pagamento.transaction_amount > 0,
    };
    if (!Object.values(verificacoes).every(Boolean)) {
      console.warn('Webhook Mercado Pago: pagamento ignorado', { pagamentoId: id, ...verificacoes });
      return res.status(200).end();
    }

    if (pagamento.live_mode !== false) {
      // Checkout Pro pode usar uma conta vendedora de teste em uma operação com live_mode diferente de false.
      etapa = 'verificação do vendedor de teste';
      const perfil = await fetch('https://api.mercadopago.com/users/me', {
        headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000),
      });
      if (!perfil.ok) {
        console.error('Webhook Mercado Pago: não foi possível verificar o ambiente do vendedor',
          { pagamentoId: id, http: perfil.status });
        return res.status(502).end();
      }
      const vendedor = await perfil.json();
      const vendedorConfere = Number.isSafeInteger(vendedor.id) && vendedor.id === pagamento.collector_id;
      const vendedorDeTeste = Array.isArray(vendedor.tags) && vendedor.tags.includes('test_user');
      if (!vendedorConfere || !vendedorDeTeste) {
        console.warn('Webhook Mercado Pago: ambiente de teste não confirmado',
          { pagamentoId: id, vendedorConfere, vendedorDeTeste });
        return res.status(200).end();
      }
      console.info('Webhook Mercado Pago: ambiente confirmado pelo perfil do vendedor de teste', { pagamentoId: id });
    }

    etapa = 'registro no Supabase';
    const registro = await fetch(new URL('/rest/v1/rpc/registrar_pagamento_teste', supabaseUrl), {
      method: 'POST',
      headers: { apikey: chave, Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_pedido: pagamento.external_reference, p_pagamento: id,
        p_valor: pagamento.transaction_amount, p_email_teste: emailTeste.trim() }),
      signal: AbortSignal.timeout(8000),
    });
    if (!registro.ok) {
      console.error('Webhook Mercado Pago: registro no Supabase falhou', { pagamentoId: id, http: registro.status });
      return res.status(502).end();
    }
    const registrado = await registro.json();
    if (registrado === true) {
      console.info('Webhook Mercado Pago: pagamento de teste registrado', { pagamentoId: id });
    } else {
      console.warn('Webhook Mercado Pago: pedido não atualizado pelo Supabase', { pagamentoId: id });
    }
    return res.status(200).end();
  } catch {
    console.error('Webhook Mercado Pago: falha ao processar notificação', { pagamentoId: id, etapa });
    return res.status(502).end();
  }
}
