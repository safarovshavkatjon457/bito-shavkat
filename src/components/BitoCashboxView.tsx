import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  History,
  Lock,
  MoreVertical,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Trash2,
  Unlock,
  Wallet,
  X,
} from 'lucide-react';
import { dataSetDoc, dataUpdateDoc, tsNow } from '../services/dataClient';
import {
  deleteTransactionAction,
  editSaleAction,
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
  parseSaleNoteMeta,
  Product,
  Sale,
  SaleItem,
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
  initialTab?: CashTab;
  headerTitlePrefix?: string;
  onOpenWarehouseInOut?: () => void;
  onBack: () => void;
}

type CashTab = 'all' | 'income' | 'expense' | 'transfer';

function pad(n: number) {
  return String(n).padStart(2, '0');
}

function getDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function formatUzDate(dateKey: string): string {
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  return `${parts[2]}.${parts[1]}.${parts[0]}`;
}

function getTimeStr(d: Date): string {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function getCashboxTypeLabel(cb?: Cashbox, tx?: Transaction): string {
  if (tx) {
    const cat = (tx.category || '').toLowerCase();
    if (cat.includes('uyga olib ketildi') || cat.includes('inkassatsiya')) {
      return 'Uyga olindi';
    }
    if (cat.includes('bank')) {
      const cleaned = tx.category
        .replace(/\(Bank o[‘']tkazma\)/i, '')
        .replace(/tushumi/i, '')
        .trim();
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

function fmtDotNum(raw: string | number): string {
  const digits = String(raw ?? '').replace(/[^0-9]/g, '');
  if (!digits) return '';
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

function stripNumDigits(raw: string): string {
  return raw.replace(/[^0-9]/g, '');
}

function unitShortLabel(unit: Product['unit']): string {
  if (unit === 'm3') return 'm³';
  if (unit === 'm2') return 'm²';
  if (unit === 'metr') return 'm';
  if (unit === 'komplekt') return 'komp';
  return 'dona';
}

function parseDueIsoFromNote(note?: string): string {
  const m = (note || '').match(/Muddat:\s*(\d{4}-\d{2}-\d{2})/i);
  return m ? m[1] : new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
}

function calcSaleTotalLowered(sale: Sale, products: Product[]): number {
  const itemsActualTotal = sale.items.reduce((s, it) => s + it.total, 0);
  const generalDiscount = Math.max(0, Math.round(itemsActualTotal - sale.totalAmount));
  const itemDrops = sale.items.reduce((s, it) => {
    const origPrice = products.find((p) => p.id === it.productId)?.salePrice ?? it.unitPrice;
    return s + (origPrice > it.unitPrice ? Math.round((origPrice - it.unitPrice) * it.qty) : 0);
  }, 0);
  return itemDrops + generalDiscount;
}

function getSaleItemsTitle(sale?: Sale, fallback?: string): string {
  if (sale && sale.items && sale.items.length > 0) {
    return sale.items.map((it) => `${it.name} (${it.qty})`).join(', ');
  }
  return fallback || 'Savdo';
}

function getSaleMethodSummary(
  items: Transaction[],
  sale: Sale | undefined,
  cashboxes: Cashbox[]
): string {
  const parts: string[] = [];
  for (const tx of items) {
    const cb = cashboxes.find((c) => c.id === tx.cashboxId);
    const label = getCashboxTypeLabel(cb, tx);
    if (!parts.includes(label)) parts.push(label);
  }
  if (sale && sale.debtAdded > 0) {
    parts.push('Qarz');
  }
  return parts.length > 0 ? parts.join(' + ') : 'Naqd';
}

function getShiftStartMs(sh: CashboxShift): number {
  if (sh.createdAt && typeof sh.createdAt.toDate === 'function') {
    return sh.createdAt.toDate().getTime();
  }
  return new Date(sh.openedAtIso).getTime();
}

function getShiftEndMs(sh: CashboxShift): number {
  if (sh.closedAtIso) {
    const parsed = new Date(sh.closedAtIso).getTime();
    if (!Number.isNaN(parsed)) return parsed;
  }
  if (sh.updatedAt && typeof sh.updatedAt.toDate === 'function') {
    return sh.updatedAt.toDate().getTime();
  }
  return Date.now();
}

interface EntryGroup {
  kind: 'sale_group' | 'single';
  key: string;
  referenceId: string;
  sale?: Sale;
  items: Transaction[];
  totalAmount: number;
  createdAt: Date;
}

function buildEntryGroups(items: Transaction[], saleById: Map<string, Sale>): EntryGroup[] {
  const buckets = new Map<string, Transaction[]>();
  const order: string[] = [];

  for (const tx of items) {
    const matchedSale = tx.referenceId ? saleById.get(tx.referenceId) : undefined;
    const isSaleIncome =
      tx.type === 'income' &&
      (Boolean(matchedSale) || (tx.referenceId || '').startsWith('sale_'));
    const key = isSaleIncome && tx.referenceId ? `sale_${tx.referenceId}` : `single_${tx.id}`;
    if (!buckets.has(key)) {
      buckets.set(key, []);
      order.push(key);
    }
    buckets.get(key)!.push(tx);
  }

  return order.map((key) => {
    const list = buckets.get(key)!;
    const first = list[0];
    if (key.startsWith('sale_') && first.referenceId) {
      return {
        kind: 'sale_group',
        key,
        referenceId: first.referenceId,
        sale: saleById.get(first.referenceId),
        items: list,
        totalAmount: list.reduce((s, it) => s + it.amount, 0),
        createdAt: toDateObj(first.createdAt),
      };
    }
    return {
      kind: 'single',
      key,
      referenceId: first.referenceId,
      items: list,
      totalAmount: first.amount,
      createdAt: toDateObj(first.createdAt),
    };
  });
}

function parseTakeHomeFromNote(note?: string): number {
  const m = (note || '').match(/Uyga olib ketildi:\s*([\d\s,]+)/i);
  if (!m) return 0;
  return Number(m[1].replace(/[\s,]/g, '')) || 0;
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
  initialTab = 'all',
  headerTitlePrefix = 'Kassa',
  onOpenWarehouseInOut,
  onBack,
}) => {
  const { showSuccess, showError } = useToast();
  const [selectedCbId, setSelectedCbId] = useState<string>('all');
  const [cbDropdownOpen, setCbDropdownOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<CashTab>(initialTab);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [moreOpen, setMoreOpen] = useState(false);

  // Add / Edit Transaction Modal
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

  // Simple Close Shift Modal (with "Uyga olib ketish" withdrawal)
  const [closeModalOpen, setCloseModalOpen] = useState(false);
  const [takeHomeCbId, setTakeHomeCbId] = useState('');
  const [takeHomeInput, setTakeHomeInput] = useState('');
  const [closeNote, setCloseNote] = useState('');

  // Simple Open New Shift Confirm Modal
  const [openModalOpen, setOpenModalOpen] = useState(false);

  // Separate Past History Modal ("Tarix") + Dedicated Detail Window
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historySearch, setHistorySearch] = useState('');
  const [selectedHistoryDateKey, setSelectedHistoryDateKey] = useState<string | null>(null);
  const [editingShiftId, setEditingShiftId] = useState<string | null>(null);
  const [editingShiftNote, setEditingShiftNote] = useState('');

  // Receipt Preview Modal
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);
  const [returnBusy, setReturnBusy] = useState(false);

  // Edit Sale Modal (directly from Kirimlar & Kassa tarixi)
  const [editingSale, setEditingSale] = useState<Sale | null>(null);
  const [editItems, setEditItems] = useState<SaleItem[]>([]);
  const [editQtyDrafts, setEditQtyDrafts] = useState<Record<number, string>>({});
  const [editDiscount, setEditDiscount] = useState('');
  const [editCash, setEditCash] = useState('');
  const [editCard, setEditCard] = useState('');
  const [editOnline, setEditOnline] = useState('');
  const [editTransfer, setEditTransfer] = useState('');
  const [editComment, setEditComment] = useState('');
  const [editDueDate, setEditDueDate] = useState('');
  const [editOtherPayOpen, setEditOtherPayOpen] = useState(false);
  const [editBusy, setEditBusy] = useState(false);

  const todayKey = getDateKey(new Date());

  const activeCashbox = useMemo(
    () => (selectedCbId === 'all' ? undefined : cashboxes.find((c) => c.id === selectedCbId)),
    [selectedCbId, cashboxes]
  );

  const defaultNaqdCashbox = useMemo(
    () => cashboxes.find((c) => c.type === 'naqd' && c.currency === 'UZS') || cashboxes[0],
    [cashboxes]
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

  // Sort shifts newest first
  const sortedShifts = useMemo(
    () =>
      [...cashboxShifts].sort((a, b) => {
        const ta = getShiftStartMs(a);
        const tb = getShiftStartMs(b);
        return tb - ta;
      }),
    [cashboxShifts]
  );

  const latestShift = sortedShifts[0];
  const hasAnyShift = sortedShifts.length > 0;
  const activeOpenShift = latestShift?.status === 'open' ? latestShift : null;
  const hasOpenShift = Boolean(activeOpenShift);
  const isShiftClosed = hasAnyShift && !activeOpenShift;

  // Determine STRICTLY which transactions & sales belong to the ACTIVE screen!
  // Past shifts & yesterday NEVER mix into the current open cashbox!
  const currentShiftTx = useMemo(() => {
    if (activeOpenShift) {
      const startMs = getShiftStartMs(activeOpenShift) - 1500;
      return transactions.filter((t) => toDateObj(t.createdAt).getTime() >= startMs);
    }
    if (isShiftClosed && latestShift) {
      // Only show stray ops created strictly AFTER the latest shift was closed (safety net)
      const closedMs = getShiftEndMs(latestShift) + 1500;
      return transactions.filter(
        (t) =>
          t.referenceId !== latestShift.id &&
          toDateObj(t.createdAt).getTime() > closedMs
      );
    }
    // No shifts created yet: show ONLY today's transactions (yesterday stays in Tarix)
    return transactions.filter((t) => getDateKey(toDateObj(t.createdAt)) === todayKey);
  }, [activeOpenShift, isShiftClosed, latestShift, transactions, todayKey]);

  const currentShiftSales = useMemo(() => {
    if (activeOpenShift) {
      const startMs = getShiftStartMs(activeOpenShift) - 1500;
      return sales.filter((s) => toDateObj(s.createdAt).getTime() >= startMs);
    }
    if (isShiftClosed && latestShift) {
      const closedMs = getShiftEndMs(latestShift) + 1500;
      return sales.filter((s) => toDateObj(s.createdAt).getTime() > closedMs);
    }
    return sales.filter((s) => getDateKey(toDateObj(s.createdAt)) === todayKey);
  }, [activeOpenShift, isShiftClosed, latestShift, sales, todayKey]);

  // Active shift summary numbers (strictly isolated to current shift!)
  const shiftStats = useMemo(() => {
    const validSales = currentShiftSales.filter((s) => s.status !== 'returned');
    const totalIncome = currentShiftTx
      .filter((t) => t.type === 'income')
      .reduce((a, t) => a + t.amount, 0);
    const totalExpense = currentShiftTx
      .filter((t) => t.type === 'expense')
      .reduce((a, t) => a + t.amount, 0);
    return {
      salesCount: validSales.length,
      totalSales: validSales.reduce((a, s) => a + s.totalAmount, 0),
      totalIncome,
      totalExpense,
      paidCash: validSales.reduce((a, s) => a + s.paidCash, 0),
      paidCard: validSales.reduce((a, s) => a + s.paidCard, 0),
      paidOnline: validSales.reduce((a, s) => a + s.paidOnline, 0),
      paidTransfer: validSales.reduce((a, s) => a + s.paidTransfer, 0),
      debtAdded: validSales.reduce((a, s) => a + s.debtAdded, 0),
    };
  }, [currentShiftSales, currentShiftTx]);

  // Filter active shift list by selected cashbox, tab, and search
  const visibleTx = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return currentShiftTx.filter((t) => {
      if (
        selectedCbId !== 'all' &&
        t.cashboxId !== selectedCbId &&
        t.toCashboxId !== selectedCbId
      ) {
        return false;
      }
      if (activeTab !== 'all' && t.type !== activeTab) return false;
      if (q) {
        const matchedSale = t.referenceId ? saleById.get(t.referenceId) : undefined;
        const hitItem = matchedSale?.items?.some((it) => it.name.toLowerCase().includes(q));
        const hit =
          hitItem ||
          (matchedSale?.customerName || '').toLowerCase().includes(q) ||
          (matchedSale?.receiptNumber || '').toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q) ||
          t.cashboxName.toLowerCase().includes(q) ||
          String(t.amount).includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [currentShiftTx, selectedCbId, activeTab, searchText, saleById]);

  const activeEntries = useMemo(() => {
    const groups = buildEntryGroups(visibleTx, saleById);
    // Include pure Qarz (Nasiya) sales that have no cashbox transaction row
    if (selectedCbId === 'all' && (activeTab === 'all' || activeTab === 'income')) {
      const seenSaleIds = new Set<string>();
      for (const g of groups) {
        if (g.kind === 'sale_group' && g.referenceId) {
          seenSaleIds.add(g.referenceId);
        }
      }
      const q = searchText.trim().toLowerCase();
      for (const s of currentShiftSales) {
        if (s.status === 'returned' || s.debtAdded <= 0 || seenSaleIds.has(s.id)) {
          continue;
        }
        if (q) {
          const hitItem = s.items?.some((it) => it.name.toLowerCase().includes(q));
          const hit =
            hitItem ||
            s.receiptNumber.toLowerCase().includes(q) ||
            s.customerName.toLowerCase().includes(q) ||
            String(s.totalAmount).includes(q) ||
            String(s.debtAdded).includes(q) ||
            'qarz'.includes(q) ||
            'nasiya'.includes(q);
          if (!hit) continue;
        }
        groups.push({
          kind: 'sale_group',
          key: `sale_debt_${s.id}`,
          referenceId: s.id,
          sale: s,
          items: [],
          totalAmount: s.debtAdded,
          createdAt: toDateObj(s.createdAt),
        });
      }
    }
    return groups.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }, [visibleTx, saleById, selectedCbId, activeTab, searchText, currentShiftSales]);

  // Build separate History archive: ALL closed shifts + older dates with NO shift record
  const historyDays = useMemo(() => {
    const map = new Map<
      string,
      {
        dateKey: string;
        shifts: CashboxShift[];
        sales: Sale[];
        transactions: Transaction[];
        salesCount: number;
        totalSales: number;
        totalIncome: number;
        totalExpense: number;
        paidCash: number;
        paidCard: number;
        paidOnline: number;
        paidTransfer: number;
        debtAdded: number;
        takeHomeTotal: number;
      }
    >();

    const ensureDay = (dateKey: string) => {
      if (!map.has(dateKey)) {
        map.set(dateKey, {
          dateKey,
          shifts: [],
          sales: [],
          transactions: [],
          salesCount: 0,
          totalSales: 0,
          totalIncome: 0,
          totalExpense: 0,
          paidCash: 0,
          paidCard: 0,
          paidOnline: 0,
          paidTransfer: 0,
          debtAdded: 0,
          takeHomeTotal: 0,
        });
      }
      return map.get(dateKey)!;
    };

    for (const sh of sortedShifts) {
      const d = ensureDay(sh.dateKey);
      d.shifts.push(sh);
      if (sh.status === 'closed') {
        d.takeHomeTotal += parseTakeHomeFromNote(sh.note);
      }
    }

    for (const s of sales) {
      const k = getDateKey(toDateObj(s.createdAt));
      const d = ensureDay(k);
      d.sales.push(s);
    }

    for (const tx of transactions) {
      const k = getDateKey(toDateObj(tx.createdAt));
      const d = ensureDay(k);
      d.transactions.push(tx);
    }

    return Array.from(map.values())
      .map((d) => {
        const validSales = d.sales.filter((s) => s.status !== 'returned');
        const totalIncome = d.transactions
          .filter((t) => t.type === 'income')
          .reduce((a, t) => a + t.amount, 0);
        const totalExpense = d.transactions
          .filter((t) => t.type === 'expense')
          .reduce((a, t) => a + t.amount, 0);
        const txTakeHome = d.transactions
          .filter((t) =>
            (t.category || '').toLowerCase().includes('uyga olib ketildi')
          )
          .reduce((a, t) => a + t.amount, 0);
        return {
          ...d,
          salesCount: validSales.length,
          totalSales: validSales.reduce((a, s) => a + s.totalAmount, 0),
          totalIncome,
          totalExpense,
          paidCash: validSales.reduce((a, s) => a + s.paidCash, 0),
          paidCard: validSales.reduce((a, s) => a + s.paidCard, 0),
          paidOnline: validSales.reduce((a, s) => a + s.paidOnline, 0),
          paidTransfer: validSales.reduce((a, s) => a + s.paidTransfer, 0),
          debtAdded: validSales.reduce((a, s) => a + s.debtAdded, 0),
          takeHomeTotal: txTakeHome > 0 ? txTakeHome : d.takeHomeTotal,
        };
      })
      .sort((a, b) => (a.dateKey < b.dateKey ? 1 : -1));
  }, [sortedShifts, sales, transactions]);

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return historyDays;
    return historyDays.filter(
      (d) =>
        d.dateKey.includes(q) ||
        formatUzDate(d.dateKey).includes(q) ||
        d.shifts.some((sh) => (sh.note || '').toLowerCase().includes(q) || sh.shiftLabel.toLowerCase().includes(q)) ||
        d.sales.some(
          (s) =>
            s.receiptNumber.toLowerCase().includes(q) ||
            s.customerName.toLowerCase().includes(q) ||
            s.items?.some((it) => it.name.toLowerCase().includes(q))
        ) ||
        d.transactions.some(
          (t) =>
            t.description.toLowerCase().includes(q) ||
            t.category.toLowerCase().includes(q)
        )
    );
  }, [historyDays, historySearch]);

  const selectedHistoryDay = useMemo(
    () =>
      selectedHistoryDateKey
        ? historyDays.find((d) => d.dateKey === selectedHistoryDateKey) || null
        : null,
    [historyDays, selectedHistoryDateKey]
  );

  const selectedHistoryEntries = useMemo(() => {
    if (!selectedHistoryDay) return [] as EntryGroup[];
    const groups = buildEntryGroups(selectedHistoryDay.transactions, saleById);
    const seenSaleIds = new Set<string>();
    for (const g of groups) {
      if (g.kind === 'sale_group' && g.referenceId) {
        seenSaleIds.add(g.referenceId);
      }
    }
    for (const s of selectedHistoryDay.sales) {
      if (seenSaleIds.has(s.id)) continue;
      groups.push({
        kind: 'sale_group',
        key: `hist_sale_${s.id}`,
        referenceId: s.id,
        sale: s,
        items: [],
        totalAmount: s.totalAmount,
        createdAt: toDateObj(s.createdAt),
      });
    }
    return groups.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }, [selectedHistoryDay, saleById]);

  // === Close Shift with Optional Take-Home Deduction ===
  const selectedTakeHomeCb =
    cashboxes.find((c) => c.id === takeHomeCbId) || defaultNaqdCashbox;
  const takeHomeNum = Math.max(0, Number(takeHomeInput.replace(/[\s,]/g, '')) || 0);
  const cbCurrentBal = selectedTakeHomeCb ? Math.max(0, selectedTakeHomeCb.balance) : 0;
  const cbRemainingAfterTake = selectedTakeHomeCb
    ? selectedTakeHomeCb.balance - takeHomeNum
    : 0;

  const openCloseModal = () => {
    setTakeHomeCbId(defaultNaqdCashbox?.id || cashboxes[0]?.id || '');
    setTakeHomeInput('');
    setCloseNote('');
    setCloseModalOpen(true);
  };

  const handleConfirmCloseShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (takeHomeNum > 0 && selectedTakeHomeCb && takeHomeNum > selectedTakeHomeCb.balance) {
      showError(
        new Error(
          `${selectedTakeHomeCb.name}da faqat ${formatCurrency(selectedTakeHomeCb.balance, selectedTakeHomeCb.currency)} bor!`
        )
      );
      return;
    }

    setBusy(true);
    try {
      const targetShiftId =
        activeOpenShift?.id || createId(`shift_${todayKey.replace(/-/g, '')}`);
      const nowIso = new Date().toISOString();
      const takeHomeUzs =
        takeHomeNum > 0 && selectedTakeHomeCb
          ? selectedTakeHomeCb.currency === 'USD'
            ? Math.round(takeHomeNum * usdRate)
            : takeHomeNum
          : 0;

      // 1) If user is taking money home, record a REAL expense transaction FIRST!
      if (takeHomeNum > 0 && selectedTakeHomeCb) {
        await recordFinanceTransaction({
          ownerId,
          type: 'expense',
          category: 'Uyga olib ketildi (Inkassatsiya)',
          amount: takeHomeNum,
          cashbox: selectedTakeHomeCb,
          usdRate,
          referenceId: targetShiftId,
          description: `Kassa yopishda uyga olib ketildi${
            closeNote.trim() ? ` · ${closeNote.trim()}` : ''
          }`,
        });
      }

      const finalClosingBalance = totalBalanceUzs - takeHomeUzs;
      const noteParts: string[] = [];
      if (takeHomeNum > 0 && selectedTakeHomeCb) {
        noteParts.push(
          `Uyga olib ketildi: ${formatCurrency(takeHomeNum, selectedTakeHomeCb.currency)}`
        );
      }
      if (closeNote.trim()) noteParts.push(closeNote.trim());
      const finalNote = noteParts.join(' · ').slice(0, 300);

      const snapshot = {
        status: 'closed' as const,
        closedBy: userName || 'Kassir',
        closedAtIso: nowIso,
        salesCount: Math.max(0, shiftStats.salesCount),
        totalSales: Math.max(0, shiftStats.totalSales),
        totalIncome: Math.max(0, shiftStats.totalIncome),
        totalExpense: Math.max(0, shiftStats.totalExpense + takeHomeUzs),
        paidCash: Math.max(0, shiftStats.paidCash),
        paidCard: Math.max(0, shiftStats.paidCard),
        paidOnline: Math.max(0, shiftStats.paidOnline),
        paidTransfer: Math.max(0, shiftStats.paidTransfer),
        debtAdded: Math.max(0, shiftStats.debtAdded),
        closingBalance: finalClosingBalance,
        note: finalNote,
        updatedAt: tsNow(),
      };

      // 2) Close the shift permanently in Firestore (synced across ALL devices!)
      if (activeOpenShift) {
        await dataUpdateDoc('cashboxShifts', activeOpenShift.id, snapshot);
      } else {
        const countToday = cashboxShifts.filter((s) => s.dateKey === todayKey).length;
        await dataSetDoc('cashboxShifts', targetShiftId, {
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

      setCloseModalOpen(false);
      setTakeHomeInput('');
      setCloseNote('');
      showSuccess(
        takeHomeNum > 0
          ? `Kassa yopildi! ${formatUZS(takeHomeUzs)} ayirildi, qoldiq: ${formatUZS(finalClosingBalance)}`
          : `Kassa yopildi va Tarixga saqlandi!`
      );
    } catch (err) {
      showError(err, 'Kassani yopishda xatolik');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmOpenNewShift = async () => {
    setBusy(true);
    try {
      const nowIso = new Date().toISOString();
      const countToday = cashboxShifts.filter((s) => s.dateKey === todayKey).length;
      const shiftId = createId(`shift_${todayKey.replace(/-/g, '')}`);
      await dataSetDoc('cashboxShifts', shiftId, {
        ownerId,
        dateKey: todayKey,
        shiftLabel: `${formatUzDate(todayKey)} · Smena #${countToday + 1}`,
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
      setOpenModalOpen(false);
      showSuccess('Yangi kassa ochildi! Bugungi savdolar shu kassada yig‘iladi.');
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
      setHistoryOpen(false);
      showSuccess(`${shift.shiftLabel} qayta ochildi`);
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
      showSuccess('Izoh yangilandi');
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
      setEditingSale(null);
      showSuccess(`Chek № ${sale.receiptNumber} qaytarildi`);
    } catch (err) {
      showError(err, 'Qaytarishda xatolik');
    } finally {
      setReturnBusy(false);
    }
  };

  const openEditSaleModal = (sale: Sale) => {
    if (sale.status === 'returned') return;
    const meta = parseSaleNoteMeta(sale.note);
    setEditingSale(sale);
    setEditItems(sale.items.map((it) => ({ ...it })));
    setEditQtyDrafts({});
    setEditDiscount(sale.discountAmount > 0 ? String(Math.round(sale.discountAmount)) : '');
    setEditCash(sale.paidCash > 0 ? String(Math.round(sale.paidCash)) : '');
    setEditCard(sale.paidCard > 0 ? String(Math.round(sale.paidCard)) : '');
    setEditOnline(sale.paidOnline > 0 ? String(Math.round(sale.paidOnline)) : '');
    setEditTransfer(sale.paidTransfer > 0 ? String(Math.round(sale.paidTransfer)) : '');
    setEditComment(meta.comment);
    setEditDueDate(parseDueIsoFromNote(sale.note));
    setEditOtherPayOpen(sale.paidCard > 0 || sale.paidOnline > 0 || sale.paidTransfer > 0);
  };

  const editSubtotal = useMemo(
    () => Math.round(editItems.reduce((s, it) => s + it.total, 0)),
    [editItems]
  );
  const editDiscountNum = Math.min(editSubtotal, Number(editDiscount) || 0);
  const editGrandTotal = Math.max(0, editSubtotal - editDiscountNum);
  const editCashNum = Number(editCash) || 0;
  const editCardNum = Number(editCard) || 0;
  const editOnlineNum = Number(editOnline) || 0;
  const editTransferNum = Number(editTransfer) || 0;
  const editPaidSum = editCashNum + editCardNum + editOnlineNum + editTransferNum;
  const editDebtDiff = Math.max(0, editGrandTotal - editPaidSum);

  const handleEditDebtChange = (rawValue: string) => {
    const rawDebt = Math.max(0, Math.min(editGrandTotal, Number(stripNumDigits(rawValue)) || 0));
    const targetPaid = Math.max(0, editGrandTotal - rawDebt);
    let nextCash = editCashNum;
    let nextOnline = editOnlineNum;
    let nextCard = editCardNum;
    let nextTransfer = editTransferNum;
    const currentPaid = nextCash + nextOnline + nextCard + nextTransfer;

    if (currentPaid > targetPaid) {
      let toReduce = currentPaid - targetPaid;
      const takeCash = Math.min(nextCash, toReduce);
      nextCash -= takeCash;
      toReduce -= takeCash;

      const takeOnline = Math.min(nextOnline, toReduce);
      nextOnline -= takeOnline;
      toReduce -= takeOnline;

      const takeCard = Math.min(nextCard, toReduce);
      nextCard -= takeCard;
      toReduce -= takeCard;

      const takeTransfer = Math.min(nextTransfer, toReduce);
      nextTransfer -= takeTransfer;
    } else if (currentPaid < targetPaid) {
      nextCash += targetPaid - currentPaid;
    }

    setEditCash(nextCash > 0 ? String(nextCash) : '');
    setEditOnline(nextOnline > 0 ? String(nextOnline) : '');
    setEditCard(nextCard > 0 ? String(nextCard) : '');
    setEditTransfer(nextTransfer > 0 ? String(nextTransfer) : '');
  };

  const handleSaveEditedSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSale) return;
    const cleanedItems = editItems.filter((it) => it.qty > 0);
    setEditBusy(true);
    try {
      await editSaleAction({
        ownerId,
        sale: editingSale,
        items: cleanedItems,
        discountAmount: editDiscountNum,
        paidCash: editCashNum,
        paidCard: editCardNum,
        paidOnline: editOnlineNum,
        paidTransfer: editTransferNum,
        userComment: editComment,
        dueDate: editDueDate,
        products,
        stockLevels,
        cashboxes,
        customers,
        transactions,
      });
      showSuccess(
        cleanedItems.length === 0
          ? `Chek № ${editingSale.receiptNumber} to‘liq qaytarildi`
          : `Chek № ${editingSale.receiptNumber} yangilandi`
      );
      setEditingSale(null);
    } catch (err) {
      showError(err, 'Savdoni yangilashda xatolik');
    } finally {
      setEditBusy(false);
    }
  };

  const headerLabel = activeCashbox
    ? activeCashbox.name
    : `${headerTitlePrefix} · ${userName}`;

  return (
    <div className="min-h-screen bg-[#F2F3F5] flex flex-col relative">
      {/* Simple Clean Header */}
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
                placeholder="Shu kassadan qidirish..."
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
                  className="flex items-center gap-1 text-[16px] font-semibold truncate cursor-pointer py-1"
                >
                  <span className="truncate max-w-[160px] sm:max-w-[280px]">{headerLabel}</span>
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

              <div className="flex items-center gap-0.5 shrink-0 relative">
                <button
                  type="button"
                  onClick={() => setSearchOpen(true)}
                  aria-label="Qidirish"
                  className="w-9 h-9 flex items-center justify-center rounded-full hover:bg-white/15 cursor-pointer"
                >
                  <Search className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => setMoreOpen((v) => !v)}
                  aria-label="Boshqa amallar"
                  className="w-9 h-9 flex items-center justify-center rounded-full hover:bg-white/15 cursor-pointer"
                >
                  <MoreVertical className="w-5 h-5" />
                </button>

                {moreOpen && (
                  <div className="absolute right-0 top-12 w-56 bg-white text-slate-900 rounded-xl border border-slate-200 shadow-xl py-1.5 z-50 text-xs">
                    {onOpenWarehouseInOut && (
                      <button
                        type="button"
                        onClick={() => {
                          setMoreOpen(false);
                          onOpenWarehouseInOut();
                        }}
                        className="w-full px-4 py-2.5 text-left hover:bg-slate-50 cursor-pointer font-semibold text-[#0A3EFF] border-b border-slate-100"
                      >
                        Omborga tovar kiritish / chiqarish
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setHistoryOpen(true);
                        setMoreOpen(false);
                      }}
                      className="w-full px-4 py-2.5 text-left hover:bg-slate-50 cursor-pointer font-medium"
                    >
                      Oldingi kassalar (Tarix)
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
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Clean 4 Tabs for ACTIVE SHIFT ONLY */}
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
                className={`py-2.5 text-center transition-colors relative cursor-pointer ${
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

      {/* Main Content — ULTRA-SIMPLE, CLEAN UNIFORM LIST */}
      <div className="flex-1 pb-24 px-2.5 pt-2.5 space-y-2.5 no-print">
        {/* Single Compact Top Strip: Status + History + Open/Close + 4 Totals */}
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
          <div className="px-3 py-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              {!hasOpenShift ? (
                <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              ) : (
                <Unlock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              )}
              <span className="text-[12.5px] font-bold text-slate-900 truncate">
                {activeOpenShift
                  ? activeOpenShift.shiftLabel
                  : isShiftClosed
                  ? 'Kassa yopilgan'
                  : 'Kassa ochilmagan'}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setHistoryOpen(true)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <History className="w-3.5 h-3.5 text-[#0A3EFF]" />
                <span>Tarix ({historyDays.length})</span>
              </button>
              <button
                type="button"
                onClick={() => (!hasOpenShift ? setOpenModalOpen(true) : openCloseModal())}
                className={`px-2.5 py-1.5 rounded-lg text-white text-[11.5px] font-bold cursor-pointer ${
                  !hasOpenShift
                    ? 'bg-[#0A3EFF] hover:bg-[#0832D6]'
                    : 'bg-slate-900 hover:bg-slate-800'
                }`}
              >
                {!hasOpenShift ? 'Kassa ochish' : 'Kassani yopish'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-4 border-t border-slate-100 divide-x divide-slate-100 text-center bg-slate-50/50">
            <div className="py-1.5 px-1">
              <p className="text-[10px] text-slate-500">Kirim</p>
              <p className="text-[11.5px] font-mono font-bold text-emerald-700 truncate">
                {new Intl.NumberFormat('en-US').format(Math.round(shiftStats.totalIncome))}
              </p>
            </div>
            <div className="py-1.5 px-1">
              <p className="text-[10px] text-slate-500">Chiqim</p>
              <p className="text-[11.5px] font-mono font-bold text-rose-700 truncate">
                {new Intl.NumberFormat('en-US').format(Math.round(shiftStats.totalExpense))}
              </p>
            </div>
            <div className="py-1.5 px-1">
              <p className="text-[10px] text-slate-500">Qarz</p>
              <p className="text-[11.5px] font-mono font-bold text-amber-700 truncate">
                {new Intl.NumberFormat('en-US').format(Math.round(shiftStats.debtAdded))}
              </p>
            </div>
            <div className="py-1.5 px-1">
              <p className="text-[10px] text-slate-500">Kassada</p>
              <p className="text-[11.5px] font-mono font-bold text-[#0A3EFF] truncate">
                {activeCashbox
                  ? formatCurrency(activeCashbox.balance, activeCashbox.currency)
                  : new Intl.NumberFormat('en-US').format(Math.round(totalBalanceUzs))}
              </p>
            </div>
          </div>
        </div>

        {/* Closed / not-yet-opened empty state */}
        {!hasOpenShift && activeEntries.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 px-5 py-8 text-center space-y-3">
            <Wallet className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-bold text-slate-800">
              {isShiftClosed ? 'Kassa yopilgan' : 'Kassa ochilmagan'}
            </p>
            <p className="text-xs text-slate-500">
              Eski kunlar <strong>Tarix</strong>da. Savdo boshlash uchun kassa oching.
            </p>
            <button
              type="button"
              onClick={() => setOpenModalOpen(true)}
              className="px-5 py-2.5 rounded-xl bg-[#0A3EFF] hover:bg-[#0832D6] text-white text-xs font-bold cursor-pointer"
            >
              Yangi kassa ochish
            </button>
          </div>
        ) : activeEntries.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 px-5 py-10 text-center">
            <p className="text-xs text-slate-400">Hali operatsiya yo&apos;q</p>
          </div>
        ) : (
          <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden shadow-2xs">
            {activeEntries.map((entry) => {
              if (entry.kind === 'sale_group') {
                const sale = entry.sale;
                const isPureDebt = entry.items.length === 0 && Boolean(sale && sale.debtAdded > 0);
                const isSplit =
                  !isPureDebt &&
                  (entry.items.length > 1 || Boolean(sale && sale.debtAdded > 0));
                const isReturned = sale?.status === 'returned';
                const receiptCode =
                  sale?.receiptNumber ||
                  entry.items[0]?.description.split(' ')[0] ||
                  entry.referenceId.slice(-6);
                const title = getSaleItemsTitle(sale, `Chek № ${receiptCode}`);
                const methodLabel = getSaleMethodSummary(entry.items, sale, cashboxes);
                const customerPart =
                  sale?.customerName && sale.customerName !== 'Umumiy xaridor'
                    ? ` · ${sale.customerName}`
                    : '';
                const amountVal = sale ? sale.totalAmount : entry.totalAmount;
                const formattedNum = new Intl.NumberFormat('en-US').format(Math.round(amountVal));
                const accent = isReturned
                  ? 'border-l-slate-300'
                  : isPureDebt
                  ? 'border-l-amber-500'
                  : isSplit
                  ? 'border-l-[#0A3EFF]'
                  : 'border-l-emerald-500';
                const amtColor = isReturned
                  ? 'text-slate-400 line-through'
                  : isPureDebt
                  ? 'text-amber-700'
                  : 'text-emerald-700';

                const meta = parseSaleNoteMeta(sale?.note);
                const extraNote = [
                  meta.comment,
                  sale && sale.debtAdded > 0 && meta.dueDateLabel
                    ? `Muddat: ${meta.dueDateLabel}`
                    : '',
                ]
                  .filter(Boolean)
                  .join(' · ');

                return (
                  <div
                    key={entry.key}
                    className={`border-l-[3px] ${accent} ${isReturned ? 'bg-slate-50/70' : 'bg-white'}`}
                  >
                    {/* Sale header row */}
                    <div className="px-3 py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-[12px] text-slate-600 truncate">
                          <span className="font-bold text-slate-900">№ {receiptCode}</span> ·{' '}
                          <span className="font-medium">{methodLabel}</span>
                          {customerPart} · {getTimeStr(entry.createdAt)}
                          {isReturned ? (
                            <span className="ml-1.5 text-rose-600 font-semibold">Qaytarilgan</span>
                          ) : null}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className={`text-[13px] font-mono font-bold ${amtColor}`}>
                          {isPureDebt ? '' : '+'}
                          {formattedNum}
                        </span>
                        {sale && !isReturned && (
                          <button
                            type="button"
                            onClick={() => openEditSaleModal(sale)}
                            title="Savdoni tahrirlash / tovarni o'zgartirish"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-[#0A3EFF] hover:bg-blue-50 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {sale && (
                          <button
                            type="button"
                            onClick={() => setSelectedSale(sale)}
                            title="Chekni ko'rish va chop etish"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Every sold item listed separately right outside the receipt */}
                    {sale && sale.items && sale.items.length > 0 && (
                      <div className="border-t border-slate-100 divide-y divide-slate-50">
                        {sale.items.map((it, idx) => {
                          const origPrice =
                            products.find((p) => p.id === it.productId)?.salePrice ?? it.unitPrice;
                          const itemDrop =
                            !isReturned && origPrice > it.unitPrice
                              ? Math.round((origPrice - it.unitPrice) * it.qty)
                              : 0;
                          return (
                            <button
                              key={`${sale.id}_${it.productId}_${idx}`}
                              type="button"
                              onClick={() =>
                                !isReturned ? openEditSaleModal(sale) : setSelectedSale(sale)
                              }
                              className="w-full px-3 py-1.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50 cursor-pointer"
                            >
                              <div className="min-w-0 flex-1">
                                <span
                                  className={`text-[13px] font-medium ${
                                    isReturned ? 'text-slate-400 line-through' : 'text-slate-900'
                                  }`}
                                >
                                  {idx + 1}. {it.name}
                                </span>
                                <span className="ml-2 text-[11px] font-mono text-slate-500">
                                  {it.qty} {unitShortLabel(it.unit)} × {fmtDotNum(it.unitPrice)}
                                </span>
                                {itemDrop > 0 && (
                                  <span className="ml-1.5 text-[10.5px] font-mono font-semibold text-emerald-700">
                                    (asl {fmtDotNum(origPrice)} · -{fmtDotNum(itemDrop)})
                                  </span>
                                )}
                              </div>
                              <span
                                className={`text-[12px] font-mono font-semibold shrink-0 ${
                                  isReturned ? 'text-slate-400 line-through' : 'text-slate-800'
                                }`}
                              >
                                {fmtDotNum(Math.round(it.total))}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {/* Optional discount or comment row */}
                    {(() => {
                      const totalLowered =
                        sale && !isReturned ? calcSaleTotalLowered(sale, products) : 0;
                      if (!extraNote && totalLowered <= 0) return null;
                      return (
                        <div className="px-3 py-1.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[11px]">
                          {extraNote ? (
                            <span className="text-amber-700 font-medium break-words">
                              {extraNote}
                            </span>
                          ) : (
                            <span />
                          )}
                          {totalLowered > 0 && (
                            <span className="text-emerald-700 font-mono font-bold shrink-0">
                              Tushib berildi: -{fmtDotNum(totalLowered)}
                            </span>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                );
              }

              const tx = entry.items[0];
              const cb = cashboxes.find((c) => c.id === tx.cashboxId);
              const accent =
                tx.type === 'income'
                  ? 'border-l-emerald-500'
                  : tx.type === 'expense'
                  ? 'border-l-rose-500'
                  : 'border-l-[#0A3EFF]';
              const amtColor =
                tx.type === 'income'
                  ? 'text-emerald-700'
                  : tx.type === 'expense'
                  ? 'text-rose-600'
                  : 'text-[#0A3EFF]';
              const formattedNum = new Intl.NumberFormat('en-US').format(Math.round(tx.amount));

              return (
                <div
                  key={entry.key}
                  className={`px-3 py-2.5 flex items-center justify-between gap-2.5 border-l-[3px] ${accent}`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-[13.5px] font-semibold text-slate-900 truncate">
                      {tx.description || tx.category}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate mt-0.5">
                      {getCashboxTypeLabel(cb, tx)} · {getTimeStr(toDateObj(tx.createdAt))}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`text-[13px] font-mono font-bold ${amtColor}`}>
                      {tx.type === 'expense' ? '-' : '+'}
                      {formattedNum}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleOpenEditTx(tx)}
                      disabled={busy}
                      className="text-slate-300 hover:text-[#0A3EFF] cursor-pointer"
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
                </div>
              );
            })}
          </div>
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

      {/* === SIMPLE CLOSE SHIFT MODAL (WITH "UYGA OLIB KETISH" WITHDRAWAL) === */}
      {closeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 sm:p-4 no-print">
          <form
            onSubmit={handleConfirmCloseShift}
            className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl max-h-[92vh] overflow-y-auto p-5 space-y-4 border border-slate-200 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">Kassani yopish</h3>
                <p className="text-[11.5px] text-slate-500">
                  {activeOpenShift?.shiftLabel || formatUzDate(todayKey)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCloseModalOpen(false)}
                className="p-1 text-slate-400 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Today's Simple Totals */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="p-3 rounded-xl bg-blue-50 border border-blue-100">
                <p className="text-slate-600">
                  Hammasi qo&apos;shilgan jami ({shiftStats.salesCount} chek)
                </p>
                <p className="text-sm font-mono font-bold text-[#0A3EFF] mt-0.5">
                  {formatUZS(shiftStats.totalSales)}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-100">
                <p className="text-slate-600">Kirim / Chiqim</p>
                <p className="text-[12px] font-mono font-bold text-emerald-700 mt-0.5">
                  +{new Intl.NumberFormat('en-US').format(Math.round(shiftStats.totalIncome))} / -
                  {new Intl.NumberFormat('en-US').format(Math.round(shiftStats.totalExpense))}
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 text-xs">
              <div className="px-3.5 py-2 flex justify-between">
                <span className="text-slate-600">Naqd</span>
                <span className="font-mono font-semibold">{formatUZS(shiftStats.paidCash)}</span>
              </div>
              <div className="px-3.5 py-2 flex justify-between">
                <span className="text-slate-600">Terminal</span>
                <span className="font-mono font-semibold">{formatUZS(shiftStats.paidCard)}</span>
              </div>
              <div className="px-3.5 py-2 flex justify-between">
                <span className="text-slate-600">Click / Payme / Onlayn</span>
                <span className="font-mono font-semibold">{formatUZS(shiftStats.paidOnline)}</span>
              </div>
              <div className="px-3.5 py-2 flex justify-between">
                <span className="text-slate-600">Bank o&apos;tkazma</span>
                <span className="font-mono font-semibold">{formatUZS(shiftStats.paidTransfer)}</span>
              </div>
              <div className="px-3.5 py-2 flex justify-between text-amber-800 bg-amber-50/40">
                <span>Qarz (Nasiya)</span>
                <span className="font-mono font-semibold">{formatUZS(shiftStats.debtAdded)}</span>
              </div>
              <div className="px-3.5 py-2 flex justify-between text-rose-700">
                <span>Chiqim (xarajat)</span>
                <span className="font-mono font-semibold">-{formatUZS(shiftStats.totalExpense)}</span>
              </div>
              <div className="px-3.5 py-2 flex justify-between bg-blue-50/50 font-bold text-[#0A3EFF]">
                <span>Hozir kassada bor (jami)</span>
                <span className="font-mono">{formatUZS(totalBalanceUzs)}</span>
              </div>
            </div>

            {/* Take-Home Money Deduction Section */}
            <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2.5 text-xs">
              <div className="space-y-1.5">
                <p className="font-bold text-slate-900">
                  Qancha pulni o&apos;zlashtirasiz? (uyga olib ketish)
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setTakeHomeInput('')}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                      takeHomeNum === 0
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-amber-300'
                    }`}
                  >
                    0 so&apos;m
                  </button>
                  <button
                    type="button"
                    onClick={() => setTakeHomeInput(String(Math.max(0, cbCurrentBal)))}
                    className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-[11px] font-semibold text-[#0A3EFF] hover:bg-blue-50 cursor-pointer"
                  >
                    Hammasini
                  </button>
                </div>
              </div>
              <select
                value={selectedTakeHomeCb?.id || ''}
                onChange={(e) => setTakeHomeCbId(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-amber-200 rounded-lg text-xs"
              >
                {cashboxes.map((cb) => (
                  <option key={cb.id} value={cb.id}>
                    {cb.name} ({formatCurrency(cb.balance, cb.currency)})
                  </option>
                ))}
              </select>
              <input
                type="text"
                inputMode="numeric"
                value={takeHomeInput}
                onChange={(e) => setTakeHomeInput(e.target.value.replace(/[^0-9]/g, ''))}
                placeholder="0 (uyga olmasangiz bo'sh qoldiring)"
                className="w-full px-3 py-2.5 bg-white border border-amber-300 rounded-lg text-sm font-mono font-semibold focus:outline-none focus:border-[#0A3EFF]"
              />
              {selectedTakeHomeCb && (
                <div className="space-y-1 pt-1 text-[11.5px] font-mono">
                  <div className="flex justify-between text-slate-600">
                    <span>Hozir kassada bor:</span>
                    <span>{formatCurrency(selectedTakeHomeCb.balance, selectedTakeHomeCb.currency)}</span>
                  </div>
                  <div className="flex justify-between text-rose-700">
                    <span>O&apos;zlashtiriladi (uyga):</span>
                    <span>-{formatCurrency(takeHomeNum, selectedTakeHomeCb.currency)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-emerald-800 border-t border-amber-200 pt-1">
                    <span>Ertangi kassada qoladi:</span>
                    <span>
                      {formatCurrency(cbRemainingAfterTake, selectedTakeHomeCb.currency)}
                    </span>
                  </div>
                </div>
              )}
            </div>

            <input
              type="text"
              value={closeNote}
              onChange={(e) => setCloseNote(e.target.value)}
              placeholder="Izoh (ixtiyoriy)..."
              className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-xs"
            />

            <button
              type="submit"
              disabled={busy}
              className="w-full py-3 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Lock className="w-4 h-4" />
              <span>{busy ? 'Yopilmoqda...' : 'Kassani yopish va saqlash'}</span>
            </button>
          </form>
        </div>
      )}

      {/* === SIMPLE OPEN NEW SHIFT MODAL === */}
      {openModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 no-print">
          <div className="bg-white max-w-sm w-full rounded-2xl p-5 space-y-4 border border-slate-200 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Yangi kassa ochish</h3>
              <button
                type="button"
                onClick={() => setOpenModalOpen(false)}
                className="p-1 text-slate-400 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Yangi kassa <strong>toza (0 ta operatsiya)</strong> bilan boshlanadi. Kechagi va oldingi
              smenalar aralashib ketmaydi — ular <strong>Tarix</strong> bo&apos;limida doimiy saqlanadi.
            </p>
            <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-100 text-xs flex items-center justify-between">
              <span className="text-slate-700 font-medium">Boshlang‘ich qoldiq:</span>
              <span className="font-mono font-bold text-[#0A3EFF] text-sm">
                {formatUZS(totalBalanceUzs)}
              </span>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmOpenNewShift}
                className="flex-1 py-2.5 rounded-xl bg-[#0A3EFF] hover:bg-[#0832D6] text-white text-sm font-bold cursor-pointer"
              >
                {busy ? 'Ochilmoqda...' : 'Ochish'}
              </button>
              <button
                type="button"
                onClick={() => setOpenModalOpen(false)}
                className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Bekor
              </button>
            </div>
          </div>
        </div>
      )}

      {/* === SEPARATE HISTORY MODAL ("Tarix" — list of all past cashboxes, tap any to open full detail window!) === */}
      {historyOpen && (
        <div className="fixed inset-0 z-50 flex flex-col bg-[#F2F3F5] no-print">
          {selectedHistoryDay ? (
            <>
              {/* Dedicated Full-Screen Detail Window for the selected cashbox day */}
              <div className="bg-[#0A3EFF] text-white px-2 sm:px-4 h-14 flex items-center justify-between gap-2 shrink-0 shadow-xs">
                <div className="flex items-center gap-1 min-w-0">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedHistoryDateKey(null);
                      setEditingShiftId(null);
                    }}
                    aria-label="Orqaga"
                    className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-white/15 cursor-pointer shrink-0"
                  >
                    <ArrowLeft className="w-6 h-6" />
                  </button>
                  <div className="min-w-0">
                    <h3 className="text-[16px] font-bold font-mono truncate">
                      {formatUzDate(selectedHistoryDay.dateKey)}
                    </h3>
                    <p className="text-[11px] text-white/80 truncate">
                      {selectedHistoryDay.salesCount} chek
                      {selectedHistoryDay.shifts.length > 0
                        ? ` · ${selectedHistoryDay.shifts.length} smena`
                        : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedHistoryDateKey(null);
                    setEditingShiftId(null);
                    setHistoryOpen(false);
                  }}
                  aria-label="Yopish"
                  className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-white/15 cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-3 space-y-3 max-w-2xl w-full mx-auto pb-8">
                {/* Summary Strip */}
                <div className="bg-white rounded-xl border border-slate-200 grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 text-center overflow-hidden shadow-2xs">
                  <div className="p-3">
                    <p className="text-[10.5px] text-slate-500">Jami savdo</p>
                    <p className="text-sm font-mono font-bold text-[#0A3EFF] mt-0.5 truncate">
                      {formatUZS(selectedHistoryDay.totalSales)}
                    </p>
                  </div>
                  <div className="p-3">
                    <p className="text-[10.5px] text-slate-500">Kirim</p>
                    <p className="text-sm font-mono font-bold text-emerald-700 mt-0.5 truncate">
                      +{formatUZS(selectedHistoryDay.totalIncome)}
                    </p>
                  </div>
                  <div className="p-3">
                    <p className="text-[10.5px] text-slate-500">Chiqim</p>
                    <p className="text-sm font-mono font-bold text-rose-600 mt-0.5 truncate">
                      -{formatUZS(selectedHistoryDay.totalExpense)}
                    </p>
                  </div>
                  <div className="p-3 bg-amber-50/50">
                    <p className="text-[10.5px] text-amber-800">Uyga olib ketildi</p>
                    <p className="text-sm font-mono font-bold text-amber-700 mt-0.5 truncate">
                      {formatUZS(selectedHistoryDay.takeHomeTotal)}
                    </p>
                  </div>
                </div>

                {/* Full Payment Breakdown */}
                <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 text-xs overflow-hidden shadow-2xs">
                  <div className="px-3.5 py-2 bg-slate-50 font-bold text-slate-700">
                    To&apos;lovlar bo&apos;yicha
                  </div>
                  <div className="px-3.5 py-2 flex justify-between">
                    <span className="text-slate-600">Naqd</span>
                    <span className="font-mono font-semibold">{formatUZS(selectedHistoryDay.paidCash)}</span>
                  </div>
                  <div className="px-3.5 py-2 flex justify-between">
                    <span className="text-slate-600">Terminal</span>
                    <span className="font-mono font-semibold">{formatUZS(selectedHistoryDay.paidCard)}</span>
                  </div>
                  <div className="px-3.5 py-2 flex justify-between">
                    <span className="text-slate-600">Click / Payme / Onlayn</span>
                    <span className="font-mono font-semibold">{formatUZS(selectedHistoryDay.paidOnline)}</span>
                  </div>
                  <div className="px-3.5 py-2 flex justify-between">
                    <span className="text-slate-600">Bank o&apos;tkazma</span>
                    <span className="font-mono font-semibold">{formatUZS(selectedHistoryDay.paidTransfer)}</span>
                  </div>
                  <div className="px-3.5 py-2 flex justify-between text-amber-800 bg-amber-50/40">
                    <span>Qarz (Nasiya)</span>
                    <span className="font-mono font-semibold">{formatUZS(selectedHistoryDay.debtAdded)}</span>
                  </div>
                </div>

                {/* Shifts for that day */}
                {selectedHistoryDay.shifts.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[11.5px] font-bold text-slate-600 px-1">
                      Kassa smenalari
                    </p>
                    {selectedHistoryDay.shifts.map((sh) => (
                      <div
                        key={sh.id}
                        className="bg-white rounded-xl p-3 border border-slate-200 space-y-1.5 text-xs shadow-2xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-bold text-slate-900 truncate">{sh.shiftLabel}</span>
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                                sh.status === 'open'
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {sh.status === 'open' ? 'Ochiq' : 'Yopilgan'}
                            </span>
                          </div>
                          <span className="font-mono text-[11.5px] text-[#0A3EFF] font-bold shrink-0">
                            Qoldiq: {formatUZS(sh.closingBalance)}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          Ochildi: {sh.openedAtIso ? getTimeStr(new Date(sh.openedAtIso)) : '—'} ({sh.openedBy || 'Kassir'})
                          {sh.status === 'closed' && sh.closedAtIso
                            ? ` · Yopildi: ${getTimeStr(new Date(sh.closedAtIso))} (${sh.closedBy || 'Kassir'})`
                            : ''}
                        </p>
                        <p className="text-[11px] font-mono text-slate-600">
                          Boshi: {formatUZS(sh.openingBalance)} · Savdo: {formatUZS(sh.totalSales)}
                          {sh.debtAdded > 0 ? ` · Qarz: ${formatUZS(sh.debtAdded)}` : ''}
                        </p>
                        {editingShiftId === sh.id ? (
                          <div className="flex gap-1.5 pt-1">
                            <input
                              type="text"
                              value={editingShiftNote}
                              onChange={(e) => setEditingShiftNote(e.target.value)}
                              className="flex-1 px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
                              placeholder="Izoh..."
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveShiftNoteEdit(sh)}
                              className="px-3 py-1.5 rounded-lg bg-[#0A3EFF] text-white font-semibold cursor-pointer"
                            >
                              Saqlash
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600 pt-0.5 border-t border-slate-100">
                            <span className="truncate">{sh.note || 'Izoh yo‘q'}</span>
                            <div className="flex items-center gap-3 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingShiftId(sh.id);
                                  setEditingShiftNote(sh.note || '');
                                }}
                                className="text-[#0A3EFF] font-semibold cursor-pointer"
                              >
                                Tahrir
                              </button>
                              {sh.status === 'closed' && sh.dateKey === todayKey && (
                                <button
                                  type="button"
                                  onClick={() => handleReopenShift(sh)}
                                  className="text-amber-700 font-semibold inline-flex items-center gap-0.5 cursor-pointer"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  Ochish
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Complete Chronological List of Everything That Happened That Day */}
                <div className="space-y-1.5">
                  <p className="text-[11.5px] font-bold text-slate-600 px-1">
                    Shu kundagi barcha amallar ({selectedHistoryEntries.length})
                  </p>
                  {selectedHistoryEntries.length === 0 ? (
                    <div className="bg-white rounded-xl border border-slate-200 p-6 text-center text-xs text-slate-400">
                      Bu kunda operatsiya qayd etilmagan
                    </div>
                  ) : (
                    <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden shadow-2xs">
                      {selectedHistoryEntries.map((entry) => {
                        if (entry.kind === 'sale_group') {
                          const sale = entry.sale;
                          const isPureDebt =
                            Boolean(sale && sale.debtAdded > 0 && sale.paidTotal === 0);
                          const isSplit =
                            !isPureDebt &&
                            (entry.items.length > 1 || Boolean(sale && sale.debtAdded > 0));
                          const isReturned = sale?.status === 'returned';
                          const receiptCode =
                            sale?.receiptNumber ||
                            entry.items[0]?.description.split(' ')[0] ||
                            entry.referenceId.slice(-6);
                          const title = getSaleItemsTitle(sale, `Chek № ${receiptCode}`);
                          const methodLabel = getSaleMethodSummary(entry.items, sale, cashboxes);
                          const customerPart =
                            sale?.customerName && sale.customerName !== 'Umumiy xaridor'
                              ? ` · ${sale.customerName}`
                              : '';
                          const amountVal = sale ? sale.totalAmount : entry.totalAmount;
                          const formattedNum = new Intl.NumberFormat('en-US').format(
                            Math.round(amountVal)
                          );
                          const accent = isReturned
                            ? 'border-l-slate-300'
                            : isPureDebt
                            ? 'border-l-amber-500'
                            : isSplit
                            ? 'border-l-[#0A3EFF]'
                            : 'border-l-emerald-500';
                          const amtColor = isReturned
                            ? 'text-slate-400 line-through'
                            : isPureDebt
                            ? 'text-amber-700'
                            : 'text-emerald-700';

                          const meta = parseSaleNoteMeta(sale?.note);
                          const extraNote = [
                            meta.comment,
                            sale && sale.debtAdded > 0 && meta.dueDateLabel
                              ? `Muddat: ${meta.dueDateLabel}`
                              : '',
                          ]
                            .filter(Boolean)
                            .join(' · ');

                          return (
                            <div
                              key={entry.key}
                              className={`border-l-[3px] ${accent} ${
                                isReturned ? 'bg-slate-50/70' : 'bg-white'
                              }`}
                            >
                              <div className="px-3 py-2 flex items-center justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <p className="text-[12px] text-slate-600 truncate">
                                    <span className="font-bold text-slate-900">
                                      № {receiptCode}
                                    </span>{' '}
                                    · <span className="font-medium">{methodLabel}</span>
                                    {customerPart} · {getTimeStr(entry.createdAt)}
                                    {isReturned ? (
                                      <span className="ml-1.5 text-rose-600 font-semibold">
                                        Qaytarilgan
                                      </span>
                                    ) : null}
                                  </p>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span className={`text-[13px] font-mono font-bold ${amtColor}`}>
                                    {isPureDebt ? '' : '+'}
                                    {formattedNum}
                                  </span>
                                  {sale && !isReturned && (
                                    <button
                                      type="button"
                                      onClick={() => openEditSaleModal(sale)}
                                      title="Savdoni tahrirlash / tovarni o'zgartirish"
                                      className="p-1.5 rounded-lg text-slate-500 hover:text-[#0A3EFF] hover:bg-blue-50 cursor-pointer"
                                    >
                                      <Pencil className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                  {sale && (
                                    <button
                                      type="button"
                                      onClick={() => setSelectedSale(sale)}
                                      title="Chekni ko'rish va chop etish"
                                      className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                                    >
                                      <Printer className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </div>

                              {sale && sale.items && sale.items.length > 0 && (
                                <div className="border-t border-slate-100 divide-y divide-slate-50">
                                  {sale.items.map((it, idx) => {
                                    const origPrice =
                                      products.find((p) => p.id === it.productId)?.salePrice ??
                                      it.unitPrice;
                                    const itemDrop =
                                      !isReturned && origPrice > it.unitPrice
                                        ? Math.round((origPrice - it.unitPrice) * it.qty)
                                        : 0;
                                    return (
                                      <button
                                        key={`${sale.id}_${it.productId}_${idx}`}
                                        type="button"
                                        onClick={() =>
                                          !isReturned
                                            ? openEditSaleModal(sale)
                                            : setSelectedSale(sale)
                                        }
                                        className="w-full px-3 py-1.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50 cursor-pointer"
                                      >
                                        <div className="min-w-0 flex-1">
                                          <span
                                            className={`text-[13px] font-medium ${
                                              isReturned
                                                ? 'text-slate-400 line-through'
                                                : 'text-slate-900'
                                            }`}
                                          >
                                            {idx + 1}. {it.name}
                                          </span>
                                          <span className="ml-2 text-[11px] font-mono text-slate-500">
                                            {it.qty} {unitShortLabel(it.unit)} ×{' '}
                                            {fmtDotNum(it.unitPrice)}
                                          </span>
                                          {itemDrop > 0 && (
                                            <span className="ml-1.5 text-[10.5px] font-mono font-semibold text-emerald-700">
                                              (asl {fmtDotNum(origPrice)} · -{fmtDotNum(itemDrop)})
                                            </span>
                                          )}
                                        </div>
                                        <span
                                          className={`text-[12px] font-mono font-semibold shrink-0 ${
                                            isReturned
                                              ? 'text-slate-400 line-through'
                                              : 'text-slate-800'
                                          }`}
                                        >
                                          {fmtDotNum(Math.round(it.total))}
                                        </span>
                                      </button>
                                    );
                                  })}
                                </div>
                              )}

                              {(() => {
                                const totalLowered =
                                  sale && !isReturned ? calcSaleTotalLowered(sale, products) : 0;
                                if (!extraNote && totalLowered <= 0) return null;
                                return (
                                  <div className="px-3 py-1.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[11px]">
                                    {extraNote ? (
                                      <span className="text-amber-700 font-medium break-words">
                                        {extraNote}
                                      </span>
                                    ) : (
                                      <span />
                                    )}
                                    {totalLowered > 0 && (
                                      <span className="text-emerald-700 font-mono font-bold shrink-0">
                                        Tushib berildi: -{fmtDotNum(totalLowered)}
                                      </span>
                                    )}
                                  </div>
                                );
                              })()}
                            </div>
                          );
                        }

                        const tx = entry.items[0];
                        const cb = cashboxes.find((c) => c.id === tx.cashboxId);
                        const accent =
                          tx.type === 'income'
                            ? 'border-l-emerald-500'
                            : tx.type === 'expense'
                            ? 'border-l-rose-500'
                            : 'border-l-[#0A3EFF]';
                        const amtColor =
                          tx.type === 'income'
                            ? 'text-emerald-700'
                            : tx.type === 'expense'
                            ? 'text-rose-600'
                            : 'text-[#0A3EFF]';
                        const formattedNum = new Intl.NumberFormat('en-US').format(
                          Math.round(tx.amount)
                        );

                        return (
                          <div
                            key={entry.key}
                            className={`px-3 py-2.5 flex items-center justify-between gap-2.5 border-l-[3px] ${accent}`}
                          >
                            <div className="min-w-0 flex-1">
                              <p className="text-[13.5px] font-semibold text-slate-900 truncate">
                                {tx.description || tx.category}
                              </p>
                              <p className="text-[11px] text-slate-500 truncate mt-0.5">
                                {getCashboxTypeLabel(cb, tx)} · {getTimeStr(toDateObj(tx.createdAt))}
                              </p>
                            </div>
                            <span className={`text-[13px] font-mono font-bold shrink-0 ${amtColor}`}>
                              {tx.type === 'expense' ? '-' : '+'}
                              {formattedNum}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </>
          ) : (
            <>
              {/* Window 1: Clean List of ALL Past Cashboxes */}
              <div className="bg-[#0A3EFF] text-white px-4 h-14 flex items-center justify-between shrink-0 shadow-xs">
                <div>
                  <h3 className="text-[16px] font-bold">Kassa tarixi</h3>
                  <p className="text-[11px] text-white/80">
                    Kassani tanlang — barcha tafsilotlar alohida oynada ochiladi
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setHistoryOpen(false)}
                  aria-label="Yopish"
                  className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-white/15 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-3 border-b border-slate-200 bg-white shrink-0">
                <div className="max-w-2xl mx-auto">
                  <input
                    type="text"
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder="Sana (masalan 20.12.2026), tovar, chek yoki mijoz..."
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-[#0A3EFF]"
                  />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-3 max-w-2xl w-full mx-auto">
                {filteredHistory.length === 0 ? (
                  <p className="text-center text-xs text-slate-400 py-14">Tarix hali bo&apos;sh</p>
                ) : (
                  <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden shadow-2xs">
                    {filteredHistory.map((day) => {
                      const closedCount = day.shifts.filter((sh) => sh.status === 'closed').length;
                      const openCount = day.shifts.filter((sh) => sh.status === 'open').length;
                      return (
                        <button
                          key={day.dateKey}
                          type="button"
                          onClick={() => setSelectedHistoryDateKey(day.dateKey)}
                          className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-left hover:bg-slate-50 cursor-pointer transition-colors"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-[14px] font-bold text-[#1442E6] font-mono">
                                {formatUzDate(day.dateKey)}
                              </span>
                              {day.dateKey === todayKey && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-100 text-[#0A3EFF]">
                                  Bugun
                                </span>
                              )}
                              {openCount > 0 && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700">
                                  Ochiq
                                </span>
                              )}
                              {closedCount > 0 && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                                  {closedCount} yopilgan
                                </span>
                              )}
                            </div>
                            <p className="text-[11.5px] text-slate-500 mt-0.5 truncate">
                              Savdo: <strong className="font-mono text-slate-700">{formatUZS(day.totalSales)}</strong>
                              {' · '}{day.salesCount} chek
                              {day.takeHomeTotal > 0 && (
                                <span className="text-amber-700 font-medium">
                                  {' · '}Uyga: {new Intl.NumberFormat('en-US').format(Math.round(day.takeHomeTotal))}
                                </span>
                              )}
                            </p>
                          </div>
                          <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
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

      {/* Simple Edit Sale Modal (modify qty/price/remove item/payment/comment or return) */}
      {editingSale && (
        <div className="fixed inset-0 z-[65] flex items-center justify-center bg-slate-900/60 p-3 no-print">
          <form
            onSubmit={handleSaveEditedSale}
            className="bg-white rounded-2xl max-w-md w-full p-4 space-y-3 border border-slate-200 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Savdoni tahrirlash
                </h3>
                <p className="text-[11px] text-slate-500">
                  № {editingSale.receiptNumber} ·{' '}
                  {editingSale.customerName !== 'Umumiy xaridor'
                    ? editingSale.customerName
                    : 'Umumiy xaridor'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingSale(null)}
                className="p-1.5 text-slate-400 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {editItems.length === 0 ? (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 text-center space-y-1">
                <p className="font-bold">Barcha tovarlar olib tashlandi.</p>
                <p>
                  &ldquo;Saqlash&rdquo;ni bossangiz, butun savdo qaytariladi va tovarlar omborga
                  qaytadi.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {editItems.map((it, idx) => (
                  <div
                    key={`${it.productId}_${idx}`}
                    className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-slate-900 truncate">
                        {idx + 1}. {it.name}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          const next = editItems.filter((_, i) => i !== idx);
                          setEditItems(next);
                          setEditQtyDrafts({});
                          const nextSub = Math.round(next.reduce((s, r) => s + r.total, 0));
                          const nextG = Math.max(0, nextSub - Math.min(nextSub, Number(editDiscount) || 0));
                          if (editCardNum === 0 && editOnlineNum === 0 && editTransferNum === 0 && editDebtDiff === 0) {
                            setEditCash(nextG > 0 ? String(nextG) : '');
                          }
                        }}
                        title="Bu tovarni savdodan olib tashlash"
                        className="p-1 text-rose-500 hover:bg-rose-50 rounded-md cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <label className="space-y-0.5">
                        <span className="text-[10.5px] text-slate-500">
                          Miqdor ({unitShortLabel(it.unit)})
                        </span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={
                            editQtyDrafts[idx] !== undefined ? editQtyDrafts[idx] : String(it.qty)
                          }
                          onChange={(e) => {
                            const raw = e.target.value.replace(',', '.').replace(/[^0-9.]/g, '');
                            const dotIdx = raw.indexOf('.');
                            const cleaned =
                              dotIdx >= 0
                                ? raw.slice(0, dotIdx + 1) + raw.slice(dotIdx + 1).replace(/\./g, '')
                                : raw;
                            setEditQtyDrafts((prev) => ({ ...prev, [idx]: cleaned }));
                            if (cleaned === '' || cleaned === '.' || cleaned.endsWith('.')) return;
                            const parsed = Math.max(0, Number(cleaned) || 0);
                            const next = editItems.map((row, i) =>
                              i === idx
                                ? {
                                    ...row,
                                    qty: parsed,
                                    total: Math.round(parsed * row.unitPrice),
                                  }
                                : row
                            );
                            setEditItems(next);
                          }}
                          onBlur={() => {
                            setEditQtyDrafts((prev) => {
                              const copy = { ...prev };
                              delete copy[idx];
                              return copy;
                            });
                          }}
                          className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-mono font-bold text-slate-900"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span className="text-[10.5px] text-slate-500">Narx (so&apos;m)</span>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={fmtDotNum(it.unitPrice)}
                          onChange={(e) => {
                            const price = Number(stripNumDigits(e.target.value)) || 0;
                            const next = editItems.map((row, i) =>
                              i === idx
                                ? {
                                    ...row,
                                    unitPrice: price,
                                    total: Math.round(row.qty * price),
                                  }
                                : row
                            );
                            setEditItems(next);
                          }}
                          className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-mono font-bold text-right text-slate-900"
                        />
                      </label>
                    </div>
                    <div className="flex justify-between text-[11px] text-slate-600">
                      <span>Jami:</span>
                      <span className="font-mono font-bold text-slate-900">
                        {formatUZS(Math.round(it.total))}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {editItems.length > 0 && (
              <>
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-700">Chegirma (so&apos;m)</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={fmtDotNum(editDiscount)}
                    onChange={(e) => setEditDiscount(stripNumDigits(e.target.value))}
                    placeholder="0"
                    className="w-32 px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-right font-mono font-bold"
                  />
                </div>

                <div className="p-2.5 rounded-xl bg-blue-50 flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700">Yangi jami:</span>
                  <span className="text-base font-mono font-bold text-[#0A3EFF]">
                    {formatUZS(editGrandTotal)}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="p-2 rounded-xl border border-emerald-200 bg-emerald-50/50 space-y-1">
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-emerald-900">Naqd</span>
                      <button
                        type="button"
                        onClick={() => {
                          setEditCash(String(editGrandTotal));
                          setEditCard('');
                          setEditOnline('');
                          setEditTransfer('');
                        }}
                        className="text-[10px] underline text-emerald-700 cursor-pointer"
                      >
                        Hammasi
                      </button>
                    </div>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={fmtDotNum(editCash)}
                      onChange={(e) => setEditCash(stripNumDigits(e.target.value))}
                      placeholder="0"
                      className="w-full px-2 py-1.5 bg-white border border-emerald-300 rounded-lg font-mono font-bold text-emerald-800"
                    />
                  </div>

                  <div className="p-2 rounded-xl border border-amber-300 bg-amber-50/70 space-y-1">
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-amber-900">Qarz</span>
                      <button
                        type="button"
                        onClick={() => {
                          setEditCash('');
                          setEditCard('');
                          setEditOnline('');
                          setEditTransfer('');
                        }}
                        className="text-[10px] underline text-amber-800 cursor-pointer"
                      >
                        Hammasi
                      </button>
                    </div>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={editDebtDiff > 0 ? fmtDotNum(editDebtDiff) : ''}
                      onChange={(e) => handleEditDebtChange(e.target.value)}
                      placeholder="0"
                      className="w-full px-2 py-1.5 bg-white border border-amber-300 rounded-lg font-mono font-bold text-amber-800"
                    />
                  </div>
                </div>

                {editDebtDiff > 0 && (
                  <label className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 font-semibold">
                    <span>Qachon beradi:</span>
                    <input
                      type="date"
                      value={editDueDate}
                      onChange={(e) => setEditDueDate(e.target.value)}
                      className="px-2 py-1 bg-white border border-amber-200 rounded-lg text-[11px] font-normal text-slate-800"
                    />
                  </label>
                )}

                <button
                  type="button"
                  onClick={() => setEditOtherPayOpen((v) => !v)}
                  className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  <span>Boshqa to&apos;lov (Terminal / Click / Bank)</span>
                  <span className="text-[#0A3EFF]">{editOtherPayOpen ? 'Yopish' : 'Ochish'}</span>
                </button>

                {editOtherPayOpen && (
                  <div className="grid grid-cols-3 gap-2 text-[11px]">
                    <label className="space-y-0.5">
                      <span className="text-slate-600">Terminal</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={fmtDotNum(editCard)}
                        onChange={(e) => setEditCard(stripNumDigits(e.target.value))}
                        placeholder="0"
                        className="w-full px-2 py-1.5 border border-slate-200 rounded-lg font-mono"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-slate-600">Click / Onlayn</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={fmtDotNum(editOnline)}
                        onChange={(e) => setEditOnline(stripNumDigits(e.target.value))}
                        placeholder="0"
                        className="w-full px-2 py-1.5 border border-slate-200 rounded-lg font-mono"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-slate-600">Bank</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={fmtDotNum(editTransfer)}
                        onChange={(e) => setEditTransfer(stripNumDigits(e.target.value))}
                        placeholder="0"
                        className="w-full px-2 py-1.5 border border-slate-200 rounded-lg font-mono"
                      />
                    </label>
                  </div>
                )}

                <textarea
                  rows={2}
                  maxLength={220}
                  value={editComment}
                  onChange={(e) => setEditComment(e.target.value)}
                  placeholder="Kommentariy / Izoh..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs focus:border-[#0A3EFF] focus:outline-none resize-none"
                />
              </>
            )}

            <button
              type="submit"
              disabled={editBusy || returnBusy}
              className="w-full py-2.5 bg-[#0A3EFF] hover:bg-[#0832D6] disabled:opacity-60 text-white text-sm font-bold rounded-xl cursor-pointer"
            >
              {editBusy
                ? 'Saqlanmoqda...'
                : editItems.length === 0
                ? 'Savdoni to‘liq qaytarish'
                : 'O‘zgarishlarni saqlash'}
            </button>

            <button
              type="button"
              disabled={editBusy || returnBusy}
              onClick={() => handleReturnSaleFromCashbox(editingSale)}
              className="w-full py-2 border border-amber-300 text-amber-800 hover:bg-amber-50 text-xs font-semibold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{returnBusy ? 'Qaytarilmoqda...' : 'Butun savdoni bekor qilish (Qaytarish)'}</span>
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
