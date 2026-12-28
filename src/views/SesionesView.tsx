import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Ban,
  CheckCircle2,
  Copy,
  Pencil,
  Plus,
  Shuffle,
  Wallet,
} from 'lucide-react';
import { CONFIG_DEFAULT, db } from '../db/database';
import type { Sesion } from '../db/types';
import {
  estadoSesionLabel,
  estadoSesionTone,
  formatDateShort,
  formatMoney,
  generateScheduleDates,
  todayISO,
} from '../utils/format';
import { Modal } from '../components/ui/Modal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { useToast } from '../components/ui/Toast';
import type { AppRoute } from './HomeView';

interface SesionesViewProps {
  onNavigate: (route: AppRoute) => void;
}

type FiltroTab = 'activas' | 'creadas' | 'finalizadas' | 'anuladas';

export const SesionesView: React.FC<SesionesViewProps> = ({ onNavigate }) => {
  const { showToast } = useToast();
  const sesiones = useLiveQuery(() => db.sesiones.toArray(), []) ?? [];
  const modos = useLiveQuery(() => db.modos.toArray(), []) ?? [];
  const sesionParticipantes = useLiveQuery(() => db.sesionParticipantes.toArray(), []) ?? [];
  const cronogramas = useLiveQuery(() => db.sesionCronogramas.toArray(), []) ?? [];
  const config = useLiveQuery(() => db.configuracion.get('app'), []) ?? CONFIG_DEFAULT;

  const [tab, setTab] = useState<FiltroTab>('activas');
  const [anularTarget, setAnularTarget] = useState<Sesion | null>(null);
  const [clonarTarget, setClonarTarget] = useState<Sesion | null>(null);
  const [clonNombre, setClonNombre] = useState('');
  const [clonFecha, setClonFecha] = useState(todayISO());
  const [cloning, setCloning] = useState(false);

  const enriched = useMemo(() => {
    return sesiones
      .slice()
      .reverse()
      .map((s) => {
        const modo = modos.find((m) => m.id === s.modo_id);
        const cupos = sesionParticipantes.filter((sp) => sp.sesion_id === s.id).length;
        const rounds = cronogramas.filter((c) => c.sesion_id === s.id);
        const entregadas = rounds.filter((r) => r.procesado).length;
        return {
          sesion: s,
          modoNombre: modo?.nombre ?? 'Personalizado',
          cupos,
          entregadas,
          totalRounds: rounds.length,
          pozo: cupos * s.cuota,
        };
      });
  }, [sesiones, modos, sesionParticipantes, cronogramas]);

  const filtered = useMemo(() => {
    switch (tab) {
      case 'activas':
        return enriched.filter(
          (i) =>
            i.sesion.estado === 'CREADO' ||
            i.sesion.estado === 'SORTEADO' ||
            i.sesion.estado === 'EN_PROGRESO',
        );
      case 'creadas':
        return enriched.filter((i) => i.sesion.estado === 'CREADO');
      case 'finalizadas':
        return enriched.filter((i) => i.sesion.estado === 'FINALIZADO');
      case 'anuladas':
        return enriched.filter((i) => i.sesion.estado === 'ANULADO');
    }
  }, [enriched, tab]);

  const openClonar = (s: Sesion) => {
    setClonarTarget(s);
    setClonNombre(`${s.nombre_sesion} (Copia)`);
    setClonFecha(todayISO());
  };

  const handleClonar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clonarTarget?.id || !clonNombre.trim() || !clonFecha) return;
    setCloning(true);
    try {
      await db.transaction(
        'rw',
        [db.sesiones, db.sesionParticipantes, db.sesionCronogramas, db.modos],
        async () => {
          const modo = await db.modos.get(clonarTarget.modo_id);
          const originalSP = await db.sesionParticipantes
            .where('sesion_id')
            .equals(clonarTarget.id!)
            .toArray();
          const now = new Date().toISOString();
          const newSesionId = await db.sesiones.add({
            nombre_sesion: clonNombre.trim(),
            fecha_inicio: clonFecha,
            cuota: clonarTarget.cuota,
            modo_id: clonarTarget.modo_id,
            qrcobroDataUrl: clonarTarget.qrcobroDataUrl,
            notas: clonarTarget.notas,
            estado: 'CREADO',
            createdAt: now,
            updatedAt: now,
          });

          if (originalSP.length > 0) {
            await db.sesionParticipantes.bulkAdd(
              originalSP.map((sp) => ({
                sesion_id: newSesionId as number,
                participante_id: sp.participante_id,
                sesioncronograma_id: null,
                cupo_etiqueta: sp.cupo_etiqueta,
              })),
            );
          }

          if (modo && originalSP.length > 0) {
            const fechas = generateScheduleDates(clonFecha, originalSP.length, modo);
            await db.sesionCronogramas.bulkAdd(
              fechas.map((fecha, idx) => ({
                sesion_id: newSesionId as number,
                numero: idx + 1,
                fecha,
                monto_entregado: 0,
                procesado: false,
              })),
            );
          }
        },
      );
      showToast('Sesión clonada y lista para sortear.');
      setClonarTarget(null);
      setTab('activas');
    } catch {
      showToast('No se pudo clonar la sesión.', 'error');
    } finally {
      setCloning(false);
    }
  };

  const handleAnular = async () => {
    if (!anularTarget?.id) return;
    await db.sesiones.update(anularTarget.id, {
      estado: 'ANULADO',
      updatedAt: new Date().toISOString(),
    });
    showToast('Sesión anulada.');
    setAnularTarget(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#11211C] dark:text-[#ECF2F0]">
            Sesiones
          </h1>
          <p className="mt-1 text-sm text-[#546660] dark:text-[#98ADA6]">
            Crea, sortea, cobra cuotas, clona ciclos anteriores o revisa reportes.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate({ view: 'sesion-form' })}
          className="flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#0D7A63] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#0A624F]"
        >
          <Plus className="h-4 w-4" />
          Nueva sesión
        </button>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 overflow-x-auto rounded-xl bg-[#E9EFEC] p-1 dark:bg-[#182722]">
        {(
          [
            ['activas', 'Activas'],
            ['creadas', 'Sin sortear'],
            ['finalizadas', 'Finalizadas'],
            ['anuladas', 'Anuladas'],
          ] as [FiltroTab, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`min-h-[40px] flex-1 whitespace-nowrap rounded-lg px-3.5 text-xs font-semibold transition-colors ${
              tab === key
                ? 'bg-white text-[#11211C] shadow-sm dark:bg-[#243831] dark:text-white'
                : 'text-[#546660] hover:text-[#11211C] dark:text-[#98ADA6] dark:hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-[#E2E8E5] bg-white p-8 text-center text-sm text-[#546660] dark:border-[#21312B] dark:bg-[#13201C] dark:text-[#98ADA6]">
          No hay sesiones en esta categoría.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(({ sesion, modoNombre, cupos, entregadas, totalRounds, pozo }) => (
            <div
              key={sesion.id}
              className="rounded-2xl border border-[#E2E8E5] bg-white p-4 dark:border-[#21312B] dark:bg-[#13201C] sm:p-5"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <h2 className="truncate text-lg font-bold text-[#11211C] dark:text-[#ECF2F0]">
                    {sesion.nombre_sesion}
                  </h2>
                  <p className="mt-1 text-xs text-[#546660] dark:text-[#98ADA6]">
                    <span className={`font-semibold ${estadoSesionTone(sesion.estado)}`}>
                      {estadoSesionLabel(sesion.estado)}
                    </span>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span>{modoNombre}</span>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span>Inicio {formatDateShort(sesion.fecha_inicio)}</span>
                    {totalRounds > 0 && (
                      <>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {entregadas}/{totalRounds} entregas
                        </span>
                      </>
                    )}
                  </p>
                </div>

                <div className="flex items-baseline gap-4 sm:flex-col sm:items-end sm:gap-0.5">
                  <p className="font-mono text-base font-bold text-[#11211C] tabular-nums dark:text-[#ECF2F0]">
                    {formatMoney(pozo, config.moneda)}
                  </p>
                  <p className="text-xs text-[#546660] tabular-nums dark:text-[#98ADA6]">
                    {cupos} cupos × {formatMoney(sesion.cuota, config.moneda)}
                  </p>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#EDF1EF] pt-3 dark:border-[#1E2E28]">
                {sesion.estado === 'CREADO' && (
                  <>
                    <button
                      type="button"
                      onClick={() => onNavigate({ view: 'sorteo', sesionId: sesion.id as number })}
                      className="flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#0D7A63] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#0A624F]"
                    >
                      <Shuffle className="h-3.5 w-3.5" />
                      Realizar sorteo
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onNavigate({ view: 'sesion-form', sesionId: sesion.id as number })
                      }
                      className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#DCE4E0] bg-white px-3.5 py-2 text-xs font-medium text-[#11211C] hover:bg-[#F3F6F5] dark:border-[#2A3F38] dark:bg-[#192823] dark:text-[#ECF2F0]"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Editar
                    </button>
                  </>
                )}

                {(sesion.estado === 'SORTEADO' || sesion.estado === 'EN_PROGRESO') && (
                  <>
                    <button
                      type="button"
                      onClick={() => onNavigate({ view: 'cobrar', sesionId: sesion.id as number })}
                      className="flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#0D7A63] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#0A624F]"
                    >
                      <Wallet className="h-3.5 w-3.5" />
                      Cobrar cuotas
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onNavigate({ view: 'operativa', sesionId: sesion.id as number })
                      }
                      className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#DCE4E0] bg-white px-3.5 py-2 text-xs font-medium text-[#11211C] hover:bg-[#F3F6F5] dark:border-[#2A3F38] dark:bg-[#192823] dark:text-[#ECF2F0]"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Operativa
                    </button>
                    {sesion.estado === 'SORTEADO' && (
                      <button
                        type="button"
                        onClick={() => onNavigate({ view: 'sorteo', sesionId: sesion.id as number })}
                        className="flex min-h-[42px] items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-[#3B4E48] hover:bg-[#F2F6F4] dark:text-[#BDD0C9] dark:hover:bg-[#1B2C26]"
                      >
                        <Shuffle className="h-3.5 w-3.5" />
                        Ver sorteo
                      </button>
                    )}
                  </>
                )}

                {sesion.estado === 'FINALIZADO' && (
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate({ view: 'operativa', sesionId: sesion.id as number })
                    }
                    className="flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#0D7A63] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0A624F]"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Ver reporte
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => openClonar(sesion)}
                  className="flex min-h-[42px] items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-[#3B4E48] hover:bg-[#F2F6F4] dark:text-[#BDD0C9] dark:hover:bg-[#1B2C26]"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Clonar
                </button>

                {sesion.estado !== 'ANULADO' && sesion.estado !== 'FINALIZADO' && (
                  <button
                    type="button"
                    onClick={() => setAnularTarget(sesion)}
                    className="ml-auto flex min-h-[42px] items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                  >
                    <Ban className="h-3.5 w-3.5" />
                    Anular
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Clone Modal */}
      <Modal
        open={!!clonarTarget}
        title="Clonar sesión"
        subtitle="Copia los mismos participantes, cuota y frecuencia en un ciclo nuevo."
        onClose={() => setClonarTarget(null)}
        maxWidthClass="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setClonarTarget(null)}
              className="min-h-[44px] rounded-xl px-4 py-2 text-sm font-medium text-[#3B4E48] hover:bg-[#EEF2F0] dark:text-[#BDD0C9] dark:hover:bg-[#1B2C26]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="form-clonar"
              disabled={cloning}
              className="min-h-[44px] rounded-xl bg-[#0D7A63] px-5 py-2 text-sm font-semibold text-white hover:bg-[#0A624F] disabled:opacity-60"
            >
              {cloning ? 'Clonando...' : 'Clonar sesión'}
            </button>
          </>
        }
      >
        <form id="form-clonar" onSubmit={handleClonar} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#3B4E48] dark:text-[#C4D5CF]">
              Nombre de la nueva sesión
            </label>
            <input
              type="text"
              required
              value={clonNombre}
              onChange={(e) => setClonNombre(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-[#DCE4E0] bg-white px-3.5 text-sm text-[#11211C] outline-none focus:border-[#0D7A63] dark:border-[#2A3F38] dark:bg-[#0F1916] dark:text-[#ECF2F0]"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#3B4E48] dark:text-[#C4D5CF]">
              Nueva fecha de inicio
            </label>
            <input
              type="date"
              required
              value={clonFecha}
              onChange={(e) => setClonFecha(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-[#DCE4E0] bg-white px-3.5 text-sm text-[#11211C] outline-none focus:border-[#0D7A63] dark:border-[#2A3F38] dark:bg-[#0F1916] dark:text-[#ECF2F0]"
            />
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!anularTarget}
        title="Anular sesión"
        message={`¿Seguro que deseas anular "${anularTarget?.nombre_sesion}"? Quedará guardada en la pestaña Anuladas.`}
        confirmLabel="Sí, anular"
        destructive
        onConfirm={handleAnular}
        onCancel={() => setAnularTarget(null)}
      />
    </div>
  );
};
