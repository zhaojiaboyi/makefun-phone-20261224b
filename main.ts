// Fastest Phone Normalizer — make.fun entry.
// Reads the single /input/<id>.in (or $MAKEFUN_INPUT_DIR), writes
// /output/<id>.out (or $MAKEFUN_OUTPUT_DIR), one answer per input line:
// the E.164 form, or INVALID. Implements the kit's seven steps exactly.
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

// calling code -> [trunk0?, bitmask of allowed national lengths]
const TABLE: Record<string, [boolean, number]> = {};
for (const [code, trunk, lengths] of [
  ['1', 0, [10]], ['20', 1, [8, 9, 10]], ['27', 1, [9]],
  ['30', 0, [10]], ['31', 1, [9]], ['32', 1, [8, 9]],
  ['33', 1, [9]], ['34', 0, [9]], ['39', 0, [6, 7, 8, 9, 10, 11]],
  ['40', 1, [9]], ['41', 1, [9]], ['44', 1, [9, 10]],
  ['45', 0, [8]], ['46', 1, [7, 8, 9]], ['47', 0, [8]],
  ['48', 0, [9]], ['49', 1, [6, 7, 8, 9, 10, 11]],
  ['51', 1, [8, 9]], ['52', 0, [10]], ['55', 1, [10, 11]],
  ['56', 0, [9]], ['60', 1, [8, 9, 10]], ['61', 1, [9]],
  ['64', 1, [8, 9, 10]], ['65', 0, [8]], ['66', 1, [8, 9]],
  ['81', 1, [9, 10]], ['82', 1, [8, 9, 10]], ['84', 1, [9, 10]],
  ['86', 1, [10, 11]], ['90', 1, [10]], ['91', 1, [10]],
  ['92', 1, [9, 10]], ['94', 1, [9]], ['212', 1, [9]],
  ['234', 1, [8, 10]], ['254', 1, [9]], ['351', 0, [9]],
  ['353', 1, [7, 8, 9]], ['380', 1, [9]], ['420', 0, [9]],
  ['852', 0, [8]], ['886', 1, [8, 9]], ['966', 1, [9]],
  ['971', 1, [8, 9]], ['972', 1, [8, 9]],
] as [string, number, number[]][]) {
  let mask = 0;
  for (const n of lengths) mask |= 1 << n;
  TABLE[code] = [trunk === 1, mask];
}

// Extension tail, exactly: marker (x | ext | ext. | extension | #,
// any case), spaces/tabs, 1-6 digits, spaces/tabs, end of line.
function isExtension(tail: string): boolean {
  const t = tail.toLowerCase();
  let i = 0;
  if (t.startsWith('extension')) i = 9;
  else if (t.startsWith('ext.')) i = 4;
  else if (t.startsWith('ext')) i = 3;
  else if (t[0] === 'x' || t[0] === '#') i = 1;
  else return false;
  while (i < t.length && (t[i] === ' ' || t[i] === '\t')) i++;
  let digits = 0;
  while (i < t.length && t[i] >= '0' && t[i] <= '9') { i++; digits++; }
  if (digits < 1 || digits > 6) return false;
  while (i < t.length && (t[i] === ' ' || t[i] === '\t')) i++;
  return i === t.length;
}

function normalize(line: string): string {
  // Step 1: extension tail from the first letter or '#'.
  let cut = line.length;
  for (let i = 0; i < line.length; i++) {
    const c = line.charCodeAt(i);
    if ((c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 35) { cut = i; break; }
  }
  if (cut < line.length && !isExtension(line.slice(cut))) return 'INVALID';
  const part = line.slice(0, cut);

  // Step 2: characters; collect digits and the optional leading +.
  let digits = '';
  let plus = false;
  for (let i = 0; i < part.length; i++) {
    const c = part.charCodeAt(i);
    if (c >= 48 && c <= 57) digits += part[i];
    else if (c === 43) {
      if (plus || digits.length > 0) return 'INVALID';
      plus = true;
    } else if (c === 32 || c === 9 || c === 45 || c === 46 || c === 47 || c === 40 || c === 41) {
      // noise
    } else return 'INVALID';
  }
  if (digits.length === 0) return 'INVALID';

  // Step 3: international prefix, first fitting case wins.
  let rest: string;
  if (plus) rest = digits;
  else if (digits.startsWith('00')) rest = digits.slice(2);
  else if (digits.startsWith('011')) rest = digits.slice(3);
  else if (digits[0] === '0') return 'INVALID';
  else if (digits.length === 10 && digits[0] >= '2' && digits[0] <= '9') return '+1' + digits;
  else rest = digits;

  // Step 4: calling code (no code begins with another, so one fit at most).
  let code = '';
  for (const n of [3, 2, 1]) {
    const cand = rest.slice(0, n);
    if (TABLE[cand]) { code = cand; break; }
  }
  if (!code) return 'INVALID';
  const [trunk, mask] = TABLE[code];
  let national = rest.slice(code.length);

  // Step 5: drop one trunk 0 where the table gives one.
  if (trunk && national[0] === '0') national = national.slice(1);

  // Step 6: length and first-digit rules (Italy keeps its 0; +1 starts 2-9).
  if (national.length > 11 || !(mask & (1 << national.length))) return 'INVALID';
  if (code === '1') {
    if (national[0] < '2' || national[0] > '9') return 'INVALID';
  } else if (code !== '39' && national[0] === '0') return 'INVALID';

  // Step 7: answer.
  return '+' + code + national;
}

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
mkdirSync(outDir, { recursive: true });
for (const name of readdirSync(inDir)) {
  if (!name.endsWith('.in')) continue;
  const raw = readFileSync(join(inDir, name), 'utf8');
  const lines = raw.split('\n');
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  const out = lines.map((l) => normalize(l.endsWith('\r') ? l.slice(0, -1) : l));
  writeFileSync(join(outDir, name.slice(0, -3) + '.out'), out.join('\n') + (out.length ? '\n' : ''));
}
