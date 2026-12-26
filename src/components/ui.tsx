import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { X, CheckCircle2, AlertTriangle, Info } from 'lucide-react';
import { cx } from '../lib/utils';
import type { Severity, DevStatus } from '../types';
import { sevLabel, statusLabel } from '../lib/defaults';

/* ---------- Modal / bottom sheet ---------- */
export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', k); document.body.style.overflow = ''; };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-slate-950/60" onClick={onClose} />
      <div className={cx('relative w-full bg-white dark:bg-ink-900 sm:rounded-2xl rounded-t-3xl shadow-2xl flex flex-col max-h-[94dvh]', wide ? 'sm:max-w-3xl' : 'sm:max-w-lg')}>
        <div className="flex items-center justify-between gap-3 px-4 pt-4 pb-3 border-b border-slate-200 dark:border-ink-700">
          <h2 className="text-lg font-bold leading-tight">{title}</h2>
          <button className="btn-ghost !min-h-[44px] !px-2.5" onClick={onClose} aria-label="Fermer"><X size={22} /></button>
        </div>
        <div className="overflow-y-auto px-4 py-4 flex-1">{children}</div>
        {footer && <div className="px-4 py-3 border-t border-slate-200 dark:border-ink-700 safe-footer flex gap-2">{footer}</div>}
      </div>
    </div>
  );
}

/* ---------- Confirmation ---------- */
type ConfirmOpts = { title: string; message: ReactNode; confirmLabel?: string; danger?: boolean };
const ConfirmCtx = createContext<(o: ConfirmOpts) => Promise<boolean>>(async () => false);
export const useConfirm = () => useContext(ConfirmCtx);

/* ---------- Toast ---------- */
type ToastKind = 'success' | 'error' | 'info';
const ToastCtx = createContext<(msg: string, kind?: ToastKind) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function UIProvider({ children }: { children: ReactNode }) {
  const [c, setC] = useState<(ConfirmOpts & { resolve: (b: boolean) => void }) | null>(null);
  const [toasts, setToasts] = useState<{ id: number; msg: string; kind: ToastKind }[]>([]);
  const n = useRef(0);
  const confirm = useCallback((o: ConfirmOpts) => new Promise<boolean>((resolve) => setC({ ...o, resolve })), []);
  const toast = useCallback((msg: string, kind: ToastKind = 'success') => {
    const id = ++n.current;
    setToasts([{ id, msg, kind }]); // un seul message à la fois : ne masque pas l'écran pendant la saisie
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 2200);
  }, []);
  const close = (v: boolean) => { c?.resolve(v); setC(null); };
  return (
    <ConfirmCtx.Provider value={confirm}>
      <ToastCtx.Provider value={toast}>
        {children}
        <Modal open={!!c} onClose={() => close(false)} title={c?.title}
          footer={<>
            <button className="btn-secondary flex-1" onClick={() => close(false)}>Annuler</button>
            <button className={cx(c?.danger ? 'btn-danger' : 'btn-primary', 'flex-1')} onClick={() => close(true)} data-testid="confirm-ok">{c?.confirmLabel ?? 'Confirmer'}</button>
          </>}>
          <div className="text-[15px] text-slate-700 dark:text-slate-300">{c?.message}</div>
        </Modal>
        <div className="fixed z-[60] left-0 right-0 bottom-24 lg:bottom-6 flex flex-col items-center gap-2 px-4 pointer-events-none">
          {toasts.map((t) => (
            <div key={t.id} role="status" className={cx('pointer-events-auto flex items-center gap-2 rounded-xl px-4 py-3 shadow-lg text-white text-sm font-semibold max-w-md',
              t.kind === 'success' && 'bg-emerald-600', t.kind === 'error' && 'bg-red-600', t.kind === 'info' && 'bg-slate-800')}>
              {t.kind === 'success' ? <CheckCircle2 size={18} /> : t.kind === 'error' ? <AlertTriangle size={18} /> : <Info size={18} />}{t.msg}
            </div>
          ))}
        </div>
      </ToastCtx.Provider>
    </ConfirmCtx.Provider>
  );
}

