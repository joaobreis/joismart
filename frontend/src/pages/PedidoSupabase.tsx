import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import Layout from '../components/site/Layout';
import Badge from '../components/ui/Badge';
import { brl, nomePlaca } from '../lib/loja';
import { imgPlaca } from '../lib/placas-img';
import { supabase } from '../lib/supabase';
import { SITUACOES_PEDIDO, situacaoPedido } from '../lib/pedidos';
import type { SituacaoPedido } from '../lib/pedidos';

interface Pedido {
  numero: number;
  subtotal: number;
  frete: number;
  pagamento_teste_id: string | null;
  pagamento_real_status: string | null;
  situacao_entrega: SituacaoPedido | null;
  itens: { codigo: string; nome: string; cor: string | null }[];
}

const CAMPOS_PEDIDO = 'numero, subtotal, frete, itens, pagamento_teste_id, pagamento_real_status, situacao_entrega';

function RecuperarRetorno({ id }: { id: string }) {
  const [url, setUrl] = useState('');
  const [erro, setErro] = useState('');
  const [buscando, setBuscando] = useState(false);

  async function recuperar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const dados = new FormData(evento.currentTarget);
    setBuscando(true);
    setErro('');
    setUrl('');
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error();
      const resposta = await fetch('/api/mercado-pago-teste', {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ pedidoId: id, acao: 'recuperar-retorno',
          preferenciaId: String(dados.get('preferenciaId')).trim(), pagamentoId: String(dados.get('pagamentoId')).trim() }),
      });
      if (resposta.status === 410) {
        setErro('O link original de retorno não está disponível ou expirou.');
        return;
      }
      if (!resposta.ok) throw new Error();
      setUrl((await resposta.json()).url);
    } catch {
      setErro('Não foi possível recuperar o retorno desta operação. Confira os identificadores.');
    } finally {
      setBuscando(false);
    }
  }

  return (
    <form className="grid gap-3" onSubmit={recuperar}>
      <label className="grid gap-1">ID da preferência<input className="rounded border p-2" name="preferenciaId" required /></label>
      <label className="grid gap-1">ID do pagamento<input className="rounded border p-2" name="pagamentoId" inputMode="numeric" required /></label>
      <button className="botao-vitrine" type="submit" disabled={buscando}>Recuperar link de retorno</button>
      {url && <a className="nav-item" href={url} referrerPolicy="no-referrer">Abrir retorno original</a>}
      {erro && <p role="alert">{erro}</p>}
    </form>
  );
}

