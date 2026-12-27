import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Filter,
  Menu,
  MoreVertical,
  Plus,
  Search,
  User,
} from 'lucide-react';
import { dataDeleteDoc } from '../services/dataClient';
import { processSaleReturn } from '../services/erpActions';
import {
  Cashbox,
  Customer,
  parseSaleNoteMeta,
  Product,
  Sale,
  StockLevel,
  toDateObj,
} from '../types';
import { BitoReceiptModal } from './BitoReceiptModal';
import { useToast } from './ToastContext';

interface BitoSalesViewProps {
  ownerId: string;
  businessName: string;
  receiptFooter?: string;
  sales: Sale[];
  products: Product[];
  stockLevels: StockLevel[];
  customers: Customer[];
  cashboxes: Cashbox[];
  onOpenMenu: () => void;
  onOpenPos: () => void;
  onlyReturned?: boolean;
}

type SalesTab = 'all' | 'draft' | 'new' | 'progress';

function pad(n: number) {
  return String(n).padStart(2, '0');
}

function getDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function getTimeStr(d: Date): string {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fmtMoney(n: number): string {
  return new Intl.NumberFormat('en-US').format(Math.round(n));
}

export const BitoSalesView: React.FC<BitoSalesViewProps> = ({
  ownerId,
  businessName,
  receiptFooter,
  sales,
  products,
  stockLevels,
  customers,
  cashboxes,
  onOpenMenu,
  onOpenPos,
  onlyReturned = false,
}) => {
  const { showSuccess, showError } = useToast();
  const [activeTab, setActiveTab] = useState<SalesTab>('all');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [onlyCompleted, setOnlyCompleted] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);
  const [returnBusy, setReturnBusy] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const todayKey = getDateKey(new Date());

  const filteredSales = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return sales.filter((s) => {
      if (onlyReturned && s.status !== 'returned') return false;
      if (activeTab === 'draft') return false;
      if (activeTab === 'new') {
        if (getDateKey(toDateObj(s.createdAt)) !== todayKey) return false;
      }
      if (activeTab === 'progress') {
        if (!(s.debtAdded > 0 && s.status !== 'returned')) return false;
      }
      if (onlyCompleted && s.status === 'returned') return false;
      if (q) {
        const hit =
          s.receiptNumber.toLowerCase().includes(q) ||
          s.customerName.toLowerCase().includes(q) ||
          String(s.totalAmount).includes(q) ||
          s.items.some((it) => it.name.toLowerCase().includes(q));
        if (!hit) return false;
      }
      return true;
    });
  }, [sales, activeTab, searchText, onlyCompleted, todayKey, onlyReturned]);

  const grouped = useMemo(() => {
    const map = new Map<string, Sale[]>();
    for (const sale of filteredSales) {
      const key = getDateKey(toDateObj(sale.createdAt));
      const arr = map.get(key) || [];
      arr.push(sale);
      map.set(key, arr);
    }
    return Array.from(map.entries()).sort((a, b) => (a[0] < b[0] ? 1 : -1));
  }, [filteredSales]);

  const handleReturnSale = async (sale: Sale) => {
    setReturnBusy(true);
    try {
      await processSaleReturn(ownerId, sale, products, stockLevels, cashboxes, customers);
      setSelectedSale(null);
      showSuccess(`Chek № ${sale.receiptNumber} bekor qilindi va qoldiq qaytarildi`);
    } catch (err) {
      showError(err, 'Qaytarishda xatolik');
    } finally {
      setReturnBusy(false);
    }
  };

  const handleDeleteSale = async (sale: Sale) => {
    setDeleteBusy(true);
    try {
      await dataDeleteDoc('sales', sale.id);
      setSelectedSale(null);
      showSuccess(`Chek № ${sale.receiptNumber} o'chirildi`);
    } catch (err) {
      showError(err, "O'chirishda xatolik");
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F2F3F5] flex flex-col relative">
      {/* Electric Royal Blue Header — Exact match to Screenshot 9 ("Sotuvlar") */}
      <header className="sticky top-0 z-30 bg-[#0A3EFF] text-white shadow-xs no-print">
        <div className="h-14 px-2 sm:px-4 flex items-center justify-between gap-1">
          {searchOpen ? (
            <div className="flex items-center gap-2 w-full">
              <button
                type="button"
                onClick={() => {
                  setSearchOpen(false);
                  setSearchText('');
                }}
                aria-label="Orqaga"
                className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-white/15 cursor-pointer"
              >
                <ArrowLeft className="w-6 h-6" />
              </button>
              <input
                type="text"
                autoFocus
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Chek raqami, mijoz yoki tovar..."
                className="flex-1 bg-white/15 placeholder:text-white/75 text-white text-sm px-3 py-2 rounded-lg focus:outline-none"
              />
            </div>
          ) : (
            <>
              <div className="flex items-center gap-1 min-w-0">
                <button
                  type="button"
                  onClick={onOpenMenu}
                  aria-label="Menyu"
                  className="lg:hidden w-10 h-10 flex items-center justify-center rounded-full hover:bg-white/15 cursor-pointer shrink-0"
                >
                  <Menu className="w-6 h-6" />
                </button>
                <h1 className="text-[19px] font-semibold tracking-tight truncate pl-1">
                  {onlyReturned ? 'Qaytarilgan savdolar' : 'Sotuvlar'}
                </h1>
              </div>

              <div className="flex items-center shrink-0 relative">
                <button
                  type="button"
                  onClick={() => setSearchOpen(true)}
                  aria-label="Qidirish"
                  className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-white/15 cursor-pointer"
                >
                  <Search className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => setOnlyCompleted((v) => !v)}
                  title={onlyCompleted ? 'Barchasi' : 'Faqat bajarilgan'}
                  className={`w-10 h-10 flex items-center justify-center rounded-full cursor-pointer ${
                    onlyCompleted ? 'bg-white/25' : 'hover:bg-white/15'
                  }`}
                >
                  <Filter className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => setMoreOpen((v) => !v)}
                  aria-label="Boshqa"
                  className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-white/15 cursor-pointer"
                >
                  <MoreVertical className="w-5 h-5" />
                </button>

                {moreOpen && (
                  <div className="absolute right-0 top-12 w-44 bg-white text-slate-900 rounded-xl border border-slate-200 shadow-xl py-1.5 z-50 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setMoreOpen(false);
                        onOpenPos();
                      }}
                      className="w-full px-4 py-2.5 text-left hover:bg-slate-50 cursor-pointer"
                    >
                      + Yangi sotuv (POS)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMoreOpen(false);
                        window.print();
                      }}
                      className="w-full px-4 py-2.5 text-left hover:bg-slate-50 cursor-pointer"
                    >
                      Chop etish
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Exact 4 Tabs: Hammasi | Qoralama | Yangi | Jarayonda */}
        <div className="grid grid-cols-4 text-[14px] font-medium">
          {(
            [
              { id: 'all', label: 'Hammasi' },
              { id: 'draft', label: 'Qoralama' },
              { id: 'new', label: 'Yangi' },
              { id: 'progress', label: 'Jarayonda' },
            ] as Array<{ id: SalesTab; label: string }>
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setMoreOpen(false);
                }}
                className={`py-3 text-center truncate px-1 relative cursor-pointer transition-colors ${
                  active ? 'text-white font-semibold' : 'text-white/80 hover:text-white'
                }`}
              >
                {tab.label}
                {active && (
                  <span className="absolute bottom-0 left-2 right-2 h-[3px] bg-white rounded-t-full" />
                )}
              </button>
            );
          })}
        </div>
      </header>

      {/* "Sinxronlanmagan cheklar  0" strip — Exact Screenshot 9 */}
      <div className="bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between text-[14.5px] no-print">
        <span className="text-slate-900">Sinxronlanmagan cheklar</span>
        <span className="text-rose-600 font-semibold font-mono">0</span>
      </div>

      {/* Date-Grouped Receipt List — Exact Screenshot 9 */}
      <div className="flex-1 pb-24 no-print">
        {grouped.length === 0 ? (
          <div className="py-16 text-center space-y-2">
            <p className="text-sm text-slate-400">
              {activeTab === 'draft'
                ? "Qoralama cheklar yo'q"
                : activeTab === 'new'
                ? "Yangi buyurtmalar yo'q"
                : activeTab === 'progress'
                ? "Jarayondagi nasiya cheklar yo'q"
                : "Hozircha sotuvlar yo'q"}
            </p>
            {activeTab === 'all' && (
              <button
                type="button"
                onClick={onOpenPos}
                className="text-sm font-semibold text-[#0A3EFF] hover:underline cursor-pointer"
              >
                + Birinchi sotuvni boshlash (POS)
              </button>
            )}
          </div>
        ) : (
          grouped.map(([dateKey, items]) => (
            <div key={dateKey}>
              <div className="px-4 pt-4 pb-2 text-[14px] font-bold text-[#1442E6]">
                {dateKey}
              </div>
              <div className="bg-white border-y border-slate-200 divide-y divide-slate-200">
                {items.map((sale) => {
                  const isReturned = sale.status === 'returned';
                  const isProgress = !isReturned && sale.debtAdded > 0;
                  const statusLabel = isReturned
                    ? 'Bekor qilingan'
                    : isProgress
                    ? 'Jarayonda'
                    : 'Bajarilgan';
                  const cornerColor = isReturned
                    ? 'border-t-rose-500'
                    : isProgress
                    ? 'border-t-amber-400'
                    : 'border-t-emerald-500';
                  const showCustomer =
                    sale.customerName && sale.customerName !== 'Chakana mijoz';

                  return (
                    <button
                      key={sale.id}
                      type="button"
                      onClick={() => setSelectedSale(sale)}
                      className="relative w-full px-4 py-3.5 text-left hover:bg-slate-50 active:bg-slate-100 transition-colors cursor-pointer"
                    >
                      {/* Top-left corner triangle matching Screenshot 9 */}
                      <span
                        aria-hidden="true"
                        className={`absolute top-0 left-0 w-0 h-0 border-t-[18px] border-r-[18px] ${cornerColor} border-r-transparent`}
                      />
                      <div className="flex items-start justify-between gap-3 pl-2">
                        <div className="min-w-0">
                          <p className="text-[16px] text-slate-900 font-normal leading-snug">
                            {statusLabel}
                          </p>
                          <p className="text-[14px] text-[#1442E6] font-medium mt-0.5">
                            № {sale.receiptNumber}
                          </p>
                          <p className="text-[13px] text-slate-400 mt-0.5">
                            {getTimeStr(toDateObj(sale.createdAt))}
                          </p>
                          {(() => {
                            const meta = parseSaleNoteMeta(sale.note);
                            if (!meta.comment && !(sale.debtAdded > 0 && meta.dueDateLabel)) {
                              return null;
                            }
                            return (
                              <p className="text-[11.5px] text-amber-700 mt-0.5 truncate max-w-[210px]">
                                {[
                                  meta.comment,
                                  sale.debtAdded > 0 && meta.dueDateLabel
                                    ? `Muddat: ${meta.dueDateLabel}`
                                    : '',
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </p>
                            );
                          })()}
                        </div>

                        <div className="text-right shrink-0 flex flex-col justify-between self-stretch">
                          <p className="text-[16px] font-medium text-slate-900 mt-4 tabular-nums">
                            so&apos;m {fmtMoney(sale.totalAmount)}
                          </p>
                          {showCustomer && (
                            <p className="text-[13px] text-slate-500 flex items-center justify-end gap-1 mt-1">
                              <User className="w-3.5 h-3.5 text-slate-400" />
                              <span className="truncate max-w-[120px]">{sale.customerName}</span>
                            </p>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Floating Blue + Button to open POS immediately */}
      <button
        type="button"
        onClick={onOpenPos}
        aria-label="Yangi savdo (POS)"
        className="fixed right-5 bottom-6 z-30 w-14 h-14 rounded-2xl bg-[#0A3EFF] hover:bg-[#0832D6] text-white shadow-lg flex items-center justify-center cursor-pointer active:scale-95 transition-transform no-print"
      >
        <Plus className="w-7 h-7 stroke-[2.2]" />
      </button>

      {/* Compact Thermal Receipt Modal ("kichkina chek") */}
      {selectedSale && (
        <BitoReceiptModal
          sale={selectedSale}
          businessName={businessName}
          receiptFooter={receiptFooter}
          onClose={() => setSelectedSale(null)}
          onReturn={handleReturnSale}
          onDelete={handleDeleteSale}
          returnBusy={returnBusy}
          deleteBusy={deleteBusy}
        />
      )}
    </div>
  );
};
