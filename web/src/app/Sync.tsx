import React, { useEffect, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { observarFila, sincronizar, type EstadoFila } from "./dados";
import { Icon } from "./components";

export function useFila() {
  const [e, setE] = useState<EstadoFila>({ pendentes: 0, anexosComErro: 0, estado: "ok", mensagem: null, ultimoEnvio: null });
  useEffect(() => observarFila(setE), []);
  return e;
}

/** Ícone da nuvem na barra lateral: verde (tudo enviado), âmbar (na fila / sem internet), vermelho (erro). */
export function SyncBotao({ estado, offline }: { estado: EstadoFila; offline: boolean }) {
  const cor = estado.estado === "erro" ? "erro" : estado.pendentes || estado.estado === "offline" || offline ? "fila" : "ok";
  const titulo = estado.mensagem
    ?? (estado.pendentes ? `${estado.pendentes} item(ns) aguardando envio (registros e anexos)` : offline ? "Sem conexão: mostrando a última cópia" : "Tudo salvo na nuvem");
  return (
    <button className="nav-btn" onClick={() => void sincronizar()} title={`${titulo}. Clique para enviar agora.`}>
      <span className="nav-ico">
        <Icon name="cloud" />
        <motion.span className={`nuvem-dot ${cor === "ok" ? "ok" : cor === "erro" ? "err" : "warn"}`} animate={estado.estado === "enviando" ? { opacity: [1, 0.3, 1] } : { opacity: 1 }}
          transition={estado.estado === "enviando" ? { repeat: Infinity, duration: 1.1 } : { duration: 0.2 }} />
        <AnimatePresence>
          {estado.pendentes > 0 && (
            <motion.span key="n" className="nav-badge" initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}>
              {estado.pendentes > 99 ? "99+" : estado.pendentes}
            </motion.span>
          )}
        </AnimatePresence>
      </span>
      <span>{cor === "ok" ? "Na nuvem" : cor === "erro" ? "Erro" : "Na fila"}</span>
    </button>
  );
}
