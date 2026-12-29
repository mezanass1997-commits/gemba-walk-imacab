import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { androidApp, APK, LOGO } from '../lib/app';

/** Application Android plus ancienne que l'APK du site : le nom et l'icône ne changent qu'avec un nouvel APK */
export default function AndroidUpdate() {
  const [due, setDue] = useState(false);
  useEffect(() => {
    const app = androidApp(); if (!app) return;
    fetch('./apk/version.json', { cache: 'no-store' }).then((r) => r.json()).then((v) => setDue(Number(v.versionCode) > app.version())).catch(() => undefined);   // hors ligne : plus tard
  }, []);
  if (!due) return null;
  return (
    <div className="card p-3 mb-3 flex items-center gap-3" data-testid="android-update">
      <span className="bg-white rounded-lg p-1 shrink-0"><img src={LOGO} alt="" className="h-9 w-auto" /></span>
      <p className="flex-1 min-w-0 text-sm"><b>Nouvelle application Android</b> : nouveau nom et nouveau logo. Installez-la par-dessus, rien n’est perdu.</p>
      <a className="btn-primary !min-h-[44px] !px-3 shrink-0" href={APK}><Download size={18} />Installer</a>
    </div>
  );
}
