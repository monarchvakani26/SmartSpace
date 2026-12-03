import jsPDF from 'jspdf';

let cachedFonts: { regular: string; bold: string } | null = null;

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function loadNotoSansBase64(): Promise<{ regular: string; bold: string }> {
  if (cachedFonts) return cachedFonts;

  const [regRes, boldRes] = await Promise.all([
    fetch('/fonts/NotoSans-Regular.ttf'),
    fetch('/fonts/NotoSans-Bold.ttf'),
  ]);

  if (!regRes.ok || !boldRes.ok) {
    throw new Error('Could not load embedded Noto Sans font files');
  }

  const [regBuf, boldBuf] = await Promise.all([regRes.arrayBuffer(), boldRes.arrayBuffer()]);
  cachedFonts = {
    regular: arrayBufferToBase64(regBuf),
    bold: arrayBufferToBase64(boldBuf),
  };
  return cachedFonts;
}

/**
 * Registers Unicode-compatible Noto Sans (Regular & Bold) in jsPDF so U+20B9 (₹)
 * and Indian number formatting render cleanly in all PDF viewers.
 */
export async function registerUnicodePdfFont(doc: jsPDF): Promise<string> {
  const fonts = await loadNotoSansBase64();
  doc.addFileToVFS('NotoSans-Regular.ttf', fonts.regular);
  doc.addFont('NotoSans-Regular.ttf', 'NotoSans', 'normal');
  doc.addFileToVFS('NotoSans-Bold.ttf', fonts.bold);
  doc.addFont('NotoSans-Bold.ttf', 'NotoSans', 'bold');
  doc.setFont('NotoSans', 'normal');
  return 'NotoSans';
}

export function formatINR(value: number): string {
  return `\u20B9${Math.round(value).toLocaleString('en-IN')}`;
}
