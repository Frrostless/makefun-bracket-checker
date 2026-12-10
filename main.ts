// Bracket Checker: chunked byte scan with a 256-entry kind table and a
// packed typed-array stack (offset << 2 | kind), so the earliest bracket
// still open at the end is stack[0]. Reading stops at the first error.
const fs = process.getBuiltinModule('node:fs');
const inDir = process.env.MAKEFUN_INPUT_DIR ?? process.env.INPUT_DIR ?? '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? process.env.OUTPUT_DIR ?? '/output';
const name = fs.readdirSync(inDir)[0];
const fd = fs.openSync(inDir + '/' + name, 'r');
const kind = new Int8Array(256);
kind[40] = 1; kind[91] = 2; kind[123] = 3;
kind[41] = -1; kind[93] = -2; kind[125] = -3;
let stack = new Uint32Array(4096);
let cap = 4096;
let sp = 0;
let base = 0;
let answer = 'ok';
const buf = Buffer.allocUnsafe(1 << 20);
scan: while (true) {
  const n = fs.readSync(fd, buf, 0, buf.length, null);
  if (n === 0) break;
  for (let i = 0; i < n; i++) {
    const c = kind[buf[i]];
    if (c > 0) {
      if (sp === cap) {
        const grown = new Uint32Array(cap * 2);
        grown.set(stack);
        stack = grown;
        cap *= 2;
      }
      stack[sp++] = ((base + i) << 2) | c;
    } else if (c < 0) {
      if (sp === 0 || (stack[sp - 1] & 3) !== -c) {
        answer = String(base + i + 1);
        break scan;
      }
      sp--;
    }
  }
  base += n;
}
if (answer === 'ok' && sp > 0) answer = String((stack[0] >> 2) + 1);
fs.writeFileSync(outDir + '/' + name.slice(0, -3) + '.out', answer + '\n');
