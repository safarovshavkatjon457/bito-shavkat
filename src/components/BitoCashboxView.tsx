import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Lock,
  MoreVertical,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { dataSetDoc, dataUpdateDoc, tsNow } from '../services/dataClient';
import {
  deleteTransactionAction,
  processSaleReturn,
  recordFinanceTransaction,
  setCashboxBalanceAction,
} from '../services/erpActions';
import {
  Cashbox,
  CashboxShift,
  createId,
  Customer,
  formatCurrency,
  formatUZS,
  Product,
  Sale,
  StockLevel,
  toDateObj,
  Transaction,
} from '../types';
import { BitoReceiptModal } from './BitoReceiptModal';
import { useToast } from './ToastContext';

interface BitoCashboxViewProps {
  ownerId: string;
  userName: string;
  businessName?: string;
  usdRate: number;
  cashboxes: Cashbox[];
  cashboxShifts?: CashboxShift[];
  transactions: Transaction[];
  sales?: Sale[];
  products?: Product[];
  stockLevels?: StockLevel[];
  customers?: Customer[];
  onBack: () => void;
}

type CashTab = 'all' | 'income' | 'expense' | 'transfer';
type DailyModalTab = 'today' | 'history';

function pad(n: number) {
  return String(n).padStart(2, '0');
}

function getDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function formatUzDate(dateKey: string): string {
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  const [y, m, d] = parts;
  return `${d}.${m}.${y}`;
}

