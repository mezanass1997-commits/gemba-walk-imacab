/** Pont fourni par l'application Android (WebView) : enregistrement et partage des rapports */
interface GembaAndroid { saveFile(name: string, mime: string, b64: string): string; shareFile?(name: string, mime: string, b64: string): void; version(): number; }
export const androidBridge = (): GembaAndroid | null => {
  const a = (window as any).GembaAndroid;
  return a && typeof a.saveFile === 'function' ? a : null;
};
export const isNative = () => !!androidBridge();

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1] ?? '');
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });
}

/**
 * Enregistre un fichier.
 * - Navigateur (PC, iPhone, Android) : téléchargement classique (dossier « Téléchargements »).
 * - Application Android : le fichier est écrit dans Téléchargements/IMACAB 5S Methodes.
 * Retourne un texte décrivant où se trouve le fichier.
 */
export async function downloadBlob(blob: Blob, filename: string): Promise<string> {
  const a = androidBridge();
  if (a) {
    const where = a.saveFile(filename, blob.type || 'application/octet-stream', await blobToBase64(blob));
    if (where) return where;
    throw new Error("Impossible d'enregistrer le fichier sur le téléphone.");
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url; link.download = filename; link.rel = 'noopener';
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
  return 'Téléchargements';
}

export async function shareBlob(blob: Blob, filename: string, title: string): Promise<boolean> {
  const a = androidBridge();
  if (a?.shareFile) { a.shareFile(filename, blob.type || 'application/octet-stream', await blobToBase64(blob)); return true; }
  try {
    const file = new File([blob], filename, { type: blob.type });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (nav.canShare && nav.canShare({ files: [file] })) { await nav.share({ files: [file], title }); return true; }
  } catch (e) { if ((e as Error).name === 'AbortError') return true; }
  return false;
}
export const canShareFiles = () => {
  if (androidBridge()?.shareFile) return true;
  try { const nav = navigator as any; return !!nav.canShare && nav.canShare({ files: [new File(['x'], 'x.txt', { type: 'text/plain' })] }); } catch { return false; }
};
