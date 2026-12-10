/**
 * Recorta o espaço em branco ao redor da assinatura (o traço costuma ficar deslocado
 * no canvas do celular), para ela sair centralizada na ficha. Fazia isso o processo
 * principal do Electron; agora roda no navegador.
 */

/** Caixa do traço (pixels escuros e visíveis), ou null se não houver traço. */
function caixaDoTraco(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const d = ctx.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (d[i + 3] > 24 && (d[i] + d[i + 1] + d[i + 2]) / 3 < 200) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  return x1 < 0 ? null : { x0, y0, x1, y1 };
}

/** Copia `origem` recortada, com fundo branco (legível em qualquer visualizador). */
export function recortarCanvas(origem: HTMLCanvasElement): HTMLCanvasElement {
  const { width: w, height: h } = origem;
  const caixa = caixaDoTraco(origem.getContext("2d", { willReadFrequently: true })!, w, h);
  const pad = Math.round(Math.max(w, h) * 0.02) + 6;
  const x = caixa ? Math.max(0, caixa.x0 - pad) : 0;
  const y = caixa ? Math.max(0, caixa.y0 - pad) : 0;
  const cw = caixa ? Math.min(w, caixa.x1 + pad + 1) - x : w;
  const ch = caixa ? Math.min(h, caixa.y1 + pad + 1) - y : h;
  const out = document.createElement("canvas");
  out.width = cw;
  out.height = ch;
  const o = out.getContext("2d")!;
  o.fillStyle = "#fff";
  o.fillRect(0, 0, cw, ch);
  o.drawImage(origem, x, y, cw, ch, 0, 0, cw, ch);
  return out;
}

/** Versão para uma imagem já gravada (assinaturas antigas). Se não der para ler, devolve a original. */
export async function recortarAssinatura(url: string): Promise<string> {
  try {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = url;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    c.getContext("2d", { willReadFrequently: true })!.drawImage(img, 0, 0);
    return recortarCanvas(c).toDataURL("image/png");
  } catch {
    return url;
  }
}
