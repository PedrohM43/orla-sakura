// Only the home extension document opens this database. Never expose the image
// through synced preferences, the website content script or a web-facing URL.
export const photoKey = "orlaWallpaperChange";
async function fileStore(write: boolean, file?: File) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open("orla-appearance", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("wallpapers");
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    return await new Promise<Blob | undefined>((resolve, reject) => {
      const tx = db.transaction("wallpapers", write ? "readwrite" : "readonly");
      const store = tx.objectStore("wallpapers");
      const result = write
        ? file
          ? store.put(file, "manual")
          : store.delete("manual")
        : store.get("manual");
      tx.oncomplete = () =>
        resolve(result.result instanceof Blob ? result.result : undefined);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
export const readPhoto = () => fileStore(false);
export async function setPhoto(file?: File) {
  if (file) {
    if (
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      file.size > 12 * 1024 * 1024
    )
      throw Error("Escolha um JPG, PNG ou WebP de até 12 MB.");
    const image = await createImageBitmap(file).catch(() => null);
    if (!image) throw Error("Não foi possível abrir essa imagem.");
    const size = image.width * image.height;
    image.close();
    if (size > 40_000_000)
      throw Error("Escolha uma imagem de até 40 megapixels.");
  }
  await fileStore(true, file);
  if (file) await chrome.storage.local.set({ [photoKey]: crypto.randomUUID() });
  else await chrome.storage.local.remove(photoKey);
}
