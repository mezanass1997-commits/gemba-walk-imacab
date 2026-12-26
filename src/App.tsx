import { HashRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { useEffect } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db';
import { UIProvider, useToast } from './components/ui';
import Layout from './components/Layout';
import HebdoLayout from './components/HebdoLayout';
import Dashboard from './pages/Dashboard';
import Tour from './pages/Tour';
import Historique from './pages/Historique';
import Constats from './pages/Constats';
import ConstatDetail from './pages/ConstatDetail';
import Machines from './pages/Machines';
import MachineDetail from './pages/MachineDetail';
import Operateurs from './pages/Operateurs';
import OperateurDetail from './pages/OperateurDetail';
import ExportPage from './pages/Export';
import Parametres from './pages/Parametres';
import Setup from './pages/Setup';
import { useTheme } from './hooks';
import { useSession } from './lib/session';
import { initAuth } from './lib/auth';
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
  const admin = s.profile.role === 'admin';
  return (
    <UIProvider>
      <SyncErrors />
      <HashRouter>
        {admin && <FirstRunGate />}
        <Routes>
          <Route path="/configuration" element={admin ? <Setup /> : <Navigate to="/" replace />} />
          <Route element={<Layout />}>
            <Route index element={<Dashboard />} />
            <Route path="tour" element={<Tour />} />
            <Route path="historique" element={<Historique />} />
            <Route path="hebdo" element={<HebdoLayout />}>
              <Route index element={<Tour kind="hebdo" />} />
              <Route path="indicateurs" element={<Dashboard kind="hebdo" />} />
              <Route path="historique" element={<Historique kind="hebdo" />} />
              <Route path="rapport" element={<ExportPage kind="hebdo" />} />
            </Route>
            <Route path="constats" element={<Constats />} />
            <Route path="constats/:id" element={<ConstatDetail />} />
            <Route path="machines" element={<Machines />} />
            <Route path="machines/:id" element={<MachineDetail />} />
            <Route path="operateurs" element={<Operateurs />} />
            <Route path="operateurs/:id" element={<OperateurDetail />} />
            <Route path="export" element={<ExportPage />} />
            <Route path="parametres" element={<Parametres />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </HashRouter>
    </UIProvider>
  );
}
