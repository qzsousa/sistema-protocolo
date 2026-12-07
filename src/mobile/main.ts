const token = new URLSearchParams(location.search).get("token") ?? "";
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const dadosEl = $("dados");
const canvas = $<HTMLCanvasElement>("sig");
const ctx = canvas.getContext("2d")!;
const btnEnviar = $<HTMLButtonElement>("enviar");
const msg = $("msg");
const hint = $("hint");
const timerEl = $("timer");

let hasStroke = false;
let sessaoOk = false;
let expiresAt = 0;
let last: { x: number; y: number; w: number } | null = null;
const TINTA = "#111827";

// ---------- canvas ----------
function resize() {
  const r = canvas.getBoundingClientRect();
  const snapshot = hasStroke ? canvas.toDataURL() : null;
  canvas.width = Math.round(r.width * devicePixelRatio);
  canvas.height = Math.round(r.height * devicePixelRatio);
  ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = TINTA;
  ctx.fillStyle = TINTA;
  if (snapshot) {
    const img = new Image();
    img.onload = () => ctx.drawImage(img, 0, 0, r.width, r.height);
    img.src = snapshot;
  }
}
resize();
let resizeT: number | undefined;
window.addEventListener("resize", () => { clearTimeout(resizeT); resizeT = window.setTimeout(resize, 120); });

function ponto(e: PointerEvent) {
  const r = canvas.getBoundingClientRect();
  // Pressão real em canetas; dedo/mouse usa 0.5 → espessura ~2.4px.
  const p = e.pointerType === "pen" && e.pressure ? e.pressure : 0.5;
  return { x: e.clientX - r.left, y: e.clientY - r.top, w: 1.4 + p * 2 };
}

function atualizarBotao() { btnEnviar.disabled = !(hasStroke && sessaoOk); }

canvas.addEventListener("pointerdown", (e) => {
  if (!sessaoOk) return;
  canvas.setPointerCapture(e.pointerId);
  last = ponto(e);
  ctx.beginPath();
  ctx.arc(last.x, last.y, last.w / 2, 0, Math.PI * 2);
  ctx.fill();
  if (!hasStroke) { hasStroke = true; hint.hidden = true; atualizarBotao(); }
});

canvas.addEventListener("pointermove", (e) => {
  if (!last) return;
  // getCoalescedEvents dá traços mais suaves em telas com alta taxa de amostragem.
  const evs = (e as any).getCoalescedEvents?.() as PointerEvent[] | undefined;
  for (const ev of evs && evs.length ? evs : [e]) {
    const p = ponto(ev);
    ctx.lineWidth = (last.w + p.w) / 2;
    ctx.beginPath();
    ctx.moveTo(last.x, last.y);
    ctx.quadraticCurveTo(last.x, last.y, (last.x + p.x) / 2, (last.y + p.y) / 2);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    last = p;
  }
});
const fim = () => { last = null; };
canvas.addEventListener("pointerup", fim);
canvas.addEventListener("pointercancel", fim);

$("limpar").addEventListener("click", () => {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  hasStroke = false;
  hint.hidden = false;
  msg.textContent = "";
  atualizarBotao();
});

// ---------- dados ----------
function linha(rotulo: string, valor: string | null, destaque = false) {
  const wrap = document.createElement("div");
  const dt = document.createElement("dt");
  const dd = document.createElement("dd");
  dt.textContent = rotulo;
  dd.textContent = valor || "—"; // textContent evita injeção de HTML
  if (destaque) dd.className = "tag";
  wrap.append(dt, dd);
  return wrap;
}

function erroSessao(texto: string) {
  const p = document.createElement("p");
  p.className = "erro";
  p.textContent = texto;
  dadosEl.replaceChildren(p);
  $("card-sig").hidden = true;
  timerEl.textContent = "Peça um novo QR code no balcão";
}

function tick() {
  if (!sessaoOk) return;
  const r = Math.max(0, expiresAt - Date.now());
  if (r === 0) { sessaoOk = false; atualizarBotao(); erroSessao("Este QR code expirou."); return; }
  const m = Math.floor(r / 60000), s = Math.floor((r % 60000) / 1000);
  timerEl.textContent = `Sessão expira em ${m}:${String(s).padStart(2, "0")}`;
  setTimeout(tick, 1000);
}

async function carregar() {
  if (!token) { erroSessao("Link inválido."); return; }
  try {
    const res = await fetch(`/session/${encodeURIComponent(token)}`);
    const j = await res.json().catch(() => ({}));
    if (!res.ok) { erroSessao(j.error || "Sessão inválida ou expirada."); return; }
    const a = j.atendimento;
    dadosEl.replaceChildren(
      linha("Nome", a.nome),
      linha("CPF", a.cpf),
      linha("Telefone", a.telefone),
      linha("Setor a visitar", a.setor, true),
      linha("Motivo da visita", a.motivo)
    );
    sessaoOk = true;
    expiresAt = j.expiresAt;
    tick();
    atualizarBotao();
  } catch {
    erroSessao("Não foi possível conectar ao computador. Verifique o Wi-Fi.");
  }
}
carregar();

// ---------- envio ----------
function exportarAssinatura(): string {
  // Fundo branco para a imagem ficar legível em qualquer visualizador.
  const out = document.createElement("canvas");
  out.width = canvas.width;
  out.height = canvas.height;
  const o = out.getContext("2d")!;
  o.fillStyle = "#fff";
  o.fillRect(0, 0, out.width, out.height);
  o.drawImage(canvas, 0, 0);
  return out.toDataURL("image/png");
}

btnEnviar.addEventListener("click", async () => {
  if (!hasStroke || !sessaoOk) return;
  btnEnviar.disabled = true;
  btnEnviar.textContent = "Enviando...";
  msg.textContent = "";
  try {
    const res = await fetch(`/session/${encodeURIComponent(token)}/assinatura`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dataUrl: exportarAssinatura() })
    });
    if (res.ok) {
      sessaoOk = false;
      $("card-dados").hidden = true;
      $("card-sig").hidden = true;
      $("card-ok").hidden = false;
      timerEl.textContent = "Concluído";
      return;
    }
    const j = await res.json().catch(() => ({}));
    msg.textContent = j.error || "Erro ao enviar. Tente novamente.";
  } catch {
    msg.textContent = "Sem conexão com o computador. Tente novamente.";
  }
  btnEnviar.textContent = "Enviar assinatura";
  atualizarBotao();
});