/* ---------- Divers ---------- */
export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 mb-4">
      <div className="min-w-0">
        <h1 className="text-2xl font-extrabold tracking-tight">{title}</h1>
        {subtitle && <div className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</div>}
      </div>
      {actions && <div className="flex gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

export function Empty({ icon, title, text, action }: { icon: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="card p-8 text-center flex flex-col items-center gap-2">
      <div className="text-slate-400">{icon}</div>
      <div className="font-bold text-lg">{title}</div>
      {text && <p className="text-sm text-slate-500 dark:text-slate-400 max-w-sm">{text}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Segmented<T extends string>({ value, onChange, options, testid }: { value: T; onChange: (v: T) => void; options: { id: T; label: string; cls?: string }[]; testid?: string }) {
  return (
    <div className="grid gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-ink-800" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0,1fr))` }} data-testid={testid}>
      {options.map((o) => (
        <button type="button" key={o.id} onClick={() => onChange(o.id)}
          className={cx('min-h-[44px] rounded-lg text-sm font-bold transition', value === o.id ? (o.cls ?? 'bg-white dark:bg-ink-700 shadow text-brand-700 dark:text-white') : 'text-slate-500 dark:text-slate-400')}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const sevClass: Record<Severity, string> = {
  '0': 'bg-slate-100 text-slate-700 dark:bg-slate-500/15 dark:text-slate-300',
  '25': 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300',
  '50': 'bg-yellow-100 text-yellow-800 dark:bg-yellow-500/15 dark:text-yellow-300',
  '75': 'bg-orange-100 text-orange-800 dark:bg-orange-500/15 dark:text-orange-300',
  '100': 'bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-300'
};
export const statusClass: Record<DevStatus, string> = {
  ouvert: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200 dark:bg-transparent dark:text-amber-300 dark:ring-amber-500/40',
  en_cours: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200 dark:bg-transparent dark:text-amber-300 dark:ring-amber-500/40',
  resolu: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 dark:bg-transparent dark:text-emerald-300 dark:ring-emerald-500/40'
};
export const SevBadge = ({ s }: { s: Severity }) => <span className={cx('rounded-md px-2 py-0.5 text-xs font-bold whitespace-nowrap', sevClass[s] ?? sevClass['50'])} title="Sévérité">{sevLabel(s)}</span>;
export const StatusBadge = ({ s }: { s: DevStatus }) => <span className={cx('rounded-md px-2 py-0.5 text-xs font-bold', statusClass[s])}>{statusLabel(s)}</span>;

export function Kpi({ label, value, sub, icon, tone = 'default', onClick }: { label: string; value: ReactNode; sub?: ReactNode; icon?: ReactNode; tone?: 'default' | 'blue' | 'red' | 'amber' | 'green'; onClick?: () => void }) {
  const tones = {
    default: 'text-slate-500 bg-slate-100 dark:bg-ink-800 dark:text-slate-300',
    blue: 'text-brand-600 bg-brand-50 dark:bg-brand-500/15 dark:text-brand-400',
    red: 'text-red-600 bg-red-50 dark:bg-red-500/15 dark:text-red-400',
    amber: 'text-amber-600 bg-amber-50 dark:bg-amber-500/15 dark:text-amber-400',
    green: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-500/15 dark:text-emerald-400'
  };
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag onClick={onClick} className={cx('card p-3.5 text-left flex flex-col gap-2 min-w-0', onClick && 'active:scale-[.99]')}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 leading-tight">{label}</span>
        {icon && <span className={cx('rounded-lg p-1.5 shrink-0', tones[tone])}>{icon}</span>}
      </div>
      <div className="text-[26px] leading-none font-extrabold tabular-nums">{value}</div>
      {sub && <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{sub}</div>}
    </Tag>
  );
}

export function ProgressBar({ value, className }: { value: number; className?: string }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className={cx('h-2.5 rounded-full bg-slate-200 dark:bg-ink-700 overflow-hidden', className)}>
      <div className={cx('h-full rounded-full transition-all', v >= 100 ? 'bg-emerald-500' : 'bg-brand-500')} style={{ width: `${v}%` }} />
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="block text-xs text-slate-500 mt-1">{hint}</span>}
    </label>
  );
}
