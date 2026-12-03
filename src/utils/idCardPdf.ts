import type { jsPDF } from 'jspdf';
import { CollegeSettings } from '../types/college';

export type IdCardLayoutMode = 'paired' | 'duplex';

export interface IdCardTheme {
  id: 'slate' | 'indigo' | 'emerald' | 'crimson';
  label: string;
  primaryHex: string;
  softHex: string;
  accentHex: string;
}

export const ID_CARD_THEMES: IdCardTheme[] = [
  {
    id: 'slate',
    label: 'Executive Navy',
    primaryHex: '#0F172A',
    softHex: '#F1F5F9',
    accentHex: '#334155',
  },
  {
    id: 'indigo',
    label: 'Royal Indigo',
    primaryHex: '#312E81',
    softHex: '#EEF2FF',
    accentHex: '#4338CA',
  },
  {
    id: 'emerald',
    label: 'Campus Emerald',
    primaryHex: '#064E3B',
    softHex: '#ECFDF5',
    accentHex: '#047857',
  },
  {
    id: 'crimson',
    label: 'Heritage Maroon',
    primaryHex: '#881337',
    softHex: '#FFF1F2',
    accentHex: '#BE123C',
  },
];

export interface IdCardField {
  label: string;
  value: string;
}

export interface IdCardItem {
  id: string;
  kind: 'student' | 'teacher';
  code: string;
  name: string;
  photoUrl?: string;
  badgeLabel: string;
  subtitle: string;
  bloodGroup: string;
  frontFields: IdCardField[];
  backFields: IdCardField[];
  emergencyPhone?: string;
  address?: string;
}

// ISO/IEC 16388 Code 39 patterns
const CODE39_PATTERNS: Record<string, string> = {
  '0': 'nnnwwnwnn',
  '1': 'wnnwnnnnw',
  '2': 'nnwwnnnnw',
  '3': 'wnwwnnnnn',
  '4': 'nnnwwnnnw',
  '5': 'wnnwwnnnn',
  '6': 'nnwwwnnnn',
  '7': 'nnnwnnwnw',
  '8': 'wnnwnnwnn',
  '9': 'nnwwnnwnn',
  A: 'wnnnnwnnw',
  B: 'nnwnnwnnw',
  C: 'wnwnnwnnn',
  D: 'nnnnwwnnw',
  E: 'wnnnwwnnn',
  F: 'nnwnwwnnn',
  G: 'nnnnnwwnw',
  H: 'wnnnnwwnn',
  I: 'nnwnnwwnn',
  J: 'nnnnwwwnn',
  K: 'wnnnnnnww',
  L: 'nnwnnnnww',
  M: 'wnwnnnnwn',
  N: 'nnnnwnnww',
  O: 'wnnnwnnwn',
  P: 'nnwnwnnwn',
  Q: 'nnnnnnwww',
  R: 'wnnnnnwwn',
  S: 'nnwnnnwwn',
  T: 'nnnnwnwwn',
  U: 'wwnnnnnnw',
  V: 'nwwnnnnnw',
  W: 'wwwnnnnnn',
  X: 'nwnnwnnnw',
  Y: 'wwnnwnnnn',
  Z: 'nwwnwnnnn',
  '-': 'nwnnnnwnw',
  '.': 'wwnnnnwnn',
  ' ': 'nwwnnnwnn',
  $: 'nwnwnwnnn',
  '/': 'nwnwnnnwn',
  '+': 'nwnnnwnwn',
  '%': 'nnnwnwnwn',
  '*': 'nwnnwnwnn',
};

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  if (Number.isNaN(num)) return [15, 23, 42];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

function detectImageFormat(dataUrl: string): 'PNG' | 'JPEG' | 'WEBP' {
  if (dataUrl.startsWith('data:image/png')) return 'PNG';
  if (dataUrl.startsWith('data:image/webp')) return 'WEBP';
  return 'JPEG';
}

