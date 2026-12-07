export const SETORES = [
  "SEGRE",
  "SEMAT",
  "SEFISC",
  "SETEC",
  "SEINTEC",
  "SEOM",
  "ASURE",
  "SEAPE",
  "SEFREP",
  "SEVESC",
  "SEAFIN",
  "SECOMSE",
  "SEFIN",
  "SEPES",
  "SUPERVISÃO",
  "EEC"
] as const;

export type Setor = (typeof SETORES)[number];

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toUpperCase();

/** Converte o texto digitado no setor oficial (ignora maiúsculas/acentos). Retorna null se não existir. */
export function normalizarSetor(valor: string): Setor | null {
  const alvo = semAcento(valor);
  if (!alvo) return null;
  return SETORES.find((s) => semAcento(s) === alvo) ?? null;
}

export const MOTIVO_MAX = 300;
