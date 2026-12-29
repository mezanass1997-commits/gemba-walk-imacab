import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useData } from '../hooks';
import { computeStats, describeRange, reportTitle, EMPTY_FILTERS, type Filters } from '../lib/stats';
import FilterBar, { HEBDO_BAR } from '../components/FilterBar';
import type { TourKind } from '../lib/hebdo';
import { PageHeader, Segmented } from '../components/ui';
import { ExportButton, FormatChoice, loadThumbs, ReportContent, SummaryTiles, useReport } from '../components/ReportParts';
import { buildWorkbook, loadLogo } from '../lib/excel';
import { buildPresentation, pptPhotoIds } from '../lib/ppt';
import { fmtPct, today } from '../lib/utils';

/** Rapport du suivi journalier ou du Gemba Walk */
export default function ExportPage({ kind = 'jour' }: { kind?: TourKind }) {
  const hebdo = kind === 'hebdo';
  const data = useData(kind);
  const [sp] = useSearchParams();
  const preset = sp.get('date');
  const [scope, setScope] = useState<'all' | 'filtered'>(preset || hebdo ? 'filtered' : 'all');
  const [filters, setFilters] = useState<Filters>(hebdo ? { ...EMPTY_FILTERS, period: 'weekpick', week: sp.get('semaine') ?? '' } : preset ? { ...EMPTY_FILTERS, period: 'custom', from: preset, to: preset } : { ...EMPTY_FILTERS, period: 'monthpick', month: today().slice(0, 7) });
  const eff: Filters = scope === 'all' ? { ...EMPTY_FILTERS, period: 'all' } : filters;
  const s = data.loading ? null : computeStats(data, eff, today());

  const report = useReport(async (format) => {
    const label = hebdo ? '' : scope === 'all' ? 'Toutes les données' : 'Données filtrées';
    const devs = computeStats(data, eff, today()).devs;
    const zoneOf = new Map(devs.flatMap((d) => [d.photoId, d.afterPhotoId].filter(Boolean).map((id) => [id as string, d.zoneId] as const)));
    const thumbs = (ids: string[], max: number) => loadThumbs(ids.map((id) => ({ id, zoneId: zoneOf.get(id) ?? null })), max);
    const logo = await loadLogo();
    return format === 'pptx'
      ? buildPresentation(data, eff, label, { photos: await thumbs(pptPhotoIds(devs), 1200), logo, kind })
      // photos des écarts exportés (avant + état après)
      : buildWorkbook(data, eff, label, { photos: await thumbs([...zoneOf.keys()], 360), logo, kind });
  });
  const per = hebdo ? 'semaine' : 'mois';

  return (
    <div>
      <PageHeader title={reportTitle(eff, today(), kind)} subtitle={hebdo ? 'Excel ou PowerPoint, seulement avec les écarts du Gemba Walk' : 'Excel ou PowerPoint, seulement avec les écarts du suivi journalier'} />
      <FormatChoice report={report} />
      <div className="card p-4 mb-3">
        <div className="label">Données à exporter</div>
        <Segmented value={scope} onChange={setScope} options={hebdo ? [{ id: 'filtered', label: 'Semaine / mois' }, { id: 'all', label: 'Tout' }] : [{ id: 'all', label: 'Toutes les données' }, { id: 'filtered', label: 'Données filtrées' }]} testid="export-scope" />
        {scope === 'filtered' && <div className="mt-3"><FilterBar filters={filters} onChange={setFilters} {...data} {...(hebdo ? HEBDO_BAR : {})} /></div>}
        {s && <SummaryTiles items={[['Période', describeRange(eff, today())], ['Écarts', s.totalDeviations], ['Inspections', s.inspectionsCount], ['Réalisation', fmtPct(s.completion, 0)]]} />}
      </div>

      <ExportButton report={report} disabled={data.loading} title={`${reportTitle(eff, today(), kind)} – IMACAB`} />
      <ReportContent format={report.format} items={report.format === 'pptx' ? [
        ['Couverture', 'logo IMACAB, période, participants et date du rapport.'],
        ['Synthèse', 'indicateurs clés, répartition par catégorie et points clés calculés automatiquement.'],
        ['Indicateurs par machine', 'toutes les machines du périmètre : inspections, écarts, en cours, critiques, % soldés, part du total.'],
        ['Pareto des écarts', 'par machine, par catégorie et par type d’écart, avec ce qu’il faut traiter en priorité (règle des 80/20).'],
        ['Écarts à solder', 'tableau des écarts en cours (non soldés), du plus sévère au moins sévère.'],
        ['Avant / Après', 'une diapositive par action soldée avec photo état après, à côté de la photo de l’écart.'],
        ['Écarts à solder en images', 'les photos des écarts encore en cours.']
      ] : [
        ['DASHBOARD', 'indicateurs, répartition par catégorie, classement des machines, graphiques.'],
        ['ECARTS', `tous les écarts avec la photo de chaque écart (colonne « Image écart »), la photo état après pour les écarts soldés (colonne « Image après ») et une colonne « ${hebdo ? 'Semaine' : 'Mois'} » pour filtrer par ${per}.`],
        ['MACHINES', 'écarts par machine et par famille, % du total.'],
        ['STATISTIQUES', 'synthèse par catégorie (en cours, soldés, critiques).'],
        [hebdo ? 'PAR SEMAINE' : 'PAR MOIS', `résumé ${hebdo ? 'semaine par semaine' : 'mois par mois'} : inspections, écarts, critiques, sévérité moyenne, catégories.`],
        ['INSPECTIONS', `registre des inspections par machine et par ${hebdo ? 'semaine' : 'jour'} (avec les participants).`]
      ]} />
    </div>
  );
}