function drawCode39BarcodeOnPdf(
  doc: jsPDF,
  rawValue: string,
  x: number,
  y: number,
  width: number,
  height: number
) {
  const sanitized = (rawValue || 'IDCARD').toUpperCase().replace(/[^0-9A-Z.\- $/+%]/g, '-');
  const encoded = `*${sanitized}*`;
  const narrow = 1;
  const wide = 2.5;

  let units = 0;
  for (let i = 0; i < encoded.length; i++) {
    const pat = CODE39_PATTERNS[encoded[i]] ?? CODE39_PATTERNS['-'];
    for (let j = 0; j < pat.length; j++) {
      units += pat[j] === 'w' ? wide : narrow;
    }
    if (i < encoded.length - 1) units += narrow;
  }

  const scale = width / Math.max(1, units);
  doc.setFillColor(15, 23, 42);

  let cursor = 0;
  for (let i = 0; i < encoded.length; i++) {
    const pat = CODE39_PATTERNS[encoded[i]] ?? CODE39_PATTERNS['-'];
    for (let j = 0; j < pat.length; j++) {
      const w = (pat[j] === 'w' ? wide : narrow) * scale;
      if (j % 2 === 0) {
        doc.rect(x + cursor, y, w, height, 'F');
      }
      cursor += w;
    }
    if (i < encoded.length - 1) {
      cursor += narrow * scale;
    }
  }
}

function drawCropMarks(doc: jsPDF, x: number, y: number, w: number, h: number) {
  const len = 2.4;
  const off = 1.1;
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.18);
  // Top-left
  doc.line(x - off - len, y, x - off, y);
  doc.line(x, y - off - len, x, y - off);
  // Top-right
  doc.line(x + w + off, y, x + w + off + len, y);
  doc.line(x + w, y - off - len, x + w, y - off);
  // Bottom-left
  doc.line(x - off - len, y + h, x - off, y + h);
  doc.line(x, y + h + off, x, y + h + off + len);
  // Bottom-right
  doc.line(x + w + off, y + h, x + w + off + len, y + h);
  doc.line(x + w, y + h + off, x + w, y + h + off + len);
}

