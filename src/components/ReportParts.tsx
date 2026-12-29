import { useState, type ReactNode } from 'react';
import { CheckCircle2, Database, FileSpreadsheet, Loader2, Presentation, Share2 } from 'lucide-react';
import { Segmented, useToast } from './ui';
import { canShareFiles, downloadBlob, shareBlob } from '../lib/download';
import { makeThumb, type Thumb } from '../lib/excel';
import { getPhoto } from '../lib/sync';

export type ReportFormat = 'xlsx' | 'pptx';
export interface ReportFile { blob: Blob; filename: string }
/** Format du rapport (gardé d'une fois sur l'autre), génération et enregistrement du fichier */
export function useReport(build: (format: ReportFormat) => Promise<ReportFile>) {
  const toast = useToast();
  const [format, setFormatState] = useState<ReportFormat>(() => { try { return localStorage.getItem('gw-export-format') === 'pptx' ? 'pptx' : 'xlsx'; } catch { return 'xlsx'; } });
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<(ReportFile & { where: string }) | null>(null);
  const setFormat = (f: ReportFormat) => { setFormatState(f); setLast(null); try { localStorage.setItem('gw-export-format', f); } catch { /* stockage indisponible */ } };
  async function run() {
    setBusy(true);
    try {
      const r = await build(format);
      const where = await downloadBlob(r.blob, r.filename);
      setLast({ ...r, where });
      toast(`${format === 'pptx' ? 'Présentation générée' : 'Rapport généré'} : ${r.filename}`);
    } catch (e) { console.error(e); toast(format === 'pptx' ? 'Échec de la génération de la présentation PowerPoint' : 'Échec de la génération du rapport Excel', 'error'); }
    finally { setBusy(false); }
  }
  return { format, setFormat, busy, last, run };
}
export type Report = ReturnType<typeof useReport>;

export const FormatChoice = ({ report }: { report: Report }) => (
  <div className="card p-4 mb-3">
    <div className="label">Format du rapport</div>
    <Segmented value={report.format} onChange={report.setFormat} options={[{ id: 'xlsx', label: 'Excel' }, { id: 'pptx', label: 'PowerPoint' }]} testid="export-format" />
  </div>
);

export function ExportButton({ report, disabled, title }: { report: Report; disabled?: boolean; title: string }) {
  const { format, busy, last, run } = report, xl = format === 'xlsx';
  const icon = busy ? <Loader2 className="animate-spin" /> : xl ? <FileSpreadsheet size={24} /> : <Presentation size={24} />;
  return (<>
    <button className={xl ? 'btn-primary w-full !min-h-[64px] text-lg tracking-wide' : 'btn-primary w-full !min-h-[64px] text-lg tracking-wide !bg-orange-600 hover:!bg-orange-700'} onClick={run} disabled={busy || disabled} data-testid={xl ? 'export-excel' : 'export-ppt'}>
      {icon}{xl ? 'EXPORTER LE RAPPORT EXCEL' : 'EXPORTER LA PRÉSENTATION POWERPOINT'}
    </button>
    {last && (
      <div className="card p-3 mt-3 flex items-center gap-3">
        <CheckCircle2 className="text-emerald-600 shrink-0" />
        <div className="min-w-0 flex-1 text-sm"><div className="font-bold truncate">{last.filename}</div><div className="text-slate-500">Enregistré dans « {last.where} »</div></div>
        {canShareFiles() && <button className="btn-secondary" onClick={() => shareBlob(last.blob, last.filename, title)}><Share2 size={18} />Partager</button>}
      </div>
    )}
  </>);
}

/** « Contenu du classeur » ou « Contenu de la présentation » */
export function ReportContent({ format, items }: { format: ReportFormat; items: [string, ReactNode][] }) {
  const xl = format === 'xlsx';
  return (
    <div className="card p-4 mt-4 text-sm text-slate-600 dark:text-slate-300" data-testid={xl ? 'xlsx-content' : 'ppt-content'}>
      <div className="font-bold text-slate-900 dark:text-white mb-2 flex items-center gap-2">{xl ? <Database size={18} /> : <Presentation size={18} />}{xl ? 'Contenu du classeur' : 'Contenu de la présentation'}</div>
      <ol className="list-decimal pl-5 space-y-1">{items.map(([k, v]) => <li key={k}><b>{k}</b> – {v}</li>)}</ol>
      {!xl && <p className="mt-2">Le fichier s’ouvre avec PowerPoint, Google Slides ou WPS Office et peut être modifié avant la réunion.</p>}
    </div>
  );
}

/** Photos → vignettes (taille réduite pour Excel, plus grande pour les diapositives), lues dans la zone de chacune */
export async function loadThumbs(ids: { id: string; zoneId: string | null }[], max: number): Promise<Map<string, Thumb>> {
  const photos = new Map<string, Thumb>();
  for (const { id, zoneId } of ids) {
    if (photos.has(id)) continue;
    const url = await getPhoto(id, zoneId);
    const th = url ? await makeThumb(url, max) : null;
    if (th) photos.set(id, th);
  }
  return photos;
}
export const SummaryTiles = ({ items }: { items: [string, ReactNode][] }) => (
  <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm">
    {items.map(([k, v]) => <div key={k} className="rounded-xl bg-slate-100 dark:bg-ink-800 p-2.5"><div className="text-xs font-bold uppercase text-slate-500">{k}</div><div className="font-bold">{v}</div></div>)}
  </div>
);
