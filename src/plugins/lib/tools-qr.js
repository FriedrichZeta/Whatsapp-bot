// QR codes as PNG images, with no extra packages: the QR maths comes from qrcode-terminal (already a
// dependency of the bot, MIT licensed) and the PNG is written by tools-png.js.
import { createRequire } from 'node:module';
import { COLOR, encodePng } from './tools-png.js';

const require = createRequire(import.meta.url);
const QRCode = require('qrcode-terminal/vendor/QRCode');
const QRErrorCorrectLevel = require('qrcode-terminal/vendor/QRCode/QRErrorCorrectLevel');

export const QR_MAX_BYTES = 1200; // keeps the code scannable from a phone screen

/** The QR code's dark/light grid for some text (UTF-8). */
export function qrMatrix(text, level = 'M') {
  const bytes = Buffer.from(String(text), 'utf8');
  if (!bytes.length) throw new Error('empty text');
  if (bytes.length > QR_MAX_BYTES) throw new Error('text too long for a QR code');
  const qr = new QRCode(-1, QRErrorCorrectLevel[level]);
  qr.addData(bytes.toString('latin1')); // the encoder writes one byte per character
  qr.make();
  const n = qr.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => qr.isDark(r, c)));
}

/** A black-and-white (8-bit grayscale) PNG from a grid of booleans (true = black). */
export function gridToPng(grid, { scale = 10, margin = 4 } = {}) {
  const n = grid.length;
  const size = (n + margin * 2) * scale;
  const row = Buffer.alloc(size + 1);
  const rows = [];
  for (let y = 0; y < size; y += 1) {
    const gy = Math.floor(y / scale) - margin;
    row.fill(255);
    row[0] = 0; // filter type: none
    for (let x = 0; x < size; x += 1) {
      const gx = Math.floor(x / scale) - margin;
      if (gy >= 0 && gy < n && gx >= 0 && gx < n && grid[gy][gx]) row[x + 1] = 0;
    }
    rows.push(Buffer.from(row));
  }
  return encodePng(Buffer.concat(rows), size, size, COLOR.gray);
}

/** Text → QR code PNG, about 600-1000 px wide. */
export function qrPng(text) {
  const grid = qrMatrix(text);
  const scale = Math.max(4, Math.min(20, Math.floor(800 / (grid.length + 8))));
  return gridToPng(grid, { scale });
}
