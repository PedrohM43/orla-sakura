import {
  type Envelope,
  type Secret,
  seal,
  open,
  derive,
  validate,
} from "./crypto";
import { validLink } from "../core/settings";
export type Login = { site: string; user: string; password: string };
export function entries(items: unknown): Login[] {
  if (!Array.isArray(items) || items.length > 5000)
    throw Error("Conteúdo inválido.");
  return items.map((item) => {
    if (
      !item ||
      typeof item.site !== "string" ||
      typeof item.user !== "string" ||
      typeof item.password !== "string" ||
      !item.password ||
      item.password.length > 4096 ||
      item.user.length > 1024
    )
      throw Error("Registro inválido.");
    return {
      site: new URL(validLink(item.site)).origin,
      user: item.user,
      password: item.password,
    };
  });
}
export async function unlock(box: Envelope | undefined, pass: string) {
  if (box) validate(box, "vault");
  const secret = await derive(pass, box?.salt);
  const logins = box ? entries(await open(box, secret, "vault")) : [];
  return { secret, logins };
}
export async function updateVault(
  previous: Envelope | undefined,
  secret: Secret,
  logins: Login[],
) {
  return navigator.locks.request("orla-vault", async () => {
    const { vault } = (await chrome.storage.local.get("vault")) as {
      vault?: Envelope;
    };
    if (vault?.iv !== previous?.iv || vault?.data !== previous?.data)
      throw Error("O cofre mudou em outra aba. Bloqueie e abra de novo.");
    const box = await seal(entries(logins), secret, "vault");
    await chrome.storage.local.set({ vault: box });
    return box;
  });
}
export function saveFile(e: Envelope) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(e)], { type: "application/json" }),
  );
  link.download =
    "Orla-" + e.context + "-" + new Date().toISOString().slice(0, 10) + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 3000);
}
export async function loadFile(file: File, context: Envelope["context"]) {
  if (file.size > 12500000) throw Error("Arquivo muito grande.");
  const payload = JSON.parse(await file.text());
  validate(payload, context);
  return payload;
}
