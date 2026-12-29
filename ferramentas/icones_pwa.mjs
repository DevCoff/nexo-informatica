// Gera os ícones PNG oficiais da Nexo a partir do símbolo geométrico original (#102338 + #82efca).
// Sem dependências externas: usa apenas node:zlib e node:fs.
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const BG = [0x10, 0x23, 0x38, 0xff]; // #102338 azul-marinho Nexo
const FG = [0x82, 0xef, 0xca, 0xff]; // #82efca verde-menta Nexo

// Polígono geométrico original da letra N da Nexo (coordenadas normalizadas 0..1)
const POLIGONO_N = [
  [0.00, 0.00], [0.26, 0.00], [0.74, 0.57], [0.74, 0.00], [1.00, 0.00],
  [1.00, 1.00], [0.74, 1.00], [0.26, 0.43], [0.26, 1.00], [0.00, 1.00],
];

function pontoNoPoligono(px, py, poly) {
  let dentro = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const cruza = ((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / (yj - yi) + xi);
    if (cruza) dentro = !dentro;
  }
  return dentro;
}

function dentroRetanguloArredondado(x, y, size, raio) {
  if (raio <= 0) return true;
  const dx = Math.max(raio - x, 0, x - (size - 1 - raio));
  const dy = Math.max(raio - y, 0, y - (size - 1 - raio));
  return dx * dx + dy * dy <= raio * raio;
}

// Tabela CRC32 para chunks PNG
const CRC_TABELA = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABELA[n] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABELA[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(tipo, dados) {
  const t = Buffer.from(tipo, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(dados.length, 0);
  const corpo = Buffer.concat([t, dados]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(corpo), 0);
  return Buffer.concat([len, corpo, crc]);
}

function gerarPng(tamanho, margem, raioRelativo) {
  const raw = Buffer.alloc((tamanho * 4 + 1) * tamanho);
  const area = tamanho * (1 - margem * 2);
  const offset = tamanho * margem;
  const raio = tamanho * raioRelativo;

  for (let y = 0; y < tamanho; y++) {
    const rowStart = y * (tamanho * 4 + 1);
    raw[rowStart] = 0; // filtro PNG None
    for (let x = 0; x < tamanho; x++) {
      // Supersampling 2x2 para bordas diagonais nítidas
      let dentroBg = 0;
      let dentroFg = 0;
      for (const oy of [0.25, 0.75]) {
        for (const ox of [0.25, 0.75]) {
          const sx = x + ox;
          const sy = y + oy;
          if (dentroRetanguloArredondado(sx, sy, tamanho, raio)) {
            dentroBg++;
            const nx = (sx - offset) / area;
            const ny = (sy - offset) / area;
            if (nx >= 0 && nx <= 1 && ny >= 0 && ny <= 1 && pontoNoPoligono(nx, ny, POLIGONO_N)) {
              dentroFg++;
            }
          }
        }
      }
      const p = rowStart + 1 + x * 4;
      if (dentroBg === 0) {
        raw[p] = raw[p + 1] = raw[p + 2] = raw[p + 3] = 0;
      } else {
        const t = dentroFg / 4;
        const alpha = Math.round((dentroBg / 4) * 255);
        raw[p] = Math.round(BG[0] * (1 - t) + FG[0] * t);
        raw[p + 1] = Math.round(BG[1] * (1 - t) + FG[1] * t);
        raw[p + 2] = Math.round(BG[2] * (1 - t) + FG[2] * t);
        raw[p + 3] = alpha;
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(tamanho, 0);
  ihdr.writeUInt32BE(tamanho, 4);
  ihdr[8] = 8; // 8-bit
  ihdr[9] = 6; // RGBA
  ihdr[10] = ihdr[11] = ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync('public/icons', { recursive: true });
writeFileSync('public/icons/icon-192.png', gerarPng(192, 0.21, 0.22));
writeFileSync('public/icons/icon-512.png', gerarPng(512, 0.21, 0.22));
// Maskable: fundo sólido sem transparência e zona segura generosa (margem 28%)
writeFileSync('public/icons/icon-512-maskable.png', gerarPng(512, 0.28, 0));
// Apple touch icon: 180x180 com fundo sólido
writeFileSync('public/icons/apple-touch-icon.png', gerarPng(180, 0.22, 0));
console.log('Ícones PWA da Nexo gerados em public/icons/');
