import { dataUrlToFile } from './image';

export function buildWhatsAppUrl(celular: string, message: string, codigoPais = '591'): string {
  const digits = celular.replace(/\D/g, '');
  const fullPhone = digits.startsWith(codigoPais) && digits.length > 9 ? digits : `${codigoPais}${digits}`;
  return `https://wa.me/${fullPhone}?text=${encodeURIComponent(message)}`;
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export async function shareContent(options: {
  title: string;
  text: string;
  imageDataUrl?: string;
  imageName?: string;
}): Promise<'shared' | 'copied' | 'unsupported'> {
  if (typeof navigator !== 'undefined' && navigator.share) {
    try {
      const payload: ShareData = { title: options.title, text: options.text };
      if (options.imageDataUrl) {
        const file = dataUrlToFile(options.imageDataUrl, options.imageName || 'qr-pasanaku.jpg');
        if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
          payload.files = [file];
        }
      }
      await navigator.share(payload);
      return 'shared';
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        return 'shared';
      }
    }
  }
  const copied = await copyToClipboard(options.text);
  return copied ? 'copied' : 'unsupported';
}

export function canShareImageFile(dataUrl?: string): boolean {
  if (!dataUrl || typeof navigator === 'undefined' || !navigator.share || !navigator.canShare) {
    return false;
  }
  const file = dataUrlToFile(dataUrl, 'qr-pasanaku.jpg');
  if (!file) return false;
  try {
    return navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

export async function shareQrWithMessage(options: {
  title: string;
  text: string;
  imageDataUrl: string;
  imageName: string;
}): Promise<'shared' | 'fallback'> {
  const file = dataUrlToFile(options.imageDataUrl, options.imageName);
  if (
    file &&
    typeof navigator !== 'undefined' &&
    navigator.share &&
    navigator.canShare &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({
        title: options.title,
        text: options.text,
        files: [file],
      });
      return 'shared';
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        return 'shared';
      }
      return 'fallback';
    }
  }
  return 'fallback';
}