function getTimeStr(d: Date): string {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function getCashboxTypeLabel(cb?: Cashbox, tx?: Transaction): string {
  if (tx) {
    const cat = (tx.category || '').toLowerCase();
    if (cat.includes('bank')) {
      const cleaned = tx.category.replace(/\(Bank o[‘']tkazma\)/i, '').replace(/tushumi/i, '').trim();
      return cleaned || 'Bank';
    }
    if (cb?.type === 'online') {
      const cleaned = tx.category.replace(/tushumi/i, '').trim();
      return cleaned || 'Click / Payme';
    }
  }
  if (!cb) return 'Naqd';
  if (cb.type === 'terminal') return 'Terminal';
  if (cb.type === 'online') return 'Click / Payme';
  if (cb.type === 'bank') return 'Bank';
  return 'Naqd';
}

interface DayEntryGroup {
  kind: 'sale_group' | 'single';
  key: string;
  referenceId: string;
  sale?: Sale;
  items: Transaction[];
  totalAmount: number;
  createdAt: Date;
}

interface DayArchiveSummary {
  dateKey: string;
  sales: Sale[];
  transactions: Transaction[];
  shift?: CashboxShift;
  salesCount: number;
  totalSales: number;
  totalIncome: number;
  totalExpense: number;
  paidCash: number;
  paidCard: number;
  paidOnline: number;
  paidTransfer: number;
  debtAdded: number;
}

export const BitoCashboxView: React.FC<BitoCashboxViewProps> = ({
  ownerId,
  userName,
  businessName = 'BITO SHAVKAT',
  usdRate,
  cashboxes,
  cashboxShifts = [],
  transactions,
  sales = [],
  products = [],
  stockLevels = [],
  customers = [],
  onBack,
}) => {
  const { showSuccess, showError } = useToast();
  const [selectedCbId, setSelectedCbId] = useState<string>('all');
  const [cbDropdownOpen, setCbDropdownOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<CashTab>('all');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [moreOpen, setMoreOpen] = useState(false);

  // Add / Replace Transaction Modal
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [txType, setTxType] = useState<'income' | 'expense' | 'transfer'>('expense');
  const [formCbId, setFormCbId] = useState(cashboxes[0]?.id || '');
  const [formToCbId, setFormToCbId] = useState(cashboxes[1]?.id || cashboxes[0]?.id || '');
  const [formAmount, setFormAmount] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [busy, setBusy] = useState(false);

  // Add Cashbox Modal
  const [newCbOpen, setNewCbOpen] = useState(false);
  const [cbName, setCbName] = useState('');
  const [cbType, setCbType] = useState<Cashbox['type']>('naqd');
  const [cbCurrency, setCbCurrency] = useState<'UZS' | 'USD'>('UZS');

  // Set Balance Modal
  const [editBalOpen, setEditBalOpen] = useState(false);
  const [balValue, setBalValue] = useState('0');

  // Daily Cashbox Closing / Opening & History Modal
  const [dailyModalOpen, setDailyModalOpen] = useState(false);
  const [dailyTab, setDailyTab] = useState<DailyModalTab>('today');
  const [shiftNote, setShiftNote] = useState('');
  const [historyFilter, setHistoryFilter] = useState('');
  const [historyYearFilter, setHistoryYearFilter] = useState<string>('all');
  const [expandedDateKey, setExpandedDateKey] = useState<string | null>(null);
  const [editingShiftId, setEditingShiftId] = useState<string | null>(null);
  const [editingShiftNote, setEditingShiftNote] = useState('');

  // Receipt Preview Modal
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);
  const [returnBusy, setReturnBusy] = useState(false);

  const todayKey = getDateKey(new Date());

  const activeCashbox = useMemo(
    () => (selectedCbId === 'all' ? undefined : cashboxes.find((c) => c.id === selectedCbId)),
    [selectedCbId, cashboxes]
  );

  const totalBalanceUzs = useMemo(() => {
    const uzs = cashboxes
      .filter((c) => c.currency !== 'USD')
      .reduce((a, c) => a + c.balance, 0);
    const usd = cashboxes
      .filter((c) => c.currency === 'USD')
      .reduce((a, c) => a + c.balance, 0);
    return uzs + Math.round(usd * usdRate);
  }, [cashboxes, usdRate]);

  const saleById = useMemo(() => {
    const map = new Map<string, Sale>();
    for (const s of sales) map.set(s.id, s);
    return map;
  }, [sales]);

  const headerLabel = activeCashbox ? activeCashbox.name : `Cashbox ${userName}`;

  const filteredTx = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return transactions.filter((t) => {
      if (selectedCbId !== 'all' && t.cashboxId !== selectedCbId && t.toCashboxId !== selectedCbId) {
        return false;
      }
      if (activeTab !== 'all' && t.type !== activeTab) return false;
      if (q) {
        const hit =
          t.category.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q) ||
          t.cashboxName.toLowerCase().includes(q) ||
          String(t.amount).includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [transactions, selectedCbId, activeTab, searchText]);

  // Group by date, and inside each date group split-payment sales together in a distinct bordered card
  const groupedByDate = useMemo(() => {
    const dateMap = new Map<string, Transaction[]>();
    for (const tx of filteredTx) {
      const key = getDateKey(toDateObj(tx.createdAt));
      const arr = dateMap.get(key) || [];
      arr.push(tx);
      dateMap.set(key, arr);
    }

    const sortedDates = Array.from(dateMap.entries()).sort((a, b) => (a[0] < b[0] ? 1 : -1));

    return sortedDates.map(([dateKey, dayItems]) => {
      const refBuckets = new Map<string, Transaction[]>();
      const orderKeys: string[] = [];

      for (const tx of dayItems) {
        const matchedSale = tx.referenceId ? saleById.get(tx.referenceId) : undefined;
        const isSaleIncome = tx.type === 'income' && (Boolean(matchedSale) || tx.referenceId.startsWith('sale_'));
        const bucketKey = isSaleIncome && tx.referenceId ? `sale_${tx.referenceId}` : `single_${tx.id}`;

        if (!refBuckets.has(bucketKey)) {
          refBuckets.set(bucketKey, []);
          orderKeys.push(bucketKey);
        }
        refBuckets.get(bucketKey)!.push(tx);
      }

      const entries: DayEntryGroup[] = orderKeys.map((bucketKey) => {
        const groupItems = refBuckets.get(bucketKey)!;
        const first = groupItems[0];
        if (bucketKey.startsWith('sale_') && first.referenceId) {
          const sale = saleById.get(first.referenceId);
          const groupSum = groupItems.reduce((s, it) => s + it.amount, 0);
          return {
            kind: 'sale_group',
            key: bucketKey,
            referenceId: first.referenceId,
            sale,
            items: groupItems,
            totalAmount: groupSum,
            createdAt: toDateObj(first.createdAt),
          };
        }
        return {
          kind: 'single',
          key: bucketKey,
          referenceId: first.referenceId,
          items: groupItems,
          totalAmount: first.amount,
          createdAt: toDateObj(first.createdAt),
        };
      });

      const dayIncome = dayItems
        .filter((i) => i.type === 'income')
        .reduce((s, i) => s + i.amount, 0);
      const dayExpense = dayItems
        .filter((i) => i.type === 'expense')
        .reduce((s, i) => s + i.amount, 0);

      return { dateKey, entries, dayIncome, dayExpense };
    });
  }, [filteredTx, saleById]);

  // Complete permanent daily archive across ALL years/months/days
  const dailyArchive = useMemo<DayArchiveSummary[]>(() => {
    const keys = new Set<string>([todayKey]);
    const salesByDate = new Map<string, Sale[]>();
    const txByDate = new Map<string, Transaction[]>();
    const latestShiftByDate = new Map<string, CashboxShift>();

    for (const s of sales) {
      const k = getDateKey(toDateObj(s.createdAt));
      keys.add(k);
      const arr = salesByDate.get(k) || [];
      arr.push(s);
      salesByDate.set(k, arr);
    }

    for (const tx of transactions) {
      const k = getDateKey(toDateObj(tx.createdAt));
      keys.add(k);
      const arr = txByDate.get(k) || [];
      arr.push(tx);
      txByDate.set(k, arr);
    }

    for (const sh of cashboxShifts) {
      keys.add(sh.dateKey);
      const prev = latestShiftByDate.get(sh.dateKey);
      if (!prev || sh.openedAtIso >= prev.openedAtIso) {
        latestShiftByDate.set(sh.dateKey, sh);
      }
    }

    return Array.from(keys)
      .sort((a, b) => (a < b ? 1 : -1))
      .map((dateKey) => {
        const daySales = (salesByDate.get(dateKey) || []).filter((s) => s.status !== 'returned');
        const allDaySales = salesByDate.get(dateKey) || [];
        const dayTx = txByDate.get(dateKey) || [];
        const totalIncome = dayTx
          .filter((t) => t.type === 'income')
          .reduce((a, t) => a + t.amount, 0);
        const totalExpense = dayTx
          .filter((t) => t.type === 'expense')
          .reduce((a, t) => a + t.amount, 0);

        return {
          dateKey,
          sales: allDaySales,
          transactions: dayTx,
          shift: latestShiftByDate.get(dateKey),
          salesCount: daySales.length,
          totalSales: daySales.reduce((a, s) => a + s.totalAmount, 0),
          totalIncome,
          totalExpense,
          paidCash: daySales.reduce((a, s) => a + s.paidCash, 0),
          paidCard: daySales.reduce((a, s) => a + s.paidCard, 0),
          paidOnline: daySales.reduce((a, s) => a + s.paidOnline, 0),
          paidTransfer: daySales.reduce((a, s) => a + s.paidTransfer, 0),
          debtAdded: daySales.reduce((a, s) => a + s.debtAdded, 0),
        };
      });
  }, [sales, transactions, cashboxShifts, todayKey]);

  const todaySummary = useMemo(
    () => dailyArchive.find((d) => d.dateKey === todayKey) || dailyArchive[0],
    [dailyArchive, todayKey]
  );

  const archiveYears = useMemo(() => {
    const yrs = new Set<string>();
    dailyArchive.forEach((d) => yrs.add(d.dateKey.slice(0, 4)));
    return Array.from(yrs).sort((a, b) => (a < b ? 1 : -1));
  }, [dailyArchive]);

  const filteredArchive = useMemo(() => {
    const q = historyFilter.trim().toLowerCase();
    return dailyArchive.filter((d) => {
      if (historyYearFilter !== 'all' && !d.dateKey.startsWith(historyYearFilter)) return false;
      if (q) {
        const hit =
          d.dateKey.includes(q) ||
          formatUzDate(d.dateKey).includes(q) ||
          (d.shift?.note || '').toLowerCase().includes(q) ||
          d.sales.some(
            (s) =>
              s.receiptNumber.toLowerCase().includes(q) ||
              s.customerName.toLowerCase().includes(q)
          );
        if (!hit) return false;
      }
      return true;
    });
  }, [dailyArchive, historyYearFilter, historyFilter]);

  const isTodayClosed = todaySummary?.shift?.status === 'closed';

  const handleCloseTodayShift = async () => {
    if (!todaySummary) return;
    setBusy(true);
    try {
      const nowIso = new Date().toISOString();
      const existingOpen = cashboxShifts
        .filter((s) => s.dateKey === todayKey && s.status === 'open')
        .sort((a, b) => (a.openedAtIso < b.openedAtIso ? 1 : -1))[0];

      const snapshot = {
        status: 'closed' as const,
        closedBy: userName || 'Kassir',
        closedAtIso: nowIso,
        salesCount: Math.max(0, todaySummary.salesCount),
        totalSales: Math.max(0, todaySummary.totalSales),
        totalIncome: Math.max(0, todaySummary.totalIncome),
        totalExpense: Math.max(0, todaySummary.totalExpense),
        paidCash: Math.max(0, todaySummary.paidCash),
        paidCard: Math.max(0, todaySummary.paidCard),
        paidOnline: Math.max(0, todaySummary.paidOnline),
        paidTransfer: Math.max(0, todaySummary.paidTransfer),
        debtAdded: Math.max(0, todaySummary.debtAdded),
        closingBalance: totalBalanceUzs,
        note: shiftNote.trim().slice(0, 300),
        updatedAt: tsNow(),
      };

      if (existingOpen) {
        await dataUpdateDoc('cashboxShifts', existingOpen.id, snapshot);
      } else {
        const countToday = cashboxShifts.filter((s) => s.dateKey === todayKey).length;
        const shiftId = createId(`shift_${todayKey.replace(/-/g, '')}`);
        await dataSetDoc('cashboxShifts', shiftId, {
          ownerId,
          dateKey: todayKey,
          shiftLabel: `${formatUzDate(todayKey)} · Smena #${countToday + 1}`,
          openedBy: userName || 'Kassir',
          openedAtIso: nowIso,
          openingBalance: totalBalanceUzs,
          createdAt: tsNow(),
          ...snapshot,
        });
      }
      setShiftNote('');
      showSuccess(`${formatUzDate(todayKey)} kassasi muvaffaqiyatli yopildi va tarixga saqlandi`);
    } catch (err) {
      showError(err, 'Kassani yopishda xatolik');
    } finally {
      setBusy(false);
    }
  };

  const handleOpenNewShift = async (targetDateKey?: string) => {
    const dk = targetDateKey || todayKey;
    setBusy(true);
    try {
      const nowIso = new Date().toISOString();
      const countForDay = cashboxShifts.filter((s) => s.dateKey === dk).length;
      const shiftId = createId(`shift_${dk.replace(/-/g, '')}`);
      await dataSetDoc('cashboxShifts', shiftId, {
        ownerId,
        dateKey: dk,
        shiftLabel: `${formatUzDate(dk)} · Smena #${countForDay + 1}`,
        status: 'open',
        openedBy: userName || 'Kassir',
        closedBy: '',
        openedAtIso: nowIso,
        closedAtIso: '',
        salesCount: 0,
        totalSales: 0,
        totalIncome: 0,
        totalExpense: 0,
        paidCash: 0,
        paidCard: 0,
        paidOnline: 0,
        paidTransfer: 0,
        debtAdded: 0,
        openingBalance: totalBalanceUzs,
        closingBalance: totalBalanceUzs,
        note: '',
        createdAt: tsNow(),
        updatedAt: tsNow(),
      });
      showSuccess('Yangi kassa smenasi ochildi! Endi savdo qilishingiz mumkin.');
    } catch (err) {
      showError(err, 'Yangi kassa ochishda xatolik');
    } finally {
      setBusy(false);
    }
  };

  const handleReopenShift = async (shift: CashboxShift) => {
    setBusy(true);
    try {
      await dataUpdateDoc('cashboxShifts', shift.id, {
        status: 'open',
        updatedAt: tsNow(),
      });
      showSuccess(`${shift.shiftLabel} qayta ochildi (tahrirlash uchun)`);
    } catch (err) {
      showError(err, 'Xatolik');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveShiftNoteEdit = async (shift: CashboxShift) => {
    setBusy(true);
    try {
      await dataUpdateDoc('cashboxShifts', shift.id, {
        note: editingShiftNote.trim().slice(0, 300),
        updatedAt: tsNow(),
      });
      setEditingShiftId(null);
      showSuccess('Smena izohi yangilandi');
    } catch (err) {
      showError(err, 'Xatolik');
    } finally {
      setBusy(false);
    }
  };

  const handleOpenEditTx = (tx: Transaction) => {
    setEditingTx(tx);
    setTxType(tx.type);
    setFormCbId(tx.cashboxId);
    setFormToCbId(tx.toCashboxId || cashboxes[1]?.id || cashboxes[0]?.id || '');
    setFormAmount(String(tx.amount));
    setFormDesc(tx.description || '');
    setAddModalOpen(true);
  };

  const handleSaveTx = async (e: React.FormEvent) => {
    e.preventDefault();
    const fromCb = cashboxes.find((c) => c.id === (formCbId || cashboxes[0]?.id));
    const toCb =
      txType === 'transfer'
        ? cashboxes.find((c) => c.id === (formToCbId || cashboxes[1]?.id))
        : null;
    const amt = Number(formAmount);
    if (!fromCb || !amt || amt <= 0) {
      showError(new Error("To'g'ri kassa va summa kiriting."));
      return;
    }
    if (txType === 'transfer' && (!toCb || toCb.id === fromCb.id)) {
      showError(new Error('Ikki xil kassa tanlang.'));
      return;
    }
    setBusy(true);
    try {
      // If editing an existing entry, compute post-reversal balances so we never overwrite the reversal with stale state
      let adjustedFromCb = fromCb;
      let adjustedToCb = toCb;
      if (editingTx) {
        await deleteTransactionAction({ tx: editingTx, cashboxes, usdRate });
        const usdMatch = editingTx.description.match(/\((\d+(?:\.\d+)?)\s*USD\)/i);
        const parsedUsd = usdMatch ? Number(usdMatch[1]) : null;
        const deltaForBox = (cb: Cashbox): number => {
          let d = 0;
          if (cb.id === editingTx.cashboxId) {
            const rawFrom =
              cb.currency === 'USD'
                ? parsedUsd !== null && !isNaN(parsedUsd)
                  ? parsedUsd
                  : Number((editingTx.amount / usdRate).toFixed(2))
                : editingTx.amount;
            d += editingTx.type === 'income' ? -rawFrom : rawFrom;
          }
          if (editingTx.type === 'transfer' && cb.id === editingTx.toCashboxId) {
            const oldFrom = cashboxes.find((c) => c.id === editingTx.cashboxId);
            const rawTo =
              cb.currency === 'USD'
                ? parsedUsd !== null && !isNaN(parsedUsd) && oldFrom?.currency === 'USD'
                  ? parsedUsd
                  : Number((editingTx.amount / usdRate).toFixed(2))
                : editingTx.amount;
            d -= rawTo;
          }
          return d;
        };
        adjustedFromCb = {
          ...fromCb,
          balance: Number((fromCb.balance + deltaForBox(fromCb)).toFixed(2)),
        };
        if (toCb) {
          adjustedToCb = {
            ...toCb,
            balance: Number((toCb.balance + deltaForBox(toCb)).toFixed(2)),
          };
        }
      }
      await recordFinanceTransaction({
        ownerId,
        type: txType,
        category:
          txType === 'transfer'
            ? "Kassadan kassaga pul o'tkazish"
            : txType === 'income'
            ? 'Kirim'
            : 'Xarajat',
        amount: amt,
        cashbox: adjustedFromCb,
        toCashbox: adjustedToCb,
        usdRate,
        description:
          formDesc.trim() ||
          (txType === 'transfer'
            ? "Kassadan kassaga pul o'tkazish"
            : txType === 'income'
            ? 'Kirim'
            : 'Xarajat'),
      });
      setAddModalOpen(false);
      setEditingTx(null);
      setFormAmount('');
      setFormDesc('');
      showSuccess(editingTx ? 'Operatsiya yangilandi' : 'Saqlandi');
    } catch (err) {
      showError(err, 'Saqlashda xatolik');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateCashbox = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cbName.trim()) return;
    setBusy(true);
    try {
      const id = createId('cb');
      await dataSetDoc('cashboxes', id, {
        ownerId,
        name: cbName.trim(),
        type: cbType,
        currency: cbCurrency,
        balance: 0,
        createdAt: tsNow(),
        updatedAt: tsNow(),
      });
      setNewCbOpen(false);
      setCbName('');
      showSuccess('Yangi kassa yaratildi');
    } catch (err) {
      showError(err, 'Xatolik');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveBalance = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = activeCashbox || cashboxes[0];
    if (!target) return;
    const nextVal = Math.max(0, Number(balValue) || 0);
    setBusy(true);
    try {
      await setCashboxBalanceAction({
        ownerId,
        cashbox: target,
        newBalance: nextVal,
        logDifference: true,
        note: 'Kassa balansi yangilandi',
      });
      setEditBalOpen(false);
      showSuccess(`${target.name}: ${formatCurrency(nextVal, target.currency)}`);
    } catch (err) {
      showError(err, 'Xatolik');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteTx = async (tx: Transaction) => {
    setBusy(true);
    try {
      await deleteTransactionAction({ tx, cashboxes, usdRate });
      showSuccess("O'chirildi va kassa qaytarildi");
    } catch (err) {
      showError(err, 'Xatolik');
    } finally {
      setBusy(false);
    }
  };

  const handleReturnSaleFromCashbox = async (sale: Sale) => {
    setReturnBusy(true);
    try {
      await processSaleReturn(ownerId, sale, products, stockLevels, cashboxes, customers);
      setSelectedSale(null);
      showSuccess(`Chek № ${sale.receiptNumber} qaytarildi`);
    } catch (err) {
      showError(err, 'Qaytarishda xatolik');
    } finally {
      setReturnBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F2F3F5] flex flex-col relative">
      {/* Electric Royal Blue Cashbox Header */}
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
                className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-white/15 cursor-pointer"
              >
                <ArrowLeft className="w-6 h-6" />
              </button>
              <input
                type="text"
                autoFocus
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Tranzaksiya qidirish..."
                className="flex-1 bg-white/15 placeholder:text-white/75 text-white text-sm px-3 py-2 rounded-lg focus:outline-none"
              />
            </div>
          ) : (
            <>
              <div className="flex items-center gap-1 min-w-0 relative">
                <button
                  type="button"
                  onClick={onBack}
                  aria-label="Orqaga"
                  className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-white/15 cursor-pointer shrink-0"
                >
                  <ArrowLeft className="w-6 h-6" />
                </button>
                <button
                  type="button"
                  onClick={() => setCbDropdownOpen((v) => !v)}
                  className="flex items-center gap-1 text-[17px] font-semibold truncate cursor-pointer py-1"
                >
                  <span className="truncate max-w-[165px] sm:max-w-[300px]">{headerLabel}</span>
                  <ChevronDown className="w-4 h-4 shrink-0" />
                </button>

                {cbDropdownOpen && (
                  <div className="absolute left-2 top-12 w-64 bg-white text-slate-900 rounded-xl border border-slate-200 shadow-xl py-1.5 z-50">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCbId('all');
                        setCbDropdownOpen(false);
                      }}
                      className={`w-full px-4 py-2.5 flex items-center justify-between text-xs hover:bg-slate-50 cursor-pointer ${
                        selectedCbId === 'all' ? 'text-[#0A3EFF] font-semibold' : ''
                      }`}
                    >
                      <span>Barcha kassalar</span>
                      <span className="font-mono">{formatUZS(totalBalanceUzs)}</span>
                    </button>
                    {cashboxes.map((cb) => (
                      <button
                        key={cb.id}
                        type="button"
                        onClick={() => {
                          setSelectedCbId(cb.id);
                          setCbDropdownOpen(false);
                        }}
                        className={`w-full px-4 py-2.5 flex items-center justify-between text-xs hover:bg-slate-50 cursor-pointer ${
                          selectedCbId === cb.id ? 'text-[#0A3EFF] font-semibold' : ''
                        }`}
                      >
                        <span className="truncate pr-2">{cb.name}</span>
                        <span className="font-mono shrink-0">
                          {formatCurrency(cb.balance, cb.currency)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center shrink-0 relative">
                <button
                  type="button"
                  onClick={() => {
                    setDailyTab('today');
                    setDailyModalOpen(true);
                  }}
                  title="Kunlik kassa va tarix"
                  aria-label="Kunlik kassa va tarix"
                  className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-white/15 cursor-pointer"
                >
                  <CalendarDays className="w-5 h-5" />
                </button>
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
                  onClick={() => setMoreOpen((v) => !v)}
                  aria-label="Boshqa amallar"
                  className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-white/15 cursor-pointer"
                >
                  <MoreVertical className="w-5 h-5" />
                </button>

                {moreOpen && (
                  <div className="absolute right-0 top-12 w-52 bg-white text-slate-900 rounded-xl border border-slate-200 shadow-xl py-1.5 z-50 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setDailyTab('today');
                        setDailyModalOpen(true);
                        setMoreOpen(false);
                      }}
                      className="w-full px-4 py-2.5 text-left hover:bg-slate-50 cursor-pointer font-medium text-[#0A3EFF]"
                    >
                      Bugungi kassa / Yopish
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDailyTab('history');
                        setDailyModalOpen(true);
                        setMoreOpen(false);
                      }}
                      className="w-full px-4 py-2.5 text-left hover:bg-slate-50 cursor-pointer"
                    >
                      Kassa tarixi (kunlik)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const target = activeCashbox || cashboxes[0];
                        setBalValue(String(target?.balance ?? 0));
                        setEditBalOpen(true);
                        setMoreOpen(false);
                      }}
                      className="w-full px-4 py-2.5 text-left hover:bg-slate-50 cursor-pointer"
                    >
                      Balansni tahrirlash
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setNewCbOpen(true);
                        setMoreOpen(false);
                      }}
                      className="w-full px-4 py-2.5 text-left hover:bg-slate-50 cursor-pointer"
                    >
                      Yangi kassa qo&apos;shish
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

        {/* Exact 4 Tabs: Hammasi | Kirim | Xarajat | Ayirboshlash */}
        <div className="grid grid-cols-4 text-[13px] font-medium">
          {(
            [
              { id: 'all', label: 'Hammasi' },
              { id: 'income', label: 'Kirim' },
              { id: 'expense', label: 'Xarajat' },
              { id: 'transfer', label: 'Ayirboshlash' },
            ] as Array<{ id: CashTab; label: string }>
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`py-3 text-center transition-colors relative cursor-pointer ${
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

      {/* Content */}
      <div className="flex-1 pb-24 no-print">
        {/* Current Balance + Daily Shift Control Strip */}
        <div className="bg-white border-b border-slate-200 px-3 sm:px-4 py-2.5 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-500">
              {activeCashbox ? activeCashbox.name : 'Umumiy kassa balansi'}:
            </span>
            <span className="font-mono font-bold text-[#0A3EFF] text-sm">
              {activeCashbox
                ? formatCurrency(activeCashbox.balance, activeCashbox.currency)
                : formatUZS(totalBalanceUzs)}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100">
            <div className="flex items-center gap-1.5 text-[11.5px] min-w-0">
              {isTodayClosed ? (
                <span className="inline-flex items-center gap-1 font-semibold text-amber-700 truncate">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  Bugungi kassa yopilgan ({formatUzDate(todayKey)})
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 truncate">
                  <Unlock className="w-3.5 h-3.5 shrink-0" />
                  Bugun ochiq · {todaySummary?.salesCount || 0} chek ·{' '}
                  {formatUZS(todaySummary?.totalSales || 0)}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setDailyTab('history');
                  setDailyModalOpen(true);
                }}
                className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-[11px] font-semibold cursor-pointer"
              >
                Tarix
              </button>
              <button
                type="button"
                onClick={() => {
                  setDailyTab('today');
                  setDailyModalOpen(true);
                }}
                className={`px-2.5 py-1 rounded-lg text-white text-[11px] font-semibold cursor-pointer ${
                  isTodayClosed
                    ? 'bg-[#0A3EFF] hover:bg-[#0832D6]'
                    : 'bg-slate-900 hover:bg-slate-800'
                }`}
              >
                {isTodayClosed ? 'Yangi kassa' : 'Kassani yopish'}
              </button>
            </div>
          </div>
        </div>

        {/* Date-grouped Cashbox List — split-payment sales grouped inside distinct bordered cards */}
        {groupedByDate.length === 0 ? (
          <div className="py-16 text-center text-sm text-slate-400">
            Operatsiyalar yo&apos;q (0 so&apos;m)
          </div>
        ) : (
          groupedByDate.map(({ dateKey, entries, dayIncome, dayExpense }) => (
            <div key={dateKey} className="px-2.5 sm:px-3 pt-4 space-y-2.5">
              {/* Date Heading + Daily Totals */}
              <div className="flex items-center justify-between px-1">
                <button
                  type="button"
                  onClick={() => {
                    setDailyTab('history');
                    setExpandedDateKey(dateKey);
                    setDailyModalOpen(true);
                  }}
                  className="text-[13px] font-bold text-[#1442E6] hover:underline cursor-pointer"
                >
                  {formatUzDate(dateKey)}{' '}
                  {dateKey === todayKey ? '(Bugun)' : ''}
                </button>
                <div className="text-[11px] font-mono space-x-2">
                  {dayIncome > 0 && (
                    <span className="text-emerald-700 font-semibold">
                      +{new Intl.NumberFormat('en-US').format(Math.round(dayIncome))}
                    </span>
                  )}
                  {dayExpense > 0 && (
                    <span className="text-rose-600 font-semibold">
                      -{new Intl.NumberFormat('en-US').format(Math.round(dayExpense))}
                    </span>
                  )}
                </div>
              </div>

              <div className="space-y-2.5">
                {entries.map((entry) => {
                  // === SALE GROUP CARD (visually separates each sale & all split payments!) ===
                  if (entry.kind === 'sale_group') {
                    const isSplit =
                      entry.items.length > 1 || (entry.sale && entry.sale.debtAdded > 0);
                    const sale = entry.sale;
                    const receiptCode = sale?.receiptNumber || entry.items[0].description.split(' ')[0] || entry.referenceId.slice(-6);
                    const customerLabel = sale?.customerName || 'Umumiy xaridor';
                    const saleGrandTotal = sale ? sale.totalAmount : entry.totalAmount;

                    return (
                      <div
                        key={entry.key}
                        className={`bg-white rounded-xl border overflow-hidden shadow-2xs ${
                          isSplit
                            ? 'border-[#0A3EFF]/35 border-l-4 border-l-[#0A3EFF]'
                            : 'border-slate-200 border-l-4 border-l-emerald-500'
                        }`}
                      >
                        {/* Header row */}
                        <div className="px-3.5 py-2.5 bg-slate-50/70 border-b border-slate-100 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-[13px] font-bold text-[#1442E6]">
                                № {receiptCode}
                              </span>
                              {isSplit && (
                                <span className="text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-[#E9EDFF] text-[#0A3EFF]">
                                  Aralash to&apos;lov
                                </span>
                              )}
                              {sale?.status === 'returned' && (
                                <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-rose-100 text-rose-700">
                                  Qaytarilgan
                                </span>
                              )}
                            </div>
                            <p className="text-[12px] text-slate-600 truncate">
                              {customerLabel} · {getTimeStr(entry.createdAt)}
                            </p>
                          </div>
                          {sale && (
                            <button
                              type="button"
                              onClick={() => setSelectedSale(sale)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold text-slate-700 hover:border-[#0A3EFF] hover:text-[#0A3EFF] cursor-pointer shrink-0"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              Chek
                            </button>
                          )}
                        </div>

                        {/* Individual Payment Lines */}
                        <div className="divide-y divide-slate-100">
                          {entry.items.map((tx) => {
                            const cb = cashboxes.find((c) => c.id === tx.cashboxId);
                            const methodLabel = getCashboxTypeLabel(cb, tx);
                            const formattedNum = new Intl.NumberFormat('en-US').format(
                              Math.round(tx.amount)
                            );
                            return (
                              <div
                                key={tx.id}
                                className="px-3.5 py-2 flex items-center justify-between gap-2 text-[13px]"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                                  <span className="font-medium text-slate-800 truncate">
                                    {methodLabel}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <span className="font-mono font-semibold text-emerald-700">
                                    so&apos;m {formattedNum}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteTx(tx)}
                                    disabled={busy}
                                    aria-label="O'chirish"
                                    className="text-slate-300 hover:text-rose-600 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}

                          {sale && sale.debtAdded > 0 && (
                            <div className="px-3.5 py-2 flex items-center justify-between gap-2 text-[13px] bg-amber-50/40">
                              <div className="flex items-center gap-2">
                                <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
                                <span className="font-medium text-amber-800">Nasiya (qarz)</span>
                              </div>
                              <span className="font-mono font-semibold text-amber-700">
                                so&apos;m {new Intl.NumberFormat('en-US').format(Math.round(sale.debtAdded))}
                              </span>
                            </div>
                          )}
                        </div>

                        {/* Total Footer */}
                        <div className="px-3.5 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-[13px]">
                          <span className="font-semibold text-slate-600">
                            {isSplit ? 'Umumiy savdo summasi:' : 'Jami:'}
                          </span>
                          <span className="font-mono font-bold text-[#0A3EFF]">
                            {formatUZS(saleGrandTotal)}
                          </span>
                        </div>
                      </div>
                    );
                  }

                  // === SINGLE TRANSACTION CARD ===
                  const tx = entry.items[0];
                  const cb = cashboxes.find((c) => c.id === tx.cashboxId);
                  const txNum = tx.referenceId || tx.id.slice(-6);
                  const typeLabel =
                    tx.type === 'income'
                      ? 'Kirim'
                      : tx.type === 'expense'
                      ? 'Xarajat'
                      : 'Ayirboshlash';
                  const amountColor =
                    tx.type === 'income'
                      ? 'text-emerald-600'
                      : tx.type === 'expense'
                      ? 'text-rose-600'
                      : 'text-[#0A3EFF]';
                  const cornerColor =
                    tx.type === 'income'
                      ? 'border-t-emerald-500'
                      : tx.type === 'expense'
                      ? 'border-t-rose-500'
                      : 'border-t-[#0A3EFF]';
                  const formattedNum = new Intl.NumberFormat('en-US').format(Math.round(tx.amount));

                  return (
                    <div
                      key={entry.key}
                      className="relative bg-white rounded-xl border border-slate-200 px-4 py-3.5 flex flex-col gap-1 shadow-2xs overflow-hidden"
                    >
                      <span
                        aria-hidden="true"
                        className={`absolute top-0 left-0 w-0 h-0 border-t-[15px] border-r-[15px] ${cornerColor} border-r-transparent`}
                      />
                      <div className="flex items-center justify-between text-[12.5px] pl-1">
                        <span className="text-[#1442E6] font-medium">№ {txNum.slice(-6)}</span>
                        <span className="text-emerald-600 font-medium">Bajarilgan</span>
                      </div>
                      <div className="flex items-center justify-between gap-3 pl-1">
                        <span className="text-[14.5px] text-slate-900 truncate">
                          {tx.description || tx.category}
                        </span>
                        <span className="text-[13.5px] font-medium shrink-0 whitespace-nowrap">
                          <span className={`font-mono font-semibold ${amountColor}`}>
                            so&apos;m {formattedNum}
                          </span>
                          <span className="text-slate-300 mx-1">|</span>
                          <span className="text-slate-800">{getCashboxTypeLabel(cb, tx)}</span>
                        </span>
                      </div>
                      <div className="flex items-center justify-between pl-1 pt-0.5">
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => handleOpenEditTx(tx)}
                            disabled={busy}
                            className="text-slate-400 hover:text-[#0A3EFF] cursor-pointer"
                            aria-label="Tahrirlash"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteTx(tx)}
                            disabled={busy}
                            className="text-slate-300 hover:text-rose-600 cursor-pointer"
                            aria-label="O'chirish"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <span className="text-[11.5px] text-slate-400">
                          {typeLabel} · {getTimeStr(toDateObj(tx.createdAt))}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Floating Blue + Button */}
      <button
        type="button"
        onClick={() => {
          setEditingTx(null);
          setTxType(activeTab === 'all' ? 'expense' : activeTab);
          if (!formCbId && cashboxes[0]?.id) setFormCbId(cashboxes[0].id);
          setFormAmount('');
          setFormDesc('');
          setAddModalOpen(true);
        }}
        aria-label="Yangi operatsiya"
        className="fixed right-5 bottom-6 z-30 w-14 h-14 rounded-2xl bg-[#0A3EFF] hover:bg-[#0832D6] text-white shadow-lg flex items-center justify-center cursor-pointer transition-transform active:scale-95 no-print"
      >
        <Plus className="w-7 h-7 stroke-[2.2]" />
      </button>

      {/* === DAILY CASHBOX CLOSING / OPENING & PERMANENT HISTORY MODAL === */}
      {dailyModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 sm:p-4 no-print">
          <div className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl max-h-[92vh] flex flex-col border border-slate-200 overflow-hidden shadow-2xl">
            {/* Modal Header */}
            <div className="bg-[#0A3EFF] text-white px-4 py-3 flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-base font-bold">Kunlik kassa va tarix</h3>
                <p className="text-[11px] text-white/80">
                  Har bir kun alohida saqlanadi (barcha qurilmalarda sinxron)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDailyModalOpen(false)}
                className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Tabs */}
            <div className="grid grid-cols-2 border-b border-slate-200 bg-slate-50 text-xs font-semibold shrink-0">
              <button
                type="button"
                onClick={() => setDailyTab('today')}
                className={`py-3 relative cursor-pointer ${
                  dailyTab === 'today' ? 'text-[#0A3EFF] bg-white' : 'text-slate-500'
                }`}
              >
                Bugungi kassa ({formatUzDate(todayKey)})
                {dailyTab === 'today' && (
                  <span className="absolute bottom-0 left-0 right-0 h-[3px] bg-[#0A3EFF]" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setDailyTab('history')}
                className={`py-3 relative cursor-pointer ${
                  dailyTab === 'history' ? 'text-[#0A3EFF] bg-white' : 'text-slate-500'
                }`}
              >
                Kassa tarixi ({dailyArchive.length} kun)
                {dailyTab === 'history' && (
                  <span className="absolute bottom-0 left-0 right-0 h-[3px] bg-[#0A3EFF]" />
                )}
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {dailyTab === 'today' && todaySummary && (
                <>
                  {/* Status Banner */}
                  <div
                    className={`rounded-xl p-3 border flex items-center justify-between gap-2 ${
                      isTodayClosed
                        ? 'bg-amber-50 border-amber-200 text-amber-900'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-xs font-semibold">
                      {isTodayClosed ? (
                        <CheckCircle2 className="w-4 h-4 text-amber-600 shrink-0" />
                      ) : (
                        <Unlock className="w-4 h-4 text-emerald-600 shrink-0" />
                      )}
                      <div>
                        <p>{isTodayClosed ? 'Bugungi kassa yopilgan' : 'Bugungi kassa ochiq'}</p>
                        {todaySummary.shift?.closedAtIso && isTodayClosed && (
                          <p className="text-[11px] font-normal opacity-80">
                            Yopildi: {todaySummary.shift.closedBy} ·{' '}
                            {getTimeStr(new Date(todaySummary.shift.closedAtIso))}
                          </p>
                        )}
                      </div>
                    </div>
                    <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-white/80">
                      {todaySummary.salesCount} chek
                    </span>
                  </div>

                  {/* Summary Numbers */}
                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <div className="p-3 rounded-xl bg-blue-50 border border-blue-100">
                      <p className="text-slate-600">Jami savdo (obshiy)</p>
                      <p className="text-base font-mono font-bold text-[#0A3EFF] mt-0.5">
                        {formatUZS(todaySummary.totalSales)}
                      </p>
                    </div>
                    <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-100">
                      <p className="text-slate-600">Kirim jami</p>
                      <p className="text-base font-mono font-bold text-emerald-700 mt-0.5">
                        {formatUZS(todaySummary.totalIncome)}
                      </p>
                    </div>
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-100">
                      <p className="text-slate-600">Chiqim / Xarajat</p>
                      <p className="text-base font-mono font-bold text-rose-700 mt-0.5">
                        {formatUZS(todaySummary.totalExpense)}
                      </p>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-100 border border-slate-200">
                      <p className="text-slate-600">Sof qoldiq (bugun)</p>
                      <p className="text-base font-mono font-bold text-slate-900 mt-0.5">
                        {formatUZS(todaySummary.totalIncome - todaySummary.totalExpense)}
                      </p>
                    </div>
                  </div>

                  {/* Breakdown by Payment Method */}
                  <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 text-xs">
                    <div className="px-3.5 py-2 bg-slate-50 font-semibold text-slate-700">
                      To&apos;lov turlari bo&apos;yicha
                    </div>
                    <div className="px-3.5 py-2 flex justify-between">
                      <span>Naqd</span>
                      <span className="font-mono font-semibold">{formatUZS(todaySummary.paidCash)}</span>
                    </div>
                    <div className="px-3.5 py-2 flex justify-between">
                      <span>Terminal</span>
                      <span className="font-mono font-semibold">{formatUZS(todaySummary.paidCard)}</span>
                    </div>
                    <div className="px-3.5 py-2 flex justify-between">
                      <span>Click / Payme / Onlayn</span>
                      <span className="font-mono font-semibold">{formatUZS(todaySummary.paidOnline)}</span>
                    </div>
                    <div className="px-3.5 py-2 flex justify-between">
                      <span>Bank o&apos;tkazma</span>
                      <span className="font-mono font-semibold">{formatUZS(todaySummary.paidTransfer)}</span>
                    </div>
                    <div className="px-3.5 py-2 flex justify-between text-amber-700">
                      <span>Nasiya</span>
                      <span className="font-mono font-semibold">{formatUZS(todaySummary.debtAdded)}</span>
                    </div>
                  </div>

                  {/* Today's Receipts List */}
                  <div className="space-y-2">
                    <p className="text-xs font-bold text-slate-700">
                      Bugungi cheklar ({todaySummary.sales.length} ta)
                    </p>
                    {todaySummary.sales.length === 0 ? (
                      <p className="text-xs text-slate-400 text-center py-4 border border-dashed border-slate-200 rounded-xl">
                        Bugun hali savdo qilinmagan
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl max-h-56 overflow-y-auto">
                        {todaySummary.sales.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => setSelectedSale(s)}
                            className="w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-slate-50 cursor-pointer text-xs"
                          >
                            <div className="min-w-0 pr-2">
                              <p className="font-semibold text-slate-900 truncate">
                                № {s.receiptNumber} · {s.customerName}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                {getTimeStr(toDateObj(s.createdAt))} · {s.items.length} xil
                                {s.status === 'returned' ? ' · Qaytarilgan' : ''}
                              </p>
                            </div>
                            <span className="font-mono font-bold text-[#0A3EFF] shrink-0">
                              {formatUZS(s.totalAmount)}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Close or Open New Shift Actions */}
                  {!isTodayClosed ? (
                    <div className="space-y-2.5 pt-2 border-t border-slate-200">
                      <input
                        type="text"
                        value={shiftNote}
                        onChange={(e) => setShiftNote(e.target.value)}
                        placeholder="Kassani yopish izohi (ixtiyoriy)..."
                        className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-xs"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleCloseTodayShift}
                        className="w-full py-3 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Lock className="w-4 h-4" />
                        <span>{busy ? 'Yopilmoqda...' : 'Bugungi kassani yopish'}</span>
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2 pt-2 border-t border-slate-200">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleOpenNewShift(todayKey)}
                        className="w-full py-3 rounded-xl bg-[#0A3EFF] hover:bg-[#0832D6] disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Unlock className="w-4 h-4" />
                        <span>{busy ? 'Ochilmoqda...' : 'Yangi kassa ochish'}</span>
                      </button>
                      {todaySummary.shift && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleReopenShift(todaySummary.shift!)}
                          className="w-full py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-slate-50 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Oldingi smenani qayta ochish (tahrirlash)</span>
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}

              {dailyTab === 'history' && (
                <div className="space-y-3">
                  {/* Search & Year Filter */}
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={historyFilter}
                      onChange={(e) => setHistoryFilter(e.target.value)}
                      placeholder="Sana (2025-12-01), chek yoki mijoz..."
                      className="flex-1 px-3 py-2 border border-slate-200 rounded-xl text-xs"
                    />
                    <select
                      value={historyYearFilter}
                      onChange={(e) => setHistoryYearFilter(e.target.value)}
                      className="px-2.5 py-2 border border-slate-200 rounded-xl text-xs bg-white font-mono"
                    >
                      <option value="all">Barcha yil</option>
                      {archiveYears.map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </select>
                  </div>

                  {filteredArchive.length === 0 ? (
                    <p className="text-center text-xs text-slate-400 py-8">Tarix topilmadi</p>
                  ) : (
                    <div className="space-y-2.5">
                      {filteredArchive.map((day) => {
                        const expanded = expandedDateKey === day.dateKey;
                        const isClosed = day.shift?.status === 'closed';
                        return (
                          <div
                            key={day.dateKey}
                            className="rounded-xl border border-slate-200 bg-white overflow-hidden"
                          >
                            <button
                              type="button"
                              onClick={() => setExpandedDateKey(expanded ? null : day.dateKey)}
                              className="w-full px-3.5 py-3 flex items-center justify-between text-left hover:bg-slate-50 cursor-pointer"
                            >
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="text-sm font-bold text-[#1442E6] font-mono">
                                    {formatUzDate(day.dateKey)}
                                  </span>
                                  {day.dateKey === todayKey && (
                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-100 text-[#0A3EFF]">
                                      Bugun
                                    </span>
                                  )}
                                  {isClosed ? (
                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                                      Yopilgan
                                    </span>
                                  ) : (
                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700">
                                      Ochiq
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-slate-500 mt-0.5">
                                  {day.salesCount} chek · Kirim:{' '}
                                  {new Intl.NumberFormat('en-US').format(Math.round(day.totalIncome))} ·
                                  Chiqim:{' '}
                                  {new Intl.NumberFormat('en-US').format(Math.round(day.totalExpense))}
                                </p>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="text-xs font-mono font-bold text-slate-900">
                                  {formatUZS(day.totalSales)}
                                </span>
                                {expanded ? (
                                  <ChevronUp className="w-4 h-4 text-slate-400" />
                                ) : (
                                  <ChevronDown className="w-4 h-4 text-slate-400" />
                                )}
                              </div>
                            </button>

                            {expanded && (
                              <div className="px-3.5 pb-3.5 pt-2 border-t border-slate-100 bg-slate-50/50 space-y-2.5 text-xs">
                                <div className="grid grid-cols-2 gap-1.5 font-mono text-[11px]">
                                  <div className="bg-white rounded-lg p-2 border border-slate-200">
                                    Naqd: <strong>{formatUZS(day.paidCash)}</strong>
                                  </div>
                                  <div className="bg-white rounded-lg p-2 border border-slate-200">
                                    Terminal: <strong>{formatUZS(day.paidCard)}</strong>
                                  </div>
                                  <div className="bg-white rounded-lg p-2 border border-slate-200">
                                    Onlayn: <strong>{formatUZS(day.paidOnline)}</strong>
                                  </div>
                                  <div className="bg-white rounded-lg p-2 border border-slate-200">
                                    Bank: <strong>{formatUZS(day.paidTransfer)}</strong>
                                  </div>
                                </div>

                                {day.shift && (
                                  <div className="bg-white rounded-lg p-2.5 border border-slate-200 space-y-1.5">
                                    {editingShiftId === day.shift.id ? (
                                      <div className="flex gap-1.5">
                                        <input
                                          type="text"
                                          value={editingShiftNote}
                                          onChange={(e) => setEditingShiftNote(e.target.value)}
                                          className="flex-1 px-2 py-1 border border-slate-300 rounded-lg text-xs"
                                          placeholder="Izoh..."
                                        />
                                        <button
                                          type="button"
                                          onClick={() => handleSaveShiftNoteEdit(day.shift!)}
                                          className="px-2.5 py-1 rounded-lg bg-[#0A3EFF] text-white font-semibold cursor-pointer"
                                        >
                                          Saqlash
                                        </button>
                                      </div>
                                    ) : (
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="text-slate-600">
                                          Izoh: {day.shift.note || '—'}
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setEditingShiftId(day.shift!.id);
                                            setEditingShiftNote(day.shift!.note || '');
                                          }}
                                          className="text-[#0A3EFF] font-semibold cursor-pointer shrink-0"
                                        >
                                          Tahrirlash
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                )}

                                {day.sales.length > 0 && (
                                  <div className="divide-y divide-slate-100 bg-white rounded-lg border border-slate-200">
                                    {day.sales.map((s) => (
                                      <button
                                        key={s.id}
                                        type="button"
                                        onClick={() => setSelectedSale(s)}
                                        className="w-full px-3 py-2 flex items-center justify-between text-left hover:bg-slate-50 cursor-pointer"
                                      >
                                        <span className="truncate pr-2">
                                          № {s.receiptNumber} · {s.customerName}
                                        </span>
                                        <span className="font-mono font-semibold text-[#0A3EFF] shrink-0">
                                          {formatUZS(s.totalAmount)}
                                        </span>
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Transaction Modal */}
      {addModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 no-print">
          <form
            onSubmit={handleSaveTx}
            className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4 border border-slate-200"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editingTx ? 'Kassa amalini tahrirlash' : 'Yangi kassa amali'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setAddModalOpen(false);
                  setEditingTx(null);
                }}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-xl">
              {(['income', 'expense', 'transfer'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTxType(t)}
                  className={`py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                    txType === t ? 'bg-[#0A3EFF] text-white' : 'text-slate-600'
                  }`}
                >
                  {t === 'income' ? 'Kirim' : t === 'expense' ? 'Xarajat' : 'Ayirbosh'}
                </button>
              ))}
            </div>
            <select
              value={formCbId || cashboxes[0]?.id || ''}
              onChange={(e) => setFormCbId(e.target.value)}
              className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm bg-white"
            >
              {cashboxes.map((cb) => (
                <option key={cb.id} value={cb.id}>
                  {cb.name} ({formatCurrency(cb.balance, cb.currency)})
                </option>
              ))}
            </select>
            {txType === 'transfer' && (
              <select
                value={formToCbId || cashboxes[1]?.id || ''}
                onChange={(e) => setFormToCbId(e.target.value)}
                className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm bg-white"
              >
                {cashboxes.map((cb) => (
                  <option key={cb.id} value={cb.id}>
                    → {cb.name} ({cb.currency})
                  </option>
                ))}
              </select>
            )}
            <input
              type="number"
              required
              min="1"
              autoFocus
              placeholder="Summa"
              value={formAmount}
              onChange={(e) => setFormAmount(e.target.value)}
              className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm font-mono"
            />
            <input
              type="text"
              placeholder="Izoh..."
              value={formDesc}
              onChange={(e) => setFormDesc(e.target.value)}
              className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 bg-[#0A3EFF] hover:bg-[#0832D6] text-white text-sm font-semibold rounded-xl cursor-pointer"
            >
              {busy ? 'Saqlanmoqda...' : 'Saqlash'}
            </button>
          </form>
        </div>
      )}

      {/* New Cashbox Modal */}
      {newCbOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 no-print">
          <form
            onSubmit={handleCreateCashbox}
            className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4 border border-slate-200"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Yangi kassa</h3>
              <button
                type="button"
                onClick={() => setNewCbOpen(false)}
                className="p-1 text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              required
              autoFocus
              placeholder="Kassa nomi"
              value={cbName}
              onChange={(e) => setCbName(e.target.value)}
              className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={cbType}
                onChange={(e) => setCbType(e.target.value as Cashbox['type'])}
                className="px-3 py-2.5 border border-slate-200 rounded-xl text-sm bg-white"
              >
                <option value="naqd">Naqd</option>
                <option value="terminal">Terminal</option>
                <option value="online">Click / Payme</option>
                <option value="bank">Bank</option>
              </select>
              <select
                value={cbCurrency}
                onChange={(e) => setCbCurrency(e.target.value as 'UZS' | 'USD')}
                className="px-3 py-2.5 border border-slate-200 rounded-xl text-sm bg-white"
              >
                <option value="UZS">So&apos;m</option>
                <option value="USD">Dollar</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 bg-[#0A3EFF] text-white text-sm font-semibold rounded-xl cursor-pointer"
            >
              Yaratish
            </button>
          </form>
        </div>
      )}

      {/* Edit Balance Modal */}
      {editBalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 no-print">
          <form
            onSubmit={handleSaveBalance}
            className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4 border border-slate-200"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Balansni tahrirlash ({(activeCashbox || cashboxes[0])?.name})
              </h3>
              <button
                type="button"
                onClick={() => setEditBalOpen(false)}
                className="p-1 text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="number"
              required
              min="0"
              autoFocus
              value={balValue}
              onChange={(e) => setBalValue(e.target.value)}
              className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm font-mono"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 bg-[#0A3EFF] text-white text-sm font-semibold rounded-xl cursor-pointer"
            >
              Saqlash
            </button>
          </form>
        </div>
      )}

      {/* Receipt Preview / Print Modal */}
      {selectedSale && (
        <BitoReceiptModal
          sale={selectedSale}
          businessName={businessName}
          onClose={() => setSelectedSale(null)}
          onReturn={products.length > 0 ? handleReturnSaleFromCashbox : undefined}
          returnBusy={returnBusy}
        />
      )}
    </div>
  );
};
