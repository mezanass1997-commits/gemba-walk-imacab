import { HashRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { useEffect } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db';
import { UIProvider, useToast } from './components/ui';
import Layout from './components/Layout';
import SectionLayout from './components/SectionLayout';
import Home from './pages/Home';
import Dashboard from './pages/Dashboard';
import Tour from './pages/Tour';
import Historique from './pages/Historique';
import Reclamations from './pages/Reclamations';
import ReclamationDetail from './pages/ReclamationDetail';
import ReclamationIndicateurs from './pages/ReclamationIndicateurs';
import ReclamationRapport from './pages/ReclamationRapport';
import AncienConstat from './pages/AncienConstat';
import MachineDetail from './pages/MachineDetail';
import ExportPage from './pages/Export';
import Parametres from './pages/Parametres';
import Setup from './pages/Setup';
import { useTheme } from './hooks';
import { useSession } from './lib/session';
import { initAuth } from './lib/auth';
import { missingTypes, shareTypes } from './lib/ecartTypes';
import { onSyncError, useSyncState } from './lib/sync';
import { BlockedScreen, FirstInstallScreen, LoadingScreen, LoginScreen, NoConfigScreen } from './pages/Auth';

/** Assistant de démarrage : seulement pour l'administrateur, une fois les données reçues */
function FirstRunGate() {
  const sync = useSyncState();
  const setup = useLiveQuery(() => db.settings.get('setupDone'), []);
  const machines = useLiveQuery(() => db.machines.count(), []);
  const nav = useNavigate();
  const loc = useLocation();
  useEffect(() => {
    if (!sync.loaded || setup === undefined || machines === undefined) return;
    if (setup?.value === false && machines === 0 && loc.pathname === '/') nav('/configuration', { replace: true });
  }, [sync.loaded, setup, machines]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

/** Messages d'erreur de synchronisation (ex. modification refusée par les règles) */
function SyncErrors() {
  const toast = useToast();
  useEffect(() => onSyncError((m) => toast(m, 'error')), [toast]);
  return null;
}

/** Ancienne adresse → nouvelle, avec ses paramètres */
function Moved({ to }: { to: string }) { return <Navigate to={to + useLocation().search} replace />; }

/** Administrateur : les écarts écrits à la main dans toutes les zones entrent dans la liste de tous les agents */
function TypesShare() {
  const sync = useSyncState();
  const missing = useLiveQuery(async () => missingTypes(await db.categories.toArray(), await db.deviations.toArray()).size, []) ?? 0;
  useEffect(() => {
    if (!sync.loaded || !missing) return;
    const t = setTimeout(() => { shareTypes().catch((e) => console.warn('écarts types', e)); }, 1500);
    return () => clearTimeout(t);
  }, [sync.loaded, missing]);
  return null;
}

let authStarted = false;

export default function App() {
  useTheme();
  const s = useSession();
  useEffect(() => { if (!authStarted) { authStarted = true; initAuth(); } }, []);
  if (s.status === 'noConfig') return <NoConfigScreen />;
  if (s.status === 'loading') return <LoadingScreen />;
  if (s.status === 'firstInstall') return <FirstInstallScreen />;
  if (s.status === 'signedOut') return <LoginScreen />;
  if (s.status === 'blocked' || !s.profile) return <BlockedScreen />;
  const admin = s.profile.role === 'admin', dechet = s.profile.role === 'dechet';
  return (
    <UIProvider>
      <SyncErrors />
      <HashRouter>
        {admin && <><FirstRunGate /><TypesShare /></>}
        <Routes>
          <Route path="/configuration" element={admin ? <Setup /> : <Navigate to="/" replace />} />
          <Route element={<Layout />}>
            <Route index element={dechet ? <Navigate to="/constats" replace /> : <Home />} />
            {/* le service déchet n'a que les constats : ses autres adresses y reviennent */}
            {!dechet && <>{/* « key » : passer d'un espace à l'autre repart de zéro (date, semaine, filtres) */}
            <Route path="tour" element={<SectionLayout key="jour" id="jour" />}>
              <Route index element={<Tour />} />
              <Route path="indicateurs" element={<Dashboard />} />
              <Route path="historique" element={<Historique />} />
              <Route path="rapport" element={<ExportPage />} />
            </Route>
            <Route path="hebdo" element={<SectionLayout key="hebdo" id="hebdo" />}>
              <Route index element={<Tour kind="hebdo" />} />
              <Route path="indicateurs" element={<Dashboard kind="hebdo" />} />
              <Route path="historique" element={<Historique kind="hebdo" />} />
              <Route path="rapport" element={<ExportPage kind="hebdo" />} />
            </Route>
            <Route path="machines/:id" element={<MachineDetail />} />
            <Route path="constats/ancien/:id" element={<AncienConstat />} /></>}
            <Route path="constats" element={<SectionLayout key="constats" id="constats" />}>
              <Route index element={<Reclamations key="saisie" />} />
              <Route path="indicateurs" element={<ReclamationIndicateurs />} />
              <Route path="historique" element={<Reclamations key="historique" historique />} />
              <Route path="rapport" element={<ReclamationRapport />} />
            </Route>
            <Route path="constats/:id" element={<ReclamationDetail />} />
            {/* anciennes adresses */}
            <Route path="historique" element={<Moved to="/tour/historique" />} />
            <Route path="export" element={<Moved to="/tour/rapport" />} />
            {/* ancienne page Machines : tout est dans Paramètres */}
            <Route path="machines" element={<Navigate to={admin ? '/parametres' : '/tour'} replace />} />
            <Route path="parametres" element={<Parametres />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </HashRouter>
    </UIProvider>
  );
}
