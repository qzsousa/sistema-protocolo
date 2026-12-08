import { app, BrowserWindow, ipcMain, dialog, shell, nativeImage } from "electron";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import { randomUUID } from "node:crypto";
import { initDb, q, concluirAtendimento, excluirAtendimento, type Atendimento } from "./db";
import { nuvem } from "./nuvem";
import { createLocalServer, createSession } from "./server";
import { validarCpf, formatarCpf, formatarTelefone } from "../renderer/cpf";
import { normalizarSetor, MOTIVO_MAX } from "../shared/setores";

let mainWindow: BrowserWindow | null = null;
let serverPort = 3000;

async function startServer() {
  for (let p = 3000; p <= 3010; p++) {
    try {
      await createLocalServer(p, path.join(__dirname, "../mobile"));
      serverPort = p;
      return;
    } catch (e: any) {
      if (e?.code !== "EADDRINUSE") throw e;
    }
  }
  throw new Error("Nenhuma porta disponível entre 3000 e 3010");
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: "#f5f7fb",
    icon: path.join(__dirname, "../../assets/icon.ico"),
    autoHideMenuBar: true,
    show: false,
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true }
  });
  mainWindow.once("ready-to-show", () => mainWindow?.show());
  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) mainWindow.loadURL(devUrl);
  else mainWindow.loadFile(path.join(__dirname, "../renderer/index.html"));
}

app.whenReady().then(async () => {
  process.env.USER_DATA = app.getPath("userData");
  initDb(app.getPath("userData"));
  nuvem.iniciar(app.getPath("userData"));
  await startServer();
  createWindow();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });

// ---------- helpers ----------

const esc = (v: unknown) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

const fileUrl = (p: string) => "file:///" + p.replace(/\\/g, "/").replace(/^\/+/, "");

const MIME: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg" };

const dataBR = (iso: string) => new Date(iso).toLocaleString("pt-BR");

type NovoAtendimento = { nome: string; cpf: string; telefone: string; setor: string; motivo: string };

function validar(data: NovoAtendimento) {
  const nome = String(data?.nome ?? "").trim().replace(/\s+/g, " ");
  const motivo = String(data?.motivo ?? "").trim();
  const setor = normalizarSetor(String(data?.setor ?? ""));
  if (!nome) throw new Error("Nome obrigatório");
  if (!validarCpf(String(data?.cpf ?? ""))) throw new Error("CPF inválido");
  if (String(data?.telefone ?? "").replace(/\D/g, "").length < 10) throw new Error("Telefone inválido");
  if (!setor) throw new Error("Setor inválido");
  if (!motivo) throw new Error("Motivo da visita obrigatório");
  return {
    nome,
    cpf: formatarCpf(data.cpf),
    telefone: formatarTelefone(data.telefone),
    setor,
    motivo: motivo.slice(0, MOTIVO_MAX)
  };
}

async function salvarComo(e: Electron.IpcMainInvokeEvent, title: string, nome: string, ext: string) {
  const win = BrowserWindow.fromWebContents(e.sender)!;
  const stamp = new Date().toISOString().slice(0, 10);
  const res = await dialog.showSaveDialog(win, {
    title,
    defaultPath: `${nome}-${stamp}.${ext}`,
    filters: [{ name: ext.toUpperCase(), extensions: [ext] }]
  });
  return res.canceled || !res.filePath ? null : res.filePath;
}

// ---------- IPC ----------

ipcMain.handle("atendimento:criar", (_e, data: NovoAtendimento) => {
  const v = validar(data);
  const id = randomUUID();
  const agora = new Date().toISOString();
  q().inserir.run(id, v.nome, v.cpf, v.telefone, v.setor, v.motivo, agora, agora);
  nuvem.cutucar();
  const session = createSession(id);
  return { id, token: session.token, port: serverPort, expiresAt: session.expiresAt };
});

ipcMain.handle("atendimento:listar", () => q().listar.all());

