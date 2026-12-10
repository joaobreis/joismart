import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import Input from '../../components/ui/Input';
import Select from '../../components/ui/Select';
import Modal from '../../components/ui/Modal';
import Badge from '../../components/ui/Badge';
import { brl } from '../../lib/loja';
import { SITUACOES_PEDIDO } from '../../lib/pedidos';
import type { SituacaoPedido } from '../../lib/pedidos';
import { supabase } from '../../lib/supabase';

const FILTROS = Object.entries(SITUACOES_PEDIDO).map(([value, [label]]) => ({ value, label }));
const ETAPAS = FILTROS.filter(({ value }) => ['em_producao', 'enviado', 'saiu_para_entrega', 'entregue'].includes(value));
const POR_PAGINA = 20;
const DATA = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' });
const RESULTADOS_MERCADO_PAGO: Record<string, string> = {
  confirmado: 'O Access Token e o ID pertencem à mesma conta vendedora de produção.',
  vendedor_divergente: 'O ID retornado pelo Mercado Pago difere do ID configurado na Vercel.',
  conta_teste: 'O Access Token pertence a uma conta de teste.',
  credencial_recusada: 'O Mercado Pago recusou o Access Token.',
  configuracao_incompleta: 'A configuração de produção está incompleta neste deploy.',
  consulta_indisponivel: 'A consulta ao perfil do vendedor está indisponível.',
};

interface Pedido {
  id: string; numero: number; criado_em: string; situacao: SituacaoPedido; email: string;
  nome: string; cidade: string; uf: string; subtotal: number; frete: number; quantidade: number;
}

interface Detalhe {
  numero: number; email: string; entrega_local: boolean; subtotal: number; frete: number;
  situacao_entrega: SituacaoPedido | null; pagamento_real_status: string | null; pagamento_teste: boolean; pode_cancelar: boolean;
  endereco: { nome: string; telefone: string; logradouro: string; numero: string; complemento?: string;
    bairro: string; cidade: string; uf: string; cep: string };
  itens: { nome: string; cor: string | null; tipo: string; destino1: string; destino2: string | null }[];
}

