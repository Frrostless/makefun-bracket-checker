// Bracket Checker v4: per-word unrolled scan, factored run collapsing, pair fast path.
const fs = process.getBuiltinModule('node:fs');
const cls = new Uint8Array(256);
cls[40] = 1; cls[91] = 2; cls[123] = 3; cls[41] = 4; cls[93] = 5; cls[125] = 6;
let S = new Uint8Array(65536);
let T = new Uint32Array(S.buffer);
let sp = 0, B = 0, RS = 0, RB = 0, RE = 0;
function gr(need) {
  let cp = S.length;
  while (cp < need) cp *= 2;
  const ns = new Uint8Array(cp);
  ns.set(S.subarray(0, sp));
  S = ns; T = new Uint32Array(ns.buffer);
}
function topRun(k) {
  let t = 0, idx = RS;
  const st = S, st32 = T;
  while (idx > 0 && (idx & 3) !== 0) { if (st[idx - 1] !== k) return t; t++; idx--; }
  const kw = k * 0x01010101;
  while (idx >= 4 && st32[(idx >> 2) - 1] === kw) { t += 4; idx -= 4; }
  while (idx > 0 && st[idx - 1] === k) { t++; idx--; }
  return t;
}
function doRun(u32, jj, nw, c, i) {
  let cnt = 1;
  const wd = u32[jj];
  while (jj + cnt < nw && u32[jj + cnt] === wd) cnt++;
  const L = cnt * 4;
  if (c < 4) { if (RS === 0) RB = i; S.fill(c, RS, RS + L); RS += L; }
  else {
    const t = topRun(c - 3);
    if (t < L) RE = i + t + 1; else RS -= L;
  }
  return jj + cnt;
}
function sc(b, u32, len, bs) {
  const st = S;
  const nw = len >> 2;
  let s = sp, bt = B, er = 0, j = 0;
  scan: {
    for (; j < nw; j++) {
      const bi = j << 2;
      let c0 = cls[b[bi]], c1 = cls[b[bi + 1]], c2 = cls[b[bi + 2]], c3 = cls[b[bi + 3]];
      if ((c0 | c1 | c2 | c3) === 0) {
        if (j + 1 < nw && (cls[b[bi + 4]] | cls[b[bi + 5]] | cls[b[bi + 6]] | cls[b[bi + 7]]) === 0) j++;
        continue;
      }
      const i = bs + bi;
      if (c0 !== 0 && c0 === c1 && c0 === c2 && c0 === c3) {
        RS = s; RB = bt; RE = 0;
        j = doRun(u32, j, nw, c0, i) - 1;
        s = RS; bt = RB;
        if (RE > 0) { er = RE; break scan; }
        continue;
      }
      if (c0 !== 0) {
        if (c0 < 4) { if (c1 === c0 + 3) c1 = 0; else { if (s === 0) bt = i; st[s++] = c0; } }
        else if (s > 0 && st[s - 1] === c0 - 3) s--;
        else { er = i + 1; break scan; }
      }
      if (c1 !== 0) {
        if (c1 < 4) { if (c2 === c1 + 3) c2 = 0; else { if (s === 0) bt = i + 1; st[s++] = c1; } }
        else if (s > 0 && st[s - 1] === c1 - 3) s--;
        else { er = i + 2; break scan; }
      }
      if (c2 !== 0) {
        if (c2 < 4) { if (c3 === c2 + 3) c3 = 0; else { if (s === 0) bt = i + 2; st[s++] = c2; } }
        else if (s > 0 && st[s - 1] === c2 - 3) s--;
        else { er = i + 3; break scan; }
      }
      if (c3 !== 0) {
        if (c3 < 4) { if (s === 0) bt = i + 3; st[s++] = c3; }
        else if (s > 0 && st[s - 1] === c3 - 3) s--;
        else { er = i + 4; break scan; }
      }
    }
    for (let bi = nw << 2; bi < len; bi++) {
      const c = cls[b[bi]];
      if (c === 0) continue;
      if (c < 4) { if (s === 0) bt = bs + bi; st[s++] = c; }
      else if (s > 0 && st[s - 1] === c - 3) s--;
      else { er = bs + bi + 1; break scan; }
    }
  }
  sp = s; B = bt;
  return er;
}
const inDir = process.env.MAKEFUN_INPUT_DIR ?? process.env.INPUT_DIR ?? '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? process.env.OUTPUT_DIR ?? '/output';
const name = fs.readdirSync(inDir)[0];
const fd = fs.openSync(inDir + '/' + name, 'r');
let buf = new Uint8Array(new ArrayBuffer(65536));
let u32 = new Uint32Array(buf.buffer);
let base = 0, er = 0, want = 65536;
for (;;) {
  const n = fs.readSync(fd, buf, 0, want, null);
  if (n === 0) break;
  if (sp + n > S.length) gr(sp + n);
  er = sc(buf, u32, n, base);
  if (er > 0) break;
  base += n;
  if (n < want) break;
  if (want === 65536) { want = 262144; buf = new Uint8Array(new ArrayBuffer(262144)); u32 = new Uint32Array(buf.buffer); }
}
fs.closeSync(fd);
fs.writeFileSync(outDir + '/' + name.slice(0, -3) + '.out', (er > 0 ? String(er) : sp > 0 ? String(B + 1) : 'ok') + '\n');
