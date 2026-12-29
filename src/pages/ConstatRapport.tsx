import { useState } from 'react';
import { useData } from '../hooks';
import { PageHeader, Segmented } from '../components/ui';
import FilterBar, { CONSTAT_BAR } from '../components/FilterBar';
import { ExportButton, FormatChoice, loadThumbs, ReportContent, SummaryTiles, useReport } from '../components/ReportParts';
import { buildConstatPresentation, buildConstatWorkbook, constatPhotoIds, CONSTAT_REPORT } from '../lib/constatReport';
import { constatStats, filterConstats, fmtKg } from '../lib/constatStats';
import { loadLogo } from '../lib/excel';
import { describeRange, EMPTY_FILTERS, type Filters } from '../lib/stats';
import { today } from '../lib/utils';

/** Rapport Excel ou PowerPoint des constats d'anomalie */
export default function ConstatRapport() {
  const data = useData();
  const [scope, setScope] = useState<'all' | 'filtered'>('filtered');
  const [filters, setFilters] = useState<Filters>({ ...EMPTY_FILTERS, period: 'monthpick', month: today().slice(0, 7) });
  const eff: Filters = scope === 'all' ? { ...EMPTY_FILTERS, period: 'all' } : filters;
  const list = data.loading ? [] : filterConstats(data.constats, eff, today()), s = constatStats(list);
  const report = useReport(async (format) => {
    const opts = { photos: await loadThumbs(constatPhotoIds(list, format), format === 'pptx' ? 1200 : 360), logo: await loadLogo() };
    return format === 'pptx' ? buildConstatPresentation(data.constats, eff, opts) : buildConstatWorkbook(data.constats, eff, opts);
  });
  return (
    <div>
      <PageHeader title={CONSTAT_REPORT} subtitle="Excel ou PowerPoint, seulement avec les constats d’anomalie déchet" />
      <FormatChoice report={report} />
      <div className="card p-4 mb-3">
        <div className="label">Constats à exporter</div>
        <Segmented value={scope} onChange={setScope} options={[{ id: 'filtered', label: 'Mois / période' }, { id: 'all', label: 'Tout' }]} testid="export-scope" />
        {scope === 'filtered' && <div className="mt-3"><FilterBar filters={filters} onChange={setFilters} {...data} deviations={data.constats} inspections={[]} {...CONSTAT_BAR} /></div>}
        <SummaryTiles items={[['Période', describeRange(eff, today())], ['Constats', s.total], ['Déchet', fmtKg(s.kg)], ['Actions en retard', s.actions.late]]} />
      </div>
      <ExportButton report={report} disabled={data.loading} title={`${CONSTAT_REPORT} – IMACAB`} />
      <ReportContent format={report.format} items={report.format === 'pptx' ? [
        ['Couverture', 'logo IMACAB, période et date du rapport.'],
        ['Synthèse', 'constats, kg de déchet, décisions à prendre, actions en retard, répartition par type et points clés.'],
        ['Pareto', 'déchet par machine (kg) et constats par type de déchet (règle des 80/20).'],
        ['Constats de la période', 'tableau avec type, quantité, décision, actions et statut.'],
        ['Actions à solder', 'actions en cours, celles en retard d’abord, avec responsable et délai.'],
        ['Un constat par diapositive', 'photos de l’anomalie, description, décision et actions restantes (30 constats au plus, ceux en cours d’abord).']
      ] : [
        ['SYNTHESE', 'indicateurs, types de déchet, décisions et graphiques.'],
        ['CONSTATS', 'tous les constats : quantité, décision, responsables, résultats, validation et 3 photos au plus par constat.'],
        ['ACTIONS', 'toutes les actions avec responsable, délai et état (en cours, en retard, soldé).'],
        ['MACHINES', 'constats et kg de déchet par machine.'],
        ['PAR MOIS', 'constats, kg de déchet et actions, mois par mois.']
      ]} />
    </div>
  );
}
