// Generates a 192x192 Marvel Comics icon.png on stdout (write with: node make-icon.js > icon.png).
'use strict'
const zlib = require('node:zlib')
const W = 192, H = 192
const BG = [237, 29, 36], FG = [255, 255, 255]
const px = Buffer.alloc(W * H * 4)
for (let i = 0; i < W * H; i++) { px[i*4]=BG[0]; px[i*4+1]=BG[1]; px[i*4+2]=BG[2]; px[i*4+3]=255 }
function rect(x0, y0, w, h, c) {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
        if (x < 0 || y < 0 || x >= W || y >= H) continue
        const o = (y * W + x) * 4; px[o]=c[0]; px[o+1]=c[1]; px[o+2]=c[2]; px[o+3]=255
    }
}
// Bold block M glyph (11x13 grid, scale 11px).
const M = [
    '11000000011',
    '11100000111',
    '11110001111',
    '11011011011',
    '11001110011',
    '11000100011',
    '11000000011',
    '11000000011',
    '11000000011',
    '11000000011',
]
const S = 11
const x0 = Math.floor((W - 11 * S) / 2), y0 = Math.floor((H - M.length * S) / 2)
M.forEach((row, ry) => { for (let rx = 0; rx < row.length; rx++) if (row[rx] === '1') rect(x0 + rx * S, y0 + ry * S, S, S, FG) })
// Subtle darker red border frame for contrast on dark home screens.
const BORDER = [180, 15, 24]
for (let i = 0; i < 4; i++) { rect(0, i, W, 1, BORDER); rect(0, H - 1 - i, W, 1, BORDER); rect(i, 0, 1, H, BORDER); rect(W - 1 - i, 0, 1, H, BORDER) }

const crcTable = []
for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcTable[n] = c >>> 0 }
function crc32(buf) { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
function chunk(type, data) {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data])
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td))
    return Buffer.concat([len, td, crc])
}
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8]=8; ihdr[9]=6
const raw = Buffer.alloc(H * (1 + W * 4))
for (let y = 0; y < H; y++) { raw[y*(1+W*4)] = 0; px.copy(raw, y*(1+W*4)+1, y*W*4, (y+1)*W*4) }
process.stdout.write(Buffer.concat([Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]))
