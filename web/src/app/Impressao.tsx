/**
 * Impressão no navegador: a ficha de protocolo e o relatório (PDF) são montados num
 * container só de impressão e o navegador abre a janela de imprimir, onde também
 * dá para escolher "Salvar como PDF". Substitui a janela de impressão do Electron.
 */
import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { assinatura, type Atendimento } from "./dados";
import { recortarAssinatura } from "../comum/recorte";

export type Pedido =
  | { tipo: "ficha"; a: Atendimento }
  | { tipo: "relatorio"; rows: Atendimento[]; assinaturas: Map<string, string> };

const dataBR = (iso: string) => new Date(iso).toLocaleString("pt-BR");

/** Espera as imagens carregarem (com limite) antes de imprimir. */
async function imagensProntas(el: HTMLElement, ms = 8000) {
  const imgs = [...el.querySelectorAll("img")];
  await Promise.race([
    Promise.all(imgs.map((i) => (i.complete ? Promise.resolve() : new Promise((r) => { i.onload = i.onerror = () => r(null); })))),
    new Promise((r) => setTimeout(r, ms))
  ]);
}

export function Impressao({ pedido, onFim }: { pedido: Pedido; onFim: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const onFimRef = useRef(onFim);
  onFimRef.current = onFim;
  /** Assinaturas já recortadas, por atendimento. undefined = ainda preparando. */
  const [sigs, setSigs] = useState<Map<string, string> | undefined>(undefined);

  useEffect(() => {
    let vivo = true;
    (async () => {
      let urls = new Map<string, string>();
      if (pedido.tipo === "relatorio") urls = pedido.assinaturas;
      else if (pedido.a.status === "concluido") {
        const s = await assinatura(pedido.a.id).catch(() => null);
        if (s && s.mime.startsWith("image/")) urls.set(pedido.a.id, s.url);
      }
      const prontas = new Map<string, string>();
      for (const [id, u] of urls) prontas.set(id, await recortarAssinatura(u));
      if (vivo) setSigs(prontas);
    })();
    return () => { vivo = false; };
  }, [pedido]);

  useEffect(() => {
    if (!sigs || !ref.current) return;
    let vivo = true;
    const fim = () => { if (vivo) onFimRef.current(); };
    (async () => {
      await imagensProntas(ref.current!);
      if (!vivo) return;
      window.addEventListener("afterprint", fim, { once: true });
      window.print();
    })();
    return () => { vivo = false; window.removeEventListener("afterprint", fim); };
  }, [sigs]);

  const alvo = document.getElementById("impressao");
  if (!alvo || !sigs) return null;
  return createPortal(
    <div ref={ref}>
      {pedido.tipo === "ficha"
        ? <Ficha a={pedido.a} sig={sigs.get(pedido.a.id) ?? null} />
        : <Relatorio rows={pedido.rows} assinaturas={sigs} />}
    </div>,
    alvo
  );
}

function Ficha({ a, sig }: { a: Atendimento; sig: string | null }) {
  return (
    <div className="ficha">
      <div className="ficha-head">
        <img src="/img/governo-sp.jpg" alt="" />
        <img src="/img/ure-leste3.png" alt="" />
      </div>
      <h1>FICHA DE PROTOCOLO</h1>
      <div className="ficha-sub">Registro de atendimento</div>
      <div className="ficha-grid">
        <div className="ficha-campo full"><div className="rot">Nome</div><div className="val">{a.nome}</div></div>
        <div className="ficha-campo"><div className="rot">CPF</div><div className="val">{a.cpf}</div></div>
        <div className="ficha-campo"><div className="rot">Telefone</div><div className="val">{a.telefone}</div></div>
        <div className="ficha-campo"><div className="rot">Setor a visitar</div><div className="val"><span className="ficha-setor">{a.setor ?? "—"}</span></div></div>
        <div className="ficha-campo"><div className="rot">Data / hora</div><div className="val">{dataBR(a.created_at)}</div></div>
        <div className="ficha-campo full"><div className="rot">Motivo da visita</div><div className="val">{a.motivo || "—"}</div></div>
      </div>
      <div className="ficha-sig">
        <div className="rot">Assinatura</div>
        <div className="ficha-sig-area">{sig && <img src={sig} alt="Assinatura" />}</div>
        <div className="ficha-sigline">Assinatura do visitante</div>
      </div>
      <div className="ficha-pe">Protocolo nº {a.id.slice(0, 8).toUpperCase()}</div>
    </div>
  );
}

function Relatorio({ rows, assinaturas }: { rows: Atendimento[]; assinaturas: Map<string, string> }) {
  return (
    <div className="relatorio">
      <h1>Relatório de Atendimentos</h1>
      <p className="relatorio-sub">Gerado em {new Date().toLocaleString("pt-BR")} · {rows.length} registro(s)</p>
      {rows.map((r) => (
        <div key={r.id} className="relatorio-item">
          <div className="relatorio-topo">
            <strong>{r.nome}</strong>
            <span className={r.status}>{r.status === "concluido" ? "CONCLUÍDO" : "PENDENTE"}</span>
          </div>
          <div className="relatorio-meta">CPF {r.cpf} · Tel. {r.telefone} · Setor {r.setor ?? "—"} · {dataBR(r.created_at)}</div>
          <div className="relatorio-meta">Motivo: {r.motivo ?? "—"}</div>
          {assinaturas.get(r.id) && <img src={assinaturas.get(r.id)} alt="Assinatura" />}
        </div>
      ))}
    </div>
  );
}

/** CSV no mesmo formato do app antigo (; e BOM para o Excel abrir com acentos). */
export function baixarCsv(rows: Atendimento[]) {
  const cab = "ID;Nome;CPF;Telefone;Setor;Motivo;Status;Data\n";
  const corpo = rows.map((r) =>
    [r.id, r.nome, r.cpf, r.telefone, r.setor, r.motivo, r.status === "concluido" ? "Concluído" : "Pendente", dataBR(r.created_at)]
      .map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(";")
  ).join("\n");
  const url = URL.createObjectURL(new Blob(["﻿" + cab + corpo], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `atendimentos-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
