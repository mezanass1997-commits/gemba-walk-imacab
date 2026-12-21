export function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}
export const pad = (n: number) => String(n).padStart(2, '0');
export function toISODate(d: Date): string { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
export function today(): string { return toISODate(new Date()); }
export function nowTime(): string { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; }
export function nowISO(): string { return new Date().toISOString(); }
export function parseISODate(s: string): Date { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
export function addDays(s: string, n: number): string { const d = parseISODate(s); d.setDate(d.getDate() + n); return toISODate(d); }
export function frDate(s: string | null | undefined): string {
  if (!s) return '';
  const [y, m, d] = s.split('-');
  return `${d}/${m}/${y}`;
}
export function frDateLong(s: string): string {
  return parseISODate(s).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}
/** Pourcentage sécurisé (jamais de division par zéro) */
export function pct(part: number, total: number): number {
  if (!total || !isFinite(total) || total <= 0) return 0;
  return (part / total) * 100;
}
export function fmtPct(v: number, digits = 1): string {
  const r = Math.round(v * Math.pow(10, digits)) / Math.pow(10, digits);
  return r.toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: digits }) + ' %';
}
export function cx(...c: (string | false | null | undefined)[]): string { return c.filter(Boolean).join(' '); }
export function norm(s: string): string { return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }
