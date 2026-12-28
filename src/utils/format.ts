import type { EstadoSesion, IntervaloModo, Modo } from '../db/types';

export function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatMoney(amount: number, currency = 'Bs.'): string {
  const value = Number.isFinite(amount) ? amount : 0;
  const formatted = new Intl.NumberFormat('es-BO', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
  return `${currency} ${formatted}`;
}

export function formatDateShort(isoDate?: string | null): string {
  if (!isoDate) return '—';
  const parts = isoDate.slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const [y, m, d] = parts;
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('es-BO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateCompact(isoDate?: string | null): string {
  if (!isoDate) return '—';
  const parts = isoDate.slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const [y, m, d] = parts;
  return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
}

export function addInterval(isoDate: string, intervalo: IntervaloModo, cantidad: number): string {
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  const dt = new Date(y, m - 1, d);

  switch (intervalo) {
    case 'days':
      dt.setDate(dt.getDate() + cantidad);
      break;
    case 'weeks':
      dt.setDate(dt.getDate() + cantidad * 7);
      break;
    case 'months': {
      const targetMonth = dt.getMonth() + cantidad;
      const originalDay = dt.getDate();
      dt.setDate(1);
      dt.setMonth(targetMonth);
      const daysInTarget = new Date(dt.getFullYear(), dt.getMonth() + 1, 0).getDate();
      dt.setDate(Math.min(originalDay, daysInTarget));
      break;
    }
    case 'years': {
      const originalDay = dt.getDate();
      dt.setDate(1);
      dt.setFullYear(dt.getFullYear() + cantidad);
      const daysInTarget = new Date(dt.getFullYear(), dt.getMonth() + 1, 0).getDate();
      dt.setDate(Math.min(originalDay, daysInTarget));
      break;
    }
  }

  const ry = dt.getFullYear();
  const rm = String(dt.getMonth() + 1).padStart(2, '0');
  const rd = String(dt.getDate()).padStart(2, '0');
  return `${ry}-${rm}-${rd}`;
}

export function generateScheduleDates(
  fechaInicio: string,
  cantidadTurnos: number,
  modo: Pick<Modo, 'intervalo' | 'cantidad_intervalo'>,
): string[] {
  if (!fechaInicio || cantidadTurnos <= 0) return [];
  const fechas: string[] = [];
  let actual = fechaInicio.slice(0, 10);
  for (let i = 0; i < cantidadTurnos; i++) {
    fechas.push(actual);
    actual = addInterval(actual, modo.intervalo, modo.cantidad_intervalo);
  }
  return fechas;
}

export function estadoSesionLabel(estado: EstadoSesion): string {
  switch (estado) {
    case 'CREADO':
      return 'Sin sortear';
    case 'SORTEADO':
      return 'Sorteado';
    case 'EN_PROGRESO':
      return 'En progreso';
    case 'FINALIZADO':
      return 'Finalizado';
    case 'ANULADO':
      return 'Anulado';
  }
}

export function estadoSesionTone(estado: EstadoSesion): string {
  switch (estado) {
    case 'CREADO':
      return 'text-amber-700 dark:text-amber-400';
    case 'SORTEADO':
      return 'text-blue-700 dark:text-blue-400';
    case 'EN_PROGRESO':
      return 'text-emerald-700 dark:text-emerald-400';
    case 'FINALIZADO':
      return 'text-slate-600 dark:text-slate-400';
    case 'ANULADO':
      return 'text-rose-700 dark:text-rose-400';
  }
}

export function intervaloLabel(intervalo: IntervaloModo, cantidad: number): string {
  const unit: Record<IntervaloModo, [string, string]> = {
    days: ['día', 'días'],
    weeks: ['semana', 'semanas'],
    months: ['mes', 'meses'],
    years: ['año', 'años'],
  };
  const [singular, plural] = unit[intervalo];
  return `Cada ${cantidad} ${cantidad === 1 ? singular : plural}`;
}

export function cryptoShuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    const j = buf[0] % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
