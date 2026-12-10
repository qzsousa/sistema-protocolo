/**
 * Anexos esperando envio, guardados no IndexedDB do navegador.
 *
 * O localStorage não serve para arquivos (cota pequena, só texto). Aqui o arquivo fica inteiro
 * até a nuvem confirmar que recebeu; só então sai daqui. A chave é atendimento + sha256, então
 * anexar o mesmo arquivo duas vezes não duplica, e o reenvio é seguro (a API reconhece o hash).
 */

import type { Atendimento } from "./dados";

export type AnexoPendente = {
  chave: string;
  atendimentoId: string;
  /** Cópia do atendimento no momento do anexo: vira "concluído" quando o arquivo chegar. */
  atendimento: Atendimento;
  mime: string;
  sha256: string;
  registradaEm: string;
  arquivo: Blob;
  /** Recusado pela nuvem de forma definitiva: não tenta mais, mostra o motivo. */
  erro?: string;
};

const BANCO = "protocolo";
const LOJA = "anexos";

let conexao: Promise<IDBDatabase> | null = null;

function abrir(): Promise<IDBDatabase> {
  conexao ??= new Promise((ok, falha) => {
    const req = indexedDB.open(BANCO, 1);
    req.onupgradeneeded = () => {
      const loja = req.result.createObjectStore(LOJA, { keyPath: "chave" });
      loja.createIndex("atendimento", "atendimentoId");
    };
    req.onsuccess = () => ok(req.result);
    req.onerror = () => { conexao = null; falha(req.error); };
  });
  return conexao;
}

async function transacao<T>(modo: IDBTransactionMode, fn: (loja: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await abrir();
  return new Promise((ok, falha) => {
    const tx = db.transaction(LOJA, modo);
    const req = fn(tx.objectStore(LOJA));
    // Só conta como gravado quando a transação termina (o disco confirmou).
    tx.oncomplete = () => ok(req.result);
    tx.onerror = () => falha(tx.error);
    tx.onabort = () => falha(tx.error ?? new Error("Gravação cancelada pelo navegador"));
  });
}

export const guardarAnexo = (a: AnexoPendente) => transacao("readwrite", (l) => l.put(a)).then(() => undefined);
export const removerAnexo = (chave: string) => transacao("readwrite", (l) => l.delete(chave)).then(() => undefined);
export const listarAnexos = () => transacao<AnexoPendente[]>("readonly", (l) => l.getAll());

/** O anexo mais recente ainda não enviado de um atendimento (para mostrar no detalhe). */
export async function anexoDe(atendimentoId: string): Promise<AnexoPendente | null> {
  const todos = await transacao<AnexoPendente[]>("readonly", (l) => l.index("atendimento").getAll(atendimentoId));
  return todos.filter((a) => !a.erro).sort((a, b) => b.registradaEm.localeCompare(a.registradaEm))[0] ?? null;
}

/** Pede ao navegador para não apagar estes dados quando faltar espaço em disco. */
export function pedirArmazenamentoPersistente() {
  void navigator.storage?.persist?.().catch(() => false);
}
