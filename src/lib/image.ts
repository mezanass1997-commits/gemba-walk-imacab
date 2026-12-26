/** Compresse une photo (max 1280 px, JPEG 70 %) pour limiter l'espace de stockage local */
export async function compressImage(file: File, max = 1280, quality = 0.7): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Image illisible')); i.src = url;
    });
    const scale = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
    const g = c.getContext('2d')!;
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height);   // image transparente : fond blanc (le JPEG la rendrait noire)
    g.drawImage(img, 0, 0, c.width, c.height);
    // le serveur refuse une photo de plus de 1 Mo : qualité réduite si besoin (image très détaillée)
    let out = c.toDataURL('image/jpeg', quality);
    for (let q = quality - 0.15; out.length > 950_000 && q > 0.2; q -= 0.15) out = c.toDataURL('image/jpeg', q);
    return out;
  } finally { URL.revokeObjectURL(url); }
}
