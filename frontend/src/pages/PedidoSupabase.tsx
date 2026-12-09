import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Layout from '../components/site/Layout';
import Badge from '../components/ui/Badge';
import { brl, nomePlaca } from '../lib/loja';
import { imgPlaca } from '../lib/placas-img';
import { supabase } from '../lib/supabase';

interface Pedido {
  numero: number;
  subtotal: number;
  frete: number;
  itens: { codigo: string; nome: string; cor: string | null }[];
}

export default function PedidoSupabase({ id }: { id: string }) {
  const [pedido, setPedido] = useState<Pedido | null>();
  const [erro, setErro] = useState('');

  useEffect(() => {
    const controle = new AbortController();
    void (async () => {
      const { data, error } = await supabase.from('pedidos')
        .select('numero, subtotal, frete, itens')
        .eq('id', id)
        .abortSignal(controle.signal)
        .maybeSingle<Pedido>();
      if (controle.signal.aborted) return;
      if (error) setErro('Não foi possível carregar o pedido.');
      setPedido(data);
    })();
    return () => controle.abort();
  }, [id]);

  return (
    <Layout>
      <div className="mx-auto max-w-3xl px-4 py-8 md:py-12">
        <Link to="/meus-pedidos" className="nav-item">Meus pedidos</Link>
        {pedido === undefined && <p role="status">Carregando pedido…</p>}
        {pedido === null && <p>{erro || 'Pedido não encontrado.'}</p>}
        {pedido && (
          <div className="cartao mt-4 flex flex-col gap-4 p-5">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="vitrine-sub">Pedido #{pedido.numero}</h1>
              <Badge variant="warning" dot>Aguardando pagamento</Badge>
            </div>
            {pedido.itens.map((item, indice) => (
              <div key={indice} className="flex items-center gap-3">
                <img src={imgPlaca(item.codigo)} alt="" className="placa-img h-14 w-14 object-contain" />
                <span>{nomePlaca({ NOME: item.nome, COR: item.cor })}</span>
              </div>
            ))}
            <p>Frete {pedido.frete === 0 ? 'grátis' : brl(pedido.frete)}</p>
            <p className="font-semibold">Total {brl(pedido.subtotal + pedido.frete)}</p>
            <p>O pagamento online ainda não está disponível para este pedido.</p>
          </div>
        )}
      </div>
    </Layout>
  );
}
