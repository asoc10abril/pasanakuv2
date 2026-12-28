import React from 'react';
import { Download, Share2 } from 'lucide-react';
import { Modal } from './Modal';
import { downloadDataUrl } from '../../utils/image';
import { shareContent } from '../../utils/share';
import { useToast } from './Toast';

interface QrViewerModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  imageDataUrl?: string;
  onClose: () => void;
}

export const QrViewerModal: React.FC<QrViewerModalProps> = ({
  open,
  title,
  subtitle,
  imageDataUrl,
  onClose,
}) => {
  const { showToast } = useToast();

  if (!imageDataUrl) return null;

  const safeFilename =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') + '-qr.jpg';

  const handleShare = async () => {
    const res = await shareContent({
      title: `QR - ${title}`,
      text: subtitle ? `QR de pago: ${title} (${subtitle})` : `QR de pago: ${title}`,
      imageDataUrl,
      imageName: safeFilename,
    });
    if (res === 'copied') {
      showToast('Información copiada al portapapeles.', 'info');
    } else if (res === 'unsupported') {
      showToast('Descarga la imagen para compartirla manualmente.', 'info');
    }
  };

  return (
    <Modal
      open={open}
      title={title}
      subtitle={subtitle}
      onClose={onClose}
      maxWidthClass="max-w-sm"
      footer={
        <div className="flex w-full items-center gap-2">
          <button
            type="button"
            onClick={() => {
              downloadDataUrl(imageDataUrl, safeFilename);
              showToast('Imagen QR descargada.');
            }}
            className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-[#DCE4E0] bg-white px-4 py-2 text-sm font-medium text-[#11211C] transition-colors hover:bg-[#F3F6F5] dark:border-[#2A3F38] dark:bg-[#192823] dark:text-[#ECF2F0] dark:hover:bg-[#22362F]"
          >
            <Download className="h-4 w-4" />
            Guardar
          </button>
          <button
            type="button"
            onClick={handleShare}
            className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#0D7A63] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#0A624F]"
          >
            <Share2 className="h-4 w-4" />
            Compartir
          </button>
        </div>
      }
    >
      <div className="flex items-center justify-center rounded-xl bg-white p-3 ring-1 ring-[#E8EEEC]">
        <img
          src={imageDataUrl}
          alt={`Código QR de ${title}`}
          className="max-h-[60vh] w-full rounded-lg object-contain"
          referrerPolicy="no-referrer"
        />
      </div>
    </Modal>
  );
};
