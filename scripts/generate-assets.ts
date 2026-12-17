/**
 * Gerador procedural de assets originais em Pixel Art 16-bit para A Taverna.
 * Produz PNGs RGBA 100% locais em apps/web/public/assets/ usando apenas Node built-ins (node:fs, node:path, node:zlib).
 *
 * Executar: pnpm tsx scripts/generate-assets.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

// ============================================================================
// 1. Encoder PNG RGBA minimalista (sem dependências nativas)
// ============================================================================
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const body = Buffer.concat([typeBuf, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function encodePng(width: number, height: number, rgba: Uint8Array): Buffer {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0; // filter: None
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// ============================================================================
// 2. Paleta oficial 16-bit de A Taverna + tons harmônicos
// ============================================================================
type RGBA = [number, number, number, number];

function hex(code: string, alpha = 255): RGBA {
  const clean = code.replace('#', '');
  const n = Number.parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, alpha];
}

const C = {
  transparent: [0, 0, 0, 0] as RGBA,
  // Oficiais
  bgDark: hex('#17110F'),
  woodDark: hex('#38251B'),
  woodLight: hex('#805031'),
  gold: hex('#E8B85C'),
  parchment: hex('#EAD7AD'),
  wineRed: hex('#873C42'),
  mossGreen: hex('#526A49'),
  arcaneBlue: hex('#517BA3'),
  // Sombreados e luzes harmônicas
  ink: hex('#0E0A09'),
  woodDeep: hex('#241711'),
  woodMid: hex('#593824'),
  woodBright: hex('#A26B44'),
  goldDark: hex('#9E722A'),
  goldBright: hex('#FCE19D'),
  parchmentDark: hex('#BFA678'),
  parchmentBright: hex('#F7EBD1'),
  wineDark: hex('#521F25'),
  wineBright: hex('#B85860'),
  mossDark: hex('#32422C'),
  mossBright: hex('#7B9A6D'),
  arcaneDark: hex('#2C4663'),
  arcaneBright: hex('#86B6E0'),
  cyanGlow: hex('#9CE5F5'),
  // Peles, metais e cabelos
  skinLight: hex('#E3B690'),
  skinMid: hex('#C9936B'),
  skinDark: hex('#8F5E3F'),
  skinPale: hex('#D8C3B2'),
  skinDeep: hex('#7A4D35'),
  steelLight: hex('#C6CED6'),
  steelMid: hex('#85909C'),
  steelDark: hex('#4A535E'),
  hairBrown: hex('#4F301E'),
  hairRed: hex('#9E4229'),
  hairBlonde: hex('#D6A64F'),
  hairSilver: hex('#C9CFD6'),
  hairBlack: hex('#1E191B'),
  flameWhite: hex('#FFF7D6'),
  flameYellow: hex('#FFCE5C'),
  flameOrange: hex('#E07A2F'),
  foam: hex('#F4E8CD'),
  purpleDark: hex('#3A2342'),
  purpleMid: hex('#643C70'),
  purpleBright: hex('#9B6BA8'),
};

// ============================================================================
// 3. PixelCanvas — primitivas crisp de Pixel Art 16-bit
// ============================================================================
class PixelCanvas {
  readonly data: Uint8Array;

  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.data = new Uint8Array(width * height * 4);
  }

  px(x: number, y: number, color: RGBA): void {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || iy < 0 || ix >= this.width || iy >= this.height) return;
    const a = color[3];
    if (a === 0) return;
    const idx = (iy * this.width + ix) * 4;
    if (a === 255 || this.data[idx + 3] === 0) {
      this.data[idx] = color[0];
      this.data[idx + 1] = color[1];
      this.data[idx + 2] = color[2];
      this.data[idx + 3] = a;
      return;
    }
    const fa = a / 255;
    const da = (this.data[idx + 3]! / 255) * (1 - fa);
    const outA = fa + da;
    this.data[idx] = Math.round((color[0] * fa + this.data[idx]! * da) / outA);
    this.data[idx + 1] = Math.round((color[1] * fa + this.data[idx + 1]! * da) / outA);
    this.data[idx + 2] = Math.round((color[2] * fa + this.data[idx + 2]! * da) / outA);
    this.data[idx + 3] = Math.round(outA * 255);
  }

  getPx(x: number, y: number): RGBA {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return C.transparent;
    const idx = (y * this.width + x) * 4;
    return [this.data[idx]!, this.data[idx + 1]!, this.data[idx + 2]!, this.data[idx + 3]!];
  }

  rect(x: number, y: number, w: number, h: number, color: RGBA): void {
    for (let dy = 0; dy < h; dy += 1) {
      for (let dx = 0; dx < w; dx += 1) {
        this.px(x + dx, y + dy, color);
      }
    }
  }

  ditherRect(x: number, y: number, w: number, h: number, c1: RGBA, c2: RGBA): void {
    for (let dy = 0; dy < h; dy += 1) {
      for (let dx = 0; dx < w; dx += 1) {
        this.px(x + dx, y + dy, (dx + dy) % 2 === 0 ? c1 : c2);
      }
    }
  }

  strokeRect(x: number, y: number, w: number, h: number, color: RGBA): void {
    this.rect(x, y, w, 1, color);
    this.rect(x, y + h - 1, w, 1, color);
    this.rect(x, y, 1, h, color);
    this.rect(x + w - 1, y, 1, h, color);
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, color: RGBA): void {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y += 1) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x += 1) {
        const nx = (x - cx) / rx;
        const ny = (y - cy) / ry;
        if (nx * nx + ny * ny <= 1.0) {
          this.px(x, y, color);
        }
      }
    }
  }

  circle(cx: number, cy: number, r: number, color: RGBA): void {
    this.ellipse(cx, cy, r, r, color);
  }

  line(x0: number, y0: number, x1: number, y1: number, color: RGBA): void {
    let ix0 = Math.round(x0);
    let iy0 = Math.round(y0);
    const ix1 = Math.round(x1);
    const iy1 = Math.round(y1);
    const dx = Math.abs(ix1 - ix0);
    const dy = Math.abs(iy1 - iy0);
    const sx = ix0 < ix1 ? 1 : -1;
    const sy = iy0 < iy1 ? 1 : -1;
    let err = dx - dy;
    while (true) {
      this.px(ix0, iy0, color);
      if (ix0 === ix1 && iy0 === iy1) break;
      const e2 = 2 * err;
      if (e2 > -dy) {
        err -= dy;
        ix0 += sx;
      }
      if (e2 < dx) {
        err += dx;
        iy0 += sy;
      }
    }
  }

  triangle(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: RGBA,
  ): void {
    const minX = Math.floor(Math.min(x0, x1, x2));
    const maxX = Math.ceil(Math.max(x0, x1, x2));
    const minY = Math.floor(Math.min(y0, y1, y2));
    const maxY = Math.ceil(Math.max(y0, y1, y2));
    const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    if (area === 0) return;
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const w0 = (x1 - x) * (y2 - y) - (x2 - x) * (y1 - y);
        const w1 = (x2 - x) * (y0 - y) - (x0 - x) * (y2 - y);
        const w2 = (x0 - x) * (y1 - y) - (x1 - x) * (y0 - y);
        if (area > 0 ? w0 >= 0 && w1 >= 0 && w2 >= 0 : w0 <= 0 && w1 <= 0 && w2 <= 0) {
          this.px(x, y, color);
        }
      }
    }
  }

  addOutline(outlineColor: RGBA = C.ink): void {
    const copy = new Uint8Array(this.data);
    const isOpaque = (x: number, y: number): boolean => {
      if (x < 0 || y < 0 || x >= this.width || y >= this.height) return false;
      return copy[(y * this.width + x) * 4 + 3]! > 0;
    };
    for (let y = 0; y < this.height; y += 1) {
      for (let x = 0; x < this.width; x += 1) {
        if (isOpaque(x, y)) continue;
        if (isOpaque(x - 1, y) || isOpaque(x + 1, y) || isOpaque(x, y - 1) || isOpaque(x, y + 1)) {
          this.px(x, y, outlineColor);
        }
      }
    }
  }

  upscale(scale: number): PixelCanvas {
    const out = new PixelCanvas(this.width * scale, this.height * scale);
    for (let y = 0; y < this.height; y += 1) {
      for (let x = 0; x < this.width; x += 1) {
        const idx = (y * this.width + x) * 4;
        const r = this.data[idx]!;
        const g = this.data[idx + 1]!;
        const b = this.data[idx + 2]!;
        const a = this.data[idx + 3]!;
        if (a === 0) continue;
        for (let sy = 0; sy < scale; sy += 1) {
          for (let sx = 0; sx < scale; sx += 1) {
            const oIdx = ((y * scale + sy) * out.width + (x * scale + sx)) * 4;
            out.data[oIdx] = r;
            out.data[oIdx + 1] = g;
            out.data[oIdx + 2] = b;
            out.data[oIdx + 3] = a;
          }
        }
      }
    }
    return out;
  }

  savePng(filePath: string, scale = 1): void {
    const target = scale > 1 ? this.upscale(scale) : this;
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, encodePng(target.width, target.height, target.data));
  }
}

// ============================================================================
// 4. Moldura de Carta 16-bit + 8 Ilustrações Únicas dos Personagens (48x64 -> 144x192)
// ============================================================================
function createCardBase(bgTop: RGBA, bgBot: RGBA, accent: RGBA): PixelCanvas {
  const c = new PixelCanvas(48, 64);
  // Fundo com gradiente pixelado + dithering sutil
  for (let y = 2; y < 62; y += 1) {
    const t = (y - 2) / 60;
    const band = t < 0.35 ? bgTop : t > 0.7 ? bgBot : (y % 2 === 0 ? bgTop : bgBot);
    for (let x = 2; x < 46; x += 1) {
      const col = t >= 0.35 && t <= 0.7 ? ((x + y) % 2 === 0 ? bgTop : bgBot) : band;
      c.px(x, y, col);
    }
  }
  // Halo de luz atrás do personagem
  c.ellipse(24, 28, 17, 17, [accent[0], accent[1], accent[2], 55]);
  c.ellipse(24, 26, 11, 11, [accent[0], accent[1], accent[2], 70]);
  return c;
}

function finishCardFrame(c: PixelCanvas, accent: RGBA): void {
  // Moldura externa de madeira escura e ouro
  c.strokeRect(0, 0, 48, 64, C.ink);
  c.strokeRect(1, 1, 46, 62, C.woodDark);
  c.strokeRect(2, 2, 44, 60, C.goldDark);
  c.strokeRect(3, 3, 42, 58, accent);
  // Cantoneiras douradas 16-bit
  const corners: Array<[number, number]> = [
    [2, 2],
    [43, 2],
    [2, 59],
    [43, 59],
  ];
  for (const [cx, cy] of corners) {
    c.rect(cx, cy, 3, 3, C.gold);
    c.px(cx + 1, cy + 1, C.goldBright);
  }
  // Detalhes centrais superior e inferior
  c.rect(21, 2, 6, 2, C.gold);
  c.rect(22, 2, 4, 1, C.goldBright);
  c.rect(21, 60, 6, 2, C.gold);
}

function drawMercadorCard(): PixelCanvas {
  const c = createCardBase(C.woodMid, C.woodDeep, C.gold);
  // Capa rica dourada e marrom
  c.triangle(24, 30, 6, 60, 42, 60, C.woodDark);
  c.triangle(24, 32, 10, 60, 38, 60, C.woodLight);
  // Gola de pele/pergaminho
  c.ellipse(24, 34, 12, 5, C.parchment);
  c.ellipse(24, 35, 10, 3, C.parchmentDark);
  // Túnica central com botões dourados
  c.rect(19, 36, 10, 23, C.wineDark);
  c.rect(23, 37, 2, 20, C.gold);
  c.px(23, 40, C.goldBright);
  c.px(23, 45, C.goldBright);
  c.px(23, 50, C.goldBright);
  // Cabeça e rosto sorridente
  c.ellipse(24, 24, 7, 8, C.skinMid);
  c.ellipse(23, 23, 6, 7, C.skinLight);
  // Barba aparada castanha
  c.ellipse(24, 29, 6, 4, C.hairBrown);
  c.rect(20, 27, 8, 2, C.skinLight);
  c.line(21, 28, 27, 28, C.goldBright); // sorriso confiante
  // Olhos astutos
  c.px(21, 23, C.ink);
  c.px(27, 23, C.ink);
  c.line(20, 21, 22, 21, C.hairBrown);
  c.line(26, 21, 28, 21, C.hairBrown);
  // Chapéu de mercador com pluma dourada
  c.ellipse(24, 17, 13, 3, C.woodDark);
  c.ellipse(24, 16, 11, 2, C.woodLight);
  c.ellipse(24, 13, 8, 4, C.wineRed);
  c.rect(17, 15, 14, 2, C.gold);
  // Pluma vibrante
  c.line(31, 15, 37, 8, C.gold);
  c.line(32, 14, 38, 9, C.goldBright);
  c.line(33, 13, 36, 7, C.parchment);
  // Saco de ouro na mão direita + moedas brilhantes
  c.ellipse(36, 48, 6, 7, C.goldDark);
  c.ellipse(35, 47, 5, 6, C.gold);
  c.rect(34, 40, 4, 2, C.wineRed);
  c.circle(13, 48, 4, C.goldDark);
  c.circle(13, 48, 3, C.gold);
  c.px(12, 47, C.goldBright);
  c.circle(17, 52, 3, C.gold);
  c.px(16, 51, C.goldBright);
  finishCardFrame(c, C.gold);
  return c;
}

function drawLadinaCard(): PixelCanvas {
  const c = createCardBase(C.arcaneDark, C.ink, C.arcaneBlue);
  // Lua crescente sutil ao fundo
  c.circle(36, 13, 5, C.parchment);
  c.circle(38, 12, 4, C.arcaneDark);
  // Silhueta ágil inclinada com capa azul-noturna
  c.triangle(22, 28, 5, 60, 40, 60, C.bgDark);
  c.triangle(23, 30, 10, 60, 36, 60, C.arcaneDark);
  c.line(14, 38, 32, 56, C.woodLight); // bandoleira diagonal
  c.px(22, 46, C.gold);
  // Capuz pontudo da Ladina
  c.triangle(24, 9, 13, 26, 35, 26, C.arcaneDark);
  c.triangle(24, 11, 15, 25, 33, 25, C.arcaneBlue);
  c.ellipse(24, 24, 7, 7, C.bgDark);
  // Rosto com máscara/lenço
  c.rect(19, 20, 10, 5, C.skinLight);
  c.rect(18, 25, 12, 5, C.wineDark);
  c.rect(19, 26, 10, 3, C.wineRed);
  // Olhos felinos brilhantes
  c.rect(20, 22, 2, 2, C.goldBright);
  c.rect(26, 22, 2, 2, C.goldBright);
  c.px(21, 22, C.ink);
  c.px(27, 22, C.ink);
  // Adaga curva prateada na mão esquerda
  c.line(10, 45, 18, 36, C.steelMid);
  c.line(11, 45, 18, 37, C.steelLight);
  c.line(9, 46, 13, 49, C.gold); // guarda
  c.line(8, 48, 11, 51, C.woodLight);
  // Bolsa de moedas roubada na outra mão
  c.ellipse(36, 45, 5, 6, C.woodLight);
  c.ellipse(35, 44, 4, 5, C.goldDark);
  c.px(35, 43, C.goldBright);
  c.px(37, 45, C.gold);
  finishCardFrame(c, C.arcaneBlue);
  return c;
}

function drawGuardiaoCard(): PixelCanvas {
  const c = createCardBase(C.mossDark, C.woodDeep, C.mossGreen);
  // Manto verde-musgo e armadura de ombros largos
  c.rect(8, 34, 32, 26, C.mossDark);
  c.rect(11, 34, 26, 26, C.mossGreen);
  // Ombreiras de aço
  c.ellipse(12, 37, 7, 5, C.steelDark);
  c.ellipse(12, 36, 6, 4, C.steelMid);
  c.px(10, 35, C.steelLight);
  c.ellipse(36, 37, 7, 5, C.steelDark);
  c.ellipse(36, 36, 6, 4, C.steelMid);
  c.px(35, 35, C.steelLight);
  // Elmo fechado de muralha com penacho
  c.triangle(24, 7, 20, 15, 28, 15, C.mossBright);
  c.ellipse(24, 22, 8, 9, C.steelDark);
  c.ellipse(23, 21, 7, 8, C.steelMid);
  c.rect(22, 14, 3, 15, C.steelLight); // crista do elmo
  // Viseira escura com fenda
  c.rect(18, 21, 12, 3, C.ink);
  c.px(21, 22, C.gold);
  c.px(27, 22, C.gold);
  c.rect(20, 26, 8, 1, C.ink);
  // Escudo torre grande na frente
  c.rect(14, 38, 20, 21, C.woodDark);
  c.rect(15, 39, 18, 19, C.steelMid);
  c.rect(16, 40, 16, 17, C.mossGreen);
  c.strokeRect(15, 39, 18, 19, C.gold);
  // Cruz/emblema dourado no escudo
  c.rect(23, 42, 2, 13, C.gold);
  c.rect(19, 46, 10, 2, C.gold);
  c.px(23, 46, C.goldBright);
  finishCardFrame(c, C.mossGreen);
  return c;
}

function drawAssassinaCard(): PixelCanvas {
  const c = createCardBase(C.wineDark, C.ink, C.wineRed);
  // Capa escura de gola alta
  c.triangle(24, 26, 4, 60, 44, 60, C.ink);
  c.triangle(24, 28, 8, 60, 40, 60, C.wineDark);
  // Gola alta dramática
  c.triangle(13, 23, 16, 36, 23, 33, C.wineRed);
  c.triangle(35, 23, 32, 36, 25, 33, C.wineRed);
  // Cabelos prateados/escuros esvoaçantes
  c.ellipse(24, 22, 9, 9, C.hairBlack);
  c.line(16, 18, 13, 29, C.hairSilver);
  c.line(32, 18, 35, 29, C.hairSilver);
  // Rosto pálido e olhar frio carmesim
  c.ellipse(24, 23, 6, 7, C.skinPale);
  c.rect(19, 21, 3, 2, C.ink);
  c.rect(26, 21, 3, 2, C.ink);
  c.px(20, 21, C.wineBright);
  c.px(27, 21, C.wineBright);
  c.line(22, 27, 26, 27, C.wineRed);
  // Duas lâminas cruzadas com brilho carmesim
  c.line(9, 55, 38, 34, C.steelMid);
  c.line(10, 55, 38, 35, C.steelLight);
  c.line(39, 55, 10, 34, C.steelMid);
  c.line(38, 55, 10, 35, C.steelLight);
  // Ponta com brilho de veneno/rubi
  c.px(38, 34, C.wineBright);
  c.px(10, 34, C.wineBright);
  // Punhos dourados
  c.rect(9, 53, 4, 4, C.gold);
  c.rect(35, 53, 4, 4, C.gold);
  finishCardFrame(c, C.wineRed);
  return c;
}

function drawAlquimistaCard(): PixelCanvas {
  const c = createCardBase(C.arcaneDark, C.mossDark, C.arcaneBlue);
  // Manto de alquimista com bolsos e frascos
  c.triangle(24, 30, 7, 60, 41, 60, C.woodDark);
  c.triangle(24, 32, 11, 60, 37, 60, C.arcaneDark);
  c.rect(19, 36, 10, 23, C.mossDark);
  c.rect(18, 45, 12, 3, C.woodLight); // cinto
  c.rect(22, 45, 4, 3, C.gold);
  // Cabeça + barba grisalha longa
  c.ellipse(24, 24, 7, 7, C.skinMid);
  c.ellipse(24, 32, 6, 7, C.hairSilver);
  c.ellipse(24, 34, 4, 6, C.parchmentBright);
  // Óculos redondos de latão brilhando
  c.circle(21, 23, 3, C.gold);
  c.circle(21, 23, 2, C.cyanGlow);
  c.circle(27, 23, 3, C.gold);
  c.circle(27, 23, 2, C.cyanGlow);
  c.line(23, 23, 25, 23, C.gold);
  // Chapéu pontudo torto
  c.ellipse(24, 17, 12, 3, C.arcaneDark);
  c.triangle(15, 17, 33, 17, 29, 6, C.arcaneBlue);
  c.line(29, 6, 35, 9, C.arcaneBlue);
  c.rect(17, 15, 14, 2, C.gold);
  // Frasco de poção borbulhante verde/ciano na mão
  c.circle(36, 46, 6, C.steelLight);
  c.circle(36, 47, 5, C.mossBright);
  c.rect(34, 37, 4, 4, C.steelLight);
  c.rect(33, 36, 6, 2, C.woodLight);
  c.px(35, 45, C.cyanGlow);
  c.px(38, 47, C.flameWhite);
  // Bolhas subindo
  c.circle(36, 32, 2, C.cyanGlow);
  c.px(39, 28, C.mossBright);
  c.px(34, 26, C.cyanGlow);
  finishCardFrame(c, C.arcaneBlue);
  return c;
}

function drawOraculoCard(): PixelCanvas {
  const c = createCardBase(C.purpleDark, C.arcaneDark, C.purpleBright);
  // Estrelas místicas no fundo
  c.px(10, 11, C.goldBright);
  c.px(38, 12, C.cyanGlow);
  c.px(12, 24, C.cyanGlow);
  c.px(37, 26, C.goldBright);
  // Véu místico esvoaçante
  c.triangle(24, 9, 8, 58, 40, 58, C.purpleDark);
  c.triangle(24, 11, 11, 58, 37, 58, C.wineDark);
  c.triangle(24, 14, 14, 58, 34, 58, C.purpleMid);
  // Rosto envolto no véu
  c.ellipse(24, 24, 6, 7, C.skinPale);
  // Diadema lunar dourado
  c.line(18, 18, 30, 18, C.gold);
  c.circle(24, 16, 2, C.goldBright);
  // Olhos luminosos arcanos
  c.rect(20, 23, 2, 2, C.cyanGlow);
  c.rect(26, 23, 2, 2, C.cyanGlow);
  c.px(21, 23, C.flameWhite);
  c.px(27, 23, C.flameWhite);
  // Esfera de cristal / fogo arcano flutuando nas mãos
  c.circle(24, 45, 9, C.arcaneDark);
  c.circle(24, 45, 7, C.arcaneBlue);
  c.circle(24, 45, 5, C.arcaneBright);
  c.circle(22, 43, 2, C.flameWhite);
  // Mãos ao redor da esfera
  c.ellipse(15, 47, 3, 4, C.skinPale);
  c.ellipse(33, 47, 3, 4, C.skinPale);
  finishCardFrame(c, C.purpleBright);
  return c;
}

function drawBarbaroCard(): PixelCanvas {
  const c = createCardBase(C.woodMid, C.wineDark, C.woodBright);
  // Ombros largos com peles de lobo
  c.ellipse(24, 44, 18, 14, C.skinMid);
  c.rect(9, 34, 30, 8, C.parchmentDark);
  c.rect(11, 35, 26, 5, C.parchment);
  // Cinto cruzado com fivela de ferro
  c.line(12, 38, 34, 58, C.woodDark);
  c.line(13, 38, 35, 58, C.woodLight);
  c.rect(21, 46, 6, 6, C.steelMid);
  c.rect(22, 47, 4, 4, C.gold);
  // Cabeça robusta + cicatriz + barba ruiva
  c.ellipse(24, 24, 8, 8, C.skinMid);
  c.ellipse(24, 30, 8, 6, C.hairRed);
  c.ellipse(24, 33, 6, 5, C.hairRed);
  c.line(20, 28, 28, 28, C.flameWhite); // grito de guerra
  c.px(21, 22, C.ink);
  c.px(27, 22, C.ink);
  c.line(27, 20, 29, 25, C.wineRed); // cicatriz
  // Elmo com chifres curvados
  c.ellipse(24, 17, 9, 4, C.steelDark);
  c.ellipse(24, 16, 8, 3, C.steelMid);
  c.rect(23, 13, 2, 7, C.gold);
  // Chifres
  c.triangle(15, 17, 8, 9, 13, 19, C.parchment);
  c.triangle(33, 17, 40, 9, 35, 19, C.parchment);
  // Machado duplo grande apoiado no ombro
  c.line(38, 14, 35, 58, C.woodLight);
  c.triangle(38, 18, 45, 12, 44, 28, C.steelMid);
  c.line(44, 13, 44, 27, C.steelLight);
  finishCardFrame(c, C.woodBright);
  return c;
}

function drawIlusionistaCard(): PixelCanvas {
  const c = createCardBase(C.arcaneDark, C.woodDeep, C.parchment);
  // Capa elegante de pergaminho e azul arcano
  c.triangle(24, 28, 6, 60, 42, 60, C.arcaneDark);
  c.triangle(24, 30, 12, 60, 36, 60, C.parchmentDark);
  c.rect(21, 34, 6, 24, C.wineRed);
  c.rect(20, 34, 8, 3, C.parchmentBright); // gravata/lenço
  // Rosto + meia máscara veneziana dourada
  c.ellipse(24, 24, 6, 7, C.skinLight);
  c.rect(18, 20, 12, 4, C.gold);
  c.rect(19, 21, 10, 2, C.goldBright);
  c.px(21, 22, C.arcaneDark);
  c.px(27, 22, C.arcaneDark);
  c.line(22, 27, 26, 26, C.wineRed); // sorriso charmoso
  // Cartola/chapéu elegante com fita azul arcana
  c.ellipse(24, 17, 12, 2, C.ink);
  c.rect(17, 8, 14, 9, C.bgDark);
  c.rect(18, 9, 12, 7, C.woodDark);
  c.rect(17, 14, 14, 2, C.arcaneBlue);
  c.px(24, 14, C.goldBright);
  // Leque de 3 cartas flutuantes com faíscas
  c.rect(7, 38, 8, 11, C.parchmentBright);
  c.strokeRect(7, 38, 8, 11, C.gold);
  c.px(11, 43, C.wineRed);
  c.rect(33, 35, 8, 11, C.parchmentBright);
  c.strokeRect(33, 35, 8, 11, C.gold);
  c.px(37, 40, C.arcaneBlue);
  // Faíscas mágicas
  c.px(11, 34, C.cyanGlow);
  c.px(37, 31, C.goldBright);
  c.px(24, 42, C.cyanGlow);
  finishCardFrame(c, C.parchment);
  return c;
}

function drawCardBack(): PixelCanvas {
  const c = new PixelCanvas(48, 64);
  c.rect(0, 0, 48, 64, C.bgDark);
  c.ditherRect(4, 4, 40, 56, C.woodDeep, C.woodDark);
  // Padrão de losangos sutis
  for (let y = 8; y < 56; y += 8) {
    for (let x = 8; x < 40; x += 8) {
      c.px(x, y, C.woodMid);
      c.px(x + 4, y + 4, C.woodMid);
    }
  }
  // Losango central ornado
  c.triangle(24, 13, 11, 32, 37, 32, C.woodLight);
  c.triangle(24, 51, 11, 32, 37, 32, C.woodLight);
  c.triangle(24, 16, 14, 32, 34, 32, C.wineDark);
  c.triangle(24, 48, 14, 32, 34, 32, C.wineDark);
  // Emblema de coroa + caneca estilizada no centro
  c.rect(19, 28, 10, 10, C.goldDark);
  c.rect(20, 29, 8, 8, C.gold);
  c.rect(19, 25, 10, 3, C.foam);
  c.rect(29, 30, 3, 6, C.gold);
  c.rect(29, 31, 2, 4, C.wineDark);
  // Brilho da coroa no topo
  c.px(24, 21, C.goldBright);
  c.px(21, 23, C.gold);
  c.px(27, 23, C.gold);
  finishCardFrame(c, C.gold);
  return c;
}

// ============================================================================
// 5. Avatares Pixel Art 16-bit (24x24 -> 96x96) — 10 humanos + 9 bots
// ============================================================================
interface AvatarSpec {
  id: string;
  bg: RGBA;
  bg2: RGBA;
  cloak: RGBA;
  skin: RGBA;
  hair: RGBA;
  hat?: 'traveler' | 'ribbon' | 'helm' | 'wizard' | 'hood' | 'beret' | 'dwarf' | 'elf' | 'monk' | 'pirate' | 'monocle' | 'crown' | 'horns';
  accent: RGBA;
  beard?: boolean;
  eyepatch?: boolean;
  glasses?: boolean;
}

function drawAvatar(spec: AvatarSpec): PixelCanvas {
  const c = new PixelCanvas(24, 24);
  // Fundo com gradiente + moldura circular/quadrada arredondada
  c.ditherRect(1, 1, 22, 22, spec.bg, spec.bg2);
  // Ombros / manto
  c.ellipse(12, 22, 9, 5, spec.cloak);
  c.rect(9, 18, 6, 5, spec.accent);
  // Pescoço e cabeça
  c.rect(10, 15, 4, 3, spec.skin);
  c.ellipse(12, 12, 5, 5, spec.skin);
  // Cabelo base
  c.rect(7, 8, 10, 3, spec.hair);
  c.rect(7, 10, 2, 4, spec.hair);
  c.rect(15, 10, 2, 4, spec.hair);

  // Olhos
  c.px(10, 12, C.ink);
  c.px(14, 12, C.ink);
  if (spec.eyepatch) {
    c.rect(13, 11, 3, 2, C.ink);
    c.line(8, 10, 16, 12, C.ink);
  }
  if (spec.glasses) {
    c.strokeRect(8, 10, 4, 4, C.gold);
    c.strokeRect(12, 10, 4, 4, C.gold);
    c.px(10, 12, C.cyanGlow);
    c.px(14, 12, C.cyanGlow);
  }

  // Barba
  if (spec.beard) {
    c.ellipse(12, 16, 4, 3, spec.hair);
    c.rect(10, 15, 4, 1, C.parchmentBright);
  } else {
    c.line(11, 15, 13, 15, C.woodDark);
  }

  // Chapéus / acessórios distintivos
  switch (spec.hat) {
    case 'traveler':
      c.rect(5, 8, 14, 2, C.woodLight);
      c.rect(8, 5, 8, 3, C.woodDark);
      c.line(15, 7, 19, 4, C.gold);
      break;
    case 'ribbon':
      c.rect(6, 7, 12, 2, spec.accent);
      c.circle(17, 7, 2, C.wineBright);
      break;
    case 'helm':
      c.ellipse(12, 10, 6, 5, C.steelMid);
      c.rect(8, 11, 8, 2, C.ink);
      c.px(10, 12, C.goldBright);
      c.px(14, 12, C.goldBright);
      c.rect(11, 3, 2, 4, spec.accent);
      break;
    case 'wizard':
      c.rect(5, 8, 14, 2, C.arcaneDark);
      c.triangle(7, 8, 17, 8, 13, 2, C.arcaneBlue);
      c.px(12, 6, C.goldBright);
      break;
    case 'hood':
      c.triangle(12, 3, 5, 13, 19, 13, spec.cloak);
      c.ellipse(12, 12, 4, 4, spec.skin);
      c.px(10, 12, C.goldBright);
      c.px(14, 12, C.goldBright);
      break;
    case 'beret':
      c.ellipse(11, 7, 6, 2, spec.accent);
      c.line(16, 7, 20, 4, C.goldBright);
      break;
    case 'dwarf':
      c.rect(7, 6, 10, 3, C.goldDark);
      c.rect(11, 5, 2, 5, C.goldBright);
      c.ellipse(12, 18, 5, 4, spec.hair);
      break;
    case 'elf':
      c.px(6, 11, spec.skin);
      c.px(5, 10, spec.skin);
      c.px(18, 11, spec.skin);
      c.px(19, 10, spec.skin);
      c.line(8, 8, 16, 8, C.mossBright);
      c.px(12, 7, C.goldBright);
      break;
    case 'monk':
      c.rect(7, 8, 10, 2, spec.skin);
      c.circle(12, 19, 2, C.gold);
      break;
    case 'pirate':
      c.rect(5, 7, 14, 3, C.bgDark);
      c.triangle(6, 7, 18, 7, 12, 3, C.wineDark);
      c.px(12, 6, C.parchmentBright);
      c.px(7, 14, C.goldBright); // brinco
      break;
    case 'monocle':
      c.strokeRect(13, 10, 4, 4, C.goldBright);
      c.px(14, 11, C.cyanGlow);
      c.rect(7, 5, 10, 4, C.bgDark);
      break;
    case 'crown':
      c.rect(8, 6, 8, 3, C.gold);
      c.px(8, 5, C.goldBright);
      c.px(12, 4, C.goldBright);
      c.px(15, 5, C.goldBright);
      break;
    case 'horns':
      c.rect(7, 7, 10, 3, C.steelMid);
      c.line(7, 8, 4, 4, C.parchment);
      c.line(17, 8, 20, 4, C.parchment);
      break;
    default:
      break;
  }

  // Moldura 16-bit do retrato
  c.strokeRect(0, 0, 24, 24, C.ink);
  c.strokeRect(1, 1, 22, 22, C.goldDark);
  c.px(1, 1, C.goldBright);
  c.px(22, 1, C.goldBright);
  c.px(1, 22, C.goldBright);
  c.px(22, 22, C.goldBright);
  return c;
}

const AVATAR_SPECS: AvatarSpec[] = [
  // 10 Avatares humanos (exatamente os IDs de AVATARS em @taverna/game-content)
  { id: 'aventureiro', bg: C.woodMid, bg2: C.woodDark, cloak: C.woodLight, skin: C.skinLight, hair: C.hairBrown, hat: 'traveler', accent: C.gold },
  { id: 'taberneira', bg: C.wineDark, bg2: C.woodDeep, cloak: C.wineRed, skin: C.skinLight, hair: C.hairRed, hat: 'ribbon', accent: C.parchment },
  { id: 'cavaleiro', bg: C.mossDark, bg2: C.bgDark, cloak: C.steelMid, skin: C.skinMid, hair: C.hairBrown, hat: 'helm', accent: C.mossBright },
  { id: 'maga', bg: C.arcaneDark, bg2: C.purpleDark, cloak: C.arcaneBlue, skin: C.skinPale, hair: C.hairSilver, hat: 'wizard', accent: C.gold },
  { id: 'ladrao', bg: C.bgDark, bg2: C.woodDeep, cloak: C.arcaneDark, skin: C.skinMid, hair: C.hairBlack, hat: 'hood', accent: C.wineRed },
  { id: 'bardo', bg: C.woodLight, bg2: C.woodDark, cloak: C.mossGreen, skin: C.skinLight, hair: C.hairBlonde, hat: 'beret', accent: C.wineRed },
  { id: 'anao', bg: C.woodDark, bg2: C.bgDark, cloak: C.woodMid, skin: C.skinMid, hair: C.hairRed, hat: 'dwarf', accent: C.gold, beard: true },
  { id: 'elfa', bg: C.mossDark, bg2: C.arcaneDark, cloak: C.mossGreen, skin: C.skinPale, hair: C.hairBlonde, hat: 'elf', accent: C.parchment },
  { id: 'monge', bg: C.woodMid, bg2: C.woodDeep, cloak: C.parchmentDark, skin: C.skinDeep, hair: C.hairBrown, hat: 'monk', accent: C.gold, beard: true },
  { id: 'pirata', bg: C.wineDark, bg2: C.bgDark, cloak: C.wineRed, skin: C.skinMid, hair: C.hairBlack, hat: 'pirate', accent: C.gold, eyepatch: true },

  // 9 Retratos de bots (BOT_ROSTER em @taverna/game-content)
  { id: 'bot-baltazar', bg: C.arcaneDark, bg2: C.bgDark, cloak: C.arcaneBlue, skin: C.skinPale, hair: C.hairSilver, hat: 'monocle', accent: C.gold, beard: true },
  { id: 'bot-gregor', bg: C.wineDark, bg2: C.woodDeep, cloak: C.goldDark, skin: C.skinMid, hair: C.hairBrown, hat: 'crown', accent: C.gold, beard: true },
  { id: 'bot-morgana', bg: C.purpleDark, bg2: C.bgDark, cloak: C.purpleMid, skin: C.skinPale, hair: C.hairBlack, hat: 'hood', accent: C.wineBright },
  { id: 'bot-boris', bg: C.woodLight, bg2: C.wineDark, cloak: C.woodDark, skin: C.skinMid, hair: C.hairRed, hat: 'horns', accent: C.steelLight, beard: true },
  { id: 'bot-isolde', bg: C.arcaneDark, bg2: C.mossDark, cloak: C.steelDark, skin: C.skinLight, hair: C.hairSilver, hat: 'ribbon', accent: C.arcaneBright, glasses: true },
  { id: 'bot-pip', bg: C.mossDark, bg2: C.woodDark, cloak: C.mossGreen, skin: C.skinLight, hair: C.hairBlonde, hat: 'beret', accent: C.gold },
  { id: 'bot-hilda', bg: C.wineDark, bg2: C.woodDark, cloak: C.steelMid, skin: C.skinMid, hair: C.hairRed, hat: 'helm', accent: C.wineBright },
  { id: 'bot-otto', bg: C.woodMid, bg2: C.bgDark, cloak: C.parchmentDark, skin: C.skinLight, hair: C.hairBrown, hat: 'wizard', accent: C.mossBright, glasses: true },
  { id: 'bot-lia', bg: C.arcaneDark, bg2: C.purpleDark, cloak: C.arcaneBlue, skin: C.skinDeep, hair: C.hairBlack, hat: 'traveler', accent: C.goldBright },
];

// ============================================================================
// 6. Props de Mesa e Logo Original de A Taverna
// ============================================================================
function drawCoinProp(): PixelCanvas {
  const c = new PixelCanvas(16, 16);
  c.circle(8, 8, 6.5, C.goldDark);
  c.circle(8, 8, 5.5, C.gold);
  c.circle(8, 8, 4, C.goldDark);
  c.circle(8, 8, 3.2, C.gold);
  // Mini coroa gravada + brilho especular
  c.rect(6, 7, 4, 3, C.goldBright);
  c.px(6, 6, C.goldBright);
  c.px(8, 6, C.goldBright);
  c.px(10, 6, C.goldBright);
  c.px(5, 5, C.flameWhite);
  c.addOutline(C.ink);
  return c;
}

function drawLuckTokenProp(): PixelCanvas {
  const c = new PixelCanvas(16, 16);
  // Ficha octogonal arcana com borda dourada
  c.rect(4, 2, 8, 12, C.goldDark);
  c.rect(2, 4, 12, 8, C.goldDark);
  c.rect(5, 3, 6, 10, C.arcaneBlue);
  c.rect(3, 5, 10, 6, C.arcaneBlue);
  // Estrela de 4 pontas no centro
  c.line(8, 4, 8, 12, C.goldBright);
  c.line(4, 8, 12, 8, C.goldBright);
  c.circle(8, 8, 1.5, C.flameWhite);
  c.addOutline(C.ink);
  return c;
}

function drawMugProp(): PixelCanvas {
  const c = new PixelCanvas(24, 24);
  // Alça da caneca
  c.rect(16, 10, 5, 9, C.woodLight);
  c.rect(16, 12, 3, 5, C.transparent);
  // Corpo de madeira com aros de ferro
  c.rect(5, 8, 12, 13, C.woodLight);
  c.rect(6, 9, 4, 11, C.woodBright);
  c.rect(13, 9, 3, 11, C.woodDark);
  c.rect(5, 11, 12, 2, C.steelMid);
  c.rect(5, 18, 12, 2, C.steelMid);
  c.px(7, 11, C.steelLight);
  c.px(7, 18, C.steelLight);
  // Espuma transbordando
  c.ellipse(11, 7, 7, 3, C.foam);
  c.circle(8, 6, 2.5, C.flameWhite);
  c.circle(13, 6, 2.5, C.foam);
  c.rect(6, 8, 2, 5, C.foam); // espuma escorrendo
  c.addOutline(C.ink);
  return c;
}

function drawCandleProp(): PixelCanvas {
  const c = new PixelCanvas(24, 32);
  // Halo de luz quente
  c.circle(12, 9, 8, [232, 184, 92, 65]);
  c.circle(12, 9, 5, [255, 206, 92, 110]);
  // Chama 3 tons
  c.triangle(12, 3, 9, 11, 15, 11, C.flameOrange);
  c.triangle(12, 5, 10, 11, 14, 11, C.flameYellow);
  c.rect(11, 8, 2, 3, C.flameWhite);
  // Pavio
  c.rect(11, 11, 2, 2, C.ink);
  // Vela derretida de cera
  c.rect(8, 13, 8, 12, C.parchment);
  c.rect(9, 13, 3, 12, C.parchmentBright);
  c.rect(14, 13, 2, 12, C.parchmentDark);
  c.rect(7, 15, 2, 4, C.parchmentBright); // gota de cera
  // Castiçal de bronze/ouro
  c.rect(5, 25, 14, 2, C.goldDark);
  c.rect(6, 24, 12, 2, C.gold);
  c.rect(10, 26, 4, 3, C.goldDark);
  c.rect(6, 29, 12, 2, C.gold);
  c.addOutline(C.ink);
  return c;
}

function drawShieldProp(): PixelCanvas {
  const c = new PixelCanvas(24, 24);
  c.rect(5, 3, 14, 11, C.gold);
  c.triangle(5, 14, 19, 14, 12, 22, C.gold);
  c.rect(7, 5, 10, 9, C.mossGreen);
  c.triangle(7, 14, 17, 14, 12, 20, C.mossDark);
  // Cruz dourada brilhante
  c.rect(11, 6, 2, 12, C.goldBright);
  c.rect(8, 10, 8, 2, C.goldBright);
  c.addOutline(C.ink);
  return c;
}

function drawWoodTileProp(): PixelCanvas {
  const c = new PixelCanvas(64, 64);
  c.rect(0, 0, 64, 64, C.woodDark);
  // 4 tábuas horizontais tileáveis com variação de tom e veios
  const plankColors: RGBA[] = [C.woodDark, C.woodDeep, C.woodDark, C.woodMid];
  for (let p = 0; p < 4; p += 1) {
    const py = p * 16;
    c.rect(0, py, 64, 15, plankColors[p]!);
    c.rect(0, py + 15, 64, 1, C.ink); // fresta entre tábuas
    c.rect(0, py + 1, 64, 1, [128, 80, 49, 75]); // highlight sutil
    // Veios horizontais orgânicos
    for (let x = 0; x < 64; x += 1) {
      const wave = Math.floor(Math.sin((x + p * 17) * 0.22) * 1.5);
      c.px(x, py + 5 + wave, [23, 17, 15, 65]);
      c.px(x, py + 10 - wave, [128, 80, 49, 45]);
    }
    // Emenda vertical + pregos de ferro
    const seamX = (p * 19 + 12) % 64;
    c.rect(seamX, py, 1, 15, C.ink);
    c.rect((seamX + 3) % 64, py + 4, 2, 2, C.steelDark);
    c.rect((seamX + 3) % 64, py + 11, 2, 2, C.steelDark);
    c.px((seamX + 3) % 64, py + 4, C.steelMid);
  }
  return c;
}

function drawLogoTaverna(): PixelCanvas {
  const c = new PixelCanvas(96, 48);
  // Correntes de ferro segurando a placa
  for (let y = 0; y < 8; y += 2) {
    c.rect(18, y, 2, 2, C.steelMid);
    c.rect(76, y, 2, 2, C.steelMid);
    c.px(18, y, C.steelLight);
    c.px(76, y, C.steelLight);
  }
  // Placa de madeira medieval ornamentada
  c.rect(6, 7, 84, 34, C.ink);
  c.rect(7, 8, 82, 32, C.woodDark);
  c.ditherRect(9, 10, 78, 28, C.woodDeep, C.woodDark);
  c.strokeRect(8, 9, 80, 30, C.goldDark);
  c.strokeRect(9, 10, 78, 28, C.gold);
  // Cantoneiras
  for (const [cx, cy] of [
    [8, 9],
    [84, 9],
    [8, 35],
    [84, 35],
  ] as Array<[number, number]>) {
    c.rect(cx, cy, 4, 4, C.gold);
    c.px(cx + 1, cy + 1, C.goldBright);
  }

  // Esquerda: duas cartas cruzadas em pixel art
  c.rect(15, 16, 11, 16, C.parchmentDark);
  c.strokeRect(15, 16, 11, 16, C.gold);
  c.rect(20, 14, 11, 16, C.parchmentBright);
  c.strokeRect(20, 14, 11, 16, C.gold);
  c.rect(24, 19, 3, 5, C.wineRed);

  // Centro: Brasão com caneca dourada espumante + brilho quente
  c.circle(48, 24, 12, [232, 184, 92, 50]);
  c.rect(41, 18, 12, 14, C.woodLight);
  c.rect(42, 19, 4, 12, C.woodBright);
  c.rect(41, 21, 12, 2, C.gold);
  c.rect(41, 28, 12, 2, C.gold);
  c.rect(53, 20, 4, 9, C.gold);
  c.rect(53, 22, 2, 5, C.woodDeep);
  c.ellipse(47, 17, 7, 3, C.foam);
  c.circle(44, 16, 2.5, C.flameWhite);
  c.circle(50, 16, 2, C.foam);

  // Direita: pilha de moedas de ouro + chama de vela
  c.circle(72, 29, 4, C.goldDark);
  c.circle(72, 29, 3, C.gold);
  c.circle(77, 30, 4, C.goldDark);
  c.circle(77, 30, 3, C.gold);
  c.circle(74, 25, 4, C.gold);
  c.px(73, 24, C.goldBright);
  // Pequena chama sobre o canto
  c.triangle(74, 14, 71, 20, 77, 20, C.flameOrange);
  c.triangle(74, 16, 72, 20, 76, 20, C.flameYellow);
  c.px(74, 18, C.flameWhite);

  return c;
}

// ============================================================================
// 7. Execução principal
// ============================================================================
const OUT_ROOT = path.resolve(process.cwd(), 'apps/web/public/assets');

function main(): void {
  const generated: string[] = [];

  // 1. Cartas (48x64 -> 144x192 PNG crisp 3x)
  const cardDrawers: Record<string, () => PixelCanvas> = {
    mercador: drawMercadorCard,
    ladina: drawLadinaCard,
    guardiao: drawGuardiaoCard,
    assassina: drawAssassinaCard,
    alquimista: drawAlquimistaCard,
    oraculo: drawOraculoCard,
    barbaro: drawBarbaroCard,
    ilusionista: drawIlusionistaCard,
    'card-back': drawCardBack,
  };
  for (const [id, drawFn] of Object.entries(cardDrawers)) {
    const filePath = path.join(OUT_ROOT, 'cards', `${id}.png`);
    drawFn().savePng(filePath, 3);
    generated.push(`cards/${id}.png`);
  }

  // 2. Avatares (24x24 -> 96x96 PNG crisp 4x)
  for (const spec of AVATAR_SPECS) {
    const filePath = path.join(OUT_ROOT, 'avatars', `${spec.id}.png`);
    drawAvatar(spec).savePng(filePath, 4);
    generated.push(`avatars/${spec.id}.png`);
  }

  // 3. Props de mesa e logo
  const props: Array<{ rel: string; canvas: PixelCanvas; scale: number }> = [
    { rel: 'props/coin.png', canvas: drawCoinProp(), scale: 4 },
    { rel: 'props/luck-token.png', canvas: drawLuckTokenProp(), scale: 4 },
    { rel: 'props/mug.png', canvas: drawMugProp(), scale: 4 },
    { rel: 'props/candle.png', canvas: drawCandleProp(), scale: 4 },
    { rel: 'props/shield.png', canvas: drawShieldProp(), scale: 4 },
    { rel: 'props/wood-tile.png', canvas: drawWoodTileProp(), scale: 2 },
    { rel: 'logo-taverna.png', canvas: drawLogoTaverna(), scale: 4 },
  ];
  for (const prop of props) {
    const filePath = path.join(OUT_ROOT, prop.rel);
    prop.canvas.savePng(filePath, prop.scale);
    generated.push(prop.rel);
  }

  console.log(`[generate-assets] ${generated.length} assets pixel art 16-bit gerados em ${OUT_ROOT}`);
  for (const rel of generated) {
    console.log(`  - /assets/${rel}`);
  }
}

main();
