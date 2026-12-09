import { executeServerFunctionMitra, executePublicServerFunctionMitra } from 'mitra-interactions-sdk';
import { getMitraErrorMessage } from './utils';
import { SF } from './sf-ids';
import { supabase } from './supabase';

const PROJECT_ID = Number(import.meta.env.VITE_MITRA_PROJECT_ID);
const CONFIG_CATALOGO = [
  'PRECO_UNIT',
  'PRECO_COMBO3',
  'JUROS_4X',
  'JUROS_5X',
  'JUROS_6X',
  'PAGAMENTO_MODO',
];

function normalizar(output: unknown): any {
  let out: any = output;
  if (typeof out === 'string') {
    try { out = JSON.parse(out); } catch { /* texto */ }
  }
  return out;
}

export async function chamar(serverFunctionId: number, input: Record<string, unknown> = {}): Promise<any> {
  const res: any = await executeServerFunctionMitra({ projectId: PROJECT_ID, serverFunctionId, input });
  const r = res?.result ?? res;
  if (r?.executionStatus === 'FAILED') throw new Error(getMitraErrorMessage(r?.error) || 'Falha na operação');
  const out = normalizar(r?.output);
  if (out && typeof out === 'object' && !Array.isArray(out) && typeof out.error === 'string') throw new Error(out.error);
  return out;
}

export async function linhas(serverFunctionId: number, input: Record<string, unknown> = {}): Promise<any[]> {
  const out = await chamar(serverFunctionId, input);
  return Array.isArray(out?.rows) ? out.rows : [];
}

export async function linhasPublicas(serverFunctionId: number, input: Record<string, unknown> = {}): Promise<any[]> {
  if (serverFunctionId === SF.pub_catalogo) {
    const [placas, config] = await Promise.all([
      supabase.from('placas')
        .select('id, codigo, nome, tipo_destino, frase, descricao, imagem, cor, ordem')
        .eq('ativo', true)
        .order('ordem'),
      supabase.from('config').select('chave, valor').in('chave', CONFIG_CATALOGO),
    ]);

    if (placas.error) throw placas.error;
    if (config.error) throw config.error;

    const configuracao = Object.fromEntries(config.data.map(({ chave, valor }) => [chave, valor]));
    return placas.data.map((placa) => ({
      ...configuracao,
      ID: placa.id,
      CODIGO: placa.codigo,
      NOME: placa.nome,
      TIPO_DESTINO: placa.tipo_destino,
      FRASE: placa.frase,
      DESCRICAO: placa.descricao,
      IMAGEM: placa.imagem,
      COR: placa.cor,
      ORDEM: placa.ordem,
    }));
  }

  const res: any = await executePublicServerFunctionMitra({ projectId: PROJECT_ID, serverFunctionId, input });
  if (res?.status === 'FAILED') throw new Error(getMitraErrorMessage(res?.error) || 'Falha ao carregar');
  const out = normalizar(res?.output);
  return Array.isArray(out?.rows) ? out.rows : [];
}
