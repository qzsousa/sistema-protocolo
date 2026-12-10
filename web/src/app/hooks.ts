import { useEffect, useRef, useState } from "react";

/** Estado persistido no localStorage (preferências por usuário; tolera storage indisponível). */
export function usePersistente<T>(chave: string, inicial: T) {
  const [v, setV] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(chave);
      return raw == null ? inicial : (JSON.parse(raw) as T);
    } catch { return inicial; }
  });
  useEffect(() => {
    try { localStorage.setItem(chave, JSON.stringify(v)); } catch { /* ignore */ }
  }, [chave, v]);
  return [v, setV] as const;
}

/** Relógio que atualiza a cada `ms`. */
export function useRelogio(ms = 1000) {
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setAgora(new Date()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return agora;
}

const reduzMovimento = () => {
  try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; }
};

/** Número que "conta" até o valor alvo com easing. */
export function useNumeroAnimado(alvo: number, duracao = 700) {
  const [v, setV] = useState(alvo);
  const de = useRef(alvo);
  useEffect(() => {
    if (reduzMovimento() || de.current === alvo) { de.current = alvo; setV(alvo); return; }
    const inicio = performance.now();
    const origem = de.current;
    let raf = 0;
    const passo = (t: number) => {
      const p = Math.min(1, (t - inicio) / duracao);
      const e = 1 - Math.pow(1 - p, 3);
      setV(Math.round(origem + (alvo - origem) * e));
      if (p < 1) raf = requestAnimationFrame(passo);
      else de.current = alvo;
    };
    raf = requestAnimationFrame(passo);
    return () => { cancelAnimationFrame(raf); de.current = alvo; };
  }, [alvo, duracao]);
  return v;
}

type Atalho = { tecla: string; ctrl?: boolean; alt?: boolean; acao: (e: KeyboardEvent) => void; mesmoDigitando?: boolean };

/** Atalhos de teclado globais. */
export function useAtalhos(atalhos: Atalho[]) {
  const ref = useRef(atalhos);
  ref.current = atalhos;
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement | null;
      const digitando = !!alvo && (alvo.tagName === "INPUT" || alvo.tagName === "TEXTAREA" || alvo.tagName === "SELECT");
      for (const a of ref.current) {
        if (e.key.toLowerCase() !== a.tecla.toLowerCase()) continue;
        if (!!a.ctrl !== (e.ctrlKey || e.metaKey)) continue;
        if (!!a.alt !== e.altKey) continue;
        if (digitando && !a.ctrl && !a.alt && !a.mesmoDigitando) continue;
        e.preventDefault();
        a.acao(e);
        return;
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);
}
