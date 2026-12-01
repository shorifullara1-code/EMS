import { useMemo } from 'react';

// Official ISO/IEC 16388 Code 39 bar/space width patterns (9 elements: bar, space, bar, ...)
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

interface ReceiptBarcodeProps {
  value: string;
  height?: number;
  className?: string;
}

export function ReceiptBarcode({ value, height = 30, className = '' }: ReceiptBarcodeProps) {
  const sanitized = useMemo(() => {
    const upper = (value || 'RECEIPT').toUpperCase().replace(/[^0-9A-Z.\- $/+%]/g, '-');
    return upper || 'RECEIPT';
  }, [value]);

  const { bars, totalWidth } = useMemo(() => {
    const encoded = `*${sanitized}*`;
    const narrow = 1;
    const wide = 2.6;
    const quietZone = 8;

    let x = quietZone;
    const rects: { x: number; width: number }[] = [];

    for (let cIdx = 0; cIdx < encoded.length; cIdx++) {
      const char = encoded[cIdx];
      const pattern = CODE39_PATTERNS[char] ?? CODE39_PATTERNS['-'];

      for (let i = 0; i < pattern.length; i++) {
        const w = pattern[i] === 'w' ? wide : narrow;
        const isBar = i % 2 === 0;
        if (isBar) {
          rects.push({ x, width: w });
        }
        x += w;
      }

      // Narrow inter-character gap
      if (cIdx < encoded.length - 1) {
        x += narrow;
      }
    }

    return {
      bars: rects,
      totalWidth: x + quietZone,
    };
  }, [sanitized]);

  return (
    <div className={`inline-flex flex-col items-center ${className}`}>
      <div className="rounded border border-slate-200 bg-white px-2 py-1 print:border-slate-300">
        <svg
          viewBox={`0 0 ${totalWidth} ${height}`}
          className="h-7 w-44 sm:w-48 print:h-6 print:w-44"
          role="img"
          aria-label={`Barcode for ${sanitized}`}
          preserveAspectRatio="none"
        >
          <rect x={0} y={0} width={totalWidth} height={height} fill="#FFFFFF" />
          {bars.map((bar, idx) => (
            <rect
              key={idx}
              x={bar.x}
              y={0}
              width={bar.width}
              height={height}
              fill="#0F172A"
            />
          ))}
        </svg>
        <p className="mt-0.5 text-center font-mono text-[9px] font-semibold tracking-[0.22em] text-slate-700">
          {sanitized}
        </p>
      </div>
    </div>
  );
}
