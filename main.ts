// Bracket Checker v3: chunked byte scan with OR-skip and run collapsing.
const fs = process.getBuiltinModule('node:fs');
const cls = new Uint8Array(256);
cls[40] = 1; cls[91] = 2; cls[123] = 3; cls[41] = 4; cls[93] = 5; cls[125] = 6;
let stack = new Uint8Array(1048576);
let stack32 = new Uint32Array(stack.buffer);
let sp = 0, bottom = 0;
function grow(need) {
  let cap = stack.length;
  while (cap < need) cap *= 2;
  const ns = new Uint8Array(cap);
  ns.set(stack.subarray(0, sp));
  stack = ns; stack32 = new Uint32Array(ns.buffer);
}
function scanChunk(bytes, u32, len, base) {
  const nw = len >> 2;
  let s = sp, bot = bottom, st = stack, st32 = stack32, cap = st.length;
  let err = 0, j = 0;
  scan: {
    for (; j + 1 < nw; j += 2) {
      const bi = j << 2;
      const c0 = cls[bytes[bi]], c1 = cls[bytes[bi + 1]], c2 = cls[bytes[bi + 2]], c3 = cls[bytes[bi + 3]];
      const c4 = cls[bytes[bi + 4]], c5 = cls[bytes[bi + 5]], c6 = cls[bytes[bi + 6]], c7 = cls[bytes[bi + 7]];
      if ((c0 | c1 | c2 | c3 | c4 | c5 | c6 | c7) === 0) continue;
      const i = base + bi;
      if (s + 8 > cap) { sp = s; grow(s + 8); st = stack; st32 = stack32; cap = st.length; }
      if (c0 !== 0 && c0 === c1 && c0 === c2 && c0 === c3) {
        const w = u32[j];
        let cnt = 1;
        while (j + cnt < nw && u32[j + cnt] === w) cnt++;
        const L = cnt * 4;
        if (c0 < 4) {
          if (s + L > cap) { sp = s; grow(s + L); st = stack; st32 = stack32; cap = st.length; }
          if (s === 0) bot = i;
          st.fill(c0, s, s + L); s += L;
        } else {
          const k = c0 - 3;
          let t = 0, idx = s;
          while (idx > 0 && (idx & 3) !== 0) { if (st[idx - 1] !== k) break; t++; idx--; }
          if (idx > 0 && (idx & 3) === 0) {
            const kw = k * 0x01010101;
            while (idx >= 4 && st32[(idx >> 2) - 1] === kw) { t += 4; idx -= 4; }
            while (idx > 0 && st[idx - 1] === k) { t++; idx--; }
          }
          if (t < L) { err = i + t + 1; break scan; }
          s -= L;
        }
        j += cnt - 2;
        continue;
      }
      for (let t = 0; t < 8; t++) {
        const c = cls[bytes[bi + t]];
        if (c !== 0) {
          if (c < 4) { if (s === 0) bot = i + t; st[s++] = c; }
          else if (s === 0 || st[s - 1] !== c - 3) { err = i + t + 1; break scan; }
          else s--;
        }
        if (t === 3 && c4 !== 0 && c4 === c5 && c4 === c6 && c4 === c7) {
          const w = u32[j + 1];
          let cnt = 1;
          while (j + 1 + cnt < nw && u32[j + 1 + cnt] === w) cnt++;
          const L = cnt * 4;
          if (c4 < 4) {
            if (s + L > cap) { sp = s; grow(s + L); st = stack; st32 = stack32; cap = st.length; }
            if (s === 0) bot = i + 4;
            st.fill(c4, s, s + L); s += L;
          } else {
            const k = c4 - 3;
            let tt = 0, idx = s;
            while (idx > 0 && (idx & 3) !== 0) { if (st[idx - 1] !== k) break; tt++; idx--; }
            if (idx > 0 && (idx & 3) === 0) {
              const kw = k * 0x01010101;
              while (idx >= 4 && st32[(idx >> 2) - 1] === kw) { tt += 4; idx -= 4; }
              while (idx > 0 && st[idx - 1] === k) { tt++; idx--; }
            }
            if (tt < L) { err = i + 4 + tt + 1; break scan; }
            s -= L;
          }
          j += cnt - 1;
          break;
        }
      }
    }
    for (; j < nw; j++) {
      const bi = j << 2, i = base + bi;
      if (s + 4 > cap) { sp = s; grow(s + 4); st = stack; st32 = stack32; cap = st.length; }
      for (let t = 0; t < 4; t++) {
        const c = cls[bytes[bi + t]];
        if (c !== 0) {
          if (c < 4) { if (s === 0) bot = i + t; st[s++] = c; }
          else if (s === 0 || st[s - 1] !== c - 3) { err = i + t + 1; break scan; }
          else s--;
        }
      }
    }
    for (let i = nw << 2; i < len; i++) {
      const c = cls[bytes[i]];
      if (c !== 0) {
        if (c < 4) {
          if (s + 1 > cap) { sp = s; grow(s + 1); st = stack; st32 = stack32; cap = st.length; }
          if (s === 0) bot = base + i;
          st[s++] = c;
        } else if (s === 0 || st[s - 1] !== c - 3) { err = base + i + 1; break scan; }
        else s--;
      }
    }
  }
  sp = s; bottom = bot;
  return err;
}
const inDir = process.env.MAKEFUN_INPUT_DIR ?? process.env.INPUT_DIR ?? '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? process.env.OUTPUT_DIR ?? '/output';
const name = fs.readdirSync(inDir)[0];
const fd = fs.openSync(inDir + '/' + name, 'r');
const CHUNK = 262144;
const buf = new Uint8Array(new ArrayBuffer(CHUNK));
const u32 = new Uint32Array(buf.buffer);
let base = 0, err = 0, first = true;
for (;;) {
  const want = first ? 65536 : CHUNK;
  first = false;
  const n = fs.readSync(fd, buf, 0, want, null);
  if (n === 0) break;
  err = scanChunk(buf, u32, n, base);
  if (err > 0) break;
  base += n;
  if (n < want) break;
}
fs.closeSync(fd);
fs.writeFileSync(outDir + '/' + name.slice(0, -3) + '.out', (err > 0 ? String(err) : sp > 0 ? String(bottom + 1) : 'ok') + '\n');
