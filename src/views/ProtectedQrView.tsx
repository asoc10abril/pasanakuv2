import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Download,
  Lock,
  Share2,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { CONFIG_DEFAULT, db } from '../db/database';
import type { Sesion } from '../db/types';
import { formatDateCompact, formatMoney } from '../utils/format';
import { downloadDataUrl } from '../utils/image';
import {
  checkQrRateLimit,
  decryptQrToken,
  isSafeImageDataUrl,
  QR_RATE_LIMIT_INFO,
  recordInvalidQrAttempt,
  recordQrVisit,
} from '../utils/qrSecurity';
import { shareContent } from '../utils/share';
import { useToast } from '../components/ui/Toast';

interface ProtectedQrViewProps {
  token: string;
  onExit: () => void;
}

type ViewState =
  | { status: 'checking' }
  | { status: 'blocked'; retryAfterSec: number; reason: 'visits' | 'invalid' }
  | { status: 'invalid'; message: string }
  | { status: 'expired' }
  | { status: 'revoked' }
  | {
      status: 'ready';
      sesion: Sesion;
      numero?: number;
      moneda: string;
      exp: number;
      remainingVisits: number;
    };

function formatCountdown(totalSec: number): string {
  const safe = Math.max(0, totalSec);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const ProtectedQrView: React.FC<ProtectedQrViewProps> = ({ token, onExit }) => {
  const { showToast } = useToast();
  const [state, setState] = useState<ViewState>({ status: 'checking' });

  useEffect(() => {
    let active = true;
    (async () => {
      const preCheck = checkQrRateLimit();
      if (!preCheck.allowed) {
        if (active) {
          setState({
            status: 'blocked',
            retryAfterSec: preCheck.retryAfterSec,
            reason: preCheck.reason ?? 'visits',
          });
        }
        return;
      }

      const payload = await decryptQrToken(token);
      if (!payload) {
        const penalty = recordInvalidQrAttempt();
        if (!active) return;
        if (penalty.blocked) {
          setState({
            status: 'blocked',
            retryAfterSec: penalty.retryAfterSec,
            reason: 'invalid',
          });
        } else {
          setState({
            status: 'invalid',
            message:
              'El enlace está dañado, no pertenece a este dispositivo o fue modificado.',
          });
        }
        return;
      }

      if (payload.exp <= Date.now()) {
        if (active) setState({ status: 'expired' });
        return;
      }

      const sesion = await db.sesiones.get(payload.sid);
      const config = (await db.configuracion.get('app')) ?? CONFIG_DEFAULT;
      if (!active) return;

      if (!sesion || sesion.estado === 'ANULADO') {
        recordInvalidQrAttempt();
        setState({
          status: 'invalid',
          message: 'La sesión solicitada no existe o fue anulada.',
        });
        return;
      }

      const currentVersion = sesion.qrTokenVersion ?? 1;
      if (payload.v !== currentVersion) {
        setState({ status: 'revoked' });
        return;
      }

      const visit = recordQrVisit();
      if (!visit.allowed) {
        setState({
          status: 'blocked',
          retryAfterSec: visit.retryAfterSec,
          reason: visit.reason ?? 'visits',
        });
        return;
      }

      setState({
        status: 'ready',
        sesion,
        numero: payload.nro,
        moneda: config.moneda,
        exp: payload.exp,
        remainingVisits: visit.remainingVisits,
      });
    })();

    return () => {
      active = false;
    };
  }, [token]);

  // Live countdown while temporarily blocked
  useEffect(() => {
    if (state.status !== 'blocked') return;
    const timer = window.setInterval(() => {
      const check = checkQrRateLimit();
      if (check.allowed) {
        setState({ status: 'invalid', message: 'El bloqueo temporal finalizó. Vuelve a abrir el enlace.' });
      } else {
        setState({
          status: 'blocked',
          retryAfterSec: check.retryAfterSec,
          reason: check.reason ?? state.reason,
        });
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [state]);

  const safeQrSrc =
    state.status === 'ready' && isSafeImageDataUrl(state.sesion.qrcobroDataUrl)
      ? state.sesion.qrcobroDataUrl
      : undefined;

  const handleDownload = () => {
    if (state.status !== 'ready' || !safeQrSrc) return;
    const slug = state.sesion.nombre_sesion
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    downloadDataUrl(safeQrSrc, `qr-${slug || 'pasanaku'}.jpg`);
    showToast('QR descargado en tu dispositivo.');
  };

  const handleShare = async () => {
    if (state.status !== 'ready' || !safeQrSrc) return;
    const res = await shareContent({
      title: `QR - ${state.sesion.nombre_sesion}`,
      text: `QR de pago para ${state.sesion.nombre_sesion}${
        state.numero ? ` (Turno #${state.numero})` : ''
      } — Cuota ${formatMoney(state.sesion.cuota, state.moneda)}`,
      imageDataUrl: safeQrSrc,
      imageName: 'qr-pasanaku.jpg',
    });
    if (res === 'copied') {
      showToast('Texto copiado al portapapeles.', 'info');
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F8F7] px-4 py-8 text-[#11211C] dark:bg-[#0B1210] dark:text-[#ECF2F0]">
      <div className="mx-auto max-w-md space-y-5">
        <button
          type="button"
          onClick={onExit}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[#DCE4E0] bg-white px-3.5 text-xs font-semibold text-[#11211C] transition-colors hover:bg-[#F1F5F3] dark:border-[#243630] dark:bg-[#13201C] dark:text-[#ECF2F0]"
        >
          <ArrowLeft className="h-4 w-4" />
          Volver a Pasanaku Digital
        </button>

        {state.status === 'checking' && (
          <div className="rounded-2xl border border-[#E2E8E5] bg-white p-8 text-center text-sm text-[#546660] dark:border-[#21312B] dark:bg-[#13201C] dark:text-[#98ADA6]">
            Verificando enlace cifrado...
          </div>
        )}

        {state.status === 'blocked' && (
          <div className="rounded-2xl border border-rose-200 bg-white p-6 text-center dark:border-rose-900/60 dark:bg-[#13201C]">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-400">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <h1 className="mt-4 text-lg font-bold text-[#11211C] dark:text-[#ECF2F0]">
              Acceso bloqueado temporalmente
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#546660] dark:text-[#98ADA6]">
              {state.reason === 'invalid'
                ? `Se detectaron demasiados intentos inválidos (${QR_RATE_LIMIT_INFO.maxInvalid} seguidos).`
                : `Se alcanzó el límite de ${QR_RATE_LIMIT_INFO.maxVisits} visitas en ${QR_RATE_LIMIT_INFO.windowMinutes} minutos.`}{' '}
              Por seguridad, espera antes de volver a intentarlo.
            </p>
            <p className="mt-4 font-mono text-2xl font-bold text-rose-700 tabular-nums dark:text-rose-400">
              {formatCountdown(state.retryAfterSec)}
            </p>
          </div>
        )}

        {state.status === 'invalid' && (
          <div className="rounded-2xl border border-amber-200 bg-white p-6 text-center dark:border-amber-900/60 dark:bg-[#13201C]">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-400">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <h1 className="mt-4 text-lg font-bold text-[#11211C] dark:text-[#ECF2F0]">
              Enlace no válido
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#546660] dark:text-[#98ADA6]">
              {state.message}
            </p>
          </div>
        )}

        {state.status === 'expired' && (
          <div className="rounded-2xl border border-amber-200 bg-white p-6 text-center dark:border-amber-900/60 dark:bg-[#13201C]">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-400">
              <Lock className="h-6 w-6" />
            </div>
            <h1 className="mt-4 text-lg font-bold text-[#11211C] dark:text-[#ECF2F0]">
              Enlace vencido
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#546660] dark:text-[#98ADA6]">
              Este enlace cifrado superó su fecha de vigencia. Solicita uno nuevo o envía la
              imagen del QR directamente por WhatsApp.
            </p>
          </div>
        )}

        {state.status === 'revoked' && (
          <div className="rounded-2xl border border-amber-200 bg-white p-6 text-center dark:border-amber-900/60 dark:bg-[#13201C]">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-400">
              <Lock className="h-6 w-6" />
            </div>
            <h1 className="mt-4 text-lg font-bold text-[#11211C] dark:text-[#ECF2F0]">
              Enlace renovado
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#546660] dark:text-[#98ADA6]">
              El administrador regeneró la clave de acceso para esta sesión, por lo que este
              enlace anterior fue desactivado.
            </p>
          </div>
        )}

        {state.status === 'ready' && (
          <div className="overflow-hidden rounded-2xl border border-[#E2E8E5] bg-white dark:border-[#21312B] dark:bg-[#13201C]">
            <div className="border-b border-[#EDF1EF] px-5 py-4 dark:border-[#1E2E28]">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0D7A63] dark:text-emerald-400">
                <ShieldCheck className="h-4 w-4" />
                Enlace cifrado y protegido
              </div>
              <h1 className="mt-1.5 text-xl font-bold tracking-tight text-[#11211C] dark:text-[#ECF2F0]">
                {state.sesion.nombre_sesion}
              </h1>
              <p className="mt-0.5 text-xs text-[#546660] dark:text-[#98ADA6]">
                {state.numero ? `Turno #${state.numero} · ` : ''}
                Cuota {formatMoney(state.sesion.cuota, state.moneda)} · Vigente hasta{' '}
                {formatDateCompact(new Date(state.exp).toISOString().slice(0, 10))}
              </p>
            </div>

            <div className="p-5">
              {safeQrSrc ? (
                <div className="flex items-center justify-center rounded-xl bg-white p-3 ring-1 ring-[#E8EEEC]">
                  <img
                    src={safeQrSrc}
                    alt={`QR de pago de ${state.sesion.nombre_sesion}`}
                    className="max-h-[55vh] w-full rounded-lg object-contain"
                    referrerPolicy="no-referrer"
                  />
                </div>
              ) : (
                <div className="rounded-xl bg-[#F6F8F7] p-6 text-center text-sm text-[#546660] dark:bg-[#0F1916] dark:text-[#98ADA6]">
                  Esta sesión aún no tiene un código QR cargado.
                </div>
              )}

              {safeQrSrc && (
                <div className="mt-4 flex gap-2">
                  <button
                    type="button"
                    onClick={handleDownload}
                    className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-[#DCE4E0] bg-white px-4 text-sm font-medium text-[#11211C] hover:bg-[#F3F6F5] dark:border-[#2A3F38] dark:bg-[#192823] dark:text-[#ECF2F0]"
                  >
                    <Download className="h-4 w-4" />
                    Descargar
                  </button>
                  <button
                    type="button"
                    onClick={handleShare}
                    className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#0D7A63] px-4 text-sm font-semibold text-white hover:bg-[#0A624F]"
                  >
                    <Share2 className="h-4 w-4" />
                    Compartir
                  </button>
                </div>
              )}

              <p className="mt-4 text-center text-[11px] leading-relaxed text-[#6B7E77] dark:text-[#869C94]">
                Protección local activa: {state.remainingVisits} consultas restantes en esta
                ventana de {QR_RATE_LIMIT_INFO.windowMinutes} min. Al ser almacenamiento local,
                envía la imagen adjunta por WhatsApp para que otras personas puedan pagarla.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
