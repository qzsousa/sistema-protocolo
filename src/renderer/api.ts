export type Status = "pendente" | "concluido";

export type Atendimento = {
  id: string;
  nome: string;
  cpf: string;
  telefone: string;
  setor: string | null;
  motivo: string | null;
  assinatura_path: string | null;
  status: Status;
  created_at: string;
};

export type EstadoNuvem = {
  estado: "desligado" | "sincronizando" | "ok" | "offline" | "erro";
  pendentes: number;
  comErro: number;
  ultimoSync: string | null;
  mensagem: string | null;
  apiUrl: string | null;
};

export type IpInfo = { name: string; address: string };
export type Sessao = { token: string; port: number; expiresAt: number };
export type NovoAtendimento = { nome: string; cpf: string; telefone: string; setor: string; motivo: string };
type Erro = { error: string };

type Api = {
  criarAtendimento(d: NovoAtendimento): Promise<Sessao & { id: string }>;
  listarAtendimentos(): Promise<Atendimento[]>;
  exportarCsv(ids?: string[]): Promise<string | null>;
  exportarPdf(ids?: string[]): Promise<string | null | Erro>;
  excluir(id: string): Promise<boolean>;
  imprimir(id: string): Promise<{ ok: true } | Erro>;
  selecionarAnexo(): Promise<{ path: string; dataUrl: string | null; ext: string } | null>;
  confirmarAnexo(id: string, src: string): Promise<string>;
  obterImagem(id: string): Promise<string | null>;
  novaSessao(id: string): Promise<Sessao | null>;
  getPort(): Promise<number>;
  getIps(): Promise<IpInfo[]>;
  nuvemStatus(): Promise<EstadoNuvem>;
  nuvemConfigurar(apiUrl: string, token: string): Promise<{ estacaoId: string }>;
  nuvemDesconectar(): Promise<EstadoNuvem>;
  nuvemSincronizar(): Promise<EstadoNuvem>;
  onNuvem(cb: (e: EstadoNuvem) => void): () => void;
};

declare global { interface Window { api: Api } }

export const api = () => window.api;

/** Remove o prefixo "Error invoking remote method ..." que o Electron adiciona aos erros de IPC. */
export function mensagemErro(e: unknown, padrao = "Erro inesperado"): string {
  const m = (e as any)?.message ? String((e as any).message) : "";
  return m.replace(/^Error invoking remote method '[^']+': (Error: )?/, "") || padrao;
}

export const linkSessao = (ip: string, s: Sessao) => `http://${ip}:${s.port}/?token=${s.token}`;
