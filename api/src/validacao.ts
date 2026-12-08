/** Validação do que chega do app. Tudo que não passa aqui é recusado com 400. */

export type LinhaAtendimento = {
  id: string;
  nome: string;
  cpf: string;
  telefone: string;
  setor: string | null;
  motivo: string | null;
  status: "pendente" | "concluido";
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};

export const MAX_LOTE = 200;
export const MAX_ARQUIVO = 15 * 1024 * 1024;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA256 = /^[0-9a-f]{64}$/;

export const ehUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
export const ehSha256 = (v: unknown): v is string => typeof v === "string" && SHA256.test(v);

export const ehDataIso = (v: unknown): v is string =>
  typeof v === "string" && v.length <= 40 && /^\d{4}-\d{2}-\d{2}T/.test(v) && !Number.isNaN(Date.parse(v));

function texto(v: unknown, max: number, obrigatorio: boolean): string | null | undefined {
  if (v === null || v === undefined || v === "") return obrigatorio ? undefined : null;
  if (typeof v !== "string" || v.length > max) return undefined;
  return v;
}

/** Retorna a linha normalizada, ou uma mensagem de erro. */
export function validarLinha(x: any): LinhaAtendimento | string {
  if (!x || typeof x !== "object") return "registro inválido";
  if (!ehUuid(x.id)) return "id inválido";
  const nome = texto(x.nome, 200, true);
  const cpf = texto(x.cpf, 20, true);
  const telefone = texto(x.telefone, 30, true);
  const setor = texto(x.setor, 100, false);
  const motivo = texto(x.motivo, 2000, false);
  if (nome === undefined) return `nome inválido (${x.id})`;
  if (cpf === undefined) return `cpf inválido (${x.id})`;
  if (telefone === undefined) return `telefone inválido (${x.id})`;
  if (setor === undefined) return `setor inválido (${x.id})`;
  if (motivo === undefined) return `motivo inválido (${x.id})`;
  if (x.status !== "pendente" && x.status !== "concluido") return `status inválido (${x.id})`;
  if (!ehDataIso(x.created_at) || !ehDataIso(x.updated_at)) return `datas inválidas (${x.id})`;
  if (x.deleted_at != null && !ehDataIso(x.deleted_at)) return `deleted_at inválido (${x.id})`;
  return {
    id: x.id.toLowerCase(), nome: nome!, cpf: cpf!, telefone: telefone!, setor, motivo,
    status: x.status, created_at: x.created_at, updated_at: x.updated_at, deleted_at: x.deleted_at ?? null
  };
}

export const MIME_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "application/pdf": "pdf"
};

export const ORIGENS = new Set(["celular", "anexo", "desconhecida"]);
export const PAPEIS = new Set(["leitura", "admin"]);

export const ehEmail = (v: unknown): v is string =>
  typeof v === "string" && v.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
