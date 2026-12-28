import { formatDateCompact, formatMoney } from './format';

interface QrCardParams {
  sesionNombre: string;
  participanteNombre: string;
  turnoNumero: number;
  fecha: string;
  monto: number;
  moneda: string;
  qrDataUrl?: string;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se pudo cargar la imagen del QR.'));
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 2);
}

/**
 * Generates a crisp PNG payment card combining session details, participant name,
 * due date, amount, and the configured QR code in a single ready-to-share image.
 */
export async function generateQrPaymentCard(
  params: QrCardParams,
): Promise<{ blob: Blob; dataUrl: string }> {
  const width = 900;
  const height = params.qrDataUrl ? 1220 : 560;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No se pudo generar la tarjeta de cobro.');

  // Outer canvas background
  ctx.fillStyle = '#F2F6F4';
  ctx.fillRect(0, 0, width, height);

  // Main white card
  drawRoundedRect(ctx, 36, 36, width - 72, height - 72, 36);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#DCE6E1';
  ctx.stroke();

  // Emerald header band
  ctx.save();
  drawRoundedRect(ctx, 36, 36, width - 72, 180, 36);
  ctx.clip();
  ctx.fillStyle = '#0D7A63';
  ctx.fillRect(36, 36, width - 72, 180);
  ctx.restore();
  // Square bottom corners of header band
  ctx.fillStyle = '#0D7A63';
  ctx.fillRect(36, 170, width - 72, 46);

  ctx.fillStyle = '#B7F0DF';
  ctx.font = '600 24px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('COBRO DE PASANAKU', width / 2, 98);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 40px system-ui, -apple-system, sans-serif';
  const sessionLines = wrapText(ctx, params.sesionNombre, width - 160);
  sessionLines.forEach((line, idx) => {
    ctx.fillText(line, width / 2, 152 + idx * 44);
  });

  // Amount hero
  ctx.fillStyle = '#546660';
  ctx.font = '500 24px system-ui, -apple-system, sans-serif';
  ctx.fillText('Monto a pagar', width / 2, 278);

  ctx.fillStyle = '#11211C';
  ctx.font = '700 64px system-ui, -apple-system, sans-serif';
  ctx.fillText(formatMoney(params.monto, params.moneda), width / 2, 350);

  // Divider line
  ctx.strokeStyle = '#E6ECE9';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(96, 388);
  ctx.lineTo(width - 96, 388);
  ctx.stroke();

  // Details row (Participant, Turn, Date)
  ctx.textAlign = 'left';
  ctx.fillStyle = '#6B7E77';
  ctx.font = '500 22px system-ui, -apple-system, sans-serif';
  ctx.fillText('Participante', 96, 434);
  ctx.fillStyle = '#11211C';
  ctx.font = '700 30px system-ui, -apple-system, sans-serif';
  const nameLines = wrapText(ctx, params.participanteNombre, 430);
  ctx.fillText(nameLines[0] ?? params.participanteNombre, 96, 472);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#6B7E77';
  ctx.font = '500 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(`Turno Nro. ${params.turnoNumero}`, width - 96, 434);
  ctx.fillStyle = '#11211C';
  ctx.font = '600 28px system-ui, -apple-system, sans-serif';
  ctx.fillText(formatDateCompact(params.fecha), width - 96, 472);

  // QR image section
  if (params.qrDataUrl) {
    const qrBoxSize = 570;
    const qrX = (width - qrBoxSize) / 2;
    const qrY = 520;

    drawRoundedRect(ctx, qrX, qrY, qrBoxSize, qrBoxSize, 28);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#E2E8E5';
    ctx.stroke();

    try {
      const qrImg = await loadImage(params.qrDataUrl);
      const pad = 28;
      const avail = qrBoxSize - pad * 2;
      const scale = Math.min(avail / qrImg.width, avail / qrImg.height);
      const drawW = qrImg.width * scale;
      const drawH = qrImg.height * scale;
      const drawX = qrX + (qrBoxSize - drawW) / 2;
      const drawY = qrY + (qrBoxSize - drawH) / 2;
      ctx.drawImage(qrImg, drawX, drawY, drawW, drawH);
    } catch {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#6B7E77';
      ctx.font = '500 24px system-ui, -apple-system, sans-serif';
      ctx.fillText('QR no disponible', width / 2, qrY + qrBoxSize / 2);
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = '#546660';
    ctx.font = '500 24px system-ui, -apple-system, sans-serif';
    ctx.fillText('Escanea este código QR y envía tu comprobante.', width / 2, 1142);
  }

  const dataUrl = canvas.toDataURL('image/png');
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('No se pudo exportar la imagen PNG.'))),
      'image/png',
    );
  });

  return { blob, dataUrl };
}

export async function copyImageBlobToClipboard(blob: Blob): Promise<boolean> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.clipboard ||
    typeof ClipboardItem === 'undefined' ||
    !navigator.clipboard.write
  ) {
    return false;
  }
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    return true;
  } catch {
    return false;
  }
}
