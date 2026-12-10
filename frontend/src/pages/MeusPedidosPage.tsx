import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Package } from 'lucide-react';
import Layout from '../components/site/Layout';
import Badge from '../components/ui/Badge';
import { brl } from '../lib/loja';
import { supabase } from '../lib/supabase';
import { SITUACOES_PEDIDO, situacaoPedido } from '../lib/pedidos';
import type { SituacaoPedido } from '../lib/pedidos';

interface Pedido {
  id: string; numero: number; criado_em: string; subtotal: number; frete: number;
  quantidade: number; entrega_local: boolean; pagamento_teste_id: string | null;
  pagamento_real_status: string | null; situacao_entrega: SituacaoPedido | null;
}
const POR_PAGINA = 10;
const dataBr = (s: string) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : '');

export default function MeusPedidosPage() {
  const [pagina, setPagina] = useState(0);
  const [lista, setLista] = useState<Pedido[] | null>(null);
  const [erro, setErro] = useState('');

  useEffect(() => {
    setLista(null);
    setErro('');
    const controle = new AbortController();
    const inicio = pagina * POR_PAGINA;
    void (async () => {
      const { data, error } = await supabase.from('pedidos')
        .select('id, numero, criado_em, subtotal, frete, quantidade, entrega_local, pagamento_teste_id, pagamento_real_status, situacao_entrega')
        .order('numero', { ascending: false })
        .range(inicio, inicio + POR_PAGINA)
        .abortSignal(controle.signal);
      if (controle.signal.aborted) return;
      if (error) setErro('Não foi possível carregar seus pedidos.');
      setLista(data ?? []);
    })();
    return () => controle.abort();
  }, [pagina]);

  const visiveis = (lista ?? []).slice(0, POR_PAGINA);
  const temMais = (lista?.length ?? 0) > POR_PAGINA;

  return (
    <Layout>
      <div className="mx-auto max-w-3xl px-4 md:px-6 py-8 md:py-12">
        <h1 className="vitrine-sub">Meus pedidos</h1>
        {erro && <p className="mt-4" style={{ color: 'var(--danger)' }}>{erro}</p>}
        {!lista ? <div className="skeleton h-48 rounded-2xl mt-6" /> : visiveis.length === 0 && pagina === 0 ? (
          <div className="cartao p-10 mt-6 flex flex-col items-center text-center gap-4">
            <span className="passo-num"><Package size={20} /></span>
            <p style={{ color: 'var(--fg-muted)' }}>Você ainda não fez nenhum pedido.</p>
            <Link to="/#modelos" className="botao-vitrine">Ver plaquinhas</Link>
          </div>
        ) : (
          <div className="flex flex-col gap-3 mt-6">
            {visiveis.map((p) => {
              const [rotulo, variante] = SITUACOES_PEDIDO[situacaoPedido(p)];
              return (
              <Link key={p.id} to={`/pedido/${p.id}`} className="cartao placa-hover p-4 flex items-center gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">Pedido #{p.numero}</span>
                    <Badge variant={variante} dot>{rotulo}</Badge>
                  </div>
                  <p className="text-[13px] mt-1" style={{ color: 'var(--fg-muted)' }}>
                    {dataBr(p.criado_em)} · {p.quantidade} plaquinha{p.quantidade > 1 ? 's' : ''} · {p.entrega_local ? 'entrega em Joinville' : 'Correios'}
                  </p>
                </div>
                <span className="font-bold tabular-nums">{brl(p.subtotal + p.frete)}</span>
                <ChevronRight size={18} style={{ color: 'var(--fg-subtle)' }} />
              </Link>
              );
            })}
            {(pagina > 0 || temMais) && (
              <div className="flex justify-between items-center mt-2">
                <button className="botao-vitrine-sec !h-10 !text-[14px] disabled:opacity-40" disabled={pagina === 0} onClick={() => setPagina(pagina - 1)}>Anteriores</button>
                <span className="text-[13px]" style={{ color: 'var(--fg-subtle)' }}>Página {pagina + 1}</span>
                <button className="botao-vitrine-sec !h-10 !text-[14px] disabled:opacity-40" disabled={!temMais} onClick={() => setPagina(pagina + 1)}>Próximos</button>
              </div>
            )}
          </div>
        )}
      </div>
    </Layout>
  );
}
