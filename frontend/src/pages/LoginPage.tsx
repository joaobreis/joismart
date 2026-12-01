
import { useEffect, useRef, useState } from 'react';
import { Mail } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { Card, CardContent } from '../components/ui/Card';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';
import Logo from '../components/site/Logo';
import { definirLogado } from '../lib/sessao';

export default function LoginPage({
  onLogin
}: {
  onLogin: () => void
}) {
  const navigate = useNavigate();
  const [params] = useSearchParams();

  const destino = params.get('volta') || '/';

  const volta =
    destino.startsWith('/') &&
    !destino.startsWith('//') &&
    !destino.includes('\\') &&
    !destino.startsWith('/login')
      ? destino
      : '/';

  const [modo, setModo] = useState<
    'login' | 'cadastro' | 'recuperar'
  >('login');

  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [confirmarSenha, setConfirmarSenha] = useState('');

  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const [sucesso, setSucesso] = useState('');
  const [emailConfirmacao, setEmailConfirmacao] = useState('');
  const dialogoConfirmacao = useRef<HTMLDialogElement>(null);
  const campoSenha = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const dialogo = dialogoConfirmacao.current;
    if (emailConfirmacao && dialogo && !dialogo.open) {
      dialogo.showModal();
    }
  }, [emailConfirmacao]);

  function fecharConfirmacao() {
    setEmailConfirmacao('');
    campoSenha.current?.focus();
  }

  function trocarModo(
    novoModo: 'login' | 'cadastro' | 'recuperar'
  ) {
    setModo(novoModo);
    setErro('');
    setSucesso('');
    setSenha('');
    setConfirmarSenha('');
  }

  function traduzirErro(mensagem: string) {
    if (mensagem.includes('Invalid login credentials'))
      return 'E-mail ou senha incorretos.';

    if (mensagem.includes('Email not confirmed'))
      return 'Confirme seu e-mail antes de entrar.';

    if (mensagem.includes('User already registered'))
      return 'Este e-mail já está cadastrado.';

    if (mensagem.includes('rate limit'))
      return 'Muitas tentativas. Tente novamente mais tarde.';

    return mensagem;
  }

  async function enviar() {
    if (carregando) return;

    setErro('');
    setSucesso('');

    if (!email.trim()) {
      setErro('Informe seu e-mail.');
      return;
    }

    if (modo !== 'recuperar' && !senha) {
      setErro('Informe sua senha.');
      return;
    }

    if (modo === 'cadastro') {
      if (!nome.trim()) {
        setErro('Informe seu nome.');
        return;
      }

      if (senha.length < 8) {
        setErro('A senha deve ter pelo menos 8 caracteres.');
        return;
      }

      if (senha !== confirmarSenha) {
        setErro('As senhas não coincidem.');
        return;
      }
    }

    setCarregando(true);

    try {
      if (modo === 'cadastro') {
        const emailCadastro = email.trim();
        const { data, error } = await supabase.auth.signUp({
          email: emailCadastro,
          password: senha,
          options: {
            data: {
              nome: nome.trim()
            },
            emailRedirectTo: `${window.location.origin}/`
          }
        });

        if (error) throw error;

        if (data.session) {
          definirLogado(true);
          onLogin();
          navigate(volta, { replace: true });
          return;
        }

        setModo('login');
        setSenha('');
        setConfirmarSenha('');

        setEmail(emailCadastro);
        setEmailConfirmacao(emailCadastro);

      } else if (modo === 'recuperar') {
        setSucesso(
          'A recuperação de senha estará disponível em breve.'
        );

      } else {
        const { error } =
          await supabase.auth.signInWithPassword({
            email: email.trim(),
            password: senha
          });

        if (error) throw error;

        definirLogado(true);
        onLogin();

        navigate(volta, { replace: true });
      }

    } catch (error) {
      const mensagem =
        error instanceof Error
          ? error.message
          : 'Não foi possível concluir a operação.';

      setErro(traduzirErro(mensagem));

    } finally {
      setCarregando(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-6 p-4 hero-fundo">

      <Link to="/" aria-label="Voltar para a loja">
        <Logo tamanho={36} />
      </Link>

      <Card className="w-full max-w-sm animate-scaleIn">

        <CardContent className="pt-8 pb-6 px-6">

          <div className="text-center mb-6">

            <h1
              className="text-xl font-semibold"
              style={{ color: 'var(--fg)' }}
            >
              {modo === 'cadastro'
                ? 'Criar conta'
                : modo === 'recuperar'
                  ? 'Recuperar senha'
                  : 'Entrar na JoiSmart'}
            </h1>

            <p
              className="text-sm mt-1"
              style={{ color: 'var(--fg-muted)' }}
            >
              {modo === 'cadastro'
                ? 'Preencha seus dados para começar'
                : modo === 'recuperar'
                  ? 'Recupere o acesso à sua conta'
                  : 'Para fechar o pedido e acompanhar a entrega'}
            </p>

          </div>

          <form
            className="flex flex-col gap-4"
            onSubmit={e => {
              e.preventDefault();
              void enviar();
            }}
          >

            {modo === 'cadastro' && (
              <Input
                label="Nome completo"
                placeholder="Seu nome"
                autoComplete="name"
                value={nome}
                onChange={e => setNome(e.target.value)}
                disabled={carregando}
                required
              />
            )}

            <Input
              label="E-mail"
              type="email"
              placeholder="seu@email.com"
              autoComplete="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              disabled={carregando}
              required
            />

            {modo !== 'recuperar' && (
              <Input
                ref={campoSenha}
                label="Senha"
                type="password"
                placeholder="Sua senha"
                autoComplete={
                  modo === 'cadastro'
                    ? 'new-password'
                    : 'current-password'
                }
                value={senha}
                onChange={e => setSenha(e.target.value)}
                disabled={carregando}
                required
              />
            )}

            {modo === 'cadastro' && (
              <Input
                label="Confirmar senha"
                type="password"
                placeholder="Repita sua senha"
                autoComplete="new-password"
                value={confirmarSenha}
                onChange={e =>
                  setConfirmarSenha(e.target.value)
                }
                disabled={carregando}
                required
              />
            )}

            <Button
              type="submit"
              size="lg"
              className="w-full"
              disabled={carregando}
            >
              {carregando
                ? 'Aguarde...'
                : modo === 'cadastro'
                  ? 'Criar minha conta'
                  : modo === 'recuperar'
                    ? 'Recuperar senha'
                    : 'Entrar'}
            </Button>

            {modo === 'login' && (
              <>
                <button
                  type="button"
                  disabled={carregando}
                  onClick={() => trocarModo('recuperar')}
                  className="text-sm cursor-pointer border-0 bg-transparent"
                  style={{ color: 'var(--accent)' }}
                >
                  Esqueci minha senha
                </button>

                <button
                  type="button"
                  disabled={carregando}
                  onClick={() => trocarModo('cadastro')}
                  className="text-sm cursor-pointer border-0 bg-transparent"
                  style={{ color: 'var(--fg-muted)' }}
                >
                  Não tem conta?{' '}
                  <span
                    className="font-medium underline"
                    style={{ color: 'var(--accent)' }}
                  >
                    Crie a sua aqui
                  </span>
                </button>
              </>
            )}

            {modo !== 'login' && (
              <button
                type="button"
                disabled={carregando}
                onClick={() => trocarModo('login')}
                className="text-sm cursor-pointer border-0 bg-transparent"
                style={{ color: 'var(--fg-muted)' }}
              >
                Já tem conta? Voltar para login
              </button>
            )}

          </form>

          {erro && (
            <p
              role="alert"
              className="text-sm text-center mt-4"
              style={{ color: 'var(--danger)' }}
            >
              {erro}
            </p>
          )}

          {sucesso && (
            <p
              role="status"
              className="text-sm text-center mt-4"
              style={{ color: 'var(--brand)' }}
            >
              {sucesso}
            </p>
          )}

        </CardContent>

      </Card>

      <dialog
        ref={dialogoConfirmacao}
        onClose={fecharConfirmacao}
        aria-labelledby="confirmacao-cadastro-titulo"
        aria-describedby="confirmacao-cadastro-mensagem confirmacao-cadastro-spam"
        className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl border p-6 text-center backdrop:backdrop-blur-sm backdrop:bg-[var(--bg-overlay)]"
        style={{
          backgroundColor: 'var(--bg-elevated)',
          borderColor: 'var(--border)',
          color: 'var(--fg)',
          boxShadow: 'var(--shadow-pop)'
        }}
      >
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--surface-muted)] text-[var(--accent)]">
          <Mail size={24} aria-hidden="true" />
        </div>
        <h2 id="confirmacao-cadastro-titulo" className="text-xl font-semibold">
          Confirme seu e-mail
        </h2>
        <p id="confirmacao-cadastro-mensagem" className="mt-2 text-sm text-[var(--fg-muted)]">
          Enviamos um link de confirmação para{' '}
          <strong className="wrap-anywhere text-[var(--fg)]">{emailConfirmacao}</strong>.
          Abra o link para ativar sua conta.
        </p>
        <p id="confirmacao-cadastro-spam" className="mt-3 text-sm text-[var(--fg-muted)]">
          Se o e-mail não aparecer, confira as pastas de spam e lixo eletrônico.
        </p>
        <Button
          type="button"
          size="lg"
          className="mt-5 w-full"
          onClick={() => dialogoConfirmacao.current?.close()}
        >
          Voltar ao login
        </Button>
      </dialog>

      <Link
        to="/"
        className="text-[13px]"
        style={{ color: 'var(--fg-muted)' }}
      >
        ← Voltar para a loja
      </Link>

    </div>
  );
}
