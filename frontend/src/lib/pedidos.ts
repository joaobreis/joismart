import { supabase } from './supabase';

export const SITUACOES_PEDIDO = {
  pendente: ['Aguardando pagamento', 'warning'], pago: ['Pago', 'success'], pago_teste: ['Pago (teste)', 'success'],
  em_producao: ['Em produção', 'info'], enviado: ['Enviado', 'info'], saiu_para_entrega: ['Saiu para entrega', 'info'],
  entregue: ['Entregue', 'success'], cancelado: ['Cancelado', 'danger'],
  refunded: ['Pagamento estornado', 'warning'], charged_back: ['Pagamento contestado', 'danger'],
} as const;

export type SituacaoPedido = keyof typeof SITUACOES_PEDIDO;

export function situacaoPedido(pedido: { pagamento_real_status: string | null; pagamento_teste_id: string | null; situacao_entrega: SituacaoPedido | null }): SituacaoPedido {
  if (pedido.pagamento_real_status === 'refunded' || pedido.pagamento_real_status === 'charged_back') return pedido.pagamento_real_status;
  return pedido.situacao_entrega ?? (pedido.pagamento_real_status === 'approved' ? 'pago' : pedido.pagamento_teste_id ? 'pago_teste' : 'pendente');
}

type ItemPedido = { placaId: number; destino1: string; destino2: string };
type EnderecoPedido = {
  nome: string; telefone: string; cep: string; logradouro: string; numero: string;
  complemento: string; bairro: string; cidade: string; uf: string;
};

export async function criarPedido(id: string, itens: ItemPedido[], endereco: EnderecoPedido) {
  const { data, error } = await supabase.rpc('criar_pedido', {
    p_id: id, p_itens: itens, p_endereco: endereco,
  });
  if (error) throw new Error(error.message);
  if (typeof data !== 'string') throw new Error('Não foi possível confirmar a criação do pedido.');
  return data;
}