/** Todos os atendimentos, ou apenas os ids informados (exportação do que está filtrado na tela). */
function linhas(ids?: string[]) {
  const rows = q().listar.all() as Atendimento[];
  if (!Array.isArray(ids)) return rows;
  const set = new Set(ids);
  return rows.filter((r) => set.has(r.id));
}

ipcMain.handle("atendimento:exportarCsv", async (e, ids?: string[]) => {
  const file = await salvarComo(e, "Salvar CSV", "atendimentos", "csv");
  if (!file) return null;
  const rows = linhas(ids);
  const header = "ID;Nome;CPF;Telefone;Setor;Motivo;Status;Data;Assinatura\n";
  const body = rows
    .map((r) =>
      [r.id, r.nome, r.cpf, r.telefone, r.setor, r.motivo, r.status === "concluido" ? "Concluído" : "Pendente", dataBR(r.created_at), r.assinatura_path]
        .map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`)
        .join(";")
    )
    .join("\n");
  fs.writeFileSync(file, "﻿" + header + body, "utf8");
  shell.showItemInFolder(file);
  return file;
});

ipcMain.handle("atendimento:exportarPdf", async (e, ids?: string[]) => {
  const file = await salvarComo(e, "Salvar PDF", "atendimentos", "pdf");
  if (!file) return null;
  try {
    const PDFDocument = require("pdfkit");
    const rows = linhas(ids);
    const doc = new PDFDocument({ size: "A4", margin: 40, bufferPages: true });
    const stream = fs.createWriteStream(file);
    doc.pipe(stream);

    const W = doc.page.width - 80;
    doc.font("Helvetica-Bold").fontSize(16).fillColor("#111").text("Relatório de Atendimentos", { align: "center" });
    doc.font("Helvetica").fontSize(9).fillColor("#666")
      .text(`Gerado em ${new Date().toLocaleString("pt-BR")} · ${rows.length} registro(s)`, { align: "center" });
    doc.moveDown(1);

    for (const r of rows) {
      const sigBuf = assinaturaRecortada(r.assinatura_path);
      const temImg = !!sigBuf;
      const altura = 74 + (temImg ? 60 : 0);
      if (doc.y + altura > doc.page.height - 50) doc.addPage();
      const y0 = doc.y;
      doc.roundedRect(40, y0, W, altura, 6).strokeColor("#d6dbe3").lineWidth(0.8).stroke();
      doc.font("Helvetica-Bold").fontSize(11).fillColor("#111").text(r.nome, 52, y0 + 10, { width: W - 140 });
      doc.font("Helvetica").fontSize(8).fillColor(r.status === "concluido" ? "#166534" : "#92400e")
        .text(r.status === "concluido" ? "CONCLUÍDO" : "PENDENTE", 40, y0 + 12, { width: W - 12, align: "right" });
      doc.fontSize(9).fillColor("#444")
        .text(`CPF ${r.cpf}  ·  Tel. ${r.telefone}  ·  Setor ${r.setor ?? "—"}  ·  ${dataBR(r.created_at)}`, 52, y0 + 28, { width: W - 24 })
        .text(`Motivo: ${r.motivo ?? "—"}`, 52, y0 + 42, { width: W - 24, height: 26, ellipsis: true });
      if (sigBuf) doc.image(sigBuf, 52, y0 + 70, { fit: [180, 56] });
      doc.y = y0 + altura + 8;
      doc.x = 40;
    }

    const range = doc.bufferedPageRange();
    for (let i = 0; i < range.count; i++) {
      doc.switchToPage(i);
      doc.font("Helvetica").fontSize(8).fillColor("#999")
        .text(`Página ${i + 1} de ${range.count}`, 40, doc.page.height - 30, { width: W, align: "right", lineBreak: false });
    }
    doc.end();
    await new Promise<void>((resolve, reject) => { stream.on("finish", () => resolve()); stream.on("error", reject); });
    shell.showItemInFolder(file);
    return file;
  } catch (err: any) {
    return { error: err?.message || String(err) };
  }
});

ipcMain.handle("atendimento:selecionarAnexo", async (e) => {
  const win = BrowserWindow.fromWebContents(e.sender)!;
  const res = await dialog.showOpenDialog(win, {
    title: "Selecionar página assinada",
    properties: ["openFile"],
    filters: [{ name: "Imagens/PDF", extensions: ["png", "jpg", "jpeg", "pdf"] }]
  });
  if (res.canceled || !res.filePaths.length) return null;
  const src = res.filePaths[0];
  const ext = path.extname(src).toLowerCase();
  const mime = MIME[ext];
  const dataUrl = mime ? `data:${mime};base64,` + fs.readFileSync(src).toString("base64") : null;
  return { path: src, dataUrl, ext };
});

ipcMain.handle("atendimento:confirmarAnexo", (_e, id: string, src: string) => {
  if (!q().porId.get(id)) throw new Error("Atendimento não encontrado");
  const ext = path.extname(src).toLowerCase();
  if (![".png", ".jpg", ".jpeg", ".pdf"].includes(ext)) throw new Error("Formato não suportado");
  const dir = path.join(app.getPath("userData"), "assinaturas");
  fs.mkdirSync(dir, { recursive: true });
  // Nome único: um novo anexo não sobrescreve o anterior antes de ele subir para a nuvem.
  const dest = path.join(dir, `${id}-${Date.now()}${ext}`);
  fs.copyFileSync(src, dest);
  concluirAtendimento(id, dest, "anexo");
  nuvem.cutucar();
  return dest;
});

/**
 * Recorta o espaço em branco ao redor da assinatura (o traço costuma ficar deslocado no canvas do celular),
 * para que ela fique centralizada na ficha. Retorna PNG, ou null se o arquivo não for imagem.
 */
function assinaturaRecortada(p: string | null | undefined): Buffer | null {
  if (!p || !fs.existsSync(p) || !MIME[path.extname(p).toLowerCase()]) return null;
  try {
    const img = nativeImage.createFromPath(p);
    if (img.isEmpty()) return null;
    const { width: w, height: h } = img.getSize();
    const bmp = img.toBitmap(); // BGRA
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        if (bmp[i + 3] > 24 && (bmp[i] + bmp[i + 1] + bmp[i + 2]) / 3 < 200) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
    }
    if (x1 < 0) return img.toPNG(); // nenhum traço detectado: mantém a imagem original
    const pad = Math.round(Math.max(w, h) * 0.02) + 6;
    const left = Math.max(0, x0 - pad), top = Math.max(0, y0 - pad);
    return img.crop({ x: left, y: top, width: Math.min(w, x1 + pad + 1) - left, height: Math.min(h, y1 + pad + 1) - top }).toPNG();
  } catch {
    return fs.readFileSync(p);
  }
}

const pngDataUrl = (b: Buffer) => "data:image/png;base64," + b.toString("base64");

function fichaHtml(row: Atendimento) {
  const assetsDir = path.join(__dirname, "..", "..", "assets");
  const logo = (f: string) => {
    const p = path.join(assetsDir, f);
    return fs.existsSync(p) ? `<img src="${fileUrl(p)}" style="height:60px;" />` : "<span></span>";
  };
  const recorte = assinaturaRecortada(row.assinatura_path);
  const sig = recorte ? `<img src="${pngDataUrl(recorte)}" alt="Assinatura" />` : "";
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Ficha de Protocolo</title>
  <style>
    *{box-sizing:border-box}
    body{font-family:"Segoe UI",Arial,sans-serif;margin:32px;color:#111;}
    .head{display:flex;justify-content:space-between;align-items:center;padding-bottom:12px;border-bottom:2px solid #111;margin-bottom:20px;}
    h1{text-align:center;margin:0 0 2px;font-size:22px;letter-spacing:.02em;}
    .sub{text-align:center;color:#555;font-size:12px;margin-bottom:24px;}
    .grid{display:grid;grid-template-columns:1fr 1fr;gap:14px 24px;margin-bottom:18px;}
    .full{grid-column:1/-1;}
    .field{border-bottom:1px solid #999;padding:6px 0;}
    .label{font-size:10px;text-transform:uppercase;letter-spacing:.1em;color:#555;}
    .value{font-size:15px;margin-top:3px;white-space:pre-wrap;word-break:break-word;}
    .setor{display:inline-block;font-weight:700;border:1.5px solid #111;border-radius:4px;padding:1px 8px;}
    .sig{margin-top:20px;border:1px solid #999;border-radius:8px;padding:14px;}
    .sig-area{height:150px;display:flex;align-items:flex-end;justify-content:center;}
    .sig-area img{max-width:70%;max-height:140px;object-fit:contain;display:block;}
    .sigline{margin:4px auto 0;border-top:1px solid #111;width:60%;padding-top:4px;font-size:11px;color:#555;text-align:center;}
    .foot{margin-top:24px;font-size:10px;color:#888;text-align:right;}
    .toolbar{position:sticky;top:0;z-index:5;display:flex;gap:8px;align-items:center;margin:-32px -32px 24px;padding:12px 32px;background:#f3f5f8;border-bottom:1px solid #e2e6ec;}
    .toolbar button{display:inline-flex;align-items:center;gap:8px;border:1px solid #cfd6df;background:#fff;color:#111;border-radius:9px;padding:9px 16px;font:600 14px "Segoe UI",Arial,sans-serif;cursor:pointer;}
    .toolbar button.primary{background:#16407f;border-color:#16407f;color:#fff;}
    .toolbar button:hover{filter:brightness(.96);}
    .toolbar button:disabled{opacity:.55;cursor:default;}
    .toolbar{flex-wrap:wrap;}
    .toolbar .status{font:13px "Segoe UI",Arial,sans-serif;color:#15803d;flex-basis:100%;}
    .toolbar .status:empty{display:none;}
    .toolbar .status.erro{color:#b91c1c;}
    .toolbar select,.toolbar input{font:14px "Segoe UI",Arial,sans-serif;padding:8px 10px;border:1px solid #cfd6df;border-radius:9px;background:#fff;}
    .toolbar select{min-width:170px;max-width:240px;}
    .toolbar input{width:60px;}
    .toolbar label{font:600 12px "Segoe UI",Arial,sans-serif;color:#555;display:flex;align-items:center;gap:6px;}
    .toolbar .sep{flex:1;}
    @media print { body{margin:12mm;} .toolbar{display:none !important;} }
  </style></head><body>
  <div class="toolbar">
    <label>Impressora <select id="impressora"><option>Carregando…</option></select></label>
    <label>Cópias <input id="copias" type="number" min="1" max="20" value="1" /></label>
    <button class="primary" id="btn-imprimir" onclick="location.hash='imprimir-'+Date.now()">Imprimir</button>
    <span class="sep"></span>
    <button onclick="location.hash='pdf-'+Date.now()">Salvar como PDF</button>
    <button onclick="location.hash='abrirpdf-'+Date.now()" title="Abre a ficha no leitor de PDF do Windows">Abrir no leitor de PDF</button>
    <span class="status" id="status"></span>
  </div>
  <div class="head">${logo("governo-sp.jpg")}${logo("ure-leste3.png")}</div>
  <h1>FICHA DE PROTOCOLO</h1>
  <div class="sub">Registro de atendimento</div>
  <div class="grid">
    <div class="field full"><div class="label">Nome</div><div class="value">${esc(row.nome)}</div></div>
    <div class="field"><div class="label">CPF</div><div class="value">${esc(row.cpf)}</div></div>
    <div class="field"><div class="label">Telefone</div><div class="value">${esc(row.telefone)}</div></div>
    <div class="field"><div class="label">Setor a visitar</div><div class="value"><span class="setor">${esc(row.setor ?? "—")}</span></div></div>
    <div class="field"><div class="label">Data / hora</div><div class="value">${esc(dataBR(row.created_at))}</div></div>
    <div class="field full"><div class="label">Motivo da visita</div><div class="value">${esc(row.motivo ?? "—")}</div></div>
  </div>
  <div class="sig">
    <div class="label">Assinatura</div>
    <div class="sig-area">${sig}</div>
    <div class="sigline">Assinatura do visitante</div>
  </div>
  <div class="foot">Protocolo nº ${esc(row.id.slice(0, 8).toUpperCase())}</div>
  </body></html>`;
}

let ultimaImpressora = "";

// Abre uma janela de pré-visualização da ficha com os botões "Imprimir" e "Salvar como PDF".
// Os botões mudam o hash da página; o processo principal escuta e executa a ação.
ipcMain.handle("atendimento:imprimir", async (_e, id: string) => {
  const row = q().porId.get(id) as Atendimento | undefined;
  if (!row) return { error: "Atendimento não encontrado" };
  const tmpDir = path.join(app.getPath("userData"), "print");
  fs.mkdirSync(tmpDir, { recursive: true });
  const tmpHtml = path.join(tmpDir, `ficha-${id}.html`);
  fs.writeFileSync(tmpHtml, fichaHtml(row), "utf8");

  const win = new BrowserWindow({
    width: 940,
    height: 1000,
    title: `Ficha de Protocolo — ${row.nome}`,
    autoHideMenuBar: true,
    backgroundColor: "#ffffff",
    icon: path.join(__dirname, "../../assets/icon.ico"),
    show: false,
    webPreferences: { contextIsolation: true, sandbox: true }
  });
  win.once("ready-to-show", () => win.show());
  win.on("closed", () => fs.rm(tmpHtml, { force: true }, () => {}));

  const status = (msg: string, erro = false) =>
    win.webContents.executeJavaScript(
      `(() => { const s = document.getElementById("status"); s.textContent = ${JSON.stringify(msg)}; s.className = ${JSON.stringify(erro ? "status erro" : "status")}; })()`
    ).catch(() => {});

  const gerarPdf = () => win.webContents.printToPDF({ pageSize: "A4", printBackground: true, margins: { marginType: "none" } });

  /** Plano B: abre a ficha como PDF no leitor padrão do Windows, onde a impressão sempre funciona. */
  const abrirNoLeitor = async () => {
    const tmpPdf = path.join(tmpDir, `ficha-${id}.pdf`);
    fs.writeFileSync(tmpPdf, await gerarPdf());
    const erro = await shell.openPath(tmpPdf);
    if (erro) throw new Error(erro);
  };

  // Lista as impressoras na própria janela. Assim evitamos a caixa de impressão do Windows,
  // que com alguns drivers (ex.: Epson) devolve "Invalid printer settings".
  win.webContents.once("did-finish-load", async () => {
    try {
      const lista = await win.webContents.getPrintersAsync();
      const padrao = ultimaImpressora && lista.some((p) => p.name === ultimaImpressora)
        ? ultimaImpressora
        : lista.find((p) => (p as any).isDefault)?.name ?? lista[0]?.name ?? "";
      const opcoes = lista.map((p) => ({ v: p.name, t: p.displayName || p.name }));
      await win.webContents.executeJavaScript(`(() => {
        const sel = document.getElementById("impressora");
        const ops = ${JSON.stringify(opcoes)};
        sel.innerHTML = "";
        if (!ops.length) {
          sel.innerHTML = "<option value=''>Nenhuma impressora encontrada</option>";
          document.getElementById("btn-imprimir").disabled = true;
          return;
        }
        for (const o of ops) { const el = document.createElement("option"); el.value = o.v; el.textContent = o.t; sel.appendChild(el); }
        sel.value = ${JSON.stringify(padrao)};
      })()`);
    } catch { /* a janela continua utilizável sem a lista */ }
  });

  win.webContents.on("did-navigate-in-page", async (_ev, url) => {
    const acao = new URL(url).hash.slice(1).split("-")[0];
    if (acao === "imprimir") {
      const { impressora, copias } = await win.webContents.executeJavaScript(
        `({ impressora: document.getElementById("impressora").value, copias: Number(document.getElementById("copias").value) || 1 })`
      );
      if (!impressora) { status("Escolha uma impressora.", true); return; }
      ultimaImpressora = impressora;
      status(`Enviando para ${impressora}…`);
      win.webContents.print({
        silent: true,
        deviceName: impressora,
        copies: Math.min(20, Math.max(1, copias)),
        printBackground: true,
        pageSize: "A4",
        margins: { marginType: "default" }
      }, async (ok, motivo) => {
        if (ok) { status(`✓ Ficha enviada para ${impressora}.`); return; }
        try {
          await abrirNoLeitor();
          status(`Não foi possível imprimir direto (${motivo || "erro desconhecido"}). A ficha foi aberta no leitor de PDF: imprima por lá com Ctrl+P.`, true);
        } catch (err: any) {
          status(`Falha ao imprimir: ${motivo || err?.message || err}`, true);
        }
      });
    } else if (acao === "abrirpdf") {
      try { await abrirNoLeitor(); status("Ficha aberta no leitor de PDF."); }
      catch (err: any) { status("Erro ao abrir PDF: " + (err?.message || err), true); }
    } else if (acao === "pdf") {
      const nomeArq = `ficha-${row.nome.replace(/[^\p{L}\p{N} ]/gu, "").trim().replace(/\s+/g, "-").toLowerCase() || "protocolo"}-${row.created_at.slice(0, 10)}.pdf`;
      const res = await dialog.showSaveDialog(win, {
        title: "Salvar ficha em PDF",
        defaultPath: path.join(app.getPath("documents"), nomeArq),
        filters: [{ name: "PDF", extensions: ["pdf"] }]
      });
      if (res.canceled || !res.filePath) return;
      try {
        fs.writeFileSync(res.filePath, await gerarPdf());
        status("PDF salvo em " + res.filePath);
        shell.showItemInFolder(res.filePath);
      } catch (err: any) {
        status("Erro ao salvar PDF: " + (err?.message || err), true);
      }
    }
  });

  await win.loadFile(tmpHtml);
  return { ok: true };
});

ipcMain.handle("atendimento:excluir", (_e, id: string) => {
  const row = q().porId.get(id) as Atendimento | undefined;
  if (!row) return false;
  for (const f of excluirAtendimento(id, nuvem.ligada())) fs.rm(f, { force: true }, () => {});
  nuvem.cutucar();
  return true;
});

ipcMain.handle("atendimento:novaSessao", (_e, id: string) => {
  const row = q().porId.get(id) as Atendimento | undefined;
  if (!row || row.status === "concluido") return null;
  const session = createSession(id);
  return { token: session.token, port: serverPort, expiresAt: session.expiresAt };
});

ipcMain.handle("atendimento:imagem", (_e, id: string) => {
  const row = q().porId.get(id) as Atendimento | undefined;
  const b = assinaturaRecortada(row?.assinatura_path);
  return b ? pngDataUrl(b) : null;
});

ipcMain.handle("nuvem:status", () => nuvem.status());
ipcMain.handle("nuvem:configurar", (_e, apiUrl: string, token: string) => nuvem.configurar(apiUrl, token));
ipcMain.handle("nuvem:desconectar", () => { nuvem.desconectar(); return nuvem.status(); });
ipcMain.handle("nuvem:sincronizar", () => nuvem.sincronizarAgora());

ipcMain.handle("app:port", () => serverPort);

ipcMain.handle("app:ips", () => {
  const nets = os.networkInterfaces();
  const ips: { name: string; address: string }[] = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === "IPv4" && !net.internal) ips.push({ name, address: net.address });
    }
  }
  return ips;
});
