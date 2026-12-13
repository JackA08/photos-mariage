const extensions = new Map([
  ["image/jpeg", "jpg"], ["image/png", "png"], ["image/heic", "heic"]
]);

export async function prepare(api, read = fetch, progress = () => {}) {
  const { photos } = await api.listGallery({ limit: 5 });
  const ids = photos.slice(0, 5).map(photo => photo.id);
  if (ids.some(id => !id) || new Set(ids).size !== 5) {
    throw new Error("Cinq originaux distincts sont nécessaires.");
  }
  const files = [];
  let total = 0;
  for (const id of ids) {
    const { url, contentType } = await api.getPhotoAccess(id, "original");
    const extension = extensions.get(contentType);
    if (!extension) throw new Error("Format non pris en charge.");
    if (new URL(url).protocol !== "https:") throw new Error();
    const response = await read(url, {
      cache: "no-store", credentials: "omit", signal: AbortSignal.timeout(60000)
    });
    if (!response.ok) throw new Error();
    const blob = await response.blob();
    if (!blob.size || (blob.type && blob.type !== "application/octet-stream" &&
        blob.type !== contentType)) throw new Error();
    total += blob.size;
    if (total > 50 * 1024 ** 2) throw new Error("Lot supérieur à 50 Mio.");
    const file = new File([blob], `OG-${files.length + 1}.${extension}`, { type: contentType });
    files.push(file);
    progress(file, total);
  }
  return files;
}

export function share(files, nav = navigator) {
  if (files.length !== 5 || !nav.canShare?.({ files }) || !nav.share) {
    throw new DOMException("Lot incompatible", "NotSupportedError");
  }
  return nav.share({ files });
}
