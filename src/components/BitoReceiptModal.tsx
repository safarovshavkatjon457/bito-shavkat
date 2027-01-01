import React, { useState } from 'react';
import { ListOrdered, Printer, RotateCcw, Trash2 } from 'lucide-react';
import { formatDateTime, formatQty, formatUZS, parseSaleNoteMeta, Sale } from '../types';

interface BitoReceiptModalProps {
  sale: Sale;
  businessName: string;
  receiptFooter?: string;
  onClose: () => void;
  onViewSalesList?: () => void;
  onReturn?: (sale: Sale) => void;
  onDelete?: (sale: Sale) => void;
  returnBusy?: boolean;
  deleteBusy?: boolean;
}

function fmtShortNum(n: number): string {
  if (Number.isInteger(n)) return new Intl.NumberFormat('en-US').format(n);
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(n);
}

export const BitoReceiptModal: React.FC<BitoReceiptModalProps> = ({
  sale,
  businessName,
  receiptFooter = 'Xaridingiz uchun rahmat!',
  onClose,
  onViewSalesList,
  onReturn,
  onDelete,
  returnBusy = false,
  deleteBusy = false,
}) => {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [paperWidth, setPaperWidth] = useState<'58' | '80'>(() => {
    try {
      const saved = localStorage.getItem('bito_receipt_paper');
      if (saved === '58' || saved === '80') return saved;
    } catch {
      // ignore
    }
    return '80';
  });
  const totalQty = Number(sale.items.reduce((s, it) => s + it.qty, 0).toFixed(2));

  const { comment, onlineLabel, bankLabel, dueDateLabel } = React.useMemo(
    () => parseSaleNoteMeta(sale.note),
    [sale.note]
  );

  const handlePrint = () => {
    document.body.classList.add('printing-receipt');
    try {
      window.print();
    } finally {
      window.setTimeout(() => {
        document.body.classList.remove('printing-receipt');
      }, 400);
    }
  };

  const handlePaperChange = (w: '58' | '80') => {
    setPaperWidth(w);
    try {
      localStorage.setItem('bito_receipt_paper', w);
    } catch {
      // ignore
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/60 p-4">
      <div
        data-paper={paperWidth}
        className={`receipt-print-area bg-white rounded-2xl w-full p-5 shadow-2xl border border-slate-200 max-h-[92vh] overflow-y-auto ${
          paperWidth === '58' ? 'max-w-[260px]' : 'max-w-[330px]'
        }`}
      >
        <div className="font-mono text-[12px] text-slate-900 space-y-2.5">
          {/* Header */}
          <div className="text-center border-b border-dashed border-slate-400 pb-2.5">
            <p className="text-sm font-bold tracking-wide uppercase">{businessName}</p>
            <p className="text-[11px] text-slate-600 mt-0.5">Chek № {sale.receiptNumber}</p>
            <p className="text-[11px] text-slate-500">{formatDateTime(sale.createdAt)}</p>
            <p className="text-[11px] text-slate-500">Kassir: {sale.cashierName || '—'}</p>
            {sale.customerName &&
              sale.customerName !== 'Chakana mijoz' &&
              sale.customerName !== 'Umumiy xaridor' && (
                <p className="text-[11px] text-slate-700 font-semibold">
                  Mijoz: {sale.customerName}
                </p>
              )}
            {sale.status === 'returned' && (
              <p className="mt-1 text-[11px] font-bold text-rose-600 uppercase">
                BEKOR QILINGAN / QAYTARILGAN
              </p>
            )}
          </div>

          {/* Itemized list */}
          <div className="border-b border-dashed border-slate-400 pb-2.5 space-y-1.5">
            <div className="flex justify-between text-[10px] font-bold text-slate-500 uppercase">
              <span>Nomi / Miqdor × Narx</span>
              <span>Summa</span>
            </div>
            {sale.items.map((it, idx) => (
              <div key={`${it.productId}_${idx}`} className="text-[11.5px]">
                <p className="font-bold leading-tight">
                  {idx + 1}. {it.name}
                </p>
                <div className="flex justify-between text-slate-700 pl-3">
                  <span>
                    {formatQty(it.qty, it.unit)} × {fmtShortNum(it.unitPrice)}
                  </span>
                  <span className="font-semibold">{formatUZS(it.total)}</span>
                </div>
              </div>
            ))}
          </div>

          {/* Counts & Grand Total */}
          <div className="border-b border-dashed border-slate-400 pb-2.5 space-y-1 text-[11.5px]">
            <div className="flex justify-between">
              <span>Xil soni:</span>
              <span className="font-semibold">{sale.items.length} xil</span>
            </div>
            <div className="flex justify-between">
              <span>Jami soni:</span>
              <span className="font-semibold">{fmtShortNum(totalQty)}</span>
            </div>
            {(() => {
              const itemsActualTotal = sale.items.reduce((s, it) => s + it.total, 0);
              const generalDiscount = Math.max(0, Math.round(itemsActualTotal - sale.totalAmount));
              if (generalDiscount <= 0) return null;
              return (
                <div className="flex justify-between text-slate-600">
                  <span>Chegirma:</span>
                  <span>-{formatUZS(generalDiscount)}</span>
                </div>
              );
            })()}
            <div className="flex justify-between text-[15px] font-bold pt-1">
              <span>JAMI:</span>
              <span>{formatUZS(sale.totalAmount)}</span>
            </div>
          </div>

          {/* Payments */}
          <div className="border-b border-dashed border-slate-400 pb-2.5 space-y-0.5 text-[11px] text-slate-700">
            {sale.paidCash > 0 && (
              <div className="flex justify-between">
                <span>Naqd:</span>
                <span>{formatUZS(sale.paidCash)}</span>
              </div>
            )}
            {sale.paidCard > 0 && (
              <div className="flex justify-between">
                <span>Terminal:</span>
                <span>{formatUZS(sale.paidCard)}</span>
              </div>
            )}
            {sale.paidOnline > 0 && (
              <div className="flex justify-between">
                <span>{onlineLabel}:</span>
                <span>{formatUZS(sale.paidOnline)}</span>
              </div>
            )}
            {sale.paidTransfer > 0 && (
              <div className="flex justify-between">
                <span>{bankLabel}:</span>
                <span>{formatUZS(sale.paidTransfer)}</span>
              </div>
            )}
            {sale.debtAdded > 0 && (
              <div className="flex justify-between font-bold text-slate-900">
                <span>Qarz (Nasiya):</span>
                <span>{formatUZS(sale.debtAdded)}</span>
              </div>
            )}
            {sale.debtAdded > 0 && dueDateLabel && (
              <div className="flex justify-between text-slate-700 font-semibold">
                <span>Qarz muddati:</span>
                <span>{dueDateLabel}</span>
              </div>
            )}
          </div>

          {comment && (
            <div className="border-b border-dashed border-slate-400 pb-2 text-[11px] text-slate-800">
              <p className="font-bold uppercase text-[10px] text-slate-500">Kommentariy / Izoh:</p>
              <p className="whitespace-pre-wrap break-words leading-snug mt-0.5 font-medium">
                {comment}
              </p>
            </div>
          )}

          <p className="text-center text-[11px] text-slate-600 pt-0.5">{receiptFooter}</p>
        </div>

        {/* Actions */}
        <div className="mt-4 space-y-2 no-print">
          <div className="flex items-center justify-between text-[11px] bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5">
            <span className="text-slate-600 font-medium">Chek apparat qog&apos;ozi:</span>
            <div className="flex gap-1">
              {(['58', '80'] as const).map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => handlePaperChange(w)}
                  className={`px-2 py-0.5 rounded-md font-semibold cursor-pointer ${
                    paperWidth === w
                      ? 'bg-[#0A3EFF] text-white'
                      : 'bg-white text-slate-600 border border-slate-200'
                  }`}
                >
                  {w}mm
                </button>
              ))}
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="flex-1 py-2.5 bg-[#0A3EFF] hover:bg-[#0832D6] text-white text-xs font-semibold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Chop etish</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 border border-slate-200 text-slate-700 text-xs font-semibold rounded-xl hover:bg-slate-50 cursor-pointer"
            >
              Yopish
            </button>
          </div>

          {onViewSalesList && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onViewSalesList();
              }}
              className="w-full py-2 text-xs font-semibold text-[#0A3EFF] bg-[#E9EDFF] hover:bg-[#DCE3FF] rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <ListOrdered className="w-3.5 h-3.5" />
              <span>Sotuvlar ro&apos;yxatida ko&apos;rish</span>
            </button>
          )}

          {onReturn && sale.status !== 'returned' && (
            <button
              type="button"
              disabled={returnBusy}
              onClick={() => onReturn(sale)}
              className="w-full py-2 text-xs font-semibold text-amber-700 hover:bg-amber-50 rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{returnBusy ? 'Qaytarilmoqda...' : 'Bekor qilish (Qaytarish)'}</span>
            </button>
          )}

          {onDelete &&
            (!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="w-full py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Chekni o&apos;chirish</span>
              </button>
            ) : (
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={deleteBusy}
                  onClick={() => onDelete(sale)}
                  className="flex-1 py-2 text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white rounded-xl cursor-pointer"
                >
                  {deleteBusy ? "O'chirilmoqda..." : "Ha, o'chirish"}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-xl text-slate-600 cursor-pointer"
                >
                  Bekor
                </button>
              </div>
            ))}
        </div>
      </div>
    </div>
  );
};
