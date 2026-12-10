
import { useEffect, useState } from 'react'
import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { supabase } from './lib/supabase'
import { configurePublic } from './lib/mitra-auth'
import { definirLogado } from './lib/sessao'

import LoginPage from './pages/LoginPage'
import HomePage from './pages/HomePage'
import PlacaPage from './pages/PlacaPage'
import CarrinhoPage from './pages/CarrinhoPage'
import CheckoutPage from './pages/CheckoutPage'
import PedidoPage from './pages/PedidoPage'
import MeusPedidosPage from './pages/MeusPedidosPage'
import AdminPage from './pages/admin/AdminPage'
import InformacoesLegaisPage from './pages/InformacoesLegaisPage'
import AvisoCookies from './components/site/AvisoCookies'

function App() {
  const local = useLocation()
  const [logado, setLogado] = useState(false)
  const [carregando, setCarregando] = useState(true)

  useEffect(() => {
    configurePublic()
    let vivo = true

    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!vivo) return

      const autenticado = !!session

      setLogado(autenticado)
      definirLogado(autenticado)
      setCarregando(false)
    })

    return () => {
      vivo = false
      subscription.unsubscribe()
    }
  }, [])

  const exigeLogin = (el: React.ReactElement, rota: string) =>
    logado
      ? el
      : <Navigate
          to={`/login?volta=${encodeURIComponent(rota)}`}
          replace
        />

  if (carregando) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p style={{ color: 'var(--brand)' }}>
          Carregando JoiSmart...
        </p>
      </div>
    )
  }

  return (
    <>
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/termos" element={<InformacoesLegaisPage documento="termos" />} />
      <Route path="/privacidade" element={<InformacoesLegaisPage documento="privacidade" />} />

      <Route
        path="/plaquinha/:codigo"
        element={<PlacaPage />}
      />

      <Route
        path="/carrinho"
        element={<CarrinhoPage />}
      />

      <Route
        path="/checkout"
        element={exigeLogin(<CheckoutPage />, '/checkout')}
      />

      <Route
        path="/pedido/:id"
        element={exigeLogin(<PedidoPage />, local.pathname + local.search)}
      />

      <Route
        path="/meus-pedidos"
        element={exigeLogin(<MeusPedidosPage />, '/meus-pedidos')}
      />

      <Route
        path="/admin"
        element={exigeLogin(<AdminPage />, '/admin')}
      />

      <Route
        path="/login"
        element={<LoginPage onLogin={() => setLogado(true)} />}
      />

      <Route
        path="*"
        element={<Navigate to="/" replace />}
      />
    </Routes>
    <AvisoCookies />
    </>
  )
}

export default App
