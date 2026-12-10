export const origemLoja = 'https://joismart.com.br';
export const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const idMercadoPago = /^\d{1,24}$/;
export const idPreferencia = /^\d{1,24}-[0-9a-f-]{36}$/i;

export function configuracaoReal() {
  const {
    MERCADO_PAGO_ACCESS_TOKEN: token, MERCADO_PAGO_WEBHOOK_SECRET_PRODUCAO: assinatura,
    MERCADO_PAGO_VENDEDOR_ID: vendedor, SUPABASE_SERVICE_ROLE_KEY: chave,
    VITE_SUPABASE_URL: supabase, VITE_SUPABASE_PUBLISHABLE_KEY: apikey,
  } = process.env;
  if (!token || !assinatura || !vendedor || !idMercadoPago.test(vendedor) || !chave || !supabase || !apikey) return null;
  return { token, assinatura, vendedor, chave, supabase, apikey };
}

export function urlCheckoutReal(valor) {
  if (typeof valor !== 'string') return null;
  try {
    const url = new URL(valor);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port &&
      ['www.mercadopago.com.br', 'mercadopago.com.br', 'www.mercadopago.com', 'mercadopago.com'].includes(url.hostname)
      ? url.href : null;
  } catch { return null; }
}

export function mercadoPago(config, caminho, corpo) {
  return fetch(`https://api.mercadopago.com${caminho}`, {
    method: corpo ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${config.token}`, ...(corpo && { 'Content-Type': 'application/json' }) },
    body: corpo && JSON.stringify(corpo),
    signal: AbortSignal.timeout(7000),
  });
}

export async function rpcPagamento(config, funcao, parametros) {
  const resposta = await fetch(new URL(`/rest/v1/rpc/${funcao}`, config.supabase), {
    method: 'POST',
    headers: { apikey: config.chave, Authorization: `Bearer ${config.chave}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(parametros),
    signal: AbortSignal.timeout(7000),
  });
  if (!resposta.ok) throw new Error(`Supabase ${funcao} HTTP ${resposta.status}`);
  return resposta.json();
}
