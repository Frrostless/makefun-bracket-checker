// Wasm bracket scan v3: SIMD skip (4 compares after |0x20 normalize; tab/backspace
// false positives filtered by cls==0), single loop (padding/stack bytes past len
// are never bracket values). Returns 0 ok, >0 error, <0 -(earliest unclosed).
#include <wasm_simd128.h>

__attribute__((export_name("scan")))
int scan(int inOff, int len, int stackOff) {
  const unsigned char *p = (const unsigned char *)inOff;
  unsigned char *st = (unsigned char *)stackOff;
  int sp = 0, bottom = 0;
  v128_t s0 = wasm_i8x16_splat(0x20), s1 = wasm_i8x16_splat(40),
         s2 = wasm_i8x16_splat(41), s3 = wasm_i8x16_splat(123),
         s4 = wasm_i8x16_splat(125);
  for (int i = 0; i < len; i += 16) {
    v128_t v = wasm_v128_or(wasm_v128_load(p + i), s0);
    v128_t m = wasm_v128_or(wasm_i8x16_eq(v, s1), wasm_i8x16_eq(v, s2));
    m = wasm_v128_or(m, wasm_v128_or(wasm_i8x16_eq(v, s3), wasm_i8x16_eq(v, s4)));
    unsigned mask = (unsigned)wasm_i8x16_bitmask(m);
    while (mask) {
      int bit = __builtin_ctz(mask);
      mask &= mask - 1;
      int idx = i + bit;
      int b = p[idx], c;
      if (b == 40) c = 1;
      else if (b == 41) c = 4;
      else if (b == 91) c = 2;
      else if (b == 93) c = 5;
      else if (b == 123) c = 3;
      else if (b == 125) c = 6;
      else continue;
      if (c < 4) {
        if (sp == 0) bottom = idx;
        st[sp++] = (unsigned char)c;
      } else if (sp > 0 && st[sp - 1] == c - 3) {
        sp--;
      } else {
        return idx + 1;
      }
    }
  }
  return sp > 0 ? -(bottom + 1) : 0;
}
