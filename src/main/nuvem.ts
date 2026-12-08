/**
 * Ligação do Sincronizador com o Electron: guarda a configuração (token
 * cifrado pelo Windows), agenda os ciclos e avisa a tela sobre o estado.
 */
import { BrowserWindow, net, safeStorage, powerMonitor } from "electron";
import fs from "node:fs";
import path from "node:path";
import { Sincronizador, testarConexao, type ConfigNuvem, type EstadoNuvem } from "./sync";

const INTERVALO_OK_MS = 2 * 60_000;
const ESPERAS_FALHA_MS = [30_000, 60_000, 120_000, 300_000];

type Arquivo = { apiUrl: string; token: string; cifrado: boolean };

class Nuvem {
  private arquivo = "";
  private cfg: ConfigNuvem | null = null;
  private sinc: Sincronizador | null = null;
  private timer: NodeJS.Timeout | null = null;
  private falhas = 0;

  iniciar(userData: string) {
    this.arquivo = path.join(userData, "nuvem.json");
    this.cfg = this.ler();
    this.sinc = new Sincronizador({
      obterConfig: () => this.cfg,
      online: () => net.isOnline(),
      aoMudar: (e) => this.avisar(e)
    });
    powerMonitor.on("resume", () => this.agendar(5_000));
    this.agendar(5_000);
  }

  ligada() { return !!this.cfg; }

  /** Chamado depois de cada mudança local: envia logo, se possível. */
  cutucar() { if (this.cfg) this.agendar(2_000); }

  status(): EstadoNuvem & { apiUrl: string | null } {
    return { ...this.sinc!.estado(), apiUrl: this.cfg?.apiUrl ?? null };
  }

  async sincronizarAgora() {
    this.sinc!.reenviarComErro();
    this.falhas = 0;
    if (this.timer) clearTimeout(this.timer);
    await this.ciclo();
    return this.status();
  }

  async configurar(apiUrl: string, token: string) {
    const url = normalizarUrl(apiUrl);
    const t = String(token ?? "").trim();
    if (t.length < 20) throw new Error("Token inválido");
    const estacaoId = await testarConexao({ apiUrl: url, token: t }).catch((e) => {
      if (e?.status === 401) throw new Error("A API recusou o token");
      throw new Error(`Não foi possível conectar: ${e?.message ?? e}`);
    });
    this.salvar({ apiUrl: url, token: t });
    this.cfg = { apiUrl: url, token: t };
    this.falhas = 0;
    this.agendar(500);
    return { estacaoId };
  }

  desconectar() {
    fs.rmSync(this.arquivo, { force: true });
    this.cfg = null;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.agendar(0);
  }

  // ---------------- interno ----------------

  private agendar(ms: number) {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => { void this.ciclo(); }, ms);
  }

  private async ciclo() {
    this.timer = null;
    const e = await this.sinc!.rodar();
    if (e.estado === "desligado") return;
    if (e.estado === "ok") { this.falhas = 0; this.agendar(INTERVALO_OK_MS); return; }
    const espera = ESPERAS_FALHA_MS[Math.min(this.falhas, ESPERAS_FALHA_MS.length - 1)];
    this.falhas++;
    // Token recusado não se resolve sozinho: tenta bem menos.
    this.agendar(e.estado === "erro" ? 15 * 60_000 : espera);
  }

  private avisar(e: EstadoNuvem) {
    const dados = { ...e, apiUrl: this.cfg?.apiUrl ?? null };
    for (const w of BrowserWindow.getAllWindows()) w.webContents.send("nuvem:estado", dados);
  }

  private ler(): ConfigNuvem | null {
    try {
      const a = JSON.parse(fs.readFileSync(this.arquivo, "utf8")) as Arquivo;
      const token = a.cifrado ? safeStorage.decryptString(Buffer.from(a.token, "base64")) : a.token;
      return a.apiUrl && token ? { apiUrl: a.apiUrl, token } : null;
    } catch {
      return null;
    }
  }

  private salvar(c: ConfigNuvem) {
    const cifrado = safeStorage.isEncryptionAvailable();
    const a: Arquivo = {
      apiUrl: c.apiUrl,
      token: cifrado ? safeStorage.encryptString(c.token).toString("base64") : c.token,
      cifrado
    };
    fs.writeFileSync(this.arquivo, JSON.stringify(a, null, 2));
  }
}

function normalizarUrl(v: string): string {
  let u: URL;
  try { u = new URL(String(v ?? "").trim()); } catch { throw new Error("Endereço da API inválido"); }
  const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
  if (u.protocol !== "https:" && !(local && u.protocol === "http:")) throw new Error("O endereço da API precisa começar com https://");
  return u.origin;
}

export const nuvem = new Nuvem();
