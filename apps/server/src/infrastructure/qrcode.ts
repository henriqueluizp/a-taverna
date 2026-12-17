import QRCode from 'qrcode';
import { TavernaError } from '@taverna/shared';

const MAX_QR_URL_LENGTH = 512;

export function validateQrTargetUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > MAX_QR_URL_LENGTH) {
    throw new TavernaError('INVALID_PAYLOAD', 'URL inválida para geração de QR Code.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new TavernaError('INVALID_PAYLOAD', 'URL malformada para geração de QR Code.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new TavernaError('INVALID_PAYLOAD', 'Apenas URLs http ou https são suportadas no QR Code.');
  }

  return parsed.toString();
}

export async function generateQrCodeSvg(rawUrl: string): Promise<string> {
  const url = validateQrTargetUrl(rawUrl);
  return QRCode.toString(url, {
    type: 'svg',
    margin: 1,
    width: 256,
    color: {
      dark: '#17110F',
      light: '#EAD7AD',
    },
  });
}

export async function generateQrCodeDataUrl(rawUrl: string): Promise<string> {
  const url = validateQrTargetUrl(rawUrl);
  return QRCode.toDataURL(url, {
    margin: 1,
    width: 256,
    color: {
      dark: '#17110F',
      light: '#EAD7AD',
    },
  });
}
