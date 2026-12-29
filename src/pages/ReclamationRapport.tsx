import { useState } from 'react';
import { useData } from '../hooks';
import { PageHeader, Segmented } from '../components/ui';
import FilterBar, { CONSTAT_BAR } from '../components/FilterBar';
import { ExportButton, FormatChoice, loadThumbs, ReportContent, SummaryTiles, useReport } from '../components/ReportParts';
import { PartieTabs } from './Reclamations';
import { buildReclPresentation, buildReclWorkbook, RECL_REPORT, reclPhotoIds } from '../lib/reclamationReport';
import { filterReclamations, reclStats } from '../lib/reclamations';
import { loadLogo } from '../lib/excel';
import { describeRange, EMPTY_FILTERS, type Filters } from '../lib/stats';
import type { Sens } from '../types';
import { today } from '../lib/utils';

/** Rapport Excel ou PowerPoint des constats anomalie déchet */
export default function ReclamationRapport() {
  const data = useData();
  const [scope, setScope] = useState<'all' | 'filtered'>('filtered'), [sens, setSens] = useState<Sens | ''>('');
  const [filters, setFilters] = useState<Filters>({ ...EMPTY_FILTERS, period: 'monthpick', month: today().slice(0, 7) });
  const eff: Filters = scope === 'all' ? { ...EMPTY_FILTERS, period: 'all' } : filters;
  const periode = data.loading ? [] : filterReclamations(data.reclamations, eff, today()), list = periode.filter((r) => !sens || r.sens === sens), s = reclStats(list);
  const report = useReport(async (format) => {
    const opts = { photos: await loadThumbs(reclPhotoIds(list, format), format === 'pptx' ? 1200 : 360), logo: await loadLogo() };
    return format === 'pptx' ? buildReclPresentation(list, eff, sens, opts) : buildReclWorkbook(list, eff, sens, opts);
  });
  return (
    <div>
      <PageHeader title={RECL_REPORT} subtitle="Excel ou PowerPoint, seulement avec les constats anomalie déchet" />
      <FormatChoice report={report} />
      <PartieTabs tout value={sens} onChange={setSens} count={(x) => periode.filter((r) => !x || r.sens === x).length} />
      <div className="card p-4 mb-3">
        <div className="label">Constats à exporter</div>
        <Segmented value={scope} onChange={setScope} options={[{ id: 'filtered', label: 'Mois / période' }, { id: 'all', label: 'Tout' }]} testid="export-scope" />
        {scope === 'filtered' && <div className="mt-3"><FilterBar filters={filters} onChange={setFilters} {...data} deviations={data.reclamations} inspections={[]} {...CONSTAT_BAR} /></div>}
        <SummaryTiles items={[['Période', describeRange(eff, today())], ['Reçues', s.recues], ['Traitées', s.traitees], ['En retard', s.retard]]} />
      </div>
      <ExportButton report={report} disabled={data.loading} title={`${RECL_REPORT} – IMACAB`} />
      <ReportContent format={report.format} items={report.format === 'pptx' ? [
        ['Couverture', 'logo, période et date du rapport.'],
        ['Synthèse', 'reçues, traitées, à traiter, en retard, taux de traitement, délai moyen, répartition par type et points clés.'],
        ['Pareto', 'anomalies et machines (règle des 80/20).'],
        ['Réclamations à traiter', 'les délais les plus proches d’abord, avec le service qui agit.'],
        ['Un constat par diapositive', 'photos avant et après, action demandée et action réalisée (30 constats au plus, ceux à traiter d’abord).']
      ] : [
        ['Réclamations', 'le tableau de suivi : réclamation, traitement, jours et situation, avec une photo avant et une photo après.'],
        ['Indicateurs', 'chiffres clés, par zone, par service qui agit, par type de problème, par mois, par service qui signale et par anomalie, avec les graphiques.']
      ]} />
    </div>
  );
}
