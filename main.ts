// Bracket Checker v2: whole-file scan. Two word-parallel paths share a
// precomputed 16-bit action table (per 2-byte word: net stack needs/pushes,
// or a local mismatch): a compact 16-bit loop for dense bracket text and a
// 32-bit loop with a zero-action group skip for sparse text. Long runs of
// identical words collapse into one bulk stack fill / trailing-run check.
// For large inputs a short timed probe picks the faster path. The stack
// holds bracket kinds only; if brackets remain open at the end, a short
// backward balance pass finds the earliest one still open.
const fs = process.getBuiltinModule('node:fs');
const inDir = process.env.MAKEFUN_INPUT_DIR ?? process.env.INPUT_DIR ?? '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? process.env.OUTPUT_DIR ?? '/output';
const name = fs.readdirSync(inDir)[0];
const buf = fs.readFileSync(inDir + '/' + name);
const n = buf.length;

// cls[b]: 0 = not a bracket, 1..3 = open kinds, 4..6 = close kinds (+3).
const cls = new Uint8Array(256);
cls[40] = 1; cls[91] = 2; cls[123] = 3;
cls[41] = 4; cls[93] = 5; cls[125] = 6;

let answer = 'ok';

if (n < 8192 || (buf.byteOffset & 1) !== 0) {
  // Small or unaligned input: plain per-byte scan.
  const stack = new Uint8Array(n > 0 ? n : 1);
  let sp = 0, bottom = 0;
  for (let i = 0; i < n; i++) {
    const c = cls[buf[i]];
    if (c !== 0) {
      if (c < 4) { if (sp === 0) bottom = i; stack[sp++] = c; }
      else if (stack[sp - 1] !== c - 3) { answer = String(i + 1); break; }
      else sp--;
    }
  }
  if (answer === 'ok' && sp > 0) answer = String(bottom + 1);
} else {
  const LE = new Uint8Array(new Uint16Array([0x1234]).buffer)[0] === 0x34;
  // act[w] for a 16-bit word w (two bytes b0,b1 in file order):
  //   0 = no net effect (no brackets, or a matched pair)
  //   bits 0-1: need count (closes that must pop the global stack)
  //   bits 2-3 / 5-6: need kinds; bits 4 / 7: need byte positions
  //   bits 8-9: push count; bits 10-11 / 13-14: push kinds; bits 12 / 15: push positions
  //   bit 16: local mismatch error; bit 17: its byte position
  //   bit 18: push-run eligible (pushes only, one kind)
  //   bit 19: need-run eligible (needs only, one kind)
  //   bits 20-21: shape class (1 = pushes only, 2 = one need only, 3 = two needs only)
  //   bit 31: nonzero marker
  const actOfCode = new Uint32Array(256);
  for (let code = 0; code < 256; code++) {
    const cs = [code & 15, code >> 4];
    let ln = 0, l0 = 0, l1 = 0, lp0 = 0, lp1 = 0;
    let nn = 0, n0 = 0, n1 = 0, np0 = 0, np1 = 0, err = -1;
    for (let p = 0; p < 2; p++) {
      const c = cs[p];
      if (c === 0) continue;
      if (c < 4) { if (ln === 0) { l0 = c; lp0 = p; } else { l1 = c; lp1 = p; } ln++; }
      else {
        const k = c - 3;
        if (ln > 0) { if ((ln === 1 ? l0 : l1) === k) ln--; else { err = p; break; } }
        else { if (nn === 0) { n0 = k; np0 = p; } else { n1 = k; np1 = p; } nn++; }
      }
    }
    if (err < 0 && nn === 0 && ln === 0) { actOfCode[code] = 0; continue; }
    let a = (nn | (n0 << 2) | (np0 << 4) | (n1 << 5) | (np1 << 7)
      | (ln << 8) | (l0 << 10) | (lp0 << 12) | (l1 << 13) | (lp1 << 15)
      | ((err >= 0 ? 1 : 0) << 16) | ((err > 0 ? 1 : 0) << 17) | (1 << 31)) >>> 0;
    if (err < 0 && nn === 0 && ln > 0 && (ln === 1 || l0 === l1)) a |= (1 << 18);
    if (err < 0 && ln === 0 && nn > 0 && (nn === 1 || n0 === n1)) a |= (1 << 19);
    if (err < 0 && nn === 0 && ln > 0) a |= (1 << 20);
    else if (err < 0 && ln === 0 && nn === 1) a |= (2 << 20);
    else if (err < 0 && ln === 0 && nn === 2) a |= (3 << 20);
    actOfCode[code] = a >>> 0;
  }
  const act = new Uint32Array(65536);
  {
    // act[v] depends only on (cls[b0], cls[b1]) for the word's two bytes
    // b0 (first) and b1 (second); fill by row patterns. On LE the row
    // (high byte) is b1; on BE it is b0.
    const pats = [];
    for (let k = 0; k < 7; k++) {
      const pat = new Uint32Array(256);
      if (LE) { for (let b0 = 0; b0 < 256; b0++) pat[b0] = actOfCode[cls[b0] | (k << 4)]; }
      else { for (let b1 = 0; b1 < 256; b1++) pat[b1] = actOfCode[k | (cls[b1] << 4)]; }
      pats.push(pat);
    }
    for (let r = 0; r < 256; r++) act.set(pats[cls[r]], r * 256);
  }

  const stack = new Uint8Array(n + 4);
  const stack32 = new Uint32Array(stack.buffer, 0, (n + 4) >> 2);
  const u16 = new Uint16Array(buf.buffer, buf.byteOffset, n >> 1);
  const nw16 = u16.length;
  const can32 = (buf.byteOffset & 3) === 0;
  const u32 = can32 ? new Uint32Array(buf.buffer, buf.byteOffset, n >> 2) : null;
  const nw32 = can32 ? u32.length : 0;
  const st = [0]; // [sp]

  // Cold path: a run of >=2 identical run-eligible 16-bit words at j,
  // bounded by word index `to`. Returns [newJ, errPos], errPos 0 = none.
  const runHandle = (j, w0, a, to) => {
    const i = j << 1;
    if (a & (1 << 18)) {
      let cnt = 2;
      while (j + 2 < to && u16[j + 2] === w0) { cnt++; j++; }
      const nPush = (a >> 8) & 3;
      stack.fill((a >> 10) & 3, st[0], st[0] + cnt * nPush);
      st[0] += cnt * nPush;
      return [j, 0];
    }
    const nn = a & 3, k = (a >> 2) & 3, sp = st[0];
    let cnt = 2;
    while (j + 2 < to && u16[j + 2] === w0) { cnt++; j++; }
    const L = cnt * nn;
    let t = 0;
    const wb = sp & ~3;
    let jj = sp - 1;
    while (jj >= wb) { if (stack[jj] !== k) break; t++; jj--; }
    if (jj < wb) {
      const kw = (k * 0x01010101) | 0;
      let wj = (wb >> 2) - 1;
      while (wj >= 0 && stack32[wj] === kw) { t += 4; wj--; }
      if (wj >= 0) { let q = (wj << 2) + 3; while (stack[q] === k) { t++; q--; } }
    }
    if (t < L) {
      const wi = (t / nn) | 0, oi = t - wi * nn;
      return [j, i + 2 * wi + (oi === 0 ? ((a >> 4) & 1) : ((a >> 7) & 1)) + 1];
    }
    st[0] = sp - L;
    return [j, 0];
  };

  // Scan 16-bit words [from, to). Returns the 1-based error position or 0.
  const scanU16 = (from, to) => {
    let sp = st[0];
    let j = from;
    const to2 = from + ((to - from) & ~1);
    for (; j < to2; j += 2) {
      const w0 = u16[j], w1 = u16[j + 1];
      const a0 = act[w0], a1 = act[w1];
      if ((a0 | a1) === 0) continue;
      const i = j << 1;
      if (w1 === w0 && (a0 & 0xC0000)) {
        st[0] = sp;
        const r = runHandle(j, w0, a0, to);
        if (r[1] > 0) return r[1];
        sp = st[0]; j = r[0];
        continue;
      }
      let a = a0;
      if (a !== 0) {
        const cl = (a >> 20) & 3;
        if (cl === 1) { stack[sp++] = (a >> 10) & 3; if (a & 0x200) stack[sp++] = (a >> 13) & 3; }
        else if (cl === 2) { if (stack[sp - 1] !== ((a >> 2) & 3)) return i + ((a >> 4) & 1) + 1; sp--; }
        else if (cl === 3) { if (stack[sp - 1] !== ((a >> 2) & 3)) return i + ((a >> 4) & 1) + 1; sp--; if (stack[sp - 1] !== ((a >> 5) & 3)) return i + ((a >> 7) & 1) + 1; sp--; }
        else if ((a & 3) !== 0) {
          if (stack[sp - 1] !== ((a >> 2) & 3)) return i + ((a >> 4) & 1) + 1;
          sp--;
          if (a & 2) { if (stack[sp - 1] !== ((a >> 5) & 3)) return i + ((a >> 7) & 1) + 1; sp--; }
          if (a & 0x300) { stack[sp++] = (a >> 10) & 3; if (a & 0x200) stack[sp++] = (a >> 13) & 3; }
        } else if (a & 0x10000) return i + ((a >> 17) & 1) + 1;
        else { stack[sp++] = (a >> 10) & 3; if (a & 0x200) stack[sp++] = (a >> 13) & 3; }
      }
      a = a1;
      if (a !== 0) {
        const cl = (a >> 20) & 3;
        if (cl === 1) { stack[sp++] = (a >> 10) & 3; if (a & 0x200) stack[sp++] = (a >> 13) & 3; }
        else if (cl === 2) { if (stack[sp - 1] !== ((a >> 2) & 3)) return i + 2 + ((a >> 4) & 1) + 1; sp--; }
        else if (cl === 3) { if (stack[sp - 1] !== ((a >> 2) & 3)) return i + 2 + ((a >> 4) & 1) + 1; sp--; if (stack[sp - 1] !== ((a >> 5) & 3)) return i + 2 + ((a >> 7) & 1) + 1; sp--; }
        else if ((a & 3) !== 0) {
          if (stack[sp - 1] !== ((a >> 2) & 3)) return i + 2 + ((a >> 4) & 1) + 1;
          sp--;
          if (a & 2) { if (stack[sp - 1] !== ((a >> 5) & 3)) return i + 2 + ((a >> 7) & 1) + 1; sp--; }
          if (a & 0x300) { stack[sp++] = (a >> 10) & 3; if (a & 0x200) stack[sp++] = (a >> 13) & 3; }
        } else if (a & 0x10000) return i + 2 + ((a >> 17) & 1) + 1;
        else { stack[sp++] = (a >> 10) & 3; if (a & 0x200) stack[sp++] = (a >> 13) & 3; }
      }
    }
    for (; j < to; j++) {
      const a = act[u16[j]];
      if (a === 0) continue;
      const i = j << 1;
      const cl = (a >> 20) & 3;
      if (cl === 1) { stack[sp++] = (a >> 10) & 3; if (a & 0x200) stack[sp++] = (a >> 13) & 3; }
      else if (cl === 2) { if (stack[sp - 1] !== ((a >> 2) & 3)) return i + ((a >> 4) & 1) + 1; sp--; }
      else if (cl === 3) { if (stack[sp - 1] !== ((a >> 2) & 3)) return i + ((a >> 4) & 1) + 1; sp--; if (stack[sp - 1] !== ((a >> 5) & 3)) return i + ((a >> 7) & 1) + 1; sp--; }
      else if ((a & 3) !== 0) {
        if (stack[sp - 1] !== ((a >> 2) & 3)) return i + ((a >> 4) & 1) + 1;
        sp--;
        if (a & 2) { if (stack[sp - 1] !== ((a >> 5) & 3)) return i + ((a >> 7) & 1) + 1; sp--; }
        if (a & 0x300) { stack[sp++] = (a >> 10) & 3; if (a & 0x200) stack[sp++] = (a >> 13) & 3; }
      } else if (a & 0x10000) return i + ((a >> 17) & 1) + 1;
      else { stack[sp++] = (a >> 10) & 3; if (a & 0x200) stack[sp++] = (a >> 13) & 3; }
    }
    st[0] = sp;
    return 0;
  };

  // Scan 32-bit words [from, to). Returns the 1-based error position or 0.
  const scanU32 = (from, to) => {
    let sp = st[0];
    let j = from;
    const to2 = from + ((to - from) & ~1);
    for (; j < to2; j += 2) {
      const w0 = u32[j], w1 = u32[j + 1];
      const a00 = act[w0 & 65535], a01 = act[w0 >>> 16], a10 = act[w1 & 65535], a11 = act[w1 >>> 16];
      if ((a00 | a01 | a10 | a11) === 0) continue;
      const i = j << 2;
      if (w1 === w0 && w0 === ((w0 & 255) * 0x01010101)) {
        const c = cls[w0 & 255];
        if (c !== 0) {
          let cnt = 2;
          while (j + 2 < to && u32[j + 2] === w0) { cnt++; j++; }
          if (c < 4) {
            stack.fill(c, sp, sp + 4 * cnt);
            sp += 4 * cnt;
          } else {
            const k = c - 3, L = 4 * cnt;
            let t = 0;
            const wb = sp & ~3;
            let jj = sp - 1;
            while (jj >= wb) { if (stack[jj] !== k) break; t++; jj--; }
            if (jj < wb) {
              const kw = (k * 0x01010101) | 0;
              let wj = (wb >> 2) - 1;
              while (wj >= 0 && stack32[wj] === kw) { t += 4; wj--; }
              if (wj >= 0) { let q = (wj << 2) + 3; while (stack[q] === k) { t++; q--; } }
            }
            if (t < L) return i + t + 1;
            sp -= L;
          }
          continue;
        }
      }
      let a = a00;
      if (a !== 0) {
        const cl = (a >> 20) & 3;
        if (cl === 1) { stack[sp++] = (a >> 10) & 3; if (a & 0x200) stack[sp++] = (a >> 13) & 3; }
        else if (cl === 2) { if (stack[sp - 1] !== ((a >> 2) & 3)) return i + ((a >> 4) & 1) + 1; sp--; }
        else if (cl === 3) { if (stack[sp - 1] !== ((a >> 2) & 3)) return i + ((a >> 4) & 1) + 1; sp--; if (stack[sp - 1] !== ((a >> 5) & 3)) return i + ((a >> 7) & 1) + 1; sp--; }
        else if ((a & 3) !== 0) {
          if (stack[sp - 1] !== ((a >> 2) & 3)) return i + ((a >> 4) & 1) + 1;
          sp--;
          if (a & 2) { if (stack[sp - 1] !== ((a >> 5) & 3)) return i + ((a >> 7) & 1) + 1; sp--; }
          if (a & 0x300) { stack[sp++] = (a >> 10) & 3; if (a & 0x200) stack[sp++] = (a >> 13) & 3; }
        } else if (a & 0x10000) return i + ((a >> 17) & 1) + 1;
        else { stack[sp++] = (a >> 10) & 3; if (a & 0x200) stack[sp++] = (a >> 13) & 3; }
      }
      a = a01;
      if (a !== 0) {
        const cl = (a >> 20) & 3;
        if (cl === 1) { stack[sp++] = (a >> 10) & 3; if (a & 0x200) stack[sp++] = (a >> 13) & 3; }
        else if (cl === 2) { if (stack[sp - 1] !== ((a >> 2) & 3)) return i + 2 + ((a >> 4) & 1) + 1; sp--; }
        else if (cl === 3) { if (stack[sp - 1] !== ((a >> 2) & 3)) return i + 2 + ((a >> 4) & 1) + 1; sp--; if (stack[sp - 1] !== ((a >> 5) & 3)) return i + 2 + ((a >> 7) & 1) + 1; sp--; }
        else if ((a & 3) !== 0) {
          if (stack[sp - 1] !== ((a >> 2) & 3)) return i + 2 + ((a >> 4) & 1) + 1;
          sp--;
          if (a & 2) { if (stack[sp - 1] !== ((a >> 5) & 3)) return i + 2 + ((a >> 7) & 1) + 1; sp--; }
          if (a & 0x300) { stack[sp++] = (a >> 10) & 3; if (a & 0x200) stack[sp++] = (a >> 13) & 3; }
        } else if (a & 0x10000) return i + 2 + ((a >> 17) & 1) + 1;
        else { stack[sp++] = (a >> 10) & 3; if (a & 0x200) stack[sp++] = (a >> 13) & 3; }
      }
      a = a10;
      if (a !== 0) {
        const cl = (a >> 20) & 3;
        if (cl === 1) { stack[sp++] = (a >> 10) & 3; if (a & 0x200) stack[sp++] = (a >> 13) & 3; }
        else if (cl === 2) { if (stack[sp - 1] !== ((a >> 2) & 3)) return i + 4 + ((a >> 4) & 1) + 1; sp--; }
        else if (cl === 3) { if (stack[sp - 1] !== ((a >> 2) & 3)) return i + 4 + ((a >> 4) & 1) + 1; sp--; if (stack[sp - 1] !== ((a >> 5) & 3)) return i + 4 + ((a >> 7) & 1) + 1; sp--; }
        else if ((a & 3) !== 0) {
          if (stack[sp - 1] !== ((a >> 2) & 3)) return i + 4 + ((a >> 4) & 1) + 1;
          sp--;
          if (a & 2) { if (stack[sp - 1] !== ((a >> 5) & 3)) return i + 4 + ((a >> 7) & 1) + 1; sp--; }
          if (a & 0x300) { stack[sp++] = (a >> 10) & 3; if (a & 0x200) stack[sp++] = (a >> 13) & 3; }
        } else if (a & 0x10000) return i + 4 + ((a >> 17) & 1) + 1;
        else { stack[sp++] = (a >> 10) & 3; if (a & 0x200) stack[sp++] = (a >> 13) & 3; }
      }
      a = a11;
      if (a !== 0) {
        const cl = (a >> 20) & 3;
        if (cl === 1) { stack[sp++] = (a >> 10) & 3; if (a & 0x200) stack[sp++] = (a >> 13) & 3; }
        else if (cl === 2) { if (stack[sp - 1] !== ((a >> 2) & 3)) return i + 6 + ((a >> 4) & 1) + 1; sp--; }
        else if (cl === 3) { if (stack[sp - 1] !== ((a >> 2) & 3)) return i + 6 + ((a >> 4) & 1) + 1; sp--; if (stack[sp - 1] !== ((a >> 5) & 3)) return i + 6 + ((a >> 7) & 1) + 1; sp--; }
        else if ((a & 3) !== 0) {
          if (stack[sp - 1] !== ((a >> 2) & 3)) return i + 6 + ((a >> 4) & 1) + 1;
          sp--;
          if (a & 2) { if (stack[sp - 1] !== ((a >> 5) & 3)) return i + 6 + ((a >> 7) & 1) + 1; sp--; }
          if (a & 0x300) { stack[sp++] = (a >> 10) & 3; if (a & 0x200) stack[sp++] = (a >> 13) & 3; }
        } else if (a & 0x10000) return i + 6 + ((a >> 17) & 1) + 1;
        else { stack[sp++] = (a >> 10) & 3; if (a & 0x200) stack[sp++] = (a >> 13) & 3; }
      }
    }
    for (; j < to; j++) {
      const w = u32[j], i = j << 2;
      let a = act[w & 65535];
      if (a !== 0) {
        const cl = (a >> 20) & 3;
        if (cl === 1) { stack[sp++] = (a >> 10) & 3; if (a & 0x200) stack[sp++] = (a >> 13) & 3; }
        else if (cl === 2) { if (stack[sp - 1] !== ((a >> 2) & 3)) return i + ((a >> 4) & 1) + 1; sp--; }
        else if (cl === 3) { if (stack[sp - 1] !== ((a >> 2) & 3)) return i + ((a >> 4) & 1) + 1; sp--; if (stack[sp - 1] !== ((a >> 5) & 3)) return i + ((a >> 7) & 1) + 1; sp--; }
        else if ((a & 3) !== 0) {
          if (stack[sp - 1] !== ((a >> 2) & 3)) return i + ((a >> 4) & 1) + 1;
          sp--;
          if (a & 2) { if (stack[sp - 1] !== ((a >> 5) & 3)) return i + ((a >> 7) & 1) + 1; sp--; }
          if (a & 0x300) { stack[sp++] = (a >> 10) & 3; if (a & 0x200) stack[sp++] = (a >> 13) & 3; }
        } else if (a & 0x10000) return i + ((a >> 17) & 1) + 1;
        else { stack[sp++] = (a >> 10) & 3; if (a & 0x200) stack[sp++] = (a >> 13) & 3; }
      }
      a = act[w >>> 16];
      if (a !== 0) {
        const cl = (a >> 20) & 3;
        if (cl === 1) { stack[sp++] = (a >> 10) & 3; if (a & 0x200) stack[sp++] = (a >> 13) & 3; }
        else if (cl === 2) { if (stack[sp - 1] !== ((a >> 2) & 3)) return i + 2 + ((a >> 4) & 1) + 1; sp--; }
        else if (cl === 3) { if (stack[sp - 1] !== ((a >> 2) & 3)) return i + 2 + ((a >> 4) & 1) + 1; sp--; if (stack[sp - 1] !== ((a >> 5) & 3)) return i + 2 + ((a >> 7) & 1) + 1; sp--; }
        else if ((a & 3) !== 0) {
          if (stack[sp - 1] !== ((a >> 2) & 3)) return i + 2 + ((a >> 4) & 1) + 1;
          sp--;
          if (a & 2) { if (stack[sp - 1] !== ((a >> 5) & 3)) return i + 2 + ((a >> 7) & 1) + 1; sp--; }
          if (a & 0x300) { stack[sp++] = (a >> 10) & 3; if (a & 0x200) stack[sp++] = (a >> 13) & 3; }
        } else if (a & 0x10000) return i + 2 + ((a >> 17) & 1) + 1;
        else { stack[sp++] = (a >> 10) & 3; if (a & 0x200) stack[sp++] = (a >> 13) & 3; }
      }
    }
    st[0] = sp;
    return 0;
  };

  // Earliest still-open bracket, found by walking the balance backward
  // from the end (valid because the main scan found no closing error, so
  // every close matched and balance deltas are exact). Returns 0-based.
  const bottomPass = (sp) => {
    let bal = sp;
    if (n & 1) {
      const c = cls[buf[n - 1]];
      if (c !== 0) { if (c < 4) { bal--; if (bal === 0) return n - 1; } else bal++; }
    }
    let j = nw16 - 1;
    const jEnd = nw16 & 1;
    for (; j >= jEnd + 1; j -= 2) {
      const a1 = act[u16[j]], a0 = act[u16[j - 1]];
      if ((a0 | a1) === 0) continue;
      let a = a1;
      if (a !== 0) {
        const np = (a >> 8) & 3;
        if (bal - np === 0) return (j << 1) + ((a >> 12) & 1);
        bal = bal - np + (a & 3);
      }
      a = a0;
      if (a !== 0) {
        const np = (a >> 8) & 3;
        if (bal - np === 0) return ((j - 1) << 1) + ((a >> 12) & 1);
        bal = bal - np + (a & 3);
      }
    }
    if (j === 0) {
      const a = act[u16[0]];
      if (a !== 0 && bal - ((a >> 8) & 3) === 0) return ((a >> 12) & 1);
    }
    return 0;
  };

  let err = 0, tailFrom = 0;
  if (can32 && n >= 262144) {
    // Timed probe on a 128 KiB prefix; the winner continues from its
    // probe end state. A probe error is the file's first error.
    const s16 = Math.min(nw16, 65536), s32 = s16 >> 1;
    let best16 = Infinity, best32 = Infinity, st16 = 0, st32 = 0;
    for (let r = 0; r < 2 && err === 0; r++) {
      st[0] = 0;
      const t0 = performance.now();
      err = scanU16(0, s16);
      const d16 = performance.now() - t0;
      if (err === 0 && d16 < best16) { best16 = d16; st16 = st[0]; }
      if (err !== 0) break;
      st[0] = 0;
      const t1 = performance.now();
      err = scanU32(0, s32);
      const d32 = performance.now() - t1;
      if (err === 0 && d32 < best32) { best32 = d32; st32 = st[0]; }
    }
    if (err === 0) {
      if (best32 < best16) { st[0] = st32; err = scanU32(s32, nw32); tailFrom = nw32 << 2; }
      else { st[0] = st16; err = scanU16(s16, nw16); tailFrom = nw16 << 1; }
    }
  } else if (can32) {
    let zero = 0;
    const m = Math.min(nw16, 4096);
    for (let j = 0; j < m; j++) {
      const w = u16[j];
      const c0 = cls[LE ? (w & 255) : (w >> 8)], c1 = cls[LE ? (w >> 8) : (w & 255)];
      if ((c0 === 0 && c1 === 0) || (c0 >= 1 && c0 <= 3 && c1 === c0 + 3)) zero++;
    }
    if (zero * 20 > m * 17) { err = scanU32(0, nw32); tailFrom = nw32 << 2; }
    else { err = scanU16(0, nw16); tailFrom = nw16 << 1; }
  } else {
    err = scanU16(0, nw16);
    tailFrom = nw16 << 1;
  }

  if (err !== 0) {
    answer = String(err);
  } else {
    let sp = st[0];
    for (let i = tailFrom; i < n; i++) {
      const c = cls[buf[i]];
      if (c !== 0) {
        if (c < 4) stack[sp++] = c;
        else if (stack[sp - 1] !== c - 3) { answer = String(i + 1); break; }
        else sp--;
      }
    }
    if (answer === 'ok' && sp > 0) answer = String(bottomPass(sp) + 1);
  }
}

fs.writeFileSync(outDir + '/' + name.slice(0, -3) + '.out', answer + '\n');
