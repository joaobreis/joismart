import { useEffect, useState } from 'react';
import { whatsLink } from '../../lib/loja';

interface Fornecedor {
  nome: string;
  cpf: string;
  endereco: string;
}

export default function IdentificacaoFornecedor() {
  const [fornecedor, setFornecedor] = useState<Fornecedor | null>(null);

  useEffect(() => {
    const controle = new AbortController();
    void (async () => {
      try {
        const resposta = await fetch('/api/fornecedor', { signal: controle.signal });
        if (resposta.status !== 200) return;
        const dados = await resposta.json();
        if (!controle.signal.aborted) setFornecedor(dados);
      } catch { /* O rodapé continua disponível se a identificação não estiver configurada. */ }
    })();
    return () => controle.abort();
  }, []);

  if (!fornecedor) return null;

  return (
    <section id="identificacao-fornecedor" aria-labelledby="titulo-fornecedor"
      className="mx-auto max-w-6xl scroll-mt-24 px-4 pb-6 text-sm md:px-6">
      <h2 id="titulo-fornecedor" className="rotulo-secao mb-2">Identificação do fornecedor</h2>
      <address className="space-y-1 break-words not-italic" style={{ color: 'var(--fg-muted)' }}>
        <p>{fornecedor.nome} · Pessoa física</p>
        <p>CPF {fornecedor.cpf}</p>
        <p className="whitespace-pre-line">{fornecedor.endereco}</p>
        <a className="underline" href={whatsLink()} target="_blank" rel="noreferrer">WhatsApp (47) 99116-1541</a>
      </address>
    </section>
  );
}
