import { createHmac, timingSafeEqual } from 'node:crypto';
import { configuracaoReal, idMercadoPago, idPreferencia, mercadoPago, rpcPagamento, uuid } from '../server/mercado-pago-real.js';

const situacoes = new Map([
  ['pending', 'pending'], ['in_process', 'pending'], ['approved', 'approved'], ['rejected', 'rejected'],
  ['cancelled', 'cancelled'], ['refunded', 'refunded'], ['charged_back', 'charged_back'],
]);

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).end();
  }
  const config = configuracaoReal();
  if (!config || process.env.VERCEL_ENV !== 'production') return res.status(503).end();

  const id = req.query?.['data.id'];
  const requestId = req.headers['x-request-id'];
  const assinatura = req.headers['x-signature'];
  if (typeof id !== 'string' || !idMercadoPago.test(id) ||
      typeof requestId !== 'string' || !requestId || typeof assinatura !== 'string') return res.status(401).end();
  const ts = assinatura.match(/(?:^|,)\s*ts=(\d+)\s*(?=,|$)/)?.[1];
  const v1 = assinatura.match(/(?:^|,)\s*v1=([0-9a-f]{64})\s*(?=,|$)/i)?.[1];
  if (!ts || !v1) return res.status(401).end();
  const hmac = createHmac('sha256', config.assinatura).update(`id:${id};request-id:${requestId};ts:${ts};`).digest();
  if (!timingSafeEqual(hmac, Buffer.from(v1, 'hex'))) return res.status(401).end();
  if (req.body?.type !== 'payment') return res.status(200).end();

  try {
    const resposta = await mercadoPago(config, `/v1/payments/${id}`);
    if (!resposta.ok) return res.status(502).end();
    const pagamento = await resposta.json();
    const situacao = situacoes.get(pagamento.status);
    const referencia = pagamento.external_reference;
    const ordemId = String(pagamento.order?.id ?? '');
    if (String(pagamento.id) !== id || pagamento.live_mode !== true || String(pagamento.collector_id) !== config.vendedor ||
        pagamento.currency_id !== 'BRL' || !uuid.test(referencia ?? '') || !situacao || !idMercadoPago.test(ordemId) ||
        !Number.isFinite(pagamento.transaction_amount) || pagamento.transaction_amount <= 0 ||
        !Number.isFinite(Date.parse(pagamento.date_last_updated))) return res.status(200).end();

    const respostaOrdem = await mercadoPago(config, `/merchant_orders/${ordemId}`);
    if (!respostaOrdem.ok) return res.status(502).end();
    const ordem = await respostaOrdem.json();
    if (String(ordem.id) !== ordemId || ordem.external_reference !== referencia ||
        !idPreferencia.test(ordem.preference_id ?? '')) return res.status(200).end();

    const atualizado = await rpcPagamento(config, 'registrar_pagamento_real', {
      p_pedido: referencia, p_preferencia: ordem.preference_id, p_pagamento: id, p_valor: pagamento.transaction_amount,
      p_status: situacao, p_atualizado_em: pagamento.date_last_updated,
    });
    console.info('Webhook Mercado Pago produção', { pagamentoId: id, situacao, atualizado: atualizado === true });
    return res.status(200).end();
  } catch {
    console.error('Webhook Mercado Pago produção: falha ao verificar ou registrar pagamento', { pagamentoId: id });
    return res.status(502).end();
  }
}
