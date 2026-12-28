import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  MessageCircle,
  QrCode,
  RefreshCw,
  Share2,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { CONFIG_DEFAULT, db } from '../db/database';
import type { EstadoPagoCuota, MetodoPago, PagoCuota } from '../db/types';
import { formatDateCompact, formatMoney, todayISO } from '../utils/format';
import { compressQrImage, downloadDataUrl } from '../utils/image';
import { copyImageBlobToClipboard, generateQrPaymentCard } from '../utils/qrCard';
import {
  buildProtectedQrUrl,
  createEncryptedQrToken,
  isSafeImageDataUrl,
} from '../utils/qrSecurity';
import {
  buildWhatsAppUrl,
  copyToClipboard,
  shareQrWithMessage,
} from '../utils/share';
import { Modal } from '../components/ui/Modal';
import { QrViewerModal } from '../components/ui/QrViewerModal';
import { useToast } from '../components/ui/Toast';
import type { AppRoute } from './HomeView';

interface CobrarViewProps {
  sesionId?: number;
  onNavigate: (route: AppRoute) => void;
}

export const CobrarView: React.FC<CobrarViewProps> = ({ sesionId, onNavigate }) => {
  const { showToast } = useToast();
  const sesiones = useLiveQuery(() => db.sesiones.toArray(), []) ?? [];
  const config = useLiveQuery(() => db.configuracion.get('app'), []) ?? CONFIG_DEFAULT;

  const sesionesCobrables = useMemo(
    () =>
      sesiones.filter(
        (s) =>
          s.estado === 'SORTEADO' ||
          s.estado === 'EN_PROGRESO' ||
          s.estado === 'FINALIZADO',
      ),
    [sesiones],
  );

  const [selectedSesionId, setSelectedSesionId] = useState<number | undefined>(sesionId);
  const [selectedCronogramaId, setSelectedCronogramaId] = useState<number | undefined>(undefined);
  const [showQrModal, setShowQrModal] = useState(false);
  const [editPago, setEditPago] = useState<{
    spId: number;
    nombre: string;
    existing?: PagoCuota;
  } | null>(null);
  const [pagoEstado, setPagoEstado] = useState<EstadoPagoCuota>('PAGADO');
  const [pagoMonto, setPagoMonto] = useState('');
  const [pagoMetodo, setPagoMetodo] = useState<MetodoPago>('QR');
  const [pagoFecha, setPagoFecha] = useState(todayISO());
  const [pagoNota, setPagoNota] = useState('');
  const [sendTarget, setSendTarget] = useState<{
    nombre: string;
    celular: string;
    saldo: number;
    protectedUrl: string;
    cardDataUrl?: string;
    cardBlob?: Blob;
    copiedImage: boolean;
  } | null>(null);
  const [buildingCard, setBuildingCard] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (sesionId) {
      setSelectedSesionId(sesionId);
    } else if (!selectedSesionId && sesionesCobrables.length > 0) {
      const enProgreso = sesionesCobrables.find((s) => s.estado === 'EN_PROGRESO');
      setSelectedSesionId((enProgreso ?? sesionesCobrables[0]).id);
    }
  }, [sesionId, selectedSesionId, sesionesCobrables]);

  const sesion = useMemo(
    () => sesionesCobrables.find((s) => s.id === selectedSesionId),
    [sesionesCobrables, selectedSesionId],
  );

  const cronogramas =
    useLiveQuery(
      async () =>
        selectedSesionId
          ? db.sesionCronogramas.where('sesion_id').equals(selectedSesionId).sortBy('numero')
          : [],
      [selectedSesionId],
    ) ?? [];

  const sesionParticipantes =
    useLiveQuery(
      async () =>
        selectedSesionId
          ? db.sesionParticipantes.where('sesion_id').equals(selectedSesionId).toArray()
          : [],
      [selectedSesionId],
    ) ?? [];

  const participantes = useLiveQuery(() => db.participantes.toArray(), []) ?? [];
  const pagos =
    useLiveQuery(
      async () =>
        selectedSesionId
          ? db.pagosCuotas.where('sesion_id').equals(selectedSesionId).toArray()
          : [],
      [selectedSesionId],
    ) ?? [];

  useEffect(() => {
    if (cronogramas.length === 0) {
      setSelectedCronogramaId(undefined);
      return;
    }
    const stillExists = cronogramas.some((c) => c.id === selectedCronogramaId);
    if (!stillExists) {
      const pending = cronogramas.find((c) => !c.procesado);
      setSelectedCronogramaId((pending ?? cronogramas[0]).id);
    }
  }, [cronogramas, selectedCronogramaId]);

  const partMap = useMemo(
    () => new Map(participantes.map((p) => [p.id as number, p])),
    [participantes],
  );

  const activeCronograma = useMemo(
    () => cronogramas.find((c) => c.id === selectedCronogramaId),
    [cronogramas, selectedCronogramaId],
  );

  const pagoMap = useMemo(() => {
    const map = new Map<number, PagoCuota>();
    for (const p of pagos) {
      if (p.cronograma_id === selectedCronogramaId) {
        map.set(p.sesion_participante_id, p);
      }
    }
    return map;
  }, [pagos, selectedCronogramaId]);

  const rows = useMemo(() => {
    return sesionParticipantes
      .map((sp) => {
        const persona = partMap.get(sp.participante_id);
        const pago = pagoMap.get(sp.id as number);
        return {
          sp,
          persona,
          pago,
        };
      })
      .sort((a, b) => (a.persona?.nombre ?? '').localeCompare(b.persona?.nombre ?? ''));
  }, [sesionParticipantes, partMap, pagoMap]);

  const summary = useMemo(() => {
    if (!sesion) return { esperado: 0, recaudado: 0, pagados: 0, pendientes: 0 };
    const esperado = rows.length * sesion.cuota;
    let recaudado = 0;
    let pagados = 0;
    for (const r of rows) {
      if (r.pago?.estado === 'PAGADO') {
        recaudado += r.pago.monto_pagado || sesion.cuota;
        pagados += 1;
      } else if (r.pago?.estado === 'PARCIAL') {
        recaudado += r.pago.monto_pagado || 0;
      }
    }
    return {
      esperado,
      recaudado,
      pagados,
      pendientes: Math.max(0, rows.length - pagados),
    };
  }, [rows, sesion]);

  const toggleQuickPaid = async (spId: number, current?: PagoCuota) => {
    if (!sesion || !activeCronograma?.id) return;
    const now = new Date().toISOString();
    if (current?.id) {
      if (current.estado === 'PAGADO') {
        await db.pagosCuotas.update(current.id, {
          estado: 'PENDIENTE',
          monto_pagado: 0,
          updatedAt: now,
        });
        showToast('Cuota marcada como pendiente.', 'info');
      } else {
        await db.pagosCuotas.update(current.id, {
          estado: 'PAGADO',
          monto_pagado: sesion.cuota,
          metodo: current.metodo ?? 'QR',
          fecha_pago: todayISO(),
          updatedAt: now,
        });
        showToast('Cuota registrada como pagada.');
      }
    } else {
      await db.pagosCuotas.add({
        sesion_id: sesion.id as number,
        cronograma_id: activeCronograma.id,
        sesion_participante_id: spId,
        estado: 'PAGADO',
        monto_pagado: sesion.cuota,
        metodo: 'QR',
        fecha_pago: todayISO(),
        updatedAt: now,
      });
      showToast('Cuota registrada como pagada.');
    }
  };

  const openEditPago = (spId: number, nombre: string, existing?: PagoCuota) => {
    if (!sesion) return;
    setEditPago({ spId, nombre, existing });
    setPagoEstado(existing?.estado ?? 'PAGADO');
    setPagoMonto(String(existing ? existing.monto_pagado : sesion.cuota));
    setPagoMetodo(existing?.metodo ?? 'QR');
    setPagoFecha(existing?.fecha_pago ?? todayISO());
    setPagoNota(existing?.nota ?? '');
  };

  const saveEditPago = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editPago || !sesion || !activeCronograma?.id) return;
    const numericMonto =
      pagoEstado === 'PENDIENTE' ? 0 : Math.max(0, Number(pagoMonto) || sesion.cuota);
    const now = new Date().toISOString();

    if (editPago.existing?.id) {
      await db.pagosCuotas.update(editPago.existing.id, {
        estado: pagoEstado,
        monto_pagado: numericMonto,
        metodo: pagoMetodo,
        fecha_pago: pagoFecha,
        nota: pagoNota.trim() || undefined,
        updatedAt: now,
      });
    } else {
      await db.pagosCuotas.add({
        sesion_id: sesion.id as number,
        cronograma_id: activeCronograma.id,
        sesion_participante_id: editPago.spId,
        estado: pagoEstado,
        monto_pagado: numericMonto,
        metodo: pagoMetodo,
        fecha_pago: pagoFecha,
        nota: pagoNota.trim() || undefined,
        updatedAt: now,
      });
    }
    showToast('Detalle de pago guardado.');
    setEditPago(null);
  };

  const handleUploadQr = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !sesion?.id) return;
    try {
      const compressed = await compressQrImage(file);
      await db.sesiones.update(sesion.id, {
        qrcobroDataUrl: compressed,
        updatedAt: new Date().toISOString(),
      });
      showToast('QR de cobro actualizado.');
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      e.target.value = '';
    }
  };

  const buildReminderMessage = (nombre: string, saldo: number, includeNote = true) => {
    if (!sesion || !activeCronograma) return '';
    return [
      `Hola *${nombre}*, te envío el recordatorio de pago:`,
      '',
      '*COBRO DE PASANAKU*',
      `Sesión: ${sesion.nombre_sesion}`,
      `Turno Nro.: *${activeCronograma.numero}*`,
      `Fecha: ${formatDateCompact(activeCronograma.fecha)}`,
      `Monto: *${formatMoney(saldo, config.moneda)}*`,
      includeNote && isSafeImageDataUrl(sesion.qrcobroDataUrl)
        ? 'Te adjunto el QR para realizar tu pago.'
        : '',
      '',
      'Gracias por tu puntualidad.',
    ]
      .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
      .join('\n');
  };

  const qrFileSlug = sesion
    ? sesion.nombre_sesion
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '') || 'pasanaku'
    : 'pasanaku';

  const openSendCobroModal = async (nombre: string, celular: string, saldo: number) => {
    if (!sesion?.id || !activeCronograma) return;
    setBuildingCard(true);
    setSendTarget({ nombre, celular, saldo, protectedUrl: '', copiedImage: false });

    const safeQr = isSafeImageDataUrl(sesion.qrcobroDataUrl) ? sesion.qrcobroDataUrl : undefined;

    try {
      const [{ blob, dataUrl }, token] = await Promise.all([
        generateQrPaymentCard({
          sesionNombre: sesion.nombre_sesion,
          participanteNombre: nombre,
          turnoNumero: activeCronograma.numero,
          fecha: activeCronograma.fecha,
          monto: saldo,
          moneda: config.moneda,
          qrDataUrl: safeQr,
        }),
        createEncryptedQrToken(sesion.id, {
          numero: activeCronograma.numero,
          version: sesion.qrTokenVersion ?? 1,
          ttlDays: 7,
        }).catch(() => ''),
      ]);

      const copiedImage = await copyImageBlobToClipboard(blob);
      setSendTarget({
        nombre,
        celular,
        saldo,
        cardDataUrl: dataUrl,
        cardBlob: blob,
        copiedImage,
        protectedUrl: token ? buildProtectedQrUrl(token) : '',
      });
      if (copiedImage) {
        showToast('Tarjeta QR copiada. Abre el chat del participante y pégala.', 'info');
      }
    } catch {
      showToast('No se pudo generar la tarjeta QR.', 'error');
    } finally {
      setBuildingCard(false);
    }
  };

  const handleRegenerateQrToken = async () => {
    if (!sesion?.id || !sendTarget || !activeCronograma) return;
    const nextVersion = (sesion.qrTokenVersion ?? 1) + 1;
    await db.sesiones.update(sesion.id, {
      qrTokenVersion: nextVersion,
      updatedAt: new Date().toISOString(),
    });
    const token = await createEncryptedQrToken(sesion.id, {
      numero: activeCronograma.numero,
      version: nextVersion,
      ttlDays: 7,
    });
    setSendTarget({
      ...sendTarget,
      protectedUrl: buildProtectedQrUrl(token),
    });
    showToast('Enlace cifrado renovado.');
  };

  const handleShareCard = async () => {
    if (!sesion || !sendTarget) return;
    const text = buildReminderMessage(sendTarget.nombre, sendTarget.saldo, true);
    const imgUrl =
      sendTarget.cardDataUrl ||
      (isSafeImageDataUrl(sesion.qrcobroDataUrl) ? sesion.qrcobroDataUrl : undefined);
    if (!imgUrl) return;
    const res = await shareQrWithMessage({
      title: `Cobro ${sesion.nombre_sesion}`,
      text,
      imageDataUrl: imgUrl,
      imageName: `cobro-${qrFileSlug}.png`,
    });
    if (res === 'fallback') {
      downloadDataUrl(imgUrl, `cobro-${qrFileSlug}.png`);
      await copyToClipboard(text);
      showToast(
        'Imagen descargada y mensaje copiado para adjuntarlo en el chat.',
        'info',
      );
    }
  };

  if (sesionesCobrables.length === 0) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold tracking-tight text-[#11211C] dark:text-[#ECF2F0]">
          Cobrar cuotas
        </h1>
        <div className="rounded-2xl border border-[#E2E8E5] bg-white p-8 text-center dark:border-[#21312B] dark:bg-[#13201C]">
          <p className="text-sm text-[#546660] dark:text-[#98ADA6]">
            Todavía no hay sesiones sorteadas o en progreso para registrar cobros.
          </p>
          <button
            type="button"
            onClick={() => onNavigate({ view: 'sesiones' })}
            className="mt-4 inline-flex min-h-[44px] items-center rounded-xl bg-[#0D7A63] px-5 text-sm font-semibold text-white hover:bg-[#0A624F]"
          >
            Ir a sesiones
          </button>
        </div>
      </div>
    );
  }

  const pctRecaudado =
    summary.esperado > 0 ? Math.min(100, Math.round((summary.recaudado / summary.esperado) * 100)) : 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#11211C] dark:text-[#ECF2F0]">
            Cobrar cuotas
          </h1>
          <p className="mt-1 text-sm text-[#546660] dark:text-[#98ADA6]">
            Registra quién pagó cada ronda y envía recordatorios por WhatsApp.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleUploadQr}
            className="hidden"
          />
          {sesion?.qrcobroDataUrl && (
            <button
              type="button"
              onClick={() => setShowQrModal(true)}
              className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#DCE4E0] bg-white px-3.5 text-xs font-semibold text-[#0D7A63] hover:bg-[#F3F8F6] dark:border-[#243630] dark:bg-[#13201C] dark:text-emerald-400"
            >
              <QrCode className="h-4 w-4" />
              Ver QR
            </button>
          )}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#DCE4E0] bg-white px-3.5 text-xs font-medium text-[#11211C] hover:bg-[#F3F6F5] dark:border-[#243630] dark:bg-[#13201C] dark:text-[#ECF2F0]"
          >
            <Upload className="h-4 w-4" />
            {sesion?.qrcobroDataUrl ? 'Cambiar QR' : 'Subir QR'}
          </button>
        </div>
      </div>

      {/* Session selector */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <select
          value={selectedSesionId ?? ''}
          onChange={(e) => setSelectedSesionId(Number(e.target.value))}
          aria-label="Seleccionar sesión"
          className="min-h-[44px] flex-1 rounded-xl border border-[#DCE4E0] bg-white px-3.5 text-sm font-semibold text-[#11211C] outline-none focus:border-[#0D7A63] dark:border-[#243630] dark:bg-[#13201C] dark:text-[#ECF2F0]"
        >
          {sesionesCobrables.map((s) => (
            <option key={s.id} value={s.id}>
              {s.nombre_sesion} — Cuota {formatMoney(s.cuota, config.moneda)}
            </option>
          ))}
        </select>

        {sesion && (
          <button
            type="button"
            onClick={() => onNavigate({ view: 'operativa', sesionId: sesion.id as number })}
            className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#DCE4E0] bg-white px-4 text-xs font-semibold text-[#11211C] hover:bg-[#F3F6F5] dark:border-[#243630] dark:bg-[#13201C] dark:text-[#ECF2F0]"
          >
            <CheckCircle2 className="h-4 w-4" />
            Ir a entregas
          </button>
        )}
      </div>

      {/* Round horizontal scroller */}
      {cronogramas.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {cronogramas.map((c) => {
            const active = c.id === selectedCronogramaId;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelectedCronogramaId(c.id)}
                className={`flex min-h-[52px] min-w-[78px] shrink-0 flex-col items-center justify-center rounded-xl border px-3 py-1.5 text-center transition-colors ${
                  active
                    ? 'border-[#0D7A63] bg-[#0D7A63] text-white'
                    : 'border-[#DCE4E0] bg-white text-[#11211C] hover:bg-[#F3F6F5] dark:border-[#243630] dark:bg-[#13201C] dark:text-[#ECF2F0]'
                }`}
              >
                <span className="font-mono text-xs font-bold tabular-nums">#{c.numero}</span>
                <span
                  className={`text-[10px] tabular-nums ${
                    active ? 'text-emerald-100' : 'text-[#6B7E77] dark:text-[#869C94]'
                  }`}
                >
                  {formatDateCompact(c.fecha).slice(0, 5)}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Round progress */}
      {sesion && activeCronograma && (
        <div className="rounded-2xl border border-[#E2E8E5] bg-white p-4 dark:border-[#21312B] dark:bg-[#13201C]">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-[#546660] dark:text-[#98ADA6]">
                Recaudado turno #{activeCronograma.numero} ·{' '}
                {formatDateCompact(activeCronograma.fecha)}
              </p>
              <p className="mt-1 font-mono text-2xl font-bold text-[#11211C] tabular-nums dark:text-[#ECF2F0]">
                {formatMoney(summary.recaudado, config.moneda)}{' '}
                <span className="text-sm font-normal text-[#6B7E77] dark:text-[#869C94]">
                  / {formatMoney(summary.esperado, config.moneda)}
                </span>
              </p>
            </div>
            <p className="text-xs font-semibold text-[#546660] tabular-nums dark:text-[#98ADA6]">
              {summary.pagados} pagados · {summary.pendientes} pendientes
            </p>
          </div>
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#EAF0ED] dark:bg-[#1D2D27]">
            <div
              className="h-full rounded-full bg-[#0D7A63] transition-all duration-300 dark:bg-emerald-500"
              style={{ width: `${pctRecaudado}%` }}
            />
          </div>
        </div>
      )}

      {/* Participants payment checklist */}
      {sesion && activeCronograma && (
        <div className="divide-y divide-[#E8EEEC] overflow-hidden rounded-2xl border border-[#E2E8E5] bg-white dark:divide-[#21312B] dark:border-[#21312B] dark:bg-[#13201C]">
          {rows.map(({ sp, persona, pago }) => {
            const estado = pago?.estado ?? 'PENDIENTE';
            const pagado = estado === 'PAGADO';
            const parcial = estado === 'PARCIAL';
            const saldo = pagado
              ? 0
              : Math.max(0, sesion.cuota - (parcial ? pago?.monto_pagado ?? 0 : 0));

            return (
              <div
                key={sp.id}
                className="flex items-center justify-between gap-3 px-4 py-3"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <button
                    type="button"
                    onClick={() => toggleQuickPaid(sp.id as number, pago)}
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                      pagado
                        ? 'border-[#0D7A63] bg-[#0D7A63] text-white'
                        : parcial
                          ? 'border-amber-500 bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400'
                          : 'border-[#CFD9D4] bg-white text-[#94A6A0] hover:border-[#0D7A63] dark:border-[#2F443D] dark:bg-[#0F1916]'
                    }`}
                    aria-label={
                      pagado
                        ? `Desmarcar pago de ${persona?.nombre}`
                        : `Marcar como pagada cuota de ${persona?.nombre}`
                    }
                  >
                    {pagado ? (
                      <Check className="h-5 w-5" />
                    ) : parcial ? (
                      <Clock className="h-5 w-5" />
                    ) : (
                      <Check className="h-5 w-5 opacity-25" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => openEditPago(sp.id as number, persona?.nombre ?? 'Participante', pago)}
                    className="min-w-0 text-left"
                  >
                    <p className="truncate text-sm font-bold text-[#11211C] dark:text-[#ECF2F0]">
                      {persona?.nombre ?? 'Participante'}
                      {sp.cupo_etiqueta && (
                        <span className="ml-1.5 text-xs font-normal text-[#6B7E77] dark:text-[#869C94]">
                          ({sp.cupo_etiqueta})
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-[#546660] dark:text-[#98ADA6]">
                      <span
                        className={
                          pagado
                            ? 'font-semibold text-[#0D7A63] dark:text-emerald-400'
                            : parcial
                              ? 'font-semibold text-amber-700 dark:text-amber-400'
                              : 'font-semibold text-rose-700 dark:text-rose-400'
                        }
                      >
                        {pagado ? 'Pagado' : parcial ? 'Parcial' : 'Pendiente'}
                      </span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {formatMoney(
                          pagado
                            ? pago?.monto_pagado || sesion.cuota
                            : parcial
                              ? pago?.monto_pagado || 0
                              : sesion.cuota,
                          config.moneda,
                        )}
                      </span>
                      {pago?.metodo && (pagado || parcial) && (
                        <>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span>{pago.metodo}</span>
                        </>
                      )}
                    </p>
                  </button>
                </div>

                {persona && !pagado && (
                  <button
                    type="button"
                    onClick={() => openSendCobroModal(persona.nombre, persona.celular, saldo)}
                    className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[#0D7A63] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#0A624F] active:scale-[0.98]"
                    title={`Enviar cobro y QR a ${persona.nombre}`}
                    aria-label={`Enviar cobro y QR a ${persona.nombre}`}
                  >
                    <MessageCircle className="h-4 w-4" />
                    <span>Cobrar</span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Detailed Payment Modal */}
      <Modal
        open={!!editPago}
        title={editPago?.nombre ?? 'Detalle de pago'}
        subtitle={
          activeCronograma ? `Turno #${activeCronograma.numero} · ${sesion?.nombre_sesion}` : undefined
        }
        onClose={() => setEditPago(null)}
        maxWidthClass="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setEditPago(null)}
              className="min-h-[44px] rounded-xl px-4 py-2 text-sm font-medium text-[#3B4E48] hover:bg-[#EEF2F0] dark:text-[#BDD0C9] dark:hover:bg-[#1B2C26]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="form-pago"
              className="min-h-[44px] rounded-xl bg-[#0D7A63] px-5 py-2 text-sm font-semibold text-white hover:bg-[#0A624F]"
            >
              Guardar pago
            </button>
          </>
        }
      >
        <form id="form-pago" onSubmit={saveEditPago} className="space-y-4">
          <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#E9EFEC] p-1 dark:bg-[#182722]">
            {(['PAGADO', 'PARCIAL', 'PENDIENTE'] as EstadoPagoCuota[]).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => {
                  setPagoEstado(st);
                  if (st === 'PAGADO' && sesion) setPagoMonto(String(sesion.cuota));
                  if (st === 'PENDIENTE') setPagoMonto('0');
                }}
                className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
                  pagoEstado === st
                    ? 'bg-white text-[#11211C] shadow-sm dark:bg-[#243831] dark:text-white'
                    : 'text-[#546660] dark:text-[#98ADA6]'
                }`}
              >
                {st === 'PAGADO' ? 'Pagado' : st === 'PARCIAL' ? 'Parcial' : 'Pendiente'}
              </button>
            ))}
          </div>

          {pagoEstado !== 'PENDIENTE' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#3B4E48] dark:text-[#C4D5CF]">
                    Monto ({config.moneda})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={pagoMonto}
                    onChange={(e) => setPagoMonto(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-[#DCE4E0] bg-white px-3 font-mono text-sm text-[#11211C] outline-none focus:border-[#0D7A63] dark:border-[#2A3F38] dark:bg-[#0F1916] dark:text-[#ECF2F0]"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#3B4E48] dark:text-[#C4D5CF]">
                    Método
                  </label>
                  <select
                    value={pagoMetodo}
                    onChange={(e) => setPagoMetodo(e.target.value as MetodoPago)}
                    className="min-h-[44px] w-full rounded-xl border border-[#DCE4E0] bg-white px-3 text-sm text-[#11211C] outline-none focus:border-[#0D7A63] dark:border-[#2A3F38] dark:bg-[#0F1916] dark:text-[#ECF2F0]"
                  >
                    <option value="QR">QR</option>
                    <option value="EFECTIVO">Efectivo</option>
                    <option value="TRANSFERENCIA">Transferencia</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#3B4E48] dark:text-[#C4D5CF]">
                  Fecha de pago
                </label>
                <input
                  type="date"
                  value={pagoFecha}
                  onChange={(e) => setPagoFecha(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-[#DCE4E0] bg-white px-3 text-sm text-[#11211C] outline-none focus:border-[#0D7A63] dark:border-[#2A3F38] dark:bg-[#0F1916] dark:text-[#ECF2F0]"
                />
              </div>
            </>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#3B4E48] dark:text-[#C4D5CF]">
              Nota / comprobante (opcional)
            </label>
            <input
              type="text"
              value={pagoNota}
              onChange={(e) => setPagoNota(e.target.value)}
              placeholder="Ej. Pagó vía Banco Unión"
              className="min-h-[44px] w-full rounded-xl border border-[#DCE4E0] bg-white px-3 text-sm text-[#11211C] outline-none focus:border-[#0D7A63] dark:border-[#2A3F38] dark:bg-[#0F1916] dark:text-[#ECF2F0]"
            />
          </div>
        </form>
      </Modal>

      {/* Send Payment Card + Direct WhatsApp Modal */}
      <Modal
        open={!!sendTarget}
        title={`Cobrar a ${sendTarget?.nombre ?? ''}`}
        subtitle={
          sendTarget
            ? `${sendTarget.celular} · ${formatMoney(sendTarget.saldo, config.moneda)}`
            : undefined
        }
        onClose={() => setSendTarget(null)}
        maxWidthClass="max-w-md"
      >
        {sendTarget && sesion && (
          <div className="space-y-4">
            {buildingCard ? (
              <div className="rounded-xl bg-[#F6F8F7] p-8 text-center text-sm text-[#546660] dark:bg-[#0F1916] dark:text-[#98ADA6]">
                Generando tarjeta de cobro con el QR...
              </div>
            ) : (
              sendTarget.cardDataUrl && (
                <div className="overflow-hidden rounded-xl border border-[#E2E8E5] bg-white p-2 dark:border-[#243630]">
                  <img
                    src={sendTarget.cardDataUrl}
                    alt={`Tarjeta de cobro de ${sendTarget.nombre}`}
                    className="mx-auto max-h-[34vh] w-auto rounded-lg object-contain"
                    referrerPolicy="no-referrer"
                  />
                </div>
              )
            )}

            {sendTarget.copiedImage && (
              <p className="rounded-xl bg-[#E7F5EF] px-3.5 py-2.5 text-xs font-medium text-[#0D7A63] dark:bg-[#143029] dark:text-emerald-300">
                La imagen ya está copiada en tu portapapeles. Al abrir WhatsApp, solo pégala desde
                el teclado para enviarla en el mismo chat.
              </p>
            )}

            {/* Primary: Opens exact participant phone number directly in WhatsApp */}
            <a
              href={buildWhatsAppUrl(
                sendTarget.celular,
                buildReminderMessage(sendTarget.nombre, sendTarget.saldo, true),
                config.codigoPais,
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#0D7A63] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0A624F]"
            >
              <MessageCircle className="h-4 w-4" />
              Abrir chat de {sendTarget.nombre} ({sendTarget.celular})
            </a>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!sendTarget.cardDataUrl}
                onClick={handleShareCard}
                className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[#DCE4E0] bg-white px-3 text-xs font-semibold text-[#11211C] hover:bg-[#F3F6F5] disabled:opacity-50 dark:border-[#2A3F38] dark:bg-[#192823] dark:text-[#ECF2F0]"
              >
                <Share2 className="h-3.5 w-3.5" />
                Compartir imagen
              </button>
              <button
                type="button"
                disabled={!sendTarget.cardDataUrl}
                onClick={async () => {
                  if (!sendTarget.cardDataUrl) return;
                  downloadDataUrl(sendTarget.cardDataUrl, `cobro-${qrFileSlug}.png`);
                  showToast('Tarjeta QR descargada.');
                }}
                className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[#DCE4E0] bg-white px-3 text-xs font-semibold text-[#11211C] hover:bg-[#F3F6F5] disabled:opacity-50 dark:border-[#2A3F38] dark:bg-[#192823] dark:text-[#ECF2F0]"
              >
                <Download className="h-3.5 w-3.5" />
                Descargar PNG
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 text-xs">
              <button
                type="button"
                disabled={!sendTarget.cardBlob}
                onClick={async () => {
                  if (!sendTarget.cardBlob) return;
                  const ok = await copyImageBlobToClipboard(sendTarget.cardBlob);
                  if (ok) {
                    setSendTarget((prev) => (prev ? { ...prev, copiedImage: true } : prev));
                    showToast('Imagen copiada al portapapeles.', 'info');
                  } else {
                    showToast('Usa "Descargar PNG" o "Compartir imagen" en este navegador.', 'info');
                  }
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 font-medium text-[#3B4E48] hover:underline disabled:opacity-40 dark:text-[#BDD0C9]"
              >
                <Copy className="h-3.5 w-3.5" />
                Copiar imagen
              </button>
              <button
                type="button"
                onClick={async () => {
                  await copyToClipboard(
                    buildReminderMessage(sendTarget.nombre, sendTarget.saldo, true),
                  );
                  showToast('Mensaje copiado.', 'info');
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 font-medium text-[#3B4E48] hover:underline dark:text-[#BDD0C9]"
              >
                <Copy className="h-3.5 w-3.5" />
                Copiar texto
              </button>
            </div>

            <p className="text-[11px] leading-relaxed text-[#6B7E77] dark:text-[#869C94]">
              La tarjeta incluye todos los datos y el QR juntos en una sola imagen. WhatsApp
              gratuito no permite que una página web adjunte imagen + número automático en un
              solo paso; copiar y pegar la tarjeta en el chat del participante es la forma más
              rápida sin servidor.
            </p>

            {sendTarget.protectedUrl && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EDF1EF] pt-3 text-[11px] dark:border-[#1E2E28]">
                <span className="inline-flex items-center gap-1 text-[#546660] dark:text-[#98ADA6]">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#0D7A63] dark:text-emerald-400" />
                  Vista cifrada local
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      const hashPart = sendTarget.protectedUrl.split('#')[1];
                      if (hashPart) {
                        window.location.hash = `#${hashPart}`;
                        setSendTarget(null);
                      }
                    }}
                    className="inline-flex items-center gap-1 font-semibold text-[#0D7A63] hover:underline dark:text-emerald-400"
                  >
                    <ExternalLink className="h-3 w-3" />
                    Ver
                  </button>
                  <button
                    type="button"
                    onClick={handleRegenerateQrToken}
                    className="inline-flex items-center gap-1 font-medium text-[#546660] hover:underline dark:text-[#98ADA6]"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Regenerar
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      <QrViewerModal
        open={showQrModal}
        title={`QR de cobro — ${sesion?.nombre_sesion ?? ''}`}
        subtitle={sesion ? `Cuota: ${formatMoney(sesion.cuota, config.moneda)}` : undefined}
        imageDataUrl={sesion?.qrcobroDataUrl}
        onClose={() => setShowQrModal(false)}
      />
    </div>
  );
};
