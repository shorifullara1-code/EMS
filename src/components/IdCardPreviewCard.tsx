import { Camera, Edit3, Trash2 } from 'lucide-react';
import { CollegeSettings } from '../types/college';
import { resizeImageFile } from '../utils/formatters';
import { IdCardItem, IdCardTheme } from '../utils/idCardPdf';
import { ReceiptBarcode } from './ReceiptBarcode';

interface IdCardPreviewCardProps {
  card: IdCardItem;
  settings: CollegeSettings;
  theme: IdCardTheme;
  validUpto: string;
  showBarcode: boolean;
  showSide?: 'both' | 'front' | 'back';
  onUploadPhoto?: (id: string, dataUrl: string) => void;
  onEditTeacher?: (id: string) => void;
  onDeleteTeacher?: (id: string) => void;
}

function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

export function IdCardPreviewCard({
  card,
  settings,
  theme,
  validUpto,
  showBarcode,
  showSide = 'both',
  onUploadPhoto,
  onEditTeacher,
  onDeleteTeacher,
}: IdCardPreviewCardProps) {
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !onUploadPhoto) return;
    try {
      const dataUrl = await resizeImageFile(file, 260);
      onUploadPhoto(card.id, dataUrl);
    } catch {
      // Ignore invalid images silently
    } finally {
      e.target.value = '';
    }
  };

  const renderFront = () => (
    <div
      className="relative flex h-[368px] w-[232px] shrink-0 flex-col overflow-hidden rounded-xl border border-slate-300 bg-white text-slate-900 shadow-xs print:h-[86mm] print:w-[54mm] print:rounded-[2.5mm] print:border-slate-400 print:shadow-none"
      style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}
    >
      {/* Top Institution Header */}
      <div
        className="px-2.5 pt-2.5 pb-2 text-white"
        style={{ backgroundColor: theme.primaryHex }}
      >
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-md bg-white p-0.5">
            {settings.logoUrl ? (
              <img
                src={settings.logoUrl}
                alt={settings.collegeName}
                className="h-full w-full object-contain"
              />
            ) : (
              <span
                className="font-display text-[10px] font-extrabold"
                style={{ color: theme.primaryHex }}
              >
                {getInitials(settings.collegeName)}
              </span>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-[9.5px] font-extrabold tracking-wide uppercase leading-tight">
              {settings.collegeName}
            </p>
            <p className="truncate text-[8px] text-slate-200 leading-tight">
              {[settings.collegeSubtitle, settings.eiinCode].filter(Boolean).join(' · ')}
            </p>
          </div>
        </div>

        <div
          className="mt-1.5 rounded px-2 py-0.5 text-center text-[8.5px] font-bold tracking-wider uppercase text-white"
          style={{ backgroundColor: theme.accentHex }}
        >
          {card.badgeLabel}
        </div>
      </div>

      {/* Accent Hairline */}
      <div className="h-[2.5px] w-full shrink-0" style={{ backgroundColor: theme.accentHex }} />

      {/* Card Body (Portrait Centered) */}
      <div className="flex flex-1 flex-col justify-between px-3 py-2.5">
        <div className="flex flex-col items-center">
          {/* Portrait Photo */}
          <div
            className="group relative flex h-[96px] w-[80px] items-center justify-center overflow-hidden rounded-lg border border-slate-300"
            style={{ backgroundColor: theme.softHex }}
          >
            {card.photoUrl ? (
              <img
                src={card.photoUrl}
                alt={card.name}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex flex-col items-center justify-center text-center">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-200 font-display text-xs font-bold text-slate-600">
                  {getInitials(card.name)}
                </div>
                <span className="mt-1 text-[8px] font-semibold tracking-wider text-slate-400 uppercase">
                  Photo
                </span>
              </div>
            )}

            {onUploadPhoto && (
              <label
                className="no-print absolute inset-0 flex cursor-pointer items-center justify-center bg-slate-900/55 text-white opacity-0 transition-opacity group-hover:opacity-100"
                title="Upload or change photo"
              >
                <span className="flex flex-col items-center gap-0.5 text-[9px] font-semibold">
                  <Camera className="h-3.5 w-3.5" />
                  Photo
                </span>
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={handleFileChange}
                />
              </label>
            )}
          </div>

          {/* Blood Group Pill */}
          <div className="mt-1.5 rounded border border-rose-200 bg-rose-50 px-2.5 py-0.5 font-mono text-[8.5px] font-bold text-rose-700">
            Blood: {card.bloodGroup || 'N/A'}
          </div>

          {/* Name & Subtitle */}
          <p className="mt-2 w-full truncate text-center font-display text-[12.5px] font-extrabold text-slate-900 leading-tight">
            {card.name}
          </p>
          <p
            className="mt-0.5 w-full truncate text-center text-[9.5px] font-bold leading-tight"
            style={{ color: theme.accentHex }}
          >
            {card.subtitle}
          </p>
        </div>

        {/* Metadata Rows */}
        <div className="space-y-0.5 border-t border-slate-200 pt-1.5 text-[9px]">
          {card.frontFields.slice(0, 4).map((f) => (
            <div key={f.label} className="flex items-baseline gap-1">
              <span className="w-[50px] shrink-0 text-slate-500">{f.label}:</span>
              <span className="truncate font-semibold text-slate-900 tabular-nums">
                {f.value || '—'}
              </span>
            </div>
          ))}
        </div>

        {/* Bottom Footer: Barcode + Principal Signature */}
        <div className="flex items-end justify-between gap-2 pt-1">
          {showBarcode ? (
            <div className="origin-bottom-left scale-[0.52] -mb-1.5">
              <ReceiptBarcode value={card.code} height={18} />
            </div>
          ) : (
            <span className="font-mono text-[8.5px] font-bold text-slate-700">
              {card.code}
            </span>
          )}

          <div className="shrink-0 text-center">
            <div className="flex h-4 w-16 items-end justify-center border-b border-slate-500 pb-0.5">
              {settings.principalSignatureUrl && (
                <img
                  src={settings.principalSignatureUrl}
                  alt="Principal Signature"
                  className="max-h-4 max-w-full object-contain"
                />
              )}
            </div>
            {settings.principalName && (
              <p className="mt-0.5 text-[6.5px] font-bold text-slate-800 leading-none truncate max-w-[72px]">
                {settings.principalName}
              </p>
            )}
            <p className="mt-0.5 text-[8px] font-semibold text-slate-600">
              Principal
            </p>
          </div>
        </div>
      </div>
    </div>
  );

  const renderBack = () => (
    <div
      className="relative flex h-[368px] w-[232px] shrink-0 flex-col justify-between overflow-hidden rounded-xl border border-slate-300 bg-white text-slate-900 shadow-xs print:h-[86mm] print:w-[54mm] print:rounded-[2.5mm] print:border-slate-400 print:shadow-none"
      style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}
    >
      {/* Top Strip */}
      <div
        className="px-2.5 py-2 text-center text-white"
        style={{ backgroundColor: theme.primaryHex }}
      >
        <p className="text-[8.5px] font-bold tracking-wider uppercase leading-tight">
          {card.kind === 'student'
            ? 'Student Details & Emergency'
            : 'Faculty Details & Emergency'}
        </p>
        <p className="mt-0.5 font-mono text-[8.5px] font-semibold text-slate-200 leading-tight">
          {card.code}
          {validUpto ? ` · Valid: ${validUpto}` : ''}
        </p>
      </div>

      {/* Stacked Back Info Rows */}
      <div className="flex-1 space-y-1.5 px-3 py-2 text-[9px]">
        {card.backFields.slice(0, 6).map((field) => (
          <div key={field.label} className="leading-tight">
            <p className="text-[7.5px] font-semibold tracking-wide text-slate-400 uppercase">
              {field.label}
            </p>
            <p className="truncate font-semibold text-slate-900">
              {field.value || '—'}
            </p>
          </div>
        ))}
      </div>

      {/* Return Notice & Barcode Footer */}
      <div className="px-3 pb-2 space-y-1.5">
        <div
          className="rounded-md border border-slate-200 px-2 py-1.5 text-[8px] leading-tight text-slate-700"
          style={{ backgroundColor: theme.softHex }}
        >
          <p className="font-bold text-slate-900 uppercase">If found, please return to:</p>
          <p className="truncate font-semibold text-slate-800">{settings.collegeName}</p>
          {settings.address && <p className="truncate">{settings.address}</p>}
          <p className="truncate text-slate-600">
            {[settings.phone ? `Tel: ${settings.phone}` : '', settings.website || '']
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>

        <div className="flex flex-col items-center">
          {showBarcode && (
            <div className="origin-center scale-[0.58] -my-1.5">
              <ReceiptBarcode value={card.code} height={16} />
            </div>
          )}
          <span className="mt-1 text-[7px] text-slate-400">
            Software Developed By Shoriful Islam
          </span>
        </div>
      </div>
    </div>
  );

  if (showSide === 'front') return renderFront();
  if (showSide === 'back') return renderBack();

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 break-inside-avoid print:border-0 print:bg-transparent print:p-0">
      <div className="no-print mb-3 flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="truncate text-xs font-bold text-slate-900">{card.name}</span>
          <span className="font-mono text-[11px] text-slate-500">{card.code}</span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-[11px] font-medium text-slate-400">
            Portrait · Front &amp; Back
          </span>
          {onEditTeacher && (
            <button
              type="button"
              onClick={() => onEditTeacher(card.id)}
              className="rounded-md border border-slate-200 p-1 text-slate-500 hover:bg-slate-50 hover:text-slate-900"
              title="Edit teacher details"
              aria-label={`Edit ${card.name}`}
            >
              <Edit3 className="h-3.5 w-3.5" />
            </button>
          )}
          {onDeleteTeacher && (
            <button
              type="button"
              onClick={() => onDeleteTeacher(card.id)}
              className="rounded-md border border-slate-200 p-1 text-rose-500 hover:bg-rose-50"
              title="Remove teacher"
              aria-label={`Delete ${card.name}`}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-5 print:flex-nowrap print:gap-[8mm]">
        <div>
          <p className="no-print mb-1 text-center text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
            Front Side
          </p>
          {renderFront()}
        </div>
        <div>
          <p className="no-print mb-1 text-center text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
            Back Side
          </p>
          {renderBack()}
        </div>
      </div>
    </div>
  );
}
