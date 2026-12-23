import { execFileSync } from 'node:child_process';
const head = (file) => execFileSync('git', ['show', 'HEAD:' + file], { encoding: 'utf8', maxBuffer: 1 << 26 });
/* The committed text of a part and its recorded bodies: a reseal starts from them, so it can be run twice. */
export function committed(splitFile, part) {
  const was = JSON.parse(head(splitFile)).parts.find((p) => p.file === part.file);
  if (!was || was.fragments.length !== part.fragments.length) throw Error(part.file + ': its bodies are not the committed ones; reseal by hand');
  return { old: head(part.file), was };
}
// Where a character of an older text sits in the current one, after any number of
// edits: shared by the reseal tools of the move proofs.
/* Changed line runs between two texts, as [old start, old end, new start, new end] in characters. */
export function edits(old, live) {
  const A = old.split(/(?<=\n)/), B = live.split(/(?<=\n)/);
  let p = 0; while (p < A.length && p < B.length && A[p] === B[p]) p++;
  let q = 0; while (q < A.length - p && q < B.length - p && A[A.length - 1 - q] === B[B.length - 1 - q]) q++;
  const n = A.length - p - q, m = B.length - p - q, w = m + 1, L = new Uint32Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i * w + j] = A[p + i] === B[p + j] ? L[(i + 1) * w + j + 1] + 1 : Math.max(L[(i + 1) * w + j], L[i * w + j + 1]);
  const at = (lines) => { const o = [0]; for (const l of lines) o.push(o.at(-1) + l.length); return o; };
  const a = at(A), b = at(B), out = [];
  let i = 0, j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && A[p + i] === B[p + j]) { i++; j++; continue; }
    const i0 = i, j0 = j;
    while ((i < n || j < m) && !(i < n && j < m && A[p + i] === B[p + j])) { if (j >= m || (i < n && L[(i + 1) * w + j] >= L[i * w + j + 1])) i++; else j++; }
    out.push([a[p + i0], a[p + i], b[p + j0], b[p + j]]);
  }
  return out;
}
/* A body starts before an insertion made at its first character, and ends after one made at its last. */
export function carry(old, live, name) {
  const runs = edits(old, live);
  return (x, end) => {
    let shift = 0;
    for (const [a0, a1, , b1] of runs) {
      if (end ? x >= a1 : a1 > a0 ? x >= a1 : x > a0) shift = b1 - a1;
      else if (x > a0 && x < a1) throw Error(name + ': an edit crosses the edge of a moved body; reseal by hand');
    }
    return x + shift;
  };
}
