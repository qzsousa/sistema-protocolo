import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import fs from "node:fs";
import { app } from "electron";

let db: DatabaseSync;

export function initDb() {
  const userData = app.getPath("userData");
  const dbDir = path.join(userData, "data");
  fs.mkdirSync(dbDir, { recursive: true });
  const dbPath = path.join(dbDir, "protocolo.db");
  db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    CREATE TABLE IF NOT EXISTS atendimentos (
      id TEXT PRIMARY KEY,
      nome TEXT NOT NULL,
      cpf TEXT NOT NULL,
      telefone TEXT NOT NULL,
      setor TEXT,
      motivo TEXT,
      assinatura_path TEXT,
      status TEXT NOT NULL DEFAULT 'pendente',
      created_at TEXT NOT NULL
    );
  `);
  migrar();
  db.exec("CREATE INDEX IF NOT EXISTS idx_atendimentos_created_at ON atendimentos(created_at DESC);");
  return db;
}

/** Adiciona colunas novas em bancos criados por versões anteriores. */
function migrar() {
  const cols = new Set((db.prepare("PRAGMA table_info(atendimentos)").all() as { name: string }[]).map((c) => c.name));
  if (!cols.has("setor")) db.exec("ALTER TABLE atendimentos ADD COLUMN setor TEXT");
  if (!cols.has("motivo")) db.exec("ALTER TABLE atendimentos ADD COLUMN motivo TEXT");
}

export function getDb() {
  if (!db) throw new Error("DB not initialized");
  return db;
}

export type Atendimento = {
  id: string;
  nome: string;
  cpf: string;
  telefone: string;
  setor: string | null;
  motivo: string | null;
  assinatura_path: string | null;
  status: "pendente" | "concluido";
  created_at: string;
};

type Stmts = ReturnType<typeof prepararStmts>;
let stmts: Stmts | null = null;

function prepararStmts() {
  const d = getDb();
  return {
    inserir: d.prepare("INSERT INTO atendimentos (id, nome, cpf, telefone, setor, motivo, created_at) VALUES (?,?,?,?,?,?,?)"),
    listar: d.prepare("SELECT * FROM atendimentos ORDER BY created_at DESC"),
    porId: d.prepare("SELECT * FROM atendimentos WHERE id = ?"),
    concluir: d.prepare("UPDATE atendimentos SET assinatura_path = ?, status = 'concluido' WHERE id = ?"),
    excluir: d.prepare("DELETE FROM atendimentos WHERE id = ?")
  };
}

/** Statements preparados uma única vez e reutilizados. */
export function q(): Stmts {
  if (!stmts) stmts = prepararStmts();
  return stmts;
}
