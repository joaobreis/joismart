
import { useEffect, useState, useSyncExternalStore } from 'react';
import { supabase } from './supabase';

let logado = false;
const ouvintes = new Set<() => void>();

type Perfil = {
  email: string;
  admin: boolean;
  nome: string;
};

let perfil: Promise<Perfil> | null = null;

export function definirLogado(v: boolean) {
  logado = v;
  perfil = null;
  ouvintes.forEach(f => f());
}

export function useLogado() {
  return useSyncExternalStore(
    f => {
      ouvintes.add(f);
      return () => ouvintes.delete(f);
    },
    () => logado
  );
}

export function carregarPerfil(): Promise<Perfil> {
  if (!perfil) {
    perfil = (async () => {
      const { data: { user }, error: authError } =
        await supabase.auth.getUser();

      if (authError || !user) {
        return {
          email: '',
          admin: false,
          nome: ''
        };
      }

      const { data, error } = await supabase
        .from('profiles')
        .select('nome, email, role')
        .eq('id', user.id)
        .single();

      if (error) {
        throw error;
      }

      return {
        email: data.email,
        nome: data.nome,
        admin: data.role === 'admin'
      };
    })().catch(error => {
      console.error('Erro ao carregar perfil:', error);
      perfil = null;

      return {
        email: '',
        admin: false,
        nome: ''
      };
    });
  }

  return perfil;
}

export function usePerfil() {
  const ok = useLogado();

  const [p, setP] = useState<Perfil | null>(null);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    let vivo = true;

    if (!ok) {
      setP(null);
      setCarregando(false);
      return;
    }

    setCarregando(true);

    carregarPerfil().then(x => {
      if (vivo) {
        setP(x);
        setCarregando(false);
      }
    });

    return () => {
      vivo = false;
    };
  }, [ok]);

  return {
    perfil: p,
    carregando
  };
}
