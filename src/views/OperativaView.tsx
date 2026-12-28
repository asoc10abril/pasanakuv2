import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowLeft,
  Download,
  FileText,
  MessageCircle,
  Printer,
  QrCode,
  Share2,
} from 'lucide-react';
import { CONFIG_DEFAULT, db } from '../db/database';
import type { SesionCronograma } from '../db/types';
import {
  estadoSesionLabel,
  formatDateCompact,
  formatMoney,
  todayISO,
} from '../utils/format';
import { downloadFile } from '../utils/image';
import { buildWhatsAppUrl, shareContent } from '../utils/share';
import { Modal } from '../components/ui/Modal';
import { QrViewerModal } from '../components/ui/QrViewerModal';
import { useToast } from '../components/ui/Toast';
import type { AppRoute } from './HomeView';

interface OperativaViewProps {
  sesionId: number;
  onNavigate: (route: AppRoute) => void;
}

export const OperativaView: React.FC<OperativaViewProps> = ({ sesionId, onNavigate }) => {
  const { showToast } = useToast();
  const sesion = useLiveQuery(() => db.sesiones.get(sesionId), [sesionId]);
  const modos = useLiveQuery(() => db.modos.toArray(), []) ?? [];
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
  const pagos =
    useLiveQuery(
      () => db.pagosCuotas.where('sesion_id').equals(sesionId).toArray(),
      [sesionId],
    ) ?? [];
  const config = useLiveQuery(() => db.configuracion.get('app'), []) ?? CONFIG_DEFAULT;

  const [mostrarReporte, setMostrarReporte] = useState(false);
  const [qrViewer, setQrViewer] = useState<{ title: string; subtitle?: string; src: string } | null>(
    null,
  );
  const [entregaTarget, setEntregaTarget] = useState<{
    cronograma: SesionCronograma;
    nombre: string;
  } | null>(null);
  const [montoEntrega, setMontoEntrega] = useState('');
  const [fechaEntrega, setFechaEntrega] = useState(todayISO());
  const [observaciones, setObservaciones] = useState('');
  const [saving, setSaving] = useState(false);

  const partMap = useMemo(
    () => new Map(participantes.map((p) => [p.id as number, p])),
    [participantes],
  );

  const pozo = useMemo(() => {
    if (!sesion) return 0;
    return sesionParticipantes.length * sesion.cuota;
  }, [sesion, sesionParticipantes]);

  const rows = useMemo(() => {
    return cronogramas.map((c) => {
      const sp = sesionParticipantes.find((x) => x.sesioncronograma_id === c.id);
      const persona = sp ? partMap.get(sp.participante_id) : undefined;
      const recaudadoTurno = pagos
        .filter((p) => p.cronograma_id === c.id && (p.estado === 'PAGADO' || p.estado === 'PARCIAL'))
        .reduce((acc, p) => acc + (p.monto_pagado || 0), 0);
      return {
        cronograma: c,
        sp,
        persona,
        recaudadoTurno,
      };
    });
  }, [cronogramas, sesionParticipantes, partMap, pagos]);

  const totalEntregado = useMemo(
    () => cronogramas.reduce((acc, c) => acc + (c.procesado ? c.monto_entregado || 0 : 0), 0),
    [cronogramas],
  );
  const entregadasCount = cronogramas.filter((c) => c.procesado).length;
  const modoNombre = modos.find((m) => m.id === sesion?.modo_id)?.nombre ?? 'Personalizado';

  const openEntrega = (cronograma: SesionCronograma, nombre: string) => {
    setEntregaTarget({ cronograma, nombre });
    setMontoEntrega(String(pozo));
    setFechaEntrega(todayISO());
    setObservaciones('');
  };

  const confirmEntrega = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!entregaTarget?.cronograma.id || !sesion) return;
    const monto = Number(montoEntrega);
    if (!Number.isFinite(monto) || monto <= 0) {
      showToast('Ingresa un monto válido.', 'error');
      return;
    }

    setSaving(true);
    try {
      await db.transaction('rw', [db.sesionCronogramas, db.sesiones], async () => {
        await db.sesionCronogramas.update(entregaTarget.cronograma.id!, {
          monto_entregado: monto,
          fecha_pago: fechaEntrega,
          observaciones: observaciones.trim() || undefined,
          procesado: true,
        });

        const pendientes = await db.sesionCronogramas
          .where('sesion_id')
          .equals(sesionId)
          .filter((c) => !c.procesado)
          .count();

        if (pendientes === 0) {
          await db.sesiones.update(sesionId, {
            estado: 'FINALIZADO',
            fecha_fin: fechaEntrega,
            updatedAt: new Date().toISOString(),
          });
        } else {
          await db.sesiones.update(sesionId, {
            estado: 'EN_PROGRESO',
            updatedAt: new Date().toISOString(),
          });
        }
      });
      showToast('Entrega registrada con éxito.');
      setEntregaTarget(null);
    } catch {
      showToast('No se pudo registrar la entrega.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const exportCsv = () => {
    if (!sesion) return;
    const header = ['Nro', 'Participante', 'Celular', 'Fecha Programada', 'Estado', 'Fecha Pago', 'Monto Entregado', 'Observaciones'];
    const lines = rows.map((r) => [
      r.cronograma.numero,
      `"${(r.persona?.nombre ?? 'Sin asignar').replace(/"/g, '""')}"`,
      `"${r.persona?.celular ?? ''}"`,
      r.cronograma.fecha,
      r.cronograma.procesado ? 'Entregado' : 'Pendiente',
      r.cronograma.fecha_pago ?? '',
      r.cronograma.procesado ? r.cronograma.monto_entregado.toFixed(2) : pozo.toFixed(2),
      `"${(r.cronograma.observaciones ?? '').replace(/"/g, '""')}"`,
    ]);
    const csv = [header.join(','), ...lines.map((l) => l.join(','))].join('\n');
    const filename = `pasanaku-${sesion.nombre_sesion.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`;
    downloadFile(csv, filename, 'text/csv;charset=utf-8;');
    showToast('Reporte CSV descargado.');
  };

  const handleShareReport = async () => {
    if (!sesion) return;
    const text = [
      `*REPORTE - ${sesion.nombre_sesion}*`,
      `Estado: ${estadoSesionLabel(sesion.estado)} · Frecuencia: ${modoNombre}`,
      `Entregas: ${entregadasCount}/${cronogramas.length} · Total entregado: ${formatMoney(totalEntregado, config.moneda)}`,
      '',
      ...rows.map(
        (r) =>
          `${r.cronograma.numero}. ${r.persona?.nombre ?? 'Sin asignar'} — ${
            r.cronograma.procesado
              ? `Entregado ${formatMoney(r.cronograma.monto_entregado, config.moneda)} (${formatDateCompact(r.cronograma.fecha_pago)})`
              : `Pendiente (${formatDateCompact(r.cronograma.fecha)})`
          }`,
      ),
    ].join('\n');

    const res = await shareContent({ title: `Reporte ${sesion.nombre_sesion}`, text });
    if (res === 'copied') {
      showToast('Resumen copiado al portapapeles.', 'info');
    }
  };

  if (!sesion) {
    return (
      <div className="p-8 text-center text-sm text-[#546660] dark:text-[#98ADA6]">
        Cargando operativa...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 no-print">
        <div className="flex min-w-0 items-center gap-3">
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
              Operativa y entregas
            </h1>
            <p className="truncate text-sm text-[#546660] dark:text-[#98ADA6]">
              {sesion.nombre_sesion} · {entregadasCount}/{cronogramas.length} entregados
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMostrarReporte((prev) => !prev)}
          className="flex min-h-[44px] items-center gap-2 rounded-xl border border-[#DCE4E0] bg-white px-4 text-xs font-semibold text-[#11211C] hover:bg-[#F3F6F5] dark:border-[#243630] dark:bg-[#13201C] dark:text-[#ECF2F0]"
        >
          <FileText className="h-4 w-4" />
          {mostrarReporte ? 'Ocultar reporte' : 'Ver reporte'}
        </button>
      </div>

      {/* Report panel */}
      {mostrarReporte && (
        <div className="rounded-2xl border border-[#E2E8E5] bg-white p-5 dark:border-[#21312B] dark:bg-[#13201C]">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EDF1EF] pb-4 dark:border-[#1E2E28]">
            <div>
              <h2 className="text-lg font-bold text-[#11211C] dark:text-[#ECF2F0]">
                Reporte: {sesion.nombre_sesion}
              </h2>
              <p className="mt-1 text-xs text-[#546660] dark:text-[#98ADA6]">
                {estadoSesionLabel(sesion.estado)} · {modoNombre} · Inicio{' '}
                {formatDateCompact(sesion.fecha_inicio)}
                {sesion.fecha_fin ? ` · Fin ${formatDateCompact(sesion.fecha_fin)}` : ''}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 no-print">
              <button
                type="button"
                onClick={exportCsv}
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#DCE4E0] bg-white px-3 text-xs font-semibold text-[#11211C] hover:bg-[#F3F6F5] dark:border-[#2A3F38] dark:bg-[#192823] dark:text-[#ECF2F0]"
              >
                <Download className="h-3.5 w-3.5" />
                CSV
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#DCE4E0] bg-white px-3 text-xs font-semibold text-[#11211C] hover:bg-[#F3F6F5] dark:border-[#2A3F38] dark:bg-[#192823] dark:text-[#ECF2F0]"
              >
                <Printer className="h-3.5 w-3.5" />
                Imprimir
              </button>
              <button
                type="button"
                onClick={handleShareReport}
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0D7A63] px-3 text-xs font-semibold text-white hover:bg-[#0A624F]"
              >
                <Share2 className="h-3.5 w-3.5" />
                Compartir
              </button>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <p className="text-xs text-[#6B7E77] dark:text-[#869C94]">Cupos</p>
              <p className="mt-0.5 font-mono text-lg font-bold tabular-nums">
                {sesionParticipantes.length}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#6B7E77] dark:text-[#869C94]">Cuota</p>
              <p className="mt-0.5 font-mono text-lg font-bold tabular-nums">
                {formatMoney(sesion.cuota, config.moneda)}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#6B7E77] dark:text-[#869C94]">Pozo por turno</p>
              <p className="mt-0.5 font-mono text-lg font-bold tabular-nums">
                {formatMoney(pozo, config.moneda)}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#6B7E77] dark:text-[#869C94]">Total entregado</p>
              <p className="mt-0.5 font-mono text-lg font-bold text-[#0D7A63] tabular-nums dark:text-emerald-400">
                {formatMoney(totalEntregado, config.moneda)}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Payout Schedule */}
      <div className="divide-y divide-[#E8EEEC] overflow-hidden rounded-2xl border border-[#E2E8E5] bg-white dark:divide-[#21312B] dark:border-[#21312B] dark:bg-[#13201C]">
        {rows.map(({ cronograma, sp, persona, recaudadoTurno }) => {
          const delivered = cronograma.procesado;
          const winnerMessage = persona
            ? [
                `Hola *${persona.nombre}*,`,
                '',
                `Te confirmamos que tu pasanaku Nro. *${cronograma.numero}* ha sido entregado.`,
                `*Monto entregado:* ${formatMoney(cronograma.monto_entregado, config.moneda)}`,
                `*Fecha:* ${formatDateCompact(cronograma.fecha_pago)}`,
                `*Sesión:* ${sesion.nombre_sesion}`,
                cronograma.observaciones ? `Obs.: ${cronograma.observaciones}` : '',
                '',
                '¡Felicidades!',
              ]
                .filter(Boolean)
                .join('\n')
            : '';

          return (
            <div key={cronograma.id} className="p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-center gap-3">
                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl font-mono text-sm font-bold tabular-nums ${
                      delivered
                        ? 'bg-[#E8F4F1] text-[#0D7A63] dark:bg-[#143029] dark:text-emerald-400'
                        : 'bg-[#F3F5F4] text-[#4E615B] dark:bg-[#1B2A25] dark:text-[#A9BCB5]'
                    }`}
                  >
                    {cronograma.numero}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-[#11211C] dark:text-[#ECF2F0]">
                      {persona?.nombre ?? 'Sin asignar'}
                      {sp?.cupo_etiqueta && (
                        <span className="ml-1.5 text-xs font-normal text-[#6B7E77] dark:text-[#869C94]">
                          ({sp.cupo_etiqueta})
                        </span>
                      )}
                    </p>
                    <p className="mt-0.5 text-xs text-[#546660] dark:text-[#98ADA6]">
                      <span
                        className={
                          delivered
                            ? 'font-semibold text-[#0D7A63] dark:text-emerald-400'
                            : 'font-semibold text-amber-700 dark:text-amber-400'
                        }
                      >
                        {delivered ? 'Entregado' : 'Pendiente'}
                      </span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {formatDateCompact(delivered ? cronograma.fecha_pago : cronograma.fecha)}
                      </span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {formatMoney(delivered ? cronograma.monto_entregado : pozo, config.moneda)}
                      </span>
                    </p>
                    {!delivered && recaudadoTurno > 0 && (
                      <p className="mt-0.5 text-[11px] text-[#0D7A63] tabular-nums dark:text-emerald-400">
                        Cobrado en este turno: {formatMoney(recaudadoTurno, config.moneda)}
                      </p>
                    )}
                    {cronograma.observaciones && (
                      <p className="mt-0.5 text-xs text-[#6B7E77] dark:text-[#869C94]">
                        {cronograma.observaciones}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2 no-print">
                  {persona?.qrDataUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        setQrViewer({
                          title: persona.nombre,
                          subtitle: `Turno #${cronograma.numero} · ${formatMoney(pozo, config.moneda)}`,
                          src: persona.qrDataUrl!,
                        })
                      }
                      className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#DCE4E0] bg-white text-[#0D7A63] hover:bg-[#F3F8F6] dark:border-[#2A3F38] dark:bg-[#192823] dark:text-emerald-400"
                      title="Ver QR del participante"
                      aria-label={`Ver QR de ${persona.nombre}`}
                    >
                      <QrCode className="h-4 w-4" />
                    </button>
                  )}

                  {delivered ? (
                    persona && (
                      <a
                        href={buildWhatsAppUrl(persona.celular, winnerMessage, config.codigoPais)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#E7F5EF] px-3.5 text-xs font-semibold text-[#0D7A63] hover:bg-[#D4ECE2] dark:bg-[#143029] dark:text-emerald-400"
                      >
                        <MessageCircle className="h-4 w-4" />
                        Notificar
                      </a>
                    )
                  ) : (
                    <button
                      type="button"
                      onClick={() => openEntrega(cronograma, persona?.nombre ?? 'Participante')}
                      className="flex min-h-[42px] items-center justify-center rounded-xl bg-[#0D7A63] px-4 text-xs font-semibold text-white hover:bg-[#0A624F]"
                    >
                      Entregar
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Payout modal */}
      <Modal
        open={!!entregaTarget}
        title="Registrar entrega"
        subtitle={
          entregaTarget
            ? `Turno #${entregaTarget.cronograma.numero} — ${entregaTarget.nombre}`
            : undefined
        }
        onClose={() => setEntregaTarget(null)}
        maxWidthClass="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setEntregaTarget(null)}
              className="min-h-[44px] rounded-xl px-4 py-2 text-sm font-medium text-[#3B4E48] hover:bg-[#EEF2F0] dark:text-[#BDD0C9] dark:hover:bg-[#1B2C26]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="form-entrega"
              disabled={saving}
              className="min-h-[44px] rounded-xl bg-[#0D7A63] px-5 py-2 text-sm font-semibold text-white hover:bg-[#0A624F] disabled:opacity-60"
            >
              {saving ? 'Guardando...' : 'Confirmar entrega'}
            </button>
          </>
        }
      >
        <form id="form-entrega" onSubmit={confirmEntrega} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#3B4E48] dark:text-[#C4D5CF]">
                Monto entregado ({config.moneda})
              </label>
              <input
                type="number"
                required
                min="0.01"
                step="0.01"
                value={montoEntrega}
                onChange={(e) => setMontoEntrega(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-[#DCE4E0] bg-white px-3.5 font-mono text-sm text-[#11211C] outline-none focus:border-[#0D7A63] dark:border-[#2A3F38] dark:bg-[#0F1916] dark:text-[#ECF2F0]"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#3B4E48] dark:text-[#C4D5CF]">
                Fecha de entrega
              </label>
              <input
                type="date"
                required
                value={fechaEntrega}
                onChange={(e) => setFechaEntrega(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-[#DCE4E0] bg-white px-3.5 text-sm text-[#11211C] outline-none focus:border-[#0D7A63] dark:border-[#2A3F38] dark:bg-[#0F1916] dark:text-[#ECF2F0]"
              />
            </div>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#3B4E48] dark:text-[#C4D5CF]">
              Observaciones (opcional)
            </label>
            <textarea
              rows={2}
              value={observaciones}
              onChange={(e) => setObservaciones(e.target.value)}
              placeholder="Ej. Transferido vía QR Banco Mercantil"
              className="w-full rounded-xl border border-[#DCE4E0] bg-white px-3.5 py-2.5 text-sm text-[#11211C] outline-none focus:border-[#0D7A63] dark:border-[#2A3F38] dark:bg-[#0F1916] dark:text-[#ECF2F0]"
            />
          </div>
        </form>
      </Modal>

      <QrViewerModal
        open={!!qrViewer}
        title={qrViewer?.title ?? ''}
        subtitle={qrViewer?.subtitle}
        imageDataUrl={qrViewer?.src}
        onClose={() => setQrViewer(null)}
      />
    </div>
  );
};
