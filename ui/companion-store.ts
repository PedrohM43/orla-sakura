import { useEffect, useLayoutEffect, useState } from "react";
import {
  type Companion,
  type Portrait,
  readCompanion,
  roles,
} from "../core/companion";

export type Friend = {
  prefs: Companion;
  images: Partial<Record<Portrait, Blob>>;
};
const key = "orla-newtab-companion-v1";
// Older records implicitly enabled the mascot on every edit. Preserve the
// portrait and the assistant until the user opts in under the new default.
const recordVersion = 2;
const maxBytes = 8 * 1024 * 1024;
const mime = ["image/png", "image/webp", "image/jpeg"];

// The new tab owns its pictures and preferences. Keep them together so
// cancelling an edit, failing validation or running out of space cannot
// partially overwrite a saved character. Chrome sync never sees the images.
async function access(save?: Friend): Promise<Friend> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(key, 1);
    req.onupgradeneeded = () => req.result.createObjectStore("companion");
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
  });
  try {
    return await new Promise<Friend>((resolve, reject) => {
      const tx = db.transaction("companion", save ? "readwrite" : "readonly");
      const store = tx.objectStore("companion");
      const record = save && { ...save, version: recordVersion };
      const task = record ? store.put(record, "current") : store.get("current");
      tx.onabort = () => reject(tx.error);
      tx.oncomplete = () => {
        const data = record ?? task.result;
        const images: Friend["images"] = {};
        for (const role of roles) {
          const image = data?.images?.[role];
          if (
            image instanceof Blob &&
            mime.includes(image.type) &&
            image.size <= maxBytes
          )
            images[role] = image;
        }
        const prefs = readCompanion(data?.prefs, !!images.base);
        if (data?.version !== recordVersion) prefs.enabled = false;
        resolve({ prefs, images });
      };
    });
  } finally {
    db.close();
  }
}

export async function portraitFile(file: File): Promise<Blob> {
  if (!mime.includes(file.type) || file.size > maxBytes || file.size === 0)
    throw Error("Escolha um PNG, JPG ou WebP de até 8 MB.");
  const image = await createImageBitmap(file).catch(() => null);
  if (!image)
    throw Error("Não consegui abrir essa imagem. Escolha outro arquivo.");
  try {
    if (
      image.width * image.height > 32_000_000 ||
      Math.max(image.width, image.height) > 16000
    )
      throw Error("Escolha uma imagem menor, com até 32 megapixels.");
    // Keep transparency, discard metadata, paths and any extra frames.
    const scale = Math.min(1, 1024 / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("A imagem não pôde ser preparada.");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) => {
          if (blob && blob.size <= maxBytes) resolve(blob);
          else reject(Error("Escolha uma imagem menor."));
        },
        "image/webp",
        0.95,
      ),
    );
  } finally {
    image.close();
  }
}

export function useFriend(enabled: boolean) {
  const [friend, setFriend] = useState<Friend>();
  useEffect(() => {
    if (!enabled) return;
    let n = 0;
    const read = async () => {
      const ticket = ++n;
      const value = await access().catch(() => ({
        prefs: readCompanion({}),
        images: {},
      }));
      if (ticket === n) setFriend(value);
    };
    const channel = new BroadcastChannel(key);
    channel.onmessage = () => void read();
    void read();
    return () => {
      ++n;
      channel.close();
    };
  }, [enabled]);
  return friend;
}
export async function saveFriend(friend: Friend) {
  await access({
    prefs: readCompanion(friend.prefs, !!friend.images.base),
    images: friend.images,
  });
  const channel = new BroadcastChannel(key);
  channel.postMessage("changed");
  channel.close();
}
export function usePortrait(blob?: Blob) {
  const [picture, update] = useState<{ blob: Blob; url: string }>();
  useLayoutEffect(() => {
    if (!blob) {
      update(undefined);
      return;
    }
    const url = URL.createObjectURL(blob);
    update({ blob, url });
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  return blob && picture?.blob === blob ? picture.url : undefined;
}

// Keep a stable URL for each expression, including while the pointer moves
// repeatedly over the character. Revoke the set on replacement or unmount.
export function usePortraits(images: Friend["images"]) {
  const [urls, setUrls] = useState<Partial<Record<Portrait, string>>>({});
  useLayoutEffect(() => {
    const next: Partial<Record<Portrait, string>> = {};
    for (const role of roles) {
      const blob = images[role];
      if (blob) next[role] = URL.createObjectURL(blob);
    }
    setUrls(next);
    return () => {
      for (const url of Object.values(next)) URL.revokeObjectURL(url);
    };
  }, [images]);
  return urls;
}
