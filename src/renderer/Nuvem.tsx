import React, { useEffect, useState } from "react";
import { api, mensagemErro, type EstadoNuvem } from "./api";
import { Icon, Modal } from "./components";

const INICIAL: EstadoNuvem = { estado: "desligado", pendentes: 0, comErro: 0, ultimoSync: null, mensagem: null, apiUrl: null };

/** Estado da sincronização, atualizado em tempo real pelo processo principal. */
export function useNuvem() {
  const [estado, setEstado] = useState<EstadoNuvem>(INICIAL);
  useEffect(() => {
    let vivo = true;
    api().nuvemStatus().then((e) => { if (vivo) setEstado(e); }).catch(() => {});
    const desligar = api().onNuvem((e) => setEstado(e));
    return () => { vivo = false; desligar(); };
  }, []);
  return [estado, setEstado] as const;
}

function resumo(e: EstadoNuvem): { texto: string; tom: "ok" | "warn" | "err" | "off" } {
  if (e.estado === "desligado") return { texto: "Nuvem desligada", tom: "off" };
  if (e.estado === "erro") return { texto: "Erro na nuvem", tom: "err" };
  if (e.estado === "sincronizando") return { texto: "Enviando…", tom: "warn" };
  if (e.estado === "offline") return { texto: e.pendentes ? `Sem internet · ${e.pendentes} na fila` : "Sem internet", tom: "warn" };
  if (e.comErro) return { texto: `${e.comErro} com erro`, tom: "err" };
  if (e.pendentes) return { texto: `${e.pendentes} na fila`, tom: "warn" };
  return { texto: "Sincronizado", tom: "ok" };
}

const quando = (iso: string | null) => {
  if (!iso) return "ainda não";
  const d = new Date(iso);
  const hoje = new Date().toDateString() === d.toDateString();
  return hoje ? `hoje às ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : d.toLocaleString("pt-BR");
};

/** Botão na barra lateral: mostra o estado e abre a tela da nuvem. */
export function NuvemBotao({ estado, onClick }: { estado: EstadoNuvem; onClick: () => void }) {
  const r = resumo(estado);
  return (
    <button className="nav-btn nuvem-btn" onClick={onClick} title={`${r.texto}${estado.mensagem ? ` — ${estado.mensagem}` : ""}`}>
      <span className="nav-ico">
        <Icon name="cloud" />
        <i className={`nuvem-dot ${r.tom} ${estado.estado === "sincronizando" ? "pulsa" : ""}`} aria-hidden />
      </span>
      <span>Nuvem</span>
    </button>
  );
}

export function NuvemModal({ estado, setEstado, onClose, toast }: {
  estado: EstadoNuvem;
  setEstado: (e: EstadoNuvem) => void;
  onClose: () => void;
  toast: (m: string, tipo?: "ok" | "erro") => void;
}) {
  const [editando, setEditando] = useState(estado.estado === "desligado");
  const [url, setUrl] = useState(estado.apiUrl ?? "https://");
  const [token, setToken] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [confirmarDesligar, setConfirmarDesligar] = useState(false);
  const r = resumo(estado);

  const conectar = async () => {
    setOcupado(true); setErro(null);
    try {
      await api().nuvemConfigurar(url, token);
      setEditando(false); setToken("");
      setEstado(await api().nuvemStatus());
      toast("Nuvem conectada. Os registros começam a subir agora.", "ok");
    } catch (e) {
      setErro(mensagemErro(e));
    } finally { setOcupado(false); }
  };

  const sincronizar = async () => {
    setOcupado(true);
    try { setEstado(await api().nuvemSincronizar()); }
    catch (e) { toast(mensagemErro(e), "erro"); }
    finally { setOcupado(false); }
  };

  const desligar = async () => {
    setEstado(await api().nuvemDesconectar());
    setConfirmarDesligar(false); setEditando(true);
    toast("Nuvem desligada neste computador");
  };

  return (
    <Modal onClose={onClose} largura={500} className="nuvem-modal">
      {() => (
        <>
          <h2><span className="h-ico"><Icon name="cloud" size={16} /></span>Nuvem</h2>
          <p className="muted">
            Tudo é gravado primeiro neste computador, mesmo sem internet. Quando a conexão volta,
            os registros e as assinaturas sobem sozinhos para a nuvem, onde ficam guardados como histórico.
          </p>

          {estado.estado !== "desligado" && !editando && (
            <div className={`nuvem-status ${r.tom}`}>
              <div className="nuvem-status-linha">
                <i className={`nuvem-dot ${r.tom} ${estado.estado === "sincronizando" ? "pulsa" : ""}`} aria-hidden />
                <strong>{r.texto}</strong>
              </div>
              <dl>
                <div><dt>Na fila</dt><dd>{estado.pendentes}</dd></div>
                <div><dt>Último envio</dt><dd>{quando(estado.ultimoSync)}</dd></div>
                <div><dt>Servidor</dt><dd className="url">{estado.apiUrl}</dd></div>
              </dl>
              {estado.mensagem && !r.texto.startsWith(estado.mensagem) && <p className="nuvem-msg">{estado.mensagem}</p>}
            </div>
          )}

          {editando ? (
            <form onSubmit={(e) => { e.preventDefault(); void conectar(); }} noValidate>
              <div className="field">
                <label htmlFor="nuvem-url">Endereço da API</label>
                <input id="nuvem-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://sistema-protocolo-api.onrender.com" autoComplete="off" spellCheck={false} />
              </div>
              <div className="field">
                <label htmlFor="nuvem-token">Token deste computador</label>
                <input id="nuvem-token" type="password" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" spellCheck={false} />
              </div>
              {erro && <p className="nuvem-erro" role="alert">{erro}</p>}
              <p className="muted small">O primeiro contato pode levar até 1 minuto (o servidor gratuito “acorda” sob demanda).</p>
              <div className="modal-actions">
                {estado.estado !== "desligado" && <button type="button" className="btn ghost" onClick={() => setEditando(false)}>Cancelar</button>}
                <button className="btn primary" disabled={ocupado || !url || token.trim().length < 20}>{ocupado ? "Conectando…" : "Conectar"}</button>
              </div>
            </form>
          ) : confirmarDesligar ? (
            <div className="nuvem-confirma">
              <p><strong>Desligar a nuvem neste computador?</strong></p>
              <p className="muted">
                {estado.pendentes
                  ? `${estado.pendentes} item(ns) ainda não subiram. Eles continuam guardados aqui e sobem quando a nuvem for ligada de novo.`
                  : "Tudo já foi enviado. Os registros continuam neste computador normalmente."}
              </p>
              <div className="modal-actions">
                <button className="btn ghost" onClick={() => setConfirmarDesligar(false)}>Cancelar</button>
                <button className="btn danger" onClick={() => void desligar()}>Desligar</button>
              </div>
            </div>
          ) : (
            <div className="modal-actions">
              <button className="btn danger-ghost btn ghost" onClick={() => setConfirmarDesligar(true)}>Desligar</button>
              <button className="btn ghost" onClick={() => { setEditando(true); setErro(null); }}>Trocar servidor/token</button>
              <button className="btn primary" disabled={ocupado || estado.estado === "sincronizando"} onClick={() => void sincronizar()}>
                <Icon name="refresh" size={16} />{ocupado || estado.estado === "sincronizando" ? "Enviando…" : "Sincronizar agora"}
              </button>
            </div>
          )}
        </>
      )}
    </Modal>
  );
}
