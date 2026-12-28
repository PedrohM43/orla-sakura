import { argon2id } from "hash-wasm";
export type Envelope = {
  v: 1;
  context: "vault" | "sync";
  salt: string;
  iv: string;
  data: string;
};
const enc = new TextEncoder();
function b64(a: Uint8Array) {
  let s = "";
  for (let i = 0; i < a.length; i += 8192)
    s += String.fromCharCode(...a.subarray(i, i + 8192));
  return btoa(s);
}
function bytes(s: string) {
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}
function random(n: number) {
  return crypto.getRandomValues(new Uint8Array(n));
}
const aad = (purpose: string) =>
  enc.encode("Orla:v1:Argon2id-m65536-t3-p1:AES256GCM:" + purpose);
export function validate(
  e: unknown,
  context: Envelope["context"],
): asserts e is Envelope {
  const x = e as Envelope;
  if (
    x?.v !== 1 ||
    x.context !== context ||
    typeof x.salt !== "string" ||
    x.salt.length !== 24 ||
    typeof x.iv !== "string" ||
    x.iv.length !== 16 ||
    typeof x.data !== "string" ||
    x.data.length > 12000000 ||
    x.data.length < 24 ||
    bytes(x.salt).length !== 16 ||
    bytes(x.iv).length !== 12
  )
    throw Error("Arquivo inválido ou incompatível.");
}
export async function derive(password: string, salt = b64(random(16))) {
  if (password.length < 12 || password.length > 1024)
    throw Error("Use uma frase secreta de 12 a 1024 caracteres.");
  const raw = await argon2id({
    password,
    salt: bytes(salt),
    iterations: 3,
    memorySize: 65536,
    parallelism: 1,
    hashLength: 32,
    outputType: "binary",
  });
  try {
    const key = await crypto.subtle.importKey(
      "raw",
      new Uint8Array(raw),
      "AES-GCM",
      false,
      ["encrypt", "decrypt"],
    );
    return { salt, key };
  } finally {
    raw.fill(0);
  }
}
export type Secret = Awaited<ReturnType<typeof derive>>;
export async function seal(
  value: unknown,
  secret: Secret,
  context: Envelope["context"],
): Promise<Envelope> {
  const iv = random(12),
    plain = enc.encode(JSON.stringify(value));
  if (plain.length > 8500000) throw Error("Arquivo excede o limite local.");
  try {
    const data = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: aad(context) },
      secret.key,
      plain,
    );
    return {
      v: 1,
      context,
      salt: secret.salt,
      iv: b64(iv),
      data: b64(new Uint8Array(data)),
    };
  } finally {
    plain.fill(0);
  }
}
export async function open(
  e: Envelope,
  secret: Secret,
  context: Envelope["context"],
) {
  validate(e, context);
  if (secret.salt !== e.salt) throw Error("Chave incompatível.");
  let plain: Uint8Array;
  try {
    plain = new Uint8Array(
      await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: bytes(e.iv), additionalData: aad(context) },
        secret.key,
        bytes(e.data),
      ),
    );
  } catch {
    throw Error("Senha incorreta ou arquivo alterado.");
  }
  try {
    return JSON.parse(new TextDecoder().decode(plain));
  } finally {
    plain.fill(0);
  }
}
