import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import fs from "node:fs";

let db: DatabaseSync;

/** Abre (ou cria) o banco. `dir` é a pasta userData do app; ":memory:" nos testes. */
export function initDb(dir: string | ":memory:") {
  let dbPath = ":memory:";
  if (dir !== ":memory:") {
    const dbDir = path.join(dir, "data");
    fs.mkdirSync(dbDir, { recursive: true });
    dbPath = path.join(dbDir, "protocolo.db");
  }
  if (db?.isOpen) db.close();
  db = new DatabaseSync(dbPath);
  stmts = null;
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
  db.exec("CREATE INDEX IF NOT EXISTS idx_atendimentos_sync ON atendimentos(sync_status) WHERE sync_status <> 'enviado';");
  return db;
}

/** Adiciona colunas/tabelas novas em bancos criados por versões anteriores. */
function migrar() {
  const cols = new Set((db.prepare("PRAGMA table_info(atendimentos)").all() as { name: string }[]).map((c) => c.name));
  if (!cols.has("setor")) db.exec("ALTER TABLE atendimentos ADD COLUMN setor TEXT");
  if (!cols.has("motivo")) db.exec("ALTER TABLE atendimentos ADD COLUMN motivo TEXT");

  // Sincronização com a nuvem (v0.2). Todo registro antigo entra na fila de envio.
  if (!cols.has("updated_at")) {
    db.exec("BEGIN");
    try {
      db.exec(`
        ALTER TABLE atendimentos ADD COLUMN updated_at TEXT;
        ALTER TABLE atendimentos ADD COLUMN deleted_at TEXT;
        ALTER TABLE atendimentos ADD COLUMN sync_status TEXT NOT NULL DEFAULT 'pendente';
        ALTER TABLE atendimentos ADD COLUMN sync_erro TEXT;
        ALTER TABLE atendimentos ADD COLUMN synced_at TEXT;
        UPDATE atendimentos SET updated_at = created_at;
      `);
      db.exec(`
        CREATE TABLE IF NOT EXISTS assinaturas_locais (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          atendimento_id TEXT NOT NULL,
          path TEXT NOT NULL,
          origem TEXT NOT NULL,
          registrada_em TEXT NOT NULL,
          enviado_em TEXT,
          erro TEXT
        );
        INSERT INTO assinaturas_locais (atendimento_id, path, origem, registrada_em)
          SELECT id, assinatura_path, 'desconhecida', created_at FROM atendimentos WHERE assinatura_path IS NOT NULL;
      `);
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  db.exec("CREATE INDEX IF NOT EXISTS idx_assinaturas_locais_pend ON assinaturas_locais(enviado_em) WHERE enviado_em IS NULL;");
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
  updated_at: string;
  deleted_at: string | null;
  sync_status: "pendente" | "enviado" | "erro";
};

export type OrigemAssinatura = "celular" | "anexo" | "desconhecida";

type Stmts = ReturnType<typeof prepararStmts>;
let stmts: Stmts | null = null;

function prepararStmts() {
  const d = getDb();
  return {
    inserir: d.prepare(
      "INSERT INTO atendimentos (id, nome, cpf, telefone, setor, motivo, created_at, updated_at, sync_status) VALUES (?,?,?,?,?,?,?,?, 'pendente')"),
    listar: d.prepare("SELECT * FROM atendimentos WHERE deleted_at IS NULL ORDER BY created_at DESC"),
    porId: d.prepare("SELECT * FROM atendimentos WHERE id = ? AND deleted_at IS NULL"),
    concluir: d.prepare(
      "UPDATE atendimentos SET assinatura_path = ?, status = 'concluido', updated_at = ?, sync_status = 'pendente', sync_erro = NULL WHERE id = ?"),
    registrarArquivo: d.prepare(
      "INSERT INTO assinaturas_locais (atendimento_id, path, origem, registrada_em) VALUES (?,?,?,?)"),
    marcarExcluido: d.prepare(
      "UPDATE atendimentos SET deleted_at = ?, updated_at = ?, sync_status = 'pendente', sync_erro = NULL WHERE id = ?"),
    apagar: d.prepare("DELETE FROM atendimentos WHERE id = ?"),
    arquivosDe: d.prepare("SELECT path FROM assinaturas_locais WHERE atendimento_id = ?"),
    apagarArquivosDe: d.prepare("DELETE FROM assinaturas_locais WHERE atendimento_id = ?")
  };
}

/** Statements preparados uma única vez e reutilizados. */
export function q(): Stmts {
  if (!stmts) stmts = prepararStmts();
  return stmts;
}

const agoraIso = () => new Date().toISOString();

/**
 * Marca o atendimento como assinado com o arquivo `path` e põe o arquivo na fila de envio.
 * O arquivo anterior (se houver) continua na fila até subir, para a nuvem guardar o histórico.
 */
export function concluirAtendimento(id: string, path: string, origem: OrigemAssinatura) {
  const agora = agoraIso();
  getDb().exec("BEGIN");
  try {
    q().concluir.run(path, agora, id);
    q().registrarArquivo.run(id, path, origem, agora);
    getDb().exec("COMMIT");
  } catch (e) {
    getDb().exec("ROLLBACK");
    throw e;
  }
}

/**
 * Exclui da tela. Com a nuvem ligada, só marca como excluído: o registro e os arquivos
 * ficam guardados até subirem, e a nuvem mantém o histórico. Sem nuvem, apaga de vez.
 * Retorna os arquivos que podem ser apagados do disco agora.
 */
export function excluirAtendimento(id: string, nuvemLigada: boolean): string[] {
  if (nuvemLigada) {
    const agora = agoraIso();
    q().marcarExcluido.run(agora, agora, id);
    return [];
  }
  const arquivos = (q().arquivosDe.all(id) as { path: string }[]).map((r) => r.path);
  const row = getDb().prepare("SELECT assinatura_path FROM atendimentos WHERE id = ?").get(id) as { assinatura_path: string | null } | undefined;
  getDb().exec("BEGIN");
  try {
    q().apagarArquivosDe.run(id);
    q().apagar.run(id);
    getDb().exec("COMMIT");
  } catch (e) {
    getDb().exec("ROLLBACK");
    throw e;
  }
  if (row?.assinatura_path) arquivos.push(row.assinatura_path);
  return [...new Set(arquivos)];
}
