import React, { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  Save,
  Share2,
  Shuffle,
} from 'lucide-react';
import { CONFIG_DEFAULT, db } from '../db/database';
import {
  cryptoShuffle,
  formatDateCompact,
  formatMoney,
} from '../utils/format';
import { shareContent } from '../utils/share';
import { useToast } from '../components/ui/Toast';
import type { AppRoute } from './HomeView';

interface SorteoViewProps {
  sesionId: number;
  onNavigate: (route: AppRoute) => void;
}

interface DrawRow {
  numero: number;
  fecha: string;
  sesion_participante_id: number;
  participante_id: number;
  nombre: string;
  cupo_etiqueta?: string;
}

export const SorteoView: React.FC<SorteoViewProps> = ({ sesionId, onNavigate }) => {
  const { showToast } = useToast();
  const sesion = useLiveQuery(() => db.sesiones.get(sesionId), [sesionId]);
  const cronogramas =
    useLiveQuery(
      () => db.sesionCronogramas.where('sesion_id').equals(sesionId).sortBy('numero'),
      [sesionId],
    ) ?? [];
  const sesionParticipantes =
    useLiveQuery(
      () => db.sesionParticipantes.where('sesion_id').equals(sesionId).toArray(),
      [sesionId],
    ) ?? [];
  const participantes = useLiveQuery(() => db.participantes.toArray(), []) ?? [];
  const config = useLiveQuery(() => db.configuracion.get('app'), []) ?? CONFIG_DEFAULT;

  const [rows, setRows] = useState<DrawRow[]>([]);
  const [hasUnsaved, setHasUnsaved] = useState(false);
  const [animating, setAnimating] = useState(false);
  const [saving, setSaving] = useState(false);

  const partMap = useMemo(
    () => new Map(participantes.map((p) => [p.id as number, p])),
    [participantes],
  );

  // Initialize from already-saved draw if available
  useEffect(() => {
    if (rows.length > 0 || hasUnsaved) return;
    if (cronogramas.length === 0 || sesionParticipantes.length === 0 || participantes.length === 0) {
      return;
    }
    const allAssigned = sesionParticipantes.every((sp) => sp.sesioncronograma_id !== null);
    if (allAssigned) {
      const assigned: DrawRow[] = [];
      for (const c of cronogramas) {
        const sp = sesionParticipantes.find((x) => x.sesioncronograma_id === c.id);
        if (!sp) continue;
        const p = partMap.get(sp.participante_id);
        assigned.push({
          numero: c.numero,
          fecha: c.fecha,
          sesion_participante_id: sp.id as number,
          participante_id: sp.participante_id,
          nombre: p?.nombre ?? 'Participante',
          cupo_etiqueta: sp.cupo_etiqueta,
        });
      }
      if (assigned.length > 0) {
        setRows(assigned);
      }
    }
  }, [cronogramas, sesionParticipantes, participantes, partMap, rows.length, hasUnsaved]);

  const canEditOrder = sesion?.estado === 'CREADO' || sesion?.estado === 'SORTEADO';

  const runDraw = () => {
    if (!canEditOrder || sesionParticipantes.length === 0 || cronogramas.length === 0) return;
    setAnimating(true);

    let ticks = 0;
    const totalTicks = 8;
    const applyShuffle = (final: boolean) => {
      const shuffled = cryptoShuffle(sesionParticipantes);
      const next: DrawRow[] = cronogramas.map((c, idx) => {
        const sp = shuffled[idx];
        const p = partMap.get(sp.participante_id);
        return {
          numero: c.numero,
          fecha: c.fecha,
          sesion_participante_id: sp.id as number,
          participante_id: sp.participante_id,
          nombre: p?.nombre ?? 'Participante',
          cupo_etiqueta: sp.cupo_etiqueta,
        };
      });
      setRows(next);
      if (final) {
        setAnimating(false);
        setHasUnsaved(true);
        showToast('Sorteo realizado. Revisa o ajusta posiciones y pulsa Guardar.', 'info');
      }
    };

    const timer = window.setInterval(() => {
      ticks += 1;
      if (ticks >= totalTicks) {
        window.clearInterval(timer);
        applyShuffle(true);
      } else {
        applyShuffle(false);
      }
    }, 90);
  };

  const swapRows = (indexA: number, indexB: number) => {
    if (indexA < 0 || indexB < 0 || indexA >= rows.length || indexB >= rows.length) return;
    if (indexA === indexB) return;
    setRows((prev) => {
      const next = prev.map((r) => ({ ...r }));
      const tempSP = next[indexA].sesion_participante_id;
      const tempPID = next[indexA].participante_id;
      const tempNombre = next[indexA].nombre;
      const tempEtq = next[indexA].cupo_etiqueta;

      next[indexA].sesion_participante_id = next[indexB].sesion_participante_id;
      next[indexA].participante_id = next[indexB].participante_id;
      next[indexA].nombre = next[indexB].nombre;
      next[indexA].cupo_etiqueta = next[indexB].cupo_etiqueta;

      next[indexB].sesion_participante_id = tempSP;
      next[indexB].participante_id = tempPID;
      next[indexB].nombre = tempNombre;
      next[indexB].cupo_etiqueta = tempEtq;
      return next;
    });
    setHasUnsaved(true);
  };

  const moveToPosition = (currentIndex: number, targetPosition: number) => {
    const targetIndex = rows.findIndex((r) => r.numero === targetPosition);
    if (targetIndex !== -1) {
      swapRows(currentIndex, targetIndex);
    }
  };

  const handleSave = async () => {
    if (!sesion || rows.length === 0) return;
    setSaving(true);
    try {
      await db.transaction(
        'rw',
        [db.sesiones, db.sesionParticipantes, db.sesionCronogramas],
        async () => {
          const freshCronogramas = await db.sesionCronogramas
            .where('sesion_id')
            .equals(sesionId)
            .sortBy('numero');

          for (const row of rows) {
            const cronograma = freshCronogramas.find((c) => c.numero === row.numero);
            if (cronograma?.id) {
              await db.sesionParticipantes.update(row.sesion_participante_id, {
                sesioncronograma_id: cronograma.id,
              });
            }
          }
          await db.sesiones.update(sesionId, {
            estado: sesion.estado === 'CREADO' ? 'SORTEADO' : sesion.estado,
            updatedAt: new Date().toISOString(),
          });
        },
      );
      setHasUnsaved(false);
      showToast('Sorteo guardado exitosamente.');
    } catch {
      showToast('Error al guardar el sorteo.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleShareDraw = async () => {
    if (!sesion || rows.length === 0) return;
    const pozo = rows.length * sesion.cuota;
    const lines = [
      `*SORTEO - ${sesion.nombre_sesion}*`,
      `Cuota: ${formatMoney(sesion.cuota, config.moneda)} · Pozo: ${formatMoney(pozo, config.moneda)}`,
      '',
      ...rows.map(
        (r) =>
          `${r.numero}. ${r.nombre}${r.cupo_etiqueta ? ` (${r.cupo_etiqueta})` : ''} — ${formatDateCompact(r.fecha)}`,
      ),
    ];
    const res = await shareContent({
      title: `Sorteo ${sesion.nombre_sesion}`,
      text: lines.join('\n'),
    });
    if (res === 'copied') {
      showToast('Lista del sorteo copiada para pegar en WhatsApp.', 'info');
    }
  };

  if (!sesion) {
    return (
      <div className="p-8 text-center text-sm text-[#546660] dark:text-[#98ADA6]">
        Cargando sorteo...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => onNavigate({ view: 'sesiones' })}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#DCE4E0] bg-white text-[#11211C] hover:bg-[#F3F6F5] dark:border-[#243630] dark:bg-[#13201C] dark:text-[#ECF2F0]"
            aria-label="Volver a sesiones"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-bold tracking-tight text-[#11211C] dark:text-[#ECF2F0]">
              Sorteo de turnos
            </h1>
            <p className="truncate text-sm text-[#546660] dark:text-[#98ADA6]">
              {sesion.nombre_sesion} · {cronogramas.length} turnos
            </p>
          </div>
        </div>
        {rows.length > 0 && (
          <button
            type="button"
            onClick={handleShareDraw}
            className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-[#DCE4E0] bg-white px-3.5 text-xs font-semibold text-[#11211C] hover:bg-[#F3F6F5] dark:border-[#243630] dark:bg-[#13201C] dark:text-[#ECF2F0]"
          >
            <Share2 className="h-4 w-4" />
            Compartir
          </button>
        )}
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#E2E8E5] bg-white p-4 dark:border-[#21312B] dark:bg-[#13201C]">
        {canEditOrder && (
          <button
            type="button"
            onClick={runDraw}
            disabled={animating}
            className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#0D7A63] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#0A624F] disabled:opacity-70 sm:flex-none"
          >
            <Shuffle className={`h-4 w-4 ${animating ? 'animate-spin' : ''}`} />
            {rows.length > 0 ? 'Volver a sortear' : 'Realizar sorteo'}
          </button>
        )}

        {hasUnsaved && canEditOrder && (
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || animating}
            className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-amber-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-amber-700 disabled:opacity-70 sm:flex-none"
          >
            <Save className="h-4 w-4" />
            {saving ? 'Guardando...' : 'Guardar sorteo'}
          </button>
        )}

        {!hasUnsaved && rows.length > 0 && sesion.estado !== 'CREADO' && (
          <button
            type="button"
            onClick={() => onNavigate({ view: 'cobrar', sesionId })}
            className="flex min-h-[44px] items-center gap-2 rounded-xl border border-[#DCE4E0] bg-white px-4 text-sm font-semibold text-[#0D7A63] hover:bg-[#F3F8F6] dark:border-[#2A3F38] dark:bg-[#192823] dark:text-emerald-400"
          >
            <Check className="h-4 w-4" />
            Ir a cobrar cuotas
          </button>
        )}

        <p className="w-full text-xs text-[#6B7E77] dark:text-[#869C94] sm:ml-auto sm:w-auto">
          {canEditOrder
            ? 'Puedes intercambiar posiciones manualmente antes de guardar.'
            : 'El sorteo está bloqueado porque ya existen entregas registradas.'}
        </p>
      </div>

      {/* Results list */}
      {rows.length === 0 ? (
        <div className="rounded-2xl border border-[#E2E8E5] bg-white p-8 text-center text-sm text-[#546660] dark:border-[#21312B] dark:bg-[#13201C] dark:text-[#98ADA6]">
          Pulsa &quot;Realizar sorteo&quot; para asignar los números y fechas de entrega al azar.
        </div>
      ) : (
        <div className="divide-y divide-[#E8EEEC] overflow-hidden rounded-2xl border border-[#E2E8E5] bg-white dark:divide-[#21312B] dark:border-[#21312B] dark:bg-[#13201C]">
          {rows.map((row, idx) => (
            <div
              key={`${row.numero}-${row.sesion_participante_id}`}
              className="flex min-h-[64px] items-center justify-between gap-3 px-4 py-3"
            >
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E8F4F1] font-mono text-sm font-bold text-[#0D7A63] tabular-nums dark:bg-[#143029] dark:text-emerald-400">
                  {row.numero}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-[#11211C] dark:text-[#ECF2F0]">
                    {row.nombre}
                    {row.cupo_etiqueta && (
                      <span className="ml-1.5 text-xs font-normal text-[#6B7E77] dark:text-[#869C94]">
                        ({row.cupo_etiqueta})
                      </span>
                    )}
                  </p>
                  <p className="font-mono text-xs text-[#546660] tabular-nums dark:text-[#98ADA6]">
                    Entrega: {formatDateCompact(row.fecha)}
                  </p>
                </div>
              </div>

              {canEditOrder && !animating && (
                <div className="flex shrink-0 items-center gap-1">
                  <select
                    value={row.numero}
                    onChange={(e) => moveToPosition(idx, Number(e.target.value))}
                    aria-label={`Cambiar turno de ${row.nombre}`}
                    className="h-9 rounded-lg border border-[#DCE4E0] bg-[#F8FAF9] px-2 font-mono text-xs font-semibold text-[#11211C] dark:border-[#2A3F38] dark:bg-[#0F1916] dark:text-[#ECF2F0]"
                  >
                    {rows.map((opt) => (
                      <option key={opt.numero} value={opt.numero}>
                        #{opt.numero}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => swapRows(idx, idx - 1)}
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-[#3B4E48] hover:bg-[#EFF4F2] disabled:opacity-30 dark:text-[#BDD0C9] dark:hover:bg-[#1B2C26]"
                    aria-label="Subir posición"
                  >
                    <ArrowUp className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === rows.length - 1}
                    onClick={() => swapRows(idx, idx + 1)}
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-[#3B4E48] hover:bg-[#EFF4F2] disabled:opacity-30 dark:text-[#BDD0C9] dark:hover:bg-[#1B2C26]"
                    aria-label="Bajar posición"
                  >
                    <ArrowDown className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
