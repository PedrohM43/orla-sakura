import type { Login } from "./vault";
// Sorted 128-bit prefixes of SHA-256. A match only gives a local warning.
// This is a common-password screen, not an online breach lookup.
export function containsDigest(db: Uint8Array, hash: Uint8Array) {
  if (db.length % 16 || hash.length !== 32)
    throw Error("Índice local inválido.");
  let first = 0,
    last = db.length / 16;
  while (first < last) {
    const mid = Math.floor((first + last) / 2);
    let difference = 0;
    for (let i = 0; i < 16 && !difference; i++)
      difference = hash[i] - db[16 * mid + i];
    if (!difference) return true;
    if (difference < 0) last = mid;
    else first = mid + 1;
  }
  return false;
}
export async function warnings(rows: Login[]) {
  const res = await fetch(chrome.runtime.getURL("rules/weak.bin"));
  if (!res.ok) throw Error("Índice indisponível.");
  const data = new Uint8Array(await res.arrayBuffer());
  if (data.length === 0) throw Error("Índice vazio.");
  const reused = new Map<string, number>();
  for (const row of rows)
    reused.set(row.password, (reused.get(row.password) || 0) + 1);
  const notes: string[] = [];
  for (const row of rows) {
    const bytes = new TextEncoder().encode(row.password.toLowerCase());
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    bytes.fill(0);
    const list = [];
    if (containsDigest(data, hash)) list.push("Senha comum");
    hash.fill(0);
    if ((reused.get(row.password) || 0) > 1) list.push("Repetida");
    if (row.password.length < 12) list.push("Curta");
    notes.push(list.join(" · "));
  }
  return notes;
}
