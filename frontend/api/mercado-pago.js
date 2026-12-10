import { randomUUID } from 'node:crypto';
import { configuracaoReal, idPreferencia, mercadoPago, origemLoja, rpcPagamento, urlCheckoutReal, uuid } from '../server/mercado-pago-real.js';

async function diagnosticar(req, res, config, disponivel) {
  const authorization = req.headers.authorization;
  if (!authorization?.startsWith('Bearer ')) return res.status(401).end();
  const supabase = process.env.VITE_SUPABASE_URL;
  const apikey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!supabase || !apikey) return res.status(503).end();

  try {
    const acesso = await fetch(new URL('/rest/v1/rpc/pode_administrar_pedidos', supabase), {
      headers: { apikey, Authorization: authorization }, signal: AbortSignal.timeout(5000),
    });
    if (acesso.status === 401) return res.status(401).end();
    if (!acesso.ok || await acesso.json() !== true) return res.status(403).end();
    if (!config || process.env.VERCEL_ENV !== 'production') {
      return res.status(200).json({ disponivel, resultado: 'configuracao_incompleta' });
    }

    const perfil = await mercadoPago(config, '/users/me');
    if (!perfil.ok) {
      const resultado = [401, 403].includes(perfil.status) ? 'credencial_recusada' : 'consulta_indisponivel';
      return res.status(200).json({ disponivel, resultado });
    }
    const vendedor = await perfil.json();
    if (!Array.isArray(vendedor.tags)) return res.status(200).json({ disponivel, resultado: 'consulta_indisponivel' });
    const resultado = vendedor.tags.includes('test_user') ? 'conta_teste' :
      String(vendedor.id) === config.vendedor ? 'confirmado' : 'vendedor_divergente';
    return res.status(200).json({ disponivel, resultado });
  } catch {
    return res.status(502).end();
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).end();
  }
  const config = configuracaoReal();
  const disponivel = process.env.VERCEL_ENV === 'production' && process.env.MERCADO_PAGO_REAL_HABILITADO === 'true' && Boolean(config);
  if (req.method === 'GET' && req.query?.diagnostico === '1') return diagnosticar(req, res, config, disponivel);
  if (req.method === 'GET') return res.status(200).json({ disponivel });
  if (!disponivel) return res.status(503).end();

  const authorization = req.headers.authorization;
  if (!authorization?.startsWith('Bearer ')) return res.status(401).end();
  const id = req.body?.pedidoId;
  if (typeof id !== 'string' || !uuid.test(id)) return res.status(400).end();

  try {
    const headers = { apikey: config.apikey, Authorization: authorization };
    const auth = await fetch(new URL('/auth/v1/user', config.supabase), { headers, signal: AbortSignal.timeout(5000) });
    if (!auth.ok) return res.status(401).end();
    const usuario = await auth.json();
    if (!usuario.email_confirmed_at || !usuario.id) return res.status(403).end();
    const emailTeste = process.env.MERCADO_PAGO_TEST_EMAIL?.trim().toLowerCase();
    if (emailTeste && usuario.email?.toLowerCase() === emailTeste) return res.status(403).end();

    const consulta = new URL('/rest/v1/pedidos', config.supabase);
    consulta.searchParams.set('select', 'numero,subtotal,frete,pagamento_teste_id,pagamento_real_status,checkout_real_url,situacao_entrega');
    consulta.searchParams.set('id', `eq.${id}`);
    consulta.searchParams.set('usuario_id', `eq.${usuario.id}`);
    const resposta = await fetch(consulta, { headers, signal: AbortSignal.timeout(5000) });
    if (!resposta.ok) return res.status(502).end();
    const [pedido] = await resposta.json();
    if (!pedido) return res.status(404).end();
    if (pedido.pagamento_teste_id || pedido.situacao_entrega ||
        ['pending', 'approved', 'refunded', 'charged_back'].includes(pedido.pagamento_real_status)) return res.status(409).end();
    const existente = urlCheckoutReal(pedido.checkout_real_url);
    if (existente) {
      const busca = new URLSearchParams({ external_reference: id, sort: 'date_created', criteria: 'desc' });
      const pagamentos = await mercadoPago(config, `/v1/payments/search?${busca}`);
      if (!pagamentos.ok) return res.status(502).end();
      const { results } = await pagamentos.json();
      if (!Array.isArray(results)) return res.status(502).end();
      if (results.some(p => p.external_reference === id && p.live_mode === true && String(p.collector_id) === config.vendedor &&
          ['approved', 'pending', 'in_process', 'authorized', 'refunded', 'charged_back'].includes(p.status))) {
        return res.status(409).end();
      }
      return res.status(200).json({ url: existente });
    }

    const centavos = Math.round(Number(pedido.subtotal) * 100) + Math.round(Number(pedido.frete) * 100);
    if (!Number.isSafeInteger(centavos) || centavos <= 0) return res.status(422).end();
    const lease = randomUUID();
    const reservado = await rpcPagamento(config, 'reservar_checkout_real', { p_pedido: id, p_usuario: usuario.id, p_lease: lease });
    if (reservado !== true) return res.status(409).end();

    const retorno = `${origemLoja}/pedido/${id}?retorno=mercado-pago`;
    const preferencia = await mercadoPago(config, '/checkout/preferences', {
      external_reference: id,
      items: [{ title: `JoiSmart · Pedido #${pedido.numero}`, quantity: 1, currency_id: 'BRL', unit_price: centavos / 100 }],
      back_urls: { success: retorno, failure: retorno, pending: retorno },
      auto_return: 'approved',
    });
    if (!preferencia.ok) return res.status(502).end();
    const checkout = await preferencia.json();
    const url = urlCheckoutReal(checkout.init_point);
    if (!url || !idPreferencia.test(checkout.id) || String(checkout.collector_id) !== config.vendedor) return res.status(502).end();
    const salvo = await rpcPagamento(config, 'finalizar_checkout_real', {
      p_pedido: id, p_lease: lease, p_preferencia: checkout.id, p_url: url,
    });
    return salvo === true ? res.status(200).json({ url }) : res.status(409).end();
  } catch {
    console.error('Checkout Mercado Pago produção: falha ao preparar preferência');
    return res.status(502).end();
  }
}