function drawFrontCard(
  doc: jsPDF,
  card: IdCardItem,
  settings: CollegeSettings,
  theme: IdCardTheme,
  validUpto: string,
  showBarcode: boolean,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const [pr, pg, pb] = hexToRgb(theme.primaryHex);
  const [ar, ag, ab] = hexToRgb(theme.accentHex);
  const [sr, sg, sb] = hexToRgb(theme.softHex);

  // Outer portrait card surface (54mm x 86mm)
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.35);
  doc.roundedRect(x, y, w, h, 2.5, 2.5, 'FD');

  // Top header band
  const headerH = 17.5;
  doc.setFillColor(pr, pg, pb);
  doc.roundedRect(x, y, w, headerH, 2.5, 2.5, 'F');
  doc.rect(x, y + headerH - 3, w, 3, 'F');

  // Thin accent stripe below header
  doc.setFillColor(ar, ag, ab);
  doc.rect(x, y + headerH, w, 1.2, 'F');

  // College logo / monogram centered at top or top-left compact
  const logoSize = 7.4;
  const logoX = x + 3;
  const logoY = y + 2.4;
  let drewLogo = false;
  if (settings.logoUrl) {
    try {
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(logoX, logoY, logoSize, logoSize, 1.2, 1.2, 'F');
      doc.addImage(
        settings.logoUrl,
        detectImageFormat(settings.logoUrl),
        logoX + 0.4,
        logoY + 0.4,
        logoSize - 0.8,
        logoSize - 0.8
      );
      drewLogo = true;
    } catch {
      drewLogo = false;
    }
  }
  if (!drewLogo) {
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(logoX, logoY, logoSize, logoSize, 1.2, 1.2, 'F');
    doc.setTextColor(pr, pg, pb);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.text(getInitials(settings.collegeName), logoX + logoSize / 2, logoY + 4.9, {
      align: 'center',
    });
  }

  // College Name & Subtitle
  const textX = logoX + logoSize + 2;
  const textMaxW = w - (textX - x) - 2.5;
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.text(settings.collegeName.toUpperCase(), textX, y + 5.2, {
    maxWidth: textMaxW,
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(4.7);
  doc.setTextColor(226, 232, 240);
  const subParts = [settings.collegeSubtitle, settings.eiinCode].filter(Boolean).join(' · ');
  if (subParts) {
    doc.text(subParts, textX, y + 9.4, {
      maxWidth: textMaxW,
    });
  }

  // Role badge bar inside bottom of header
  doc.setFillColor(ar, ag, ab);
  doc.roundedRect(x + 3, y + 12.2, w - 6, 4.1, 0.9, 0.9, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.3);
  doc.setTextColor(255, 255, 255);
  doc.text(card.badgeLabel, x + w / 2, y + 15.1, { align: 'center' });

  // Centered Portrait Photo
  const photoW = 20;
  const photoH = 24;
  const photoX = x + (w - photoW) / 2;
  const photoY = y + headerH + 3;

  doc.setFillColor(sr, sg, sb);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(photoX, photoY, photoW, photoH, 1.5, 1.5, 'FD');

  let drewPhoto = false;
  if (card.photoUrl) {
    try {
      doc.addImage(
        card.photoUrl,
        detectImageFormat(card.photoUrl),
        photoX + 0.4,
        photoY + 0.4,
        photoW - 0.8,
        photoH - 0.8
      );
      drewPhoto = true;
    } catch {
      drewPhoto = false;
    }
  }
  if (!drewPhoto) {
    doc.setFillColor(226, 232, 240);
    doc.circle(photoX + photoW / 2, photoY + photoH / 2 - 1, 5.2, 'F');
    doc.setTextColor(71, 85, 105);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(getInitials(card.name), photoX + photoW / 2, photoY + photoH / 2 + 0.4, {
      align: 'center',
    });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(4.5);
    doc.text('PHOTO', photoX + photoW / 2, photoY + photoH - 2.1, { align: 'center' });
  }

  // Blood group pill tucked below photo
  const bloodY = photoY + photoH + 1.4;
  doc.setFillColor(254, 242, 242);
  doc.setDrawColor(254, 202, 202);
  doc.roundedRect(x + (w - 18) / 2, bloodY, 18, 3.8, 0.9, 0.9, 'FD');
  doc.setTextColor(185, 28, 28);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5);
  doc.text(`Blood: ${card.bloodGroup || 'N/A'}`, x + w / 2, bloodY + 2.6, {
    align: 'center',
  });

  // Name & Subtitle centered
  const nameY = bloodY + 7.2;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.text(card.name, x + w / 2, nameY, { align: 'center', maxWidth: w - 6 });

  doc.setTextColor(ar, ag, ab);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.7);
  doc.text(card.subtitle, x + w / 2, nameY + 3.4, { align: 'center', maxWidth: w - 6 });

  // Horizontal divider
  const divY = nameY + 5;
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.2);
  doc.line(x + 4, divY, x + w - 4, divY);

  // Key-value metadata rows
  let rowY = divY + 3.6;
  const labelX = x + 4;
  const valueX = x + 18.5;
  const valueMaxW = w - 22;

  card.frontFields.slice(0, 4).forEach((field) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.3);
    doc.setTextColor(100, 116, 139);
    doc.text(`${field.label}:`, labelX, rowY);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.6);
    doc.setTextColor(15, 23, 42);
    doc.text(field.value || '—', valueX, rowY, { maxWidth: valueMaxW });
    rowY += 3.6;
  });

  // Bottom bar: Barcode (left) + Principal signature (right)
  const barcodeY = y + h - 9.2;
  if (showBarcode) {
    drawCode39BarcodeOnPdf(doc, card.code, x + 3.5, barcodeY, 24, 4.1);
    doc.setFont('courier', 'bold');
    doc.setFontSize(4.3);
    doc.setTextColor(51, 65, 85);
    doc.text(card.code.toUpperCase(), x + 15.5, y + h - 3.3, { align: 'center' });
  } else if (validUpto) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(4.7);
    doc.setTextColor(100, 116, 139);
    doc.text(`Valid: ${validUpto}`, x + 3.5, y + h - 3.3);
  }

  const sigX1 = x + w - 21;
  const sigX2 = x + w - 3.5;
  const sigCenterX = (sigX1 + sigX2) / 2;
  if (settings.principalSignatureUrl) {
    try {
      doc.addImage(
        settings.principalSignatureUrl,
        detectImageFormat(settings.principalSignatureUrl),
        sigX1 + 1.5,
        y + h - 9.8,
        sigX2 - sigX1 - 3,
        4.2
      );
    } catch {
      // Ignore invalid signature image data URL
    }
  }
  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.25);
  doc.line(sigX1, y + h - 5.3, sigX2, y + h - 5.3);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(4.7);
  doc.setTextColor(51, 65, 85);
  doc.text(
    settings.principalName?.trim() ? `${settings.principalName.trim()} (Principal)` : 'Principal',
    sigCenterX,
    y + h - 3,
    { align: 'center', maxWidth: 20 }
  );
}