export default function AbaPedidos() {
  const [status, setStatus] = useState('');
  const [busca, setBusca] = useState('');
  const [termo, setTermo] = useState('');
  const [pagina, setPagina] = useState(0);
  const [resultado, setResultado] = useState<{ pedidos: Pedido[]; total: number } | null>(null);
  const [erro, setErro] = useState('');
  const [aberto, setAberto] = useState<Pedido | null>(null);
  const [revisao, setRevisao] = useState(0);
  const [diagnosticando, setDiagnosticando] = useState(false);
  const [diagnostico, setDiagnostico] = useState('');

  async function verificarMercadoPago() {
    setDiagnosticando(true);
    setDiagnostico('');
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error();
      const resposta = await fetch('/api/mercado-pago?diagnostico=1', {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (!resposta.ok) throw new Error();
      const { disponivel, resultado } = await resposta.json();
      setDiagnostico(`${RESULTADOS_MERCADO_PAGO[resultado] ?? 'Não foi possível conferir as credenciais.'} Checkout real ${disponivel ? 'ativado' : 'desativado'}.`);
    } catch {
      setDiagnostico('Não foi possível verificar as credenciais agora.');
    } finally { setDiagnosticando(false); }
  }

  useEffect(() => {
    const timer = setTimeout(() => { setTermo(busca.trim()); setPagina(0); }, 400);
    return () => clearTimeout(timer);
  }, [busca]);

  useEffect(() => {
    const controle = new AbortController();
    setResultado(null);
    setErro('');
    void supabase.rpc('listar_pedidos_admin', { p_situacao: status, p_busca: termo, p_offset: pagina * POR_PAGINA })
      .abortSignal(controle.signal).then(({ data, error }) => {
        if (controle.signal.aborted) return;
        if (error) setErro('Não foi possível carregar os pedidos. Confira seu acesso à administração.');
        else if (!data.pedidos.length && pagina > 0) setPagina(pagina - 1);
        else setResultado(data);
      });
    return () => controle.abort();
  }, [status, termo, pagina, revisao]);

  const paginas = Math.max(1, Math.ceil((resultado?.total ?? 0) / POR_PAGINA));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="nav-item" disabled={diagnosticando} onClick={verificarMercadoPago}>
          {diagnosticando ? 'Verificando Mercado Pago…' : 'Verificar credenciais do Mercado Pago'}
        </button>
        {diagnostico && <p role="status" className="text-sm">{diagnostico}</p>}
      </div>
      <div className="grid gap-3 sm:grid-cols-[240px_1fr]">
        <Select label="Situação" value={status} onChange={(valor) => { setStatus(valor); setPagina(0); }}
          options={[{ value: '', label: 'Todas as situações' }, ...FILTROS]} searchThreshold={99} />
        <div className="relative self-end">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--fg-subtle)' }} />
          <Input aria-label="Buscar pedidos" value={busca} onChange={(e) => setBusca(e.target.value)}
            maxLength={160} placeholder="Número, nome ou e-mail" className="pl-9" />
        </div>
      </div>
      {erro && <p role="alert" style={{ color: 'var(--danger)' }}>{erro}</p>}
      <Card className="overflow-x-auto">
        <table className="w-full text-[13.5px]">
          <thead>
            <tr style={{ color: 'var(--fg-muted)' }} className="text-left">
              <th className="px-4 py-3 font-medium">Pedido</th><th className="px-4 py-3 font-medium">Cliente</th>
              <th className="px-4 py-3 font-medium">Situação</th><th className="px-4 py-3 font-medium text-right">Plaquinhas</th>
              <th className="px-4 py-3 font-medium text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {!resultado && !erro && <tr><td colSpan={5} className="p-4"><div className="skeleton h-24 rounded-xl" /></td></tr>}
            {resultado?.pedidos.length === 0 && <tr><td colSpan={5} className="px-4 py-10 text-center">Nenhum pedido encontrado.</td></tr>}
            {resultado?.pedidos.map((p) => {
              const [rotulo, variante] = SITUACOES_PEDIDO[p.situacao];
              return (
                <tr key={p.id} className="border-t hover:bg-[var(--surface-hover)]" style={{ borderColor: 'var(--border-subtle)' }}>
                  <td className="px-4 py-3"><button className="font-semibold underline" onClick={() => setAberto(p)}>#{p.numero}</button><div className="text-[12px]">{DATA.format(new Date(p.criado_em))}</div></td>
                  <td className="px-4 py-3">{p.nome}<div className="text-[12px]" style={{ color: 'var(--fg-subtle)' }}>{p.email} · {p.cidade}/{p.uf}</div></td>
                  <td className="px-4 py-3"><Badge variant={variante} dot>{rotulo}</Badge></td>
                  <td className="px-4 py-3 text-right tabular-nums">{p.quantidade}</td>
                  <td className="px-4 py-3 text-right tabular-nums font-semibold">{brl(p.subtotal + p.frete)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
      {paginas > 1 && (
        <div className="flex justify-end items-center gap-3 text-[13px]">
          <button className="nav-item" disabled={pagina === 0} onClick={() => setPagina(pagina - 1)}>Anterior</button>
          <span>{pagina + 1} de {paginas}</span>
          <button className="nav-item" disabled={pagina + 1 >= paginas} onClick={() => setPagina(pagina + 1)}>Próxima</button>
        </div>
      )}
      {aberto && <DetalhePedido key={aberto.id} pedido={aberto} onClose={() => setAberto(null)} onMudou={() => setRevisao(x => x + 1)} />}
    </div>
  );
}

function DetalhePedido({ pedido, onClose, onMudou }: { pedido: Pedido; onClose: () => void; onMudou: () => void }) {
  const [detalhe, setDetalhe] = useState<Detalhe | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  useEffect(() => {
    const controle = new AbortController();
    void supabase.rpc('detalhar_pedido_admin', { p_pedido: pedido.id }).abortSignal(controle.signal).then(({ data, error }) => {
      if (controle.signal.aborted) return;
      if (error || !data) setErro('Não foi possível carregar os detalhes do pedido.');
      else setDetalhe(data);
    });
    return () => controle.abort();
  }, [pedido.id]);

  async function mudar(valor: string) {
    setSalvando(true);
    setErro('');
    try {
      const { data, error } = await supabase.rpc('atualizar_entrega_admin', { p_pedido: pedido.id, p_situacao: valor });
      if (error || data !== true) setErro('Não foi possível atualizar a entrega. Confira o pagamento e a situação do pedido.');
      else {
        setDetalhe(atual => atual && { ...atual, situacao_entrega: valor as SituacaoPedido, pode_cancelar: false });
        onMudou();
      }
    } finally { setSalvando(false); }
  }

  const e = detalhe?.endereco;
  return (
    <Modal isOpen onClose={onClose} title={`Pedido #${pedido.numero}`} size="lg">
      {erro && <p role="alert" style={{ color: 'var(--danger)' }}>{erro}</p>}
      {!detalhe && !erro && <div className="skeleton h-40 rounded-xl" />}
      {detalhe && e && (
        <div className="flex flex-col gap-4 text-[13.5px]">
          <div className="grid gap-3 sm:grid-cols-2">
            {detalhe.pagamento_real_status === 'approved' && detalhe.situacao_entrega !== 'cancelado' && (
              <Select label="Entrega" value={detalhe.situacao_entrega ?? ''} onChange={mudar} options={ETAPAS} disabled={salvando} placeholder="Selecionar situação" />
            )}
            {detalhe.pode_cancelar && <button type="button" className="botao-vitrine-sec" disabled={salvando} onClick={() => void mudar('cancelado')}>Cancelar pedido</button>}
            <div>
              <p className="font-semibold">Pagamento</p>
              <p>{detalhe.pagamento_teste ? 'Pago (teste)' : detalhe.pagamento_real_status === 'approved' ? 'Pago' :
                detalhe.pagamento_real_status === 'refunded' ? 'Estornado' : detalhe.pagamento_real_status === 'charged_back' ? 'Contestado' : 'Aguardando pagamento'}</p>
            </div>
          </div>
          <div>
            <p className="font-semibold mb-2">Plaquinhas e destinos</p>
            <div className="flex flex-col gap-2">
              {detalhe.itens.map((i, indice) => (
                <div key={indice} className="rounded-xl p-3" style={{ background: 'var(--surface-muted)' }}>
                  <p className="font-medium">{i.nome}{i.cor ? ` (${i.cor.toLowerCase()})` : ''}</p>
                  <p className="break-all" style={{ color: 'var(--fg-muted)' }}>{i.tipo === 'WIFI' ? `Rede: ${i.destino1} · Senha: ${i.destino2 ?? '(aberta)'}` : [i.destino1, i.destino2].filter(Boolean).join(' · ')}</p>
                </div>
              ))}
            </div>
          </div>
          <div>
            <p className="font-semibold mb-1">Entrega {detalhe.entrega_local ? '(grátis em Joinville)' : '(Correios)'}</p>
            <p>{e.nome} · {e.telefone} · {detalhe.email}</p>
            <p>{e.logradouro}, {e.numero}{e.complemento ? ` · ${e.complemento}` : ''} · {e.bairro} · {e.cidade}/{e.uf} · CEP {e.cep}</p>
          </div>
          <div className="flex justify-between border-t pt-3" style={{ borderColor: 'var(--border-subtle)' }}>
            <span>Plaquinhas {brl(detalhe.subtotal)} · Frete {brl(detalhe.frete)}</span>
            <span className="font-bold">{brl(detalhe.subtotal + detalhe.frete)}</span>
          </div>
        </div>
      )}
    </Modal>
  );
}
