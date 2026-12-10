import { Link } from 'react-router-dom';
import Layout from '../components/site/Layout';
import { whatsLink } from '../lib/loja';

export default function InformacoesLegaisPage({ documento }: { documento: 'termos' | 'privacidade' }) {
  const termos = documento === 'termos';

  return (
    <Layout>
      <article className="mx-auto max-w-3xl px-4 py-8 md:px-6 md:py-12">
        <h1 className="vitrine-sub mb-6">{termos ? 'Termos de Uso' : 'Política de Privacidade'}</h1>
        <div className="cartao space-y-6 p-5 text-sm leading-relaxed md:p-8" style={{ color: 'var(--fg-muted)' }}>
          {termos ? <>
            <section className="space-y-2">
              <h2 className="text-base font-semibold text-[var(--fg)]">Responsável pela loja</h2>
              <p>O JoiSmart é uma loja operada por pessoa física em Joinville, Santa Catarina. O canal de atendimento está no fim desta página.</p>
            </section>
            <section className="space-y-2">
              <h2 className="text-base font-semibold text-[var(--fg)]">Conta e pedidos</h2>
              <p>O JoiSmart oferece plaquinhas NFC com QR code. Para fazer um pedido, crie uma conta e confira os itens, os dados de personalização, o endereço e o total antes de confirmar. Mantenha os dados da conta atualizados e proteja sua senha.</p>
            </section>
            <section className="space-y-2">
              <h2 className="text-base font-semibold text-[var(--fg)]">Personalização</h2>
              <p>Informe apenas links e dados que você tem autorização para usar. Quem escanear o QR code ou usar o NFC poderá acessar o destino configurado. Confira essas informações antes de enviar seu pedido.</p>
            </section>
            <section className="space-y-2">
              <h2 className="text-base font-semibold text-[var(--fg)]">Pagamento e entrega</h2>
              <p>O checkout informa os valores dos itens, o frete e as opções disponíveis para o pedido. Quando o pagamento online estiver disponível, ele será processado pelo Mercado Pago. Você pode acompanhar o pedido em <Link to="/meus-pedidos" className="underline">Meus pedidos</Link>.</p>
            </section>
            <section className="space-y-2">
              <h2 className="text-base font-semibold text-[var(--fg)]">Cancelamento, devolução e atendimento</h2>
              <p>Use nosso canal de atendimento para solicitar cancelamento, troca ou devolução, ou para relatar um problema com o pedido. Nas compras realizadas pela internet, o direito de arrependimento pode ser exercido em até sete dias, conforme a legislação aplicável. Os direitos e as garantias legais do consumidor se aplicam às compras na loja.</p>
            </section>
          </> : <>
            <section className="space-y-2">
              <h2 className="text-base font-semibold text-[var(--fg)]">Responsável pelo tratamento</h2>
              <p>A pessoa física que opera o JoiSmart é responsável pelo uso dos dados pessoais na loja. O canal para solicitações de privacidade está no fim desta página.</p>
            </section>
            <section className="space-y-2">
              <h2 className="text-base font-semibold text-[var(--fg)]">Dados que usamos</h2>
              <p>Usamos nome, e-mail e dados de autenticação para cadastrar, confirmar e manter sua conta. Ao fazer um pedido, usamos os contatos e o endereço de entrega, os itens escolhidos e os dados de personalização que você nos informa. Ao falar conosco, usamos os dados da conversa para prestar atendimento.</p>
            </section>
            <section className="space-y-2">
              <h2 className="text-base font-semibold text-[var(--fg)]">Finalidades e serviços externos</h2>
              <p>Tratamos esses dados para operar a conta, personalizar os produtos, processar pedidos, entregar a compra, prestar suporte e cumprir obrigações legais. O site usa Vercel para hospedagem, Supabase para autenticação e banco de dados e Resend para e-mails de confirmação. Quando disponível, o checkout é operado pelo Mercado Pago, em seu próprio ambiente. Os dados necessários à entrega são usados pelos responsáveis pelo envio. O mapa e as fontes do site carregam recursos do OpenStreetMap e do Google Fonts. Ao abrir o WhatsApp, você acessa um serviço externo.</p>
            </section>
            <section className="space-y-2">
              <h2 className="text-base font-semibold text-[var(--fg)]">Retenção e seus direitos</h2>
              <p>Mantemos dados pelo tempo necessário para operar a conta e os pedidos, prestar atendimento e cumprir obrigações legais. Você pode solicitar informações sobre o tratamento, acesso, correção ou exclusão de dados, conforme a LGPD. Podemos pedir informações para confirmar sua identidade antes de atender a solicitação.</p>
            </section>
            <section id="cookies" className="scroll-mt-24 space-y-2">
              <h2 className="text-base font-semibold text-[var(--fg)]">Cookies e armazenamento no navegador</h2>
              <p>O site usa armazenamento local para manter a sessão de login, guardar o carrinho e lembrar que você fechou o aviso. Esses dados ficam no navegador. Você pode apagá-los nas configurações, o que pode encerrar sua sessão e esvaziar o carrinho. Serviços externos acessados a partir da loja podem usar suas próprias tecnologias e políticas.</p>
            </section>
          </>}
          <section className="space-y-2">
            <h2 className="text-base font-semibold text-[var(--fg)]">Fale com o JoiSmart</h2>
            <a className="underline" href={whatsLink(termos ? 'Olá! Preciso de ajuda com os Termos de Uso.' : 'Olá! Tenho uma solicitação sobre privacidade.')} target="_blank" rel="noreferrer">WhatsApp (47) 99116-1541</a>
          </section>
        </div>
      </article>
    </Layout>
  );
}