function drawBackCard(
  doc: jsPDF,
  card: IdCardItem,
  settings: CollegeSettings,
  theme: IdCardTheme,
  validUpto: string,
  showBarcode: boolean,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const [pr, pg, pb] = hexToRgb(theme.primaryHex);
  const [sr, sg, sb] = hexToRgb(theme.softHex);

  // Outer portrait card surface (54mm x 86mm)
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.35);
  doc.roundedRect(x, y, w, h, 2.5, 2.5, 'FD');

  // Compact top bar
  const topH = 9;
  doc.setFillColor(pr, pg, pb);
  doc.roundedRect(x, y, w, topH, 2.5, 2.5, 'F');
  doc.rect(x, y + topH - 2.5, w, 2.5, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.6);
  doc.text(
    card.kind === 'student'
      ? 'STUDENT DETAILS & EMERGENCY'
      : 'FACULTY DETAILS & EMERGENCY',
    x + w / 2,
    y + 4.3,
    { align: 'center' }
  );

  doc.setFont('courier', 'bold');
  doc.setFontSize(5.1);
  doc.setTextColor(226, 232, 240);
  doc.text(
    `${card.code.toUpperCase()}${validUpto ? ` · Valid: ${validUpto}` : ''}`,
    x + w / 2,
    y + 7.6,
    { align: 'center' }
  );

  // Details list (stacked neatly for 54mm portrait width)
  let rowY = y + topH + 4.5;
  const leftX = x + 3.5;
  const maxContentW = w - 7;

  card.backFields.slice(0, 6).forEach((field) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(4.7);
    doc.setTextColor(100, 116, 139);
    doc.text(field.label.toUpperCase(), leftX, rowY);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.5);
    doc.setTextColor(15, 23, 42);
    doc.text(field.value || '—', leftX, rowY + 2.8, { maxWidth: maxContentW });
    rowY += 6.7;
  });

  // Notice box
  const noticeY = y + h - 24.5;
  doc.setFillColor(sr, sg, sb);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.2);
  doc.roundedRect(leftX, noticeY, maxContentW, 12.2, 1.2, 1.2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(4.8);
  doc.setTextColor(15, 23, 42);
  doc.text('IF FOUND, PLEASE RETURN TO:', leftX + 2, noticeY + 3.1);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(4.6);
  doc.setTextColor(51, 65, 85);
  doc.text(settings.collegeName, leftX + 2, noticeY + 5.7, { maxWidth: maxContentW - 4 });
  if (settings.address) {
    doc.text(settings.address, leftX + 2, noticeY + 8, { maxWidth: maxContentW - 4 });
  }
  const contactLine = [settings.phone ? `Tel: ${settings.phone}` : '', settings.website || '']
    .filter(Boolean)
    .join(' · ');
  if (contactLine) {
    doc.text(contactLine, leftX + 2, noticeY + 10.4, { maxWidth: maxContentW - 4 });
  }

  // Bottom Barcode centered + Software Credit
  if (showBarcode) {
    drawCode39BarcodeOnPdf(doc, card.code, x + (w - 30) / 2, y + h - 10.2, 30, 4.2);
  }
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(4.4);
  doc.setTextColor(148, 163, 184);
  doc.text('Software Developed By Shoriful Islam', x + w / 2, y + h - 2.3, {
    align: 'center',
  });
}

export interface ExportIdCardsPdfParams {
  cards: IdCardItem[];
  settings: CollegeSettings;
  layoutMode: IdCardLayoutMode;
  theme: IdCardTheme;
  validUpto: string;
  showBarcode: boolean;
  showCropMarks: boolean;
  filename: string;
}

