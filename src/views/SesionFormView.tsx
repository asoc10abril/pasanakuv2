import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, Plus, Trash2, Upload, Users, X } from 'lucide-react';
import { CONFIG_DEFAULT, db } from '../db/database';
import {
  formatDateCompact,
  formatMoney,
  generateScheduleDates,
  intervaloLabel,
  todayISO,
} from '../utils/format';
import { compressQrImage } from '../utils/image';
import { useToast } from '../components/ui/Toast';
import type { AppRoute } from './HomeView';

interface SesionFormViewProps {
  sesionId?: number;
  onNavigate: (route: AppRoute) => void;
}

interface SlotItem {
  key: string;
  participante_id: number;
  nombre: string;
}

export const SesionFormView: React.FC<SesionFormViewProps> = ({ sesionId, onNavigate }) => {
  const { showToast } = useToast();
  const modos = useLiveQuery(() => db.modos.toArray(), []) ?? [];
  const participantes = useLiveQuery(() => db.participantes.orderBy('nombre').toArray(), []) ?? [];
  const config = useLiveQuery(() => db.configuracion.get('app'), []) ?? CONFIG_DEFAULT;

  const [nombreSesion, setNombreSesion] = useState('');
  const [fechaInicio, setFechaInicio] = useState(todayISO());
  const [cuota, setCuota] = useState('');
  const [modoId, setModoId] = useState<number>(0);
  const [notas, setNotas] = useState('');
  const [qrCobro, setQrCobro] = useState<string | undefined>(undefined);
  const [slots, setSlots] = useState<SlotItem[]>([]);
  const [selectedParticipanteId, setSelectedParticipanteId] = useState('');
  const [cantidadCupos, setCantidadCupos] = useState(1);
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(!sesionId);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!modoId && modos.length > 0) {
      const mensual = modos.find((m) => m.nombre.toLowerCase() === 'mensual');
      setModoId((mensual ?? modos[0]).id as number);
    }
  }, [modos, modoId]);

  useEffect(() => {
    if (!sesionId) return;
    let active = true;
    (async () => {
      const sesion = await db.sesiones.get(sesionId);
      if (!sesion || !active) return;
      const sp = await db.sesionParticipantes.where('sesion_id').equals(sesionId).toArray();
      const parts = await db.participantes.toArray();
      const partMap = new Map(parts.map((p) => [p.id as number, p.nombre]));
      setNombreSesion(sesion.nombre_sesion);
      setFechaInicio(sesion.fecha_inicio);
      setCuota(String(sesion.cuota));
      setModoId(sesion.modo_id);
      setNotas(sesion.notas ?? '');
      setQrCobro(sesion.qrcobroDataUrl);
      setSlots(
        sp.map((item, idx) => ({
          key: `${item.id ?? idx}-${item.participante_id}`,
          participante_id: item.participante_id,
          nombre: partMap.get(item.participante_id) ?? 'Participante',
        })),
      );
      setLoaded(true);
    })();
    return () => {
      active = false;
    };
  }, [sesionId]);

  const selectedModo = useMemo(
    () => modos.find((m) => m.id === Number(modoId)),
    [modos, modoId],
  );

  const previewFechas = useMemo(() => {
    if (!selectedModo || !fechaInicio || slots.length === 0) return [];
    return generateScheduleDates(fechaInicio, slots.length, selectedModo);
  }, [selectedModo, fechaInicio, slots.length]);

  const activos = useMemo(() => participantes.filter((p) => p.estado), [participantes]);

  const addParticipante = () => {
    const pid = Number(selectedParticipanteId);
    const persona = participantes.find((p) => p.id === pid);
    if (!persona) {
      showToast('Selecciona un participante.', 'error');
      return;
    }
    const qty = Math.max(1, Math.min(20, Number(cantidadCupos) || 1));
    const nuevos: SlotItem[] = Array.from({ length: qty }, (_, i) => ({
      key: `${Date.now()}-${Math.random()}-${i}`,
      participante_id: persona.id as number,
      nombre: persona.nombre,
    }));
    setSlots((prev) => [...prev, ...nuevos]);
    setSelectedParticipanteId('');
    setCantidadCupos(1);
  };

  const addTodosActivos = () => {
    if (activos.length === 0) {
      showToast('No hay participantes activos registrados.', 'error');
      return;
    }
    setSlots(
      activos.map((p, i) => ({
        key: `${Date.now()}-${i}-${p.id}`,
        participante_id: p.id as number,
        nombre: p.nombre,
      })),
    );
    showToast(`Se agregaron ${activos.length} participantes activos.`, 'info');
  };

  const removeSlot = (index: number) => {
    setSlots((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleQrFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressQrImage(file);
      setQrCobro(compressed);
      showToast('QR de cobro cargado.', 'info');
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericCuota = Number(cuota);
    if (!nombreSesion.trim()) {
      showToast('Ingresa el nombre de la sesión.', 'error');
      return;
    }
    if (!fechaInicio) {
      showToast('Selecciona la fecha de inicio.', 'error');
      return;
    }
    if (!Number.isFinite(numericCuota) || numericCuota <= 0) {
      showToast('Ingresa un monto de cuota mayor a 0.', 'error');
      return;
    }
    if (!selectedModo) {
      showToast('Selecciona la frecuencia / modo.', 'error');
      return;
    }
    if (slots.length < 2) {
      showToast('Agrega al menos 2 cupos para crear la sesión.', 'error');
      return;
    }

    setSaving(true);
    try {
      const fechas = generateScheduleDates(fechaInicio, slots.length, selectedModo);
      const now = new Date().toISOString();

      // Label repeated cupos automatically (e.g., "Cupo 1", "Cupo 2")
      const totalByPerson = new Map<number, number>();
      for (const s of slots) {
        totalByPerson.set(s.participante_id, (totalByPerson.get(s.participante_id) || 0) + 1);
      }
      const seenByPerson = new Map<number, number>();
      const preparedSlots = slots.map((s) => {
        const count = totalByPerson.get(s.participante_id) || 1;
        const curr = (seenByPerson.get(s.participante_id) || 0) + 1;
        seenByPerson.set(s.participante_id, curr);
        return {
          participante_id: s.participante_id,
          cupo_etiqueta: count > 1 ? `Cupo ${curr}` : undefined,
        };
      });

      await db.transaction(
        'rw',
        [db.sesiones, db.sesionParticipantes, db.sesionCronogramas],
        async () => {
          let targetId = sesionId;
          if (targetId) {
            await db.sesiones.update(targetId, {
              nombre_sesion: nombreSesion.trim(),
              fecha_inicio: fechaInicio,
              cuota: numericCuota,
              modo_id: selectedModo.id as number,
              qrcobroDataUrl: qrCobro,
              notas: notas.trim() || undefined,
              updatedAt: now,
            });
            await db.sesionParticipantes.where('sesion_id').equals(targetId).delete();
            await db.sesionCronogramas.where('sesion_id').equals(targetId).delete();
          } else {
            targetId = (await db.sesiones.add({
              nombre_sesion: nombreSesion.trim(),
              fecha_inicio: fechaInicio,
              cuota: numericCuota,
              modo_id: selectedModo.id as number,
              qrcobroDataUrl: qrCobro,
              notas: notas.trim() || undefined,
              estado: 'CREADO',
              createdAt: now,
              updatedAt: now,
            })) as number;
          }

          await db.sesionParticipantes.bulkAdd(
            preparedSlots.map((p) => ({
              sesion_id: targetId!,
              participante_id: p.participante_id,
              sesioncronograma_id: null,
              cupo_etiqueta: p.cupo_etiqueta,
            })),
          );

          await db.sesionCronogramas.bulkAdd(
            fechas.map((fecha, idx) => ({
              sesion_id: targetId!,
              numero: idx + 1,
              fecha,
              monto_entregado: 0,
              procesado: false,
            })),
          );
        },
      );

      showToast(sesionId ? 'Sesión actualizada.' : 'Sesión creada correctamente.');
      onNavigate({ view: 'sesiones' });
    } catch {
      showToast('Error al guardar la sesión.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const pozoEstimado = (Number(cuota) || 0) * slots.length;

  if (!loaded) {
    return (
      <div className="p-8 text-center text-sm text-[#546660] dark:text-[#98ADA6]">
        Cargando sesión...
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => onNavigate({ view: 'sesiones' })}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#DCE4E0] bg-white text-[#11211C] hover:bg-[#F3F6F5] dark:border-[#243630] dark:bg-[#13201C] dark:text-[#ECF2F0]"
          aria-label="Volver a sesiones"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#11211C] dark:text-[#ECF2F0]">
            {sesionId ? 'Editar sesión' : 'Nueva sesión'}
          </h1>
          <p className="text-sm text-[#546660] dark:text-[#98ADA6]">
            Configura los montos, frecuencia y cupos participantes.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          {/* Datos principales */}
          <div className="space-y-4 rounded-2xl border border-[#E2E8E5] bg-white p-5 dark:border-[#21312B] dark:bg-[#13201C]">
            <h2 className="text-base font-bold text-[#11211C] dark:text-[#ECF2F0]">
              Datos generales
            </h2>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#3B4E48] dark:text-[#C4D5CF]">
                Nombre de la sesión
              </label>
              <input
                type="text"
                required
                value={nombreSesion}
                onChange={(e) => setNombreSesion(e.target.value)}
                placeholder="Ej. Pasanaku Familia 2027"
                className="min-h-[44px] w-full rounded-xl border border-[#DCE4E0] bg-white px-3.5 text-sm text-[#11211C] outline-none focus:border-[#0D7A63] dark:border-[#2A3F38] dark:bg-[#0F1916] dark:text-[#ECF2F0]"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#3B4E48] dark:text-[#C4D5CF]">
                  Fecha de inicio
                </label>
                <input
                  type="date"
                  required
                  value={fechaInicio}
                  onChange={(e) => setFechaInicio(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-[#DCE4E0] bg-white px-3.5 text-sm text-[#11211C] outline-none focus:border-[#0D7A63] dark:border-[#2A3F38] dark:bg-[#0F1916] dark:text-[#ECF2F0]"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#3B4E48] dark:text-[#C4D5CF]">
                  Cuota por turno ({config.moneda})
                </label>
                <input
                  type="number"
                  required
                  min="0.01"
                  step="0.01"
                  value={cuota}
                  onChange={(e) => setCuota(e.target.value)}
                  placeholder="200"
                  className="min-h-[44px] w-full rounded-xl border border-[#DCE4E0] bg-white px-3.5 font-mono text-sm text-[#11211C] tabular-nums outline-none focus:border-[#0D7A63] dark:border-[#2A3F38] dark:bg-[#0F1916] dark:text-[#ECF2F0]"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#3B4E48] dark:text-[#C4D5CF]">
                  Frecuencia
                </label>
                <select
                  value={modoId}
                  onChange={(e) => setModoId(Number(e.target.value))}
                  className="min-h-[44px] w-full rounded-xl border border-[#DCE4E0] bg-white px-3 text-sm text-[#11211C] outline-none focus:border-[#0D7A63] dark:border-[#2A3F38] dark:bg-[#0F1916] dark:text-[#ECF2F0]"
                >
                  {modos.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.nombre} ({intervaloLabel(m.intervalo, m.cantidad_intervalo)})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#3B4E48] dark:text-[#C4D5CF]">
                QR de cobro de la sesión (opcional)
              </label>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleQrFile}
                className="hidden"
              />
              {qrCobro ? (
                <div className="flex items-center gap-3 rounded-xl border border-[#DCE4E0] p-2.5 dark:border-[#2A3F38]">
                  <img
                    src={qrCobro}
                    alt="QR de cobro"
                    className="h-16 w-16 rounded-lg bg-white object-contain p-1 ring-1 ring-[#E2E8E5]"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-[#11211C] dark:text-[#ECF2F0]">
                      QR de cobro adjuntado
                    </p>
                    <div className="mt-1.5 flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="text-xs font-semibold text-[#0D7A63] hover:underline dark:text-emerald-400"
                      >
                        Cambiar imagen
                      </button>
                      <button
                        type="button"
                        onClick={() => setQrCobro(undefined)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-rose-700 hover:underline dark:text-rose-400"
                      >
                        <X className="h-3 w-3" />
                        Quitar
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[#B7C7C0] bg-[#F8FAF9] px-4 text-sm font-medium text-[#3B4E48] hover:bg-[#EFF4F2] dark:border-[#314A41] dark:bg-[#0F1916] dark:text-[#BDD0C9]"
                >
                  <Upload className="h-4 w-4" />
                  Subir QR para cobrar cuotas
                </button>
              )}
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#3B4E48] dark:text-[#C4D5CF]">
                Notas (opcional)
              </label>
              <textarea
                rows={2}
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                placeholder="Reglas del grupo, fecha límite de pago, etc."
                className="w-full rounded-xl border border-[#DCE4E0] bg-white px-3.5 py-2.5 text-sm text-[#11211C] outline-none focus:border-[#0D7A63] dark:border-[#2A3F38] dark:bg-[#0F1916] dark:text-[#ECF2F0]"
              />
            </div>
          </div>

          {/* Participantes / Cupos */}
          <div className="space-y-4 rounded-2xl border border-[#E2E8E5] bg-white p-5 dark:border-[#21312B] dark:bg-[#13201C]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#11211C] dark:text-[#ECF2F0]">
                Participantes y cupos ({slots.length})
              </h2>
              <button
                type="button"
                onClick={addTodosActivos}
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#DCE4E0] bg-white px-3 text-xs font-semibold text-[#0D7A63] hover:bg-[#F3F8F6] dark:border-[#2A3F38] dark:bg-[#192823] dark:text-emerald-400"
              >
                <Users className="h-3.5 w-3.5" />
                Agregar todos ({activos.length})
              </button>
            </div>

            {participantes.length === 0 ? (
              <div className="rounded-xl bg-[#F6F8F7] p-4 text-sm text-[#546660] dark:bg-[#0F1916] dark:text-[#98ADA6]">
                Aún no tienes participantes registrados. Ve a la pestaña{' '}
                <button
                  type="button"
                  onClick={() => onNavigate({ view: 'participantes' })}
                  className="font-semibold text-[#0D7A63] underline dark:text-emerald-400"
                >
                  Participantes
                </button>{' '}
                para añadir personas primero.
              </div>
            ) : (
              <div className="flex flex-col gap-2 sm:flex-row">
                <select
                  value={selectedParticipanteId}
                  onChange={(e) => setSelectedParticipanteId(e.target.value)}
                  className="min-h-[44px] flex-1 rounded-xl border border-[#DCE4E0] bg-white px-3 text-sm text-[#11211C] outline-none focus:border-[#0D7A63] dark:border-[#2A3F38] dark:bg-[#0F1916] dark:text-[#ECF2F0]"
                >
                  <option value="">Selecciona un participante...</option>
                  {activos.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nombre} ({p.celular})
                    </option>
                  ))}
                </select>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={cantidadCupos}
                    onChange={(e) => setCantidadCupos(Number(e.target.value))}
                    aria-label="Cantidad de cupos"
                    className="min-h-[44px] w-20 rounded-xl border border-[#DCE4E0] bg-white px-3 text-center font-mono text-sm text-[#11211C] tabular-nums outline-none focus:border-[#0D7A63] dark:border-[#2A3F38] dark:bg-[#0F1916] dark:text-[#ECF2F0]"
                    title="Cantidad de números / cupos"
                  />
                  <button
                    type="button"
                    onClick={addParticipante}
                    className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[#0D7A63] px-4 text-sm font-semibold text-white hover:bg-[#0A624F] sm:flex-none"
                  >
                    <Plus className="h-4 w-4" />
                    Agregar
                  </button>
                </div>
              </div>
            )}

            {slots.length > 0 && (
              <ul className="divide-y divide-[#EDF1EF] overflow-hidden rounded-xl border border-[#E8EEEC] dark:divide-[#1E2E28] dark:border-[#21312B]">
                {slots.map((slot, idx) => (
                  <li
                    key={slot.key}
                    className="flex min-h-[48px] items-center justify-between gap-3 px-3.5 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="font-mono text-xs font-semibold text-[#6B7E77] tabular-nums">
                        #{idx + 1}
                      </span>
                      <span className="truncate text-sm font-medium text-[#11211C] dark:text-[#ECF2F0]">
                        {slot.nombre}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeSlot(idx)}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-rose-700 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                      aria-label={`Quitar a ${slot.nombre}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Summary & Schedule preview */}
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#E2E8E5] bg-white p-5 dark:border-[#21312B] dark:bg-[#13201C]">
            <h2 className="text-base font-bold text-[#11211C] dark:text-[#ECF2F0]">
              Resumen del ciclo
            </h2>
            <dl className="mt-4 space-y-2.5 text-sm">
              <div className="flex justify-between">
                <dt className="text-[#546660] dark:text-[#98ADA6]">Total cupos</dt>
                <dd className="font-mono font-semibold text-[#11211C] tabular-nums dark:text-[#ECF2F0]">
                  {slots.length}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#546660] dark:text-[#98ADA6]">Cuota individual</dt>
                <dd className="font-mono font-semibold text-[#11211C] tabular-nums dark:text-[#ECF2F0]">
                  {formatMoney(Number(cuota) || 0, config.moneda)}
                </dd>
              </div>
              <div className="flex justify-between border-t border-[#EDF1EF] pt-2.5 dark:border-[#1E2E28]">
                <dt className="font-semibold text-[#11211C] dark:text-[#ECF2F0]">
                  Pozo por turno
                </dt>
                <dd className="font-mono text-base font-bold text-[#0D7A63] tabular-nums dark:text-emerald-400">
                  {formatMoney(pozoEstimado, config.moneda)}
                </dd>
              </div>
              {previewFechas.length > 0 && (
                <div className="flex justify-between">
                  <dt className="text-[#546660] dark:text-[#98ADA6]">Última fecha</dt>
                  <dd className="font-mono text-xs font-medium text-[#11211C] tabular-nums dark:text-[#ECF2F0]">
                    {formatDateCompact(previewFechas[previewFechas.length - 1])}
                  </dd>
                </div>
              )}
            </dl>

            <button
              type="submit"
              disabled={saving}
              className="mt-5 flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[#0D7A63] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#0A624F] disabled:opacity-60"
            >
              {saving ? 'Guardando...' : sesionId ? 'Guardar cambios' : 'Crear sesión'}
            </button>
          </div>

          {previewFechas.length > 0 && (
            <div className="rounded-2xl border border-[#E2E8E5] bg-white p-5 dark:border-[#21312B] dark:bg-[#13201C]">
              <h3 className="text-sm font-bold text-[#11211C] dark:text-[#ECF2F0]">
                Fechas generadas
              </h3>
              <ul className="mt-3 max-h-64 divide-y divide-[#EDF1EF] overflow-y-auto text-xs dark:divide-[#1E2E28]">
                {previewFechas.map((f, idx) => (
                  <li key={idx} className="flex justify-between py-2">
                    <span className="text-[#546660] dark:text-[#98ADA6]">Turno {idx + 1}</span>
                    <span className="font-mono font-medium text-[#11211C] tabular-nums dark:text-[#ECF2F0]">
                      {formatDateCompact(f)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </form>
  );
};
