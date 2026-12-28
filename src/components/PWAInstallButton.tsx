import React, { useState } from 'react';
import { Download, Smartphone } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { Modal } from './ui/Modal';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`flex items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-xl bg-[#0D7A63] font-semibold text-white transition-colors hover:bg-[#0A624F] active:scale-[0.98] ${
          compact ? 'min-h-[40px] px-3 py-1.5 text-xs' : 'min-h-[44px] w-full px-4 py-2.5 text-sm'
        }`}
      >
        <Download className="h-4 w-4" />
        Instalar app
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          className={`flex items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-xl border border-[#DCE4E0] bg-white font-medium text-[#11211C] transition-colors hover:bg-[#F3F6F5] dark:border-[#2A3F38] dark:bg-[#192823] dark:text-[#ECF2F0] dark:hover:bg-[#22362F] ${
            compact ? 'min-h-[40px] px-3 py-1.5 text-xs' : 'min-h-[44px] w-full px-4 py-2.5 text-sm'
          }`}
        >
          <Smartphone className="h-4 w-4" />
          Instalar en iPhone
        </button>
        <Modal
          open={showGuide}
          title="Instalar en iPhone / iPad"
          onClose={() => setShowGuide(false)}
          maxWidthClass="max-w-sm"
          footer={
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="min-h-[44px] w-full rounded-xl bg-[#0D7A63] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0A624F]"
            >
              Entendido
            </button>
          }
        >
          <ol className="space-y-3 text-sm leading-relaxed text-[#3B4E48] dark:text-[#C4D5CF]">
            <li>1. Pulsa el botón Compartir en la barra inferior de Safari.</li>
            <li>2. Desplázate y elige Agregar a pantalla de inicio.</li>
            <li>3. Pulsa Agregar para usar Pasanaku sin conexión.</li>
          </ol>
        </Modal>
      </>
    );
  }

  if (compact) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#DCE4E0] bg-white px-4 py-2.5 text-sm font-medium text-[#11211C] transition-colors hover:bg-[#F3F6F5] dark:border-[#2A3F38] dark:bg-[#192823] dark:text-[#ECF2F0] dark:hover:bg-[#22362F]"
      >
        <Smartphone className="h-4 w-4" />
        Cómo instalar en Android
      </button>
      <Modal
        open={showGuide}
        title="Instalar en tu celular Android"
        onClose={() => setShowGuide(false)}
        maxWidthClass="max-w-sm"
        footer={
          <button
            type="button"
            onClick={() => setShowGuide(false)}
            className="min-h-[44px] w-full rounded-xl bg-[#0D7A63] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0A624F]"
          >
            Entendido
          </button>
        }
      >
        <ol className="space-y-3 text-sm leading-relaxed text-[#3B4E48] dark:text-[#C4D5CF]">
          <li>1. Abre esta página en Google Chrome en tu teléfono Android.</li>
          <li>2. Toca el menú de tres puntos (⋮) en la esquina superior derecha.</li>
          <li>3. Selecciona Instalar aplicación o Agregar a la pantalla principal.</li>
          <li>4. Una vez instalada, funcionará sin internet y guardará todo en tu teléfono.</li>
        </ol>
      </Modal>
    </>
  );
};
