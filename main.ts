// Bracket checker v5: embedded Wasm SIMD byte scan (source in scan3.c) with a
// simple JS fallback. Inputs >= 32KiB are read straight into wasm memory and
// scanned 16 bytes at a time; smaller inputs and any wasm failure use jsScan.
const fs = process.getBuiltinModule('node:fs');
const WASM_B64 =
  'AGFzbQEAAAABCAFgA39/fwF/AwIBAAQFAXABAQEFAwEAAQcRAgZtZW1vcnkCAARzY2FuAAAK/wIB/AIDA38BewR/AkAgAUEBTg0A' +
  'QQAPC0EAIQNBACEEQQAhBQJAA0ACQCAAIAVq/QAAAP0MICAgICAgICAgICAgICAgIP1QIgb9DP7+/v7+/v7+/v7+/v7+/v79Tv0M' +
  'KCgoKCgoKCgoKCgoKCgoKP0jIAb9DHt7e3t7e3t7e3t7e3t7e3v9IyAG/Qx9fX19fX19fX19fX19fX19/SP9UP1Q/WQiB0UNAANA' +
  'QQEhCAJAAkACQAJAAkAgACAHaCAFaiIJai0AACIKQVhqDgIBAwALAkACQCAKQaV/ag4DAQUDAAsCQAJAIApBhX9qDgMABgEGC0ED' +
  'IQgMAgtBAyEIDAMLQQIhCAsgAiADaiAIOgAAIAQgCSADGyEEIANBAWohAwwCC0ECIQgLIANBAUgNBAJAIAggAiADakF/ai0AAEYN' +
  'ACAJQQFqDwsgA0F/aiEDCyAHQX9qIAdxIgcNAAsLIAVBEGoiBSABSA0ACyAEQX9zQQAgA0EAShsPCyAJQQFqCw==';
function jsScan(buf) {
  const cls = new Uint8Array(256);
  cls[40] = 1; cls[91] = 2; cls[123] = 3; cls[41] = 4; cls[93] = 5; cls[125] = 6;
  const st = new Uint8Array(buf.length);
  let sp = 0, bottom = 0;
  for (let i = 0; i < buf.length; i++) {
    const c = cls[buf[i]];
    if (c === 0) continue;
    if (c < 4) { if (sp === 0) bottom = i; st[sp++] = c; }
    else if (sp > 0 && st[sp - 1] === c - 3) sp--;
    else return String(i + 1);
  }
  return sp > 0 ? String(bottom + 1) : 'ok';
}
const inDir = process.env.MAKEFUN_INPUT_DIR ?? process.env.INPUT_DIR ?? '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? process.env.OUTPUT_DIR ?? '/output';
const name = fs.readdirSync(inDir)[0];
const fd = fs.openSync(inDir + '/' + name, 'r');
const size = fs.fstatSync(fd).size;
let answer = null;
if (size >= 32768) {
  try {
    const inst = new WebAssembly.Instance(new WebAssembly.Module(Buffer.from(WASM_B64, 'base64')));
    const mem = inst.exports.memory;
    const need = 131072 + size * 2 + 16;
    if (need > mem.buffer.byteLength) mem.grow(Math.ceil((need - mem.buffer.byteLength) / 65536));
    const view = new Uint8Array(mem.buffer);
    let got = 0;
    while (got < size) {
      const n = fs.readSync(fd, view, 131072 + got, size - got, got);
      if (n === 0) break;
      got += n;
    }
    const r = inst.exports.scan(131072, got, 131072 + ((got + 15) & ~15));
    answer = r === 0 ? 'ok' : String(Math.abs(r));
  } catch { answer = null; }
}
if (answer === null) answer = jsScan(fs.readFileSync(inDir + '/' + name));
fs.writeFileSync(outDir + '/' + name.slice(0, -3) + '.out', answer + '\n');