export default function PedidoSupabase({ id }: { id: string }) {
  const [params] = useSearchParams();
  const recuperarRetorno = params.get('recuperar-retorno') === '1';
  const retornoReal = params.get('retorno') === 'mercado-pago';
  const [pedido, setPedido] = useState<Pedido | null>();
  const [precisaEntrar, setPrecisaEntrar] = useState(false);
  const [erro, setErro] = useState('');
  const [checkoutTeste, setCheckoutTeste] = useState(false);
  const [checkoutReal, setCheckoutReal] = useState(false);
  const [abrindo, setAbrindo] = useState(false);
  const [erroPagamento, setErroPagamento] = useState('');

  useEffect(() => {
    const controle = new AbortController();
    void (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (controle.signal.aborted) return;
      if (!session) {
        setPrecisaEntrar(true);
        return;
      }
      const { data, error } = await supabase.from('pedidos')
        .select(CAMPOS_PEDIDO)
        .eq('id', id)
        .abortSignal(controle.signal)
        .maybeSingle<Pedido>();
      if (controle.signal.aborted) return;
      if (error) setErro('Não foi possível carregar o pedido.');
      setPedido(data);
      if (!data || (data.pagamento_teste_id && !recuperarRetorno)) return;
      try {
        const resposta = await fetch('/api/mercado-pago-teste', {
          headers: { Authorization: `Bearer ${session.access_token}` },
          signal: controle.signal,
        });
        if (resposta.ok) {
          const { disponivel } = await resposta.json();
          if (controle.signal.aborted || disponivel !== true) return;
          if (recuperarRetorno) {
            setCheckoutTeste(true);
            return;
          }
          try {
            const sincronizacao = await fetch('/api/mercado-pago-teste', {
              method: 'POST',
              headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
              body: JSON.stringify({ pedidoId: id, acao: 'sincronizar' }),
              signal: controle.signal,
            });
            if (sincronizacao.ok && (await sincronizacao.json()).pago === true) {
              const atualizado = await supabase.from('pedidos')
                .select(CAMPOS_PEDIDO)
                .eq('id', id).abortSignal(controle.signal).maybeSingle<Pedido>();
              if (!controle.signal.aborted && atualizado.data?.pagamento_teste_id) {
                setPedido(atualizado.data);
                return;
              }
            }
          } finally {
            if (!controle.signal.aborted) setCheckoutTeste(true);
          }
        }
      } catch { /* O pedido continua acessível se o checkout de teste estiver indisponível. */ }
    })();
    return () => controle.abort();
  }, [id, recuperarRetorno]);

  useEffect(() => {
    const controle = new AbortController();
    void (async () => {
      try {
        const resposta = await fetch('/api/mercado-pago', { signal: controle.signal });
        if (resposta.ok && (await resposta.json()).disponivel === true && !controle.signal.aborted) setCheckoutReal(true);
      } catch { /* O pedido continua disponível para consulta. */ }
    })();
    return () => controle.abort();
  }, []);

  const aguardaConfirmacao = retornoReal && pedido && situacaoPedido(pedido) === 'pendente';
  useEffect(() => {
    if (!aguardaConfirmacao) return;
    const controle = new AbortController();
    let verificacoes = 0;
    const timer = setInterval(() => {
      if (++verificacoes >= 5) clearInterval(timer);
      void supabase.from('pedidos').select(CAMPOS_PEDIDO).eq('id', id)
        .abortSignal(controle.signal).maybeSingle<Pedido>().then(({ data }) => {
          if (!controle.signal.aborted && data) setPedido(data);
        });
    }, 3000);
    return () => { clearInterval(timer); controle.abort(); };
  }, [aguardaConfirmacao, id]);

  async function abrirMercadoPago(teste: boolean) {
    setAbrindo(true);
    setErroPagamento('');
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error();
      const resposta = await fetch(teste ? '/api/mercado-pago-teste' : '/api/mercado-pago', {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ pedidoId: id }),
      });
      if (!resposta.ok) throw new Error();
      const { url } = await resposta.json();
      window.location.assign(url);
    } catch {
      setErroPagamento('Não foi possível abrir o checkout do Mercado Pago. Confira o status do pedido antes de tentar novamente.');
      setAbrindo(false);
    }
  }

  if (precisaEntrar) return <Navigate to={`/login?volta=${encodeURIComponent(`/pedido/${id}${recuperarRetorno ? '?recuperar-retorno=1' : ''}`)}`} replace />;

  const [rotulo, variante] = SITUACOES_PEDIDO[pedido ? situacaoPedido(pedido) : 'pendente'];
  const podePagar = pedido && !pedido.pagamento_teste_id && !pedido.situacao_entrega &&
    !['approved', 'pending', 'refunded', 'charged_back'].includes(pedido.pagamento_real_status ?? '');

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
              <Badge variant={variante} dot>{rotulo}</Badge>
            </div>
            {pedido.itens.map((item, indice) => (
              <div key={indice} className="flex items-center gap-3">
                <img src={imgPlaca(item.codigo)} alt="" className="placa-img h-14 w-14 object-contain" />
                <span>{nomePlaca({ NOME: item.nome, COR: item.cor })}</span>
              </div>
            ))}
            <p>Frete {pedido.frete === 0 ? 'grátis' : brl(pedido.frete)}</p>
            <p className="font-semibold">Total {brl(pedido.subtotal + pedido.frete)}</p>
            {recuperarRetorno && checkoutTeste && <RecuperarRetorno id={id} />}
            {aguardaConfirmacao && <p role="status">O status é atualizado após a confirmação do Mercado Pago.</p>}
            {!recuperarRetorno && podePagar && (checkoutTeste || checkoutReal ? (
              <button type="button" className="botao-vitrine" disabled={abrindo} onClick={() => abrirMercadoPago(checkoutTeste)}>
                {abrindo ? 'Abrindo…' : checkoutTeste ? 'Abrir Mercado Pago (teste)' : 'Pagar com Mercado Pago'}
              </button>
            ) : <p>O pagamento online ainda não está disponível para este pedido.</p>)}
            {erroPagamento && <p role="alert">{erroPagamento}</p>}
          </div>
        )}
      </div>
    </Layout>
  );
}
