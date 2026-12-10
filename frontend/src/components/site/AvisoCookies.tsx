import { useState } from 'react';
import { Link } from 'react-router-dom';

const CHAVE_AVISO = 'joismart-aviso-cookies-v1';

export default function AvisoCookies() {
  const [visivel, setVisivel] = useState(() => {
    try { return localStorage.getItem(CHAVE_AVISO) !== 'visto'; }
    catch { return true; }
  });

  function fechar() {
    setVisivel(false);
    try { localStorage.setItem(CHAVE_AVISO, 'visto'); }
    catch { /* O aviso também pode ser fechado com o armazenamento desativado. */ }
  }

  if (!visivel) return null;

  return (
    <aside aria-labelledby="aviso-cookies-titulo"
      className="cartao fixed inset-x-3 bottom-20 z-40 max-w-lg p-4 shadow-lg sm:inset-x-auto sm:bottom-5 sm:left-5">
      <h2 id="aviso-cookies-titulo" className="text-base font-semibold">Cookies e armazenamento</h2>
      <p className="mt-1 text-sm" style={{ color: 'var(--fg-muted)' }}>
        Usamos armazenamento no navegador para manter sua sessão, guardar o carrinho e lembrar que você viu este aviso.
      </p>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <Link to="/privacidade#cookies" className="nav-item">Saiba mais</Link>
        <button type="button" className="botao-vitrine !h-10" onClick={fechar}>Entendi</button>
      </div>
    </aside>
  );
}