export async function exportIdCardsPdf({
  cards,
  settings,
  layoutMode,
  theme,
  validUpto,
  showBarcode,
  showCropMarks,
  filename,
}: ExportIdCardsPdfParams): Promise<void> {
  if (cards.length === 0) return;

  const { jsPDF: JsPDF } = await import('jspdf');
  const doc = new JsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  // Standard CR80 Portrait size (54mm x 86mm)
  const cardW = 54;
  const cardH = 86;
  const colGap = 8;
  const rowGap = 6;
  const marginTop = 16;

  const drawPageHeader = (title: string, pageLabel: string, marginX: number) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(`${settings.collegeName} — ${title}`, marginX, 10);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(pageLabel, 210 - marginX, 10, { align: 'right' });

    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(marginX, 12.5, 210 - marginX, 12.5);
  };

  if (layoutMode === 'paired') {
    const perPage = 3; // 3 Front + Back pairs per A4 page
    const totalPages = Math.ceil(cards.length / perPage);
    const pairWidth = cardW * 2 + colGap; // 116mm
    const marginLeft = (210 - pairWidth) / 2; // 47mm

    for (let pageIdx = 0; pageIdx < totalPages; pageIdx++) {
      if (pageIdx > 0) doc.addPage();
      const slice = cards.slice(pageIdx * perPage, (pageIdx + 1) * perPage);
      drawPageHeader(
        'Portrait ID Cards (Front & Back Paired)',
        `Page ${pageIdx + 1} of ${totalPages} · ${cards.length} Cards`,
        16
      );

      slice.forEach((card, rowIdx) => {
        const y = marginTop + rowIdx * (cardH + rowGap);
        const frontX = marginLeft;
        const backX = marginLeft + cardW + colGap;

        drawFrontCard(doc, card, settings, theme, validUpto, showBarcode, frontX, y, cardW, cardH);
        drawBackCard(doc, card, settings, theme, validUpto, showBarcode, backX, y, cardW, cardH);

        if (showCropMarks) {
          drawCropMarks(doc, frontX, y, cardW, cardH);
          drawCropMarks(doc, backX, y, cardW, cardH);
        }
      });
    }
  } else {
    // Duplex Sheet Mode: 9 portrait cards per sheet (3 cols x 3 rows)
    const perPage = 9;
    const totalBatches = Math.ceil(cards.length / perPage);
    const gridWidth = cardW * 3 + colGap * 2; // 178mm
    const marginLeft = (210 - gridWidth) / 2; // 16mm

    for (let batchIdx = 0; batchIdx < totalBatches; batchIdx++) {
      if (batchIdx > 0) doc.addPage();
      const slice = cards.slice(batchIdx * perPage, (batchIdx + 1) * perPage);

      // Fronts sheet
      drawPageHeader(
        `Portrait Duplex Front Side (Sheet ${batchIdx + 1})`,
        `Print Side 1 · ${slice.length} Cards`,
        marginLeft
      );

      slice.forEach((card, idx) => {
        const col = idx % 3;
        const row = Math.floor(idx / 3);
        const x = marginLeft + col * (cardW + colGap);
        const y = marginTop + row * (cardH + rowGap);

        drawFrontCard(doc, card, settings, theme, validUpto, showBarcode, x, y, cardW, cardH);
        if (showCropMarks) drawCropMarks(doc, x, y, cardW, cardH);
      });

      // Backs sheet (columns mirrored: col 0 -> 2, col 1 -> 1, col 2 -> 0)
      doc.addPage();
      drawPageHeader(
        `Portrait Duplex Back Side (Sheet ${batchIdx + 1} - Mirrored)`,
        `Print Side 2 (Flip Long Edge) · ${slice.length} Cards`,
        marginLeft
      );

      slice.forEach((card, idx) => {
        const origCol = idx % 3;
        const mirroredCol = 2 - origCol;
        const row = Math.floor(idx / 3);
        const x = marginLeft + mirroredCol * (cardW + colGap);
        const y = marginTop + row * (cardH + rowGap);

        drawBackCard(doc, card, settings, theme, validUpto, showBarcode, x, y, cardW, cardH);
        if (showCropMarks) drawCropMarks(doc, x, y, cardW, cardH);
      });
    }
  }

  doc.save(filename);
}
