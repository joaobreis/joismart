import { supabase } from './supabase';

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
