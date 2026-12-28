import React, { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Plus,
  Shuffle,
  Users,
  Wallet,
} from 'lucide-react';
import { db, CONFIG_DEFAULT } from '../db/database';
import {
  estadoSesionLabel,
  estadoSesionTone,
  formatDateShort,
  formatMoney,
} from '../utils/format';

export type AppRoute =
  | { view: 'home' }
  | { view: 'participantes' }
  | { view: 'sesiones' }
  | { view: 'sesion-form'; sesionId?: number }
  | { view: 'sorteo'; sesionId: number }
  | { view: 'cobrar'; sesionId?: number }
  | { view: 'operativa'; sesionId: number }
  | { view: 'ajustes' };

interface HomeViewProps {
  onNavigate: (route: AppRoute) => void;
}

export const HomeView: React.FC<HomeViewProps> = ({ onNavigate }) => {
  const participantes = useLiveQuery(() => db.participantes.toArray(), []) ?? [];
  const sesiones = useLiveQuery(() => db.sesiones.toArray(), []) ?? [];
  const modos = useLiveQuery(() => db.modos.toArray(), []) ?? [];
  const cronogramas = useLiveQuery(() => db.sesionCronogramas.toArray(), []) ?? [];
  const sesionParticipantes = useLiveQuery(() => db.sesionParticipantes.toArray(), []) ?? [];
  const config = useLiveQuery(() => db.configuracion.get('app'), []) ?? CONFIG_DEFAULT;

  const stats = useMemo(() => {
    const activas = sesiones.filter(
      (s) => s.estado === 'CREADO' || s.estado === 'SORTEADO' || s.estado === 'EN_PROGRESO',
    );
    const noAnuladasIds = new Set(
      sesiones.filter((s) => s.estado !== 'ANULADO').map((s) => s.id as number),
    );
    const totalEntregado = cronogramas
      .filter((c) => noAnuladasIds.has(c.sesion_id) && c.procesado)
      .reduce((acc, c) => acc + (c.monto_entregado || 0), 0);

    const participantesPorSesion = new Map<number, number>();
    for (const sp of sesionParticipantes) {
      participantesPorSesion.set(
        sp.sesion_id,
        (participantesPorSesion.get(sp.sesion_id) || 0) + 1,
      );
    }

    const totalComprometido = sesiones
      .filter((s) => s.estado === 'SORTEADO' || s.estado === 'EN_PROGRESO')
      .reduce((acc, s) => {
        const cant = participantesPorSesion.get(s.id as number) || 0;
        const entregados = cronogramas.filter(
          (c) => c.sesion_id === s.id && c.procesado,
        ).length;
        const pendientes = Math.max(0, cant - entregados);
        return acc + pendientes * cant * s.cuota;
      }, 0);

    return {
      participantesActivos: participantes.filter((p) => p.estado).length,
      participantesTotal: participantes.length,
      sesionesActivas: activas.length,
      sesionesTotal: sesiones.filter((s) => s.estado !== 'ANULADO').length,
      totalEntregado,
      totalComprometido,
    };
  }, [participantes, sesiones, cronogramas, sesionParticipantes]);

  const proximosSorteos = useMemo(
    () => sesiones.filter((s) => s.estado === 'CREADO'),
    [sesiones],
  );

  const sesionesEnCurso = useMemo(
    () =>
      sesiones
        .filter((s) => s.estado === 'SORTEADO' || s.estado === 'EN_PROGRESO')
        .map((s) => {
          const rounds = cronogramas
            .filter((c) => c.sesion_id === s.id)
            .sort((a, b) => a.numero - b.numero);
          const entregadas = rounds.filter((r) => r.procesado).length;
          const siguiente = rounds.find((r) => !r.procesado);
          const totalCupos = sesionParticipantes.filter((sp) => sp.sesion_id === s.id).length;
          const modo = modos.find((m) => m.id === s.modo_id);
          return {
            sesion: s,
            totalCupos,
            entregadas,
            totalRounds: rounds.length,
            siguiente,
            modoNombre: modo?.nombre ?? 'Personalizado',
            pozo: totalCupos * s.cuota,
          };
        }),
    [sesiones, cronogramas, sesionParticipantes, modos],
  );

  const proximasEntregas = useMemo(() => {
    const partMap = new Map(participantes.map((p) => [p.id as number, p]));
    return sesionesEnCurso
      .filter((item) => item.siguiente)
      .map((item) => {
        const sp = sesionParticipantes.find(
          (x) => x.sesioncronograma_id === item.siguiente?.id,
        );
        const persona = sp ? partMap.get(sp.participante_id) : undefined;
        return {
          ...item,
          personaNombre: persona?.nombre ?? 'Sin asignar',
        };
      })
      .sort((a, b) => (a.siguiente!.fecha > b.siguiente!.fecha ? 1 : -1))
      .slice(0, 5);
  }, [sesionesEnCurso, sesionParticipantes, participantes]);

  const isEmpty = participantes.length === 0 && sesiones.length === 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#11211C] dark:text-[#ECF2F0] sm:text-3xl">
            {config.nombreAdmin ? `Hola, ${config.nombreAdmin}` : 'Resumen general'}
          </h1>
          <p className="mt-1 text-sm text-[#546660] dark:text-[#98ADA6]">
            Control local de tus sesiones, sorteos, cobros y entregas.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate({ view: 'participantes' })}
            className="flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-xl border border-[#DCE4E0] bg-white px-4 py-2 text-sm font-medium text-[#11211C] transition-colors hover:bg-[#F1F5F3] dark:border-[#243630] dark:bg-[#13201C] dark:text-[#ECF2F0] dark:hover:bg-[#1B2C26]"
          >
            <Users className="h-4 w-4" />
            Participantes
          </button>
          <button
            type="button"
            onClick={() => onNavigate({ view: 'sesion-form' })}
            className="flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-xl bg-[#0D7A63] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#0A624F] active:scale-[0.98]"
          >
            <Plus className="h-4 w-4" />
            Nueva sesión
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <div className="rounded-2xl border border-[#E2E8E5] bg-white p-4 dark:border-[#21312B] dark:bg-[#13201C]">
          <p className="text-xs font-medium text-[#546660] dark:text-[#98ADA6]">Participantes</p>
          <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-[#11211C] tabular-nums dark:text-[#ECF2F0]">
            {stats.participantesActivos}
          </p>
          <p className="mt-1 text-xs text-[#6B7E77] dark:text-[#869C94]">
            {stats.participantesTotal} registrados
          </p>
        </div>

        <div className="rounded-2xl border border-[#E2E8E5] bg-white p-4 dark:border-[#21312B] dark:bg-[#13201C]">
          <p className="text-xs font-medium text-[#546660] dark:text-[#98ADA6]">Sesiones activas</p>
          <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-[#11211C] tabular-nums dark:text-[#ECF2F0]">
            {stats.sesionesActivas}
          </p>
          <p className="mt-1 text-xs text-[#6B7E77] dark:text-[#869C94]">
            {stats.sesionesTotal} en total
          </p>
        </div>

        <div className="rounded-2xl border border-[#E2E8E5] bg-white p-4 dark:border-[#21312B] dark:bg-[#13201C]">
          <p className="text-xs font-medium text-[#546660] dark:text-[#98ADA6]">Total entregado</p>
          <p className="mt-2 font-mono text-xl font-semibold tracking-tight text-[#0D7A63] tabular-nums dark:text-emerald-400 sm:text-2xl">
            {formatMoney(stats.totalEntregado, config.moneda)}
          </p>
          <p className="mt-1 text-xs text-[#6B7E77] dark:text-[#869C94]">Acumulado histórico</p>
        </div>

        <div className="rounded-2xl border border-[#E2E8E5] bg-white p-4 dark:border-[#21312B] dark:bg-[#13201C]">
          <p className="text-xs font-medium text-[#546660] dark:text-[#98ADA6]">Por entregar</p>
          <p className="mt-2 font-mono text-xl font-semibold tracking-tight text-amber-700 tabular-nums dark:text-amber-400 sm:text-2xl">
            {formatMoney(stats.totalComprometido, config.moneda)}
          </p>
          <p className="mt-1 text-xs text-[#6B7E77] dark:text-[#869C94]">Sesiones en curso</p>
        </div>
      </div>

      {isEmpty ? (
        <div className="rounded-2xl border border-[#E2E8E5] bg-white p-6 text-center dark:border-[#21312B] dark:bg-[#13201C] sm:p-10">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E8F4F1] text-[#0D7A63] dark:bg-[#143029] dark:text-emerald-400">
            <Wallet className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-lg font-bold text-[#11211C] dark:text-[#ECF2F0]">
            Comienza tu primer pasanaku
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[#546660] dark:text-[#98ADA6]">
            Registra a los participantes con su número de celular y QR opcional, luego crea una
            sesión para sortear los turnos, controlar cuotas y registrar entregas.
          </p>
          <div className="mt-6 flex flex-col justify-center gap-2.5 sm:flex-row">
            <button
              type="button"
              onClick={() => onNavigate({ view: 'participantes' })}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0D7A63] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0A624F]"
            >
              <Users className="h-4 w-4" />
              Registrar participantes
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'ajustes' })}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#DCE4E0] bg-white px-5 py-2.5 text-sm font-medium text-[#11211C] transition-colors hover:bg-[#F1F5F3] dark:border-[#243630] dark:bg-[#192823] dark:text-[#ECF2F0] dark:hover:bg-[#22362F]"
            >
              Restaurar respaldo
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Active Sessions */}
          <div className="space-y-4 lg:col-span-2">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#11211C] dark:text-[#ECF2F0]">
                Sesiones en curso
              </h2>
              <button
                type="button"
                onClick={() => onNavigate({ view: 'sesiones' })}
                className="flex min-h-[40px] items-center gap-1 text-sm font-medium text-[#0D7A63] hover:underline dark:text-emerald-400"
              >
                Ver todas
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>

            {sesionesEnCurso.length === 0 ? (
              <div className="rounded-2xl border border-[#E2E8E5] bg-white p-6 text-sm text-[#546660] dark:border-[#21312B] dark:bg-[#13201C] dark:text-[#98ADA6]">
                No hay sesiones en progreso todavía. Realiza el sorteo de una sesión creada para
                comenzar los cobros y entregas.
              </div>
            ) : (
              <div className="divide-y divide-[#E8EEEC] overflow-hidden rounded-2xl border border-[#E2E8E5] bg-white dark:divide-[#21312B] dark:border-[#21312B] dark:bg-[#13201C]">
                {sesionesEnCurso.map((item) => {
                  const pct =
                    item.totalRounds > 0
                      ? Math.round((item.entregadas / item.totalRounds) * 100)
                      : 0;
                  return (
                    <div key={item.sesion.id} className="p-4 sm:p-5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="truncate text-base font-bold text-[#11211C] dark:text-[#ECF2F0]">
                            {item.sesion.nombre_sesion}
                          </h3>
                          <p className="mt-0.5 text-xs text-[#546660] dark:text-[#98ADA6]">
                            <span className={`font-semibold ${estadoSesionTone(item.sesion.estado)}`}>
                              {estadoSesionLabel(item.sesion.estado)}
                            </span>
                            <span className="mx-1.5" aria-hidden="true">·</span>
                            <span>{item.modoNombre}</span>
                            <span className="mx-1.5" aria-hidden="true">·</span>
                            <span className="tabular-nums">{item.totalCupos} cupos</span>
                            <span className="mx-1.5" aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              Pozo {formatMoney(item.pozo, config.moneda)}
                            </span>
                          </p>
                        </div>
                        <span className="font-mono text-xs font-medium text-[#546660] tabular-nums dark:text-[#98ADA6]">
                          {item.entregadas}/{item.totalRounds}
                        </span>
                      </div>

                      <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#EAF0ED] dark:bg-[#1D2D27]">
                        <div
                          className="h-full rounded-full bg-[#0D7A63] transition-all duration-300 dark:bg-emerald-500"
                          style={{ width: `${pct}%` }}
                        />
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            onNavigate({ view: 'cobrar', sesionId: item.sesion.id as number })
                          }
                          className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0D7A63] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#0A624F]"
                        >
                          <Wallet className="h-3.5 w-3.5" />
                          Cobrar cuotas
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onNavigate({ view: 'operativa', sesionId: item.sesion.id as number })
                          }
                          className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#DCE4E0] bg-white px-3.5 py-1.5 text-xs font-medium text-[#11211C] transition-colors hover:bg-[#F3F6F5] dark:border-[#2A3F38] dark:bg-[#192823] dark:text-[#ECF2F0] dark:hover:bg-[#22362F]"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Entregas
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Upcoming Draws */}
            {proximosSorteos.length > 0 && (
              <div className="space-y-3 pt-2">
                <h2 className="text-base font-bold text-[#11211C] dark:text-[#ECF2F0]">
                  Pendientes de sorteo
                </h2>
                <div className="divide-y divide-[#E8EEEC] overflow-hidden rounded-2xl border border-[#E2E8E5] bg-white dark:divide-[#21312B] dark:border-[#21312B] dark:bg-[#13201C]">
                  {proximosSorteos.map((s) => {
                    const count = sesionParticipantes.filter((sp) => sp.sesion_id === s.id).length;
                    return (
                      <div
                        key={s.id}
                        className="flex items-center justify-between gap-3 p-4"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[#11211C] dark:text-[#ECF2F0]">
                            {s.nombre_sesion}
                          </p>
                          <p className="mt-0.5 text-xs text-[#546660] dark:text-[#98ADA6]">
                            Inicio {formatDateShort(s.fecha_inicio)} · {count} cupos ·{' '}
                            {formatMoney(s.cuota, config.moneda)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onNavigate({ view: 'sorteo', sesionId: s.id as number })}
                          className="flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-amber-700"
                        >
                          <Shuffle className="h-3.5 w-3.5" />
                          Sortear
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Upcoming Payouts */}
          <div className="space-y-4">
            <h2 className="text-base font-bold text-[#11211C] dark:text-[#ECF2F0]">
              Próximas entregas
            </h2>
            <div className="overflow-hidden rounded-2xl border border-[#E2E8E5] bg-white dark:border-[#21312B] dark:bg-[#13201C]">
              {proximasEntregas.length === 0 ? (
                <div className="p-5 text-sm text-[#546660] dark:text-[#98ADA6]">
                  No hay entregas pendientes por mostrar.
                </div>
              ) : (
                <ul className="divide-y divide-[#E8EEEC] dark:divide-[#21312B]">
                  {proximasEntregas.map((item) => (
                    <li key={item.sesion.id}>
                      <button
                        type="button"
                        onClick={() =>
                          onNavigate({ view: 'operativa', sesionId: item.sesion.id as number })
                        }
                        className="flex min-h-[68px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-[#F6F8F7] dark:hover:bg-[#182722]"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E8F4F1] font-mono text-sm font-bold text-[#0D7A63] dark:bg-[#143029] dark:text-emerald-400">
                            {item.siguiente?.numero}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-[#11211C] dark:text-[#ECF2F0]">
                              {item.personaNombre}
                            </p>
                            <p className="truncate text-xs text-[#546660] dark:text-[#98ADA6]">
                              {item.sesion.nombre_sesion}
                            </p>
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="font-mono text-xs font-semibold text-[#11211C] tabular-nums dark:text-[#ECF2F0]">
                            {formatMoney(item.pozo, config.moneda)}
                          </p>
                          <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-[#546660] dark:text-[#98ADA6]">
                            <CalendarClock className="h-3 w-3" />
                            {formatDateShort(item.siguiente?.fecha)}
                          </p>
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
