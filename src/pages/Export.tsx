import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FileSpreadsheet, Presentation, Share2, Loader2, Database, CheckCircle2 } from 'lucide-react';
import { useData, useShifts } from '../hooks';
import { computeStats, describeRange, reportTitle, EMPTY_FILTERS, type Filters } from '../lib/stats';
import FilterBar, { HEBDO_BAR } from '../components/FilterBar';
import type { TourKind } from '../lib/hebdo';
import { PageHeader, Segmented, useToast } from '../components/ui';
import { buildWorkbook, loadLogo, makeThumb, type Thumb } from '../lib/excel';
import { buildPresentation, pptPhotoIds } from '../lib/ppt';
import { getPhoto } from '../lib/sync';
import { downloadBlob, shareBlob, canShareFiles } from '../lib/download';
import { fmtPct, today } from '../lib/utils';

export default function ExportPage({ kind = 'jour' }: { kind?: TourKind }) {
  const hebdo = kind === 'hebdo';
  const data = useData(kind);
  const shifts = useShifts();
  const toast = useToast();
  const [sp] = useSearchParams();
  const preset = sp.get('date');
  const [scope, setScope] = useState<'all' | 'filtered'>(preset || hebdo ? 'filtered' : 'all');
  const [filters, setFilters] = useState<Filters>(hebdo ? { ...EMPTY_FILTERS, period: 'weekpick', week: sp.get('semaine') ?? '' } : preset ? { ...EMPTY_FILTERS, period: 'custom', from: preset, to: preset, shiftId: sp.get('shift') ?? '' } : { ...EMPTY_FILTERS, period: 'monthpick', month: today().slice(0, 7) });
  const [format, setFormatState] = useState<'xlsx' | 'pptx'>(() => { try { return localStorage.getItem('gw-export-format') === 'pptx' ? 'pptx' : 'xlsx'; } catch { return 'xlsx'; } });
  const setFormat = (f: 'xlsx' | 'pptx') => { setFormatState(f); setLast(null); try { localStorage.setItem('gw-export-format', f); } catch { /* stockage indisponible */ } };
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<{ blob: Blob; filename: string; where: string } | null>(null);
  const eff: Filters = scope === 'all' ? { ...EMPTY_FILTERS, period: 'all' } : filters;
  const s = data.loading ? null : computeStats(data, eff, today());

  /** Photos → vignettes (taille réduite pour Excel, plus grande pour les diapositives) */
  async function loadThumbs(ids: string[], max: number) {
    const photos = new Map<string, Thumb>();
    // zone de chaque photo (les photos sont rangées par zone dans Firebase)
    const zoneOf = new Map<string, string | null>();
    for (const d of data.deviations) { if (d.photoId) zoneOf.set(d.photoId, d.zoneId); if (d.afterPhotoId) zoneOf.set(d.afterPhotoId, d.zoneId); }
    for (const id of ids) {
      const url = await getPhoto(id, zoneOf.get(id) ?? null);
      if (!url) continue;
      const th = await makeThumb(url, max);
      if (th) photos.set(id, th);
    }
    return photos;
  }

  async function exportReport() {
    setBusy(true);
    const label = hebdo ? '' : scope === 'all' ? 'Toutes les données' : 'Données filtrées';
    try {
      const devs = computeStats(data, eff, today()).devs;
      const logo = await loadLogo();
      const r = format === 'pptx'
        ? await buildPresentation(data, eff, label, { photos: await loadThumbs(pptPhotoIds(devs), 1200), logo, kind })
        // Photos des écarts exportés (avant + état après)
        : await buildWorkbook(data, eff, label, { photos: await loadThumbs([...new Set(devs.flatMap((d) => [d.photoId, d.afterPhotoId]).filter(Boolean) as string[])], 360), logo, kind });
      const where = await downloadBlob(r.blob, r.filename);
      setLast({ blob: r.blob, filename: r.filename, where });
      toast(`${format === 'pptx' ? 'Présentation générée' : 'Rapport généré'} : ${r.filename}`);
    } catch (e) { console.error(e); toast(format === 'pptx' ? 'Échec de la génération de la présentation PowerPoint' : 'Échec de la génération du rapport Excel', 'error'); }
    finally { setBusy(false); }
  }

  return (
    <div>
      <PageHeader title={hebdo ? reportTitle(eff, today(), kind) : 'Export du rapport'} subtitle={hebdo ? 'Excel ou PowerPoint, seulement avec les écarts de la tour de la semaine' : 'Rapport Excel (.xlsx) ou présentation PowerPoint (.pptx) de la tour journalière'} />
      <div className="card p-4 mb-3">
        <div className="label">Format du rapport</div>
        <Segmented value={format} onChange={setFormat} options={[{ id: 'xlsx', label: 'Excel' }, { id: 'pptx', label: 'PowerPoint' }]} testid="export-format" />
      </div>
      <div className="card p-4 mb-3">
        <div className="label">Données à exporter</div>
        <Segmented value={scope} onChange={setScope} options={hebdo ? [{ id: 'filtered', label: 'Semaine / mois' }, { id: 'all', label: 'Tout' }] : [{ id: 'all', label: 'Toutes les données' }, { id: 'filtered', label: 'Données filtrées' }]} testid="export-scope" />
        {scope === 'filtered' && <div className="mt-3"><FilterBar filters={filters} onChange={setFilters} {...data} shifts={shifts} {...(hebdo ? HEBDO_BAR : {})} /></div>}
        {s && (
          <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm">
            {[['Période', describeRange(eff, today())], ['Écarts', s.totalDeviations], ['Inspections', s.inspectionsCount], ['Réalisation', fmtPct(s.completion, 0)]].map(([k, v]) => (
              <div key={k as string} className="rounded-xl bg-slate-100 dark:bg-ink-800 p-2.5"><div className="text-xs font-bold uppercase text-slate-500">{k}</div><div className="font-bold">{v}</div></div>
            ))}
          </div>
        )}
      </div>

      {format === 'xlsx' ? (
        <button className="btn-primary w-full !min-h-[64px] text-lg tracking-wide" onClick={exportReport} disabled={busy || data.loading} data-testid="export-excel">
          {busy ? <Loader2 className="animate-spin" /> : <FileSpreadsheet size={24} />}EXPORTER LE RAPPORT EXCEL
        </button>
      ) : (
        <button className="btn-primary w-full !min-h-[64px] text-lg tracking-wide !bg-orange-600 hover:!bg-orange-700" onClick={exportReport} disabled={busy || data.loading} data-testid="export-ppt">
          {busy ? <Loader2 className="animate-spin" /> : <Presentation size={24} />}EXPORTER LA PRÉSENTATION POWERPOINT
        </button>
      )}
      {last && (
        <div className="card p-3 mt-3 flex items-center gap-3">
          <CheckCircle2 className="text-emerald-600 shrink-0" />
          <div className="min-w-0 flex-1 text-sm"><div className="font-bold truncate">{last.filename}</div><div className="text-slate-500">Enregistré dans « {last.where} »</div></div>
          {canShareFiles() && <button className="btn-secondary" onClick={() => shareBlob(last.blob, last.filename, 'Rapport IMACAB Gemba Walk')}><Share2 size={18} />Partager</button>}
        </div>
      )}

      {format === 'pptx' ? (
      <div className="card p-4 mt-4 text-sm text-slate-600 dark:text-slate-300" data-testid="ppt-content">
        <div className="font-bold text-slate-900 dark:text-white mb-2 flex items-center gap-2"><Presentation size={18} />Contenu de la présentation</div>
        <ol className="list-decimal pl-5 space-y-1">
          <li><b>Couverture</b> – logo IMACAB, période, participants et date du rapport.</li>
          <li><b>Synthèse</b> – indicateurs clés, répartition par catégorie et points clés calculés automatiquement.</li>
          <li><b>Indicateurs par machine</b> – toutes les machines du périmètre : inspections, écarts, en cours, critiques, % soldés, part du total.</li>
          <li><b>Pareto des écarts</b> – par machine, par catégorie et par type d’écart, avec ce qu’il faut traiter en priorité (règle des 80/20).</li>
          <li><b>Écarts à solder</b> – tableau des écarts en cours (non soldés), du plus sévère au moins sévère.</li>
          <li><b>Avant / Après</b> – une diapositive par action soldée avec photo état après, à côté de la photo de l’écart.</li>
          <li><b>Écarts à solder en images</b> – les photos des écarts encore en cours.</li>
        </ol>
        <p className="mt-2">Le fichier s’ouvre avec PowerPoint, Google Slides ou WPS Office et peut être modifié avant la réunion.</p>
      </div>
      ) : (
      <div className="card p-4 mt-4 text-sm text-slate-600 dark:text-slate-300">
        <div className="font-bold text-slate-900 dark:text-white mb-2 flex items-center gap-2"><Database size={18} />Contenu du classeur</div>
        <ol className="list-decimal pl-5 space-y-1">
          <li><b>DASHBOARD</b> – indicateurs, répartition par catégorie, classements machines et opérateurs, graphiques.</li>
          <li><b>ECARTS</b> – tous les écarts avec la photo de chaque écart (colonne « Image écart »), la photo état après pour les écarts soldés (colonne « Image après ») et une colonne « {hebdo ? 'Semaine' : 'Mois'} » pour filtrer par {hebdo ? 'semaine' : 'mois'}.</li>
          <li><b>MACHINES</b> – écarts par machine et par famille, % du total.</li>
          <li><b>OPERATEURS</b> – inspections, écarts par famille, % du total.</li>
          <li><b>STATISTIQUES</b> – synthèse par catégorie (en cours, soldés, critiques).</li>
          <li><b>{hebdo ? 'PAR SEMAINE' : 'PAR MOIS'}</b> – résumé {hebdo ? 'semaine par semaine' : 'mois par mois'} : inspections, écarts, critiques, sévérité moyenne, catégories.</li>
          <li><b>INSPECTIONS</b> – registre des inspections par machine et {hebdo ? 'semaine' : 'poste'} (avec colonnes « {hebdo ? 'Semaine' : 'Mois'} » et « Participants à la tour »).</li>
        </ol>
      </div>
      )}
    </div>
  );
}
