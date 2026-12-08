import React, { useEffect } from "react";

const PATHS: Record<string, string> = {
  inbox: "M3 13h5l2 3h4l2-3h5M5 5h14l2 8v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-6z",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
  eye: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  logout: "M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 17l5-5-5-5M15 12H3",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4",
  download: "M12 4v11m0 0-4-4m4 4 4-4M5 20h14",
  x: "M6 6l12 12M18 6 6 18",
  print: "M7 9V4h10v5M7 18H5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M7 14h10v6H7z",
  doc: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h6",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6",
  plus: "M12 5v14M5 12h14",
  refresh: "M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"
};

export function Icon({ name, size = 18 }: { name: string; size?: number }) {
  return (
    <svg className="ico" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name] ?? ""} />
    </svg>
  );
}

export function Modal({ titulo, onClose, children, largura = 720 }: {
  titulo: React.ReactNode; onClose: () => void; children: React.ReactNode; largura?: number;
}) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
  return (
    <div className="modal-fundo" onMouseDown={onClose}>
      <div className="modal" role="dialog" aria-modal="true" style={{ maxWidth: largura }} onMouseDown={(e) => e.stopPropagation()}>
        <header className="modal-topo">
          <h2>{titulo}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Fechar"><Icon name="x" /></button>
        </header>
        <div className="modal-corpo">{children}</div>
      </div>
    </div>
  );
}

export function Status({ status, excluido }: { status: "pendente" | "concluido"; excluido?: boolean }) {
  if (excluido) return <span className="pill err">Excluído</span>;
  return status === "concluido" ? <span className="pill ok">Assinado</span> : <span className="pill warn">Pendente</span>;
}

export function Aviso({ tipo = "err", children }: { tipo?: "err" | "ok"; children: React.ReactNode }) {
  return <p className={`aviso ${tipo}`} role={tipo === "err" ? "alert" : "status"}>{children}</p>;
}
