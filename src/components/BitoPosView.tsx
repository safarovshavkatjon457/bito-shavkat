import React, { useMemo, useState } from 'react';
import {
  Check,
  Filter,
  Menu,
  Minus,
  MoreVertical,
  Pencil,
  Plus,
  Printer,
  QrCode,
  ScanBarcode,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { dataSetDoc, tsNow } from '../services/dataClient';
import { executePosSale } from '../services/erpActions';
import {
  Cashbox,
  CashboxShift,
  createId,
  Customer,
  formatDateTime,
  formatUZS,
  Product,
  PromoCode,
  Sale,
  SaleItem,
  StockLevel,
  Warehouse,
} from '../types';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { BitoReceiptModal } from './BitoReceiptModal';
import { useToast } from './ToastContext';

interface BitoPosViewProps {
  ownerId: string;
  userName: string;
  businessName: string;
  receiptFooter?: string;
  selectedBranchId: string;
  products: Product[];
  warehouses: Warehouse[];
  stockLevels: StockLevel[];
  customers: Customer[];
  cashboxes: Cashbox[];
  cashboxShifts?: CashboxShift[];
  sales: Sale[];
  promoCodes: PromoCode[];
  onOpenMenu: () => void;
  onOpenAddProduct: () => void;
  onOpenSales?: () => void;
}

type PosTab = 'chek' | 'mahsulotlar' | 'chegirmalar' | 'kategoriya';

interface OpenReceipt {
  id: string;
  label: string;
  items: SaleItem[];
  customerId: string;
  discountAmount: number;
}

function fmtShortNum(n: number): string {
  if (Number.isInteger(n)) return new Intl.NumberFormat('en-US').format(n);
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(n);
}

function fmtDotNumber(raw: string | number): string {
  const digits = String(raw ?? '').replace(/[^0-9]/g, '');
  if (!digits) return '';
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

function stripDigits(raw: string): string {
  return raw.replace(/[^0-9]/g, '');
}

function unitShort(unit: Product['unit']): string {
  if (unit === 'm3') return 'm³';
  if (unit === 'm2') return 'm²';
  if (unit === 'metr') return 'm';
  if (unit === 'komplekt') return 'komp';
  return 'dona';
}

function normalizeSearchToken(s: string): string {
  return s
    .toLowerCase()
    .replace(/[×хx*]/g, 'x')
    .replace(/\s+/g, '');
}

function getTodayDateKey(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const ONLINE_PROVIDER_PRESETS = [
  'Click',
  'Payme',
  'Uzum Bank',
  'Oson',
  'Paynet',
  'Xazna',
  'Anorbank',
  'Alif',
  'Payze',
  'Apelsin',
  'Hamkor',
  'Ipak Yo‘li',
  'TBC Bank',
  'Kapitalbank',
];

const QUICK_PAY_OPTIONS: Array<{
  id: string;
  label: string;
  kind: 'cash' | 'debt' | 'online' | 'card' | 'other';
}> = [
  { id: 'Naqd', label: 'Naqd', kind: 'cash' },
  { id: 'Click', label: 'Click', kind: 'online' },
  { id: 'Payme', label: 'Payme', kind: 'online' },
  { id: 'Uzum Bank', label: 'Uzum Bank', kind: 'online' },
  { id: 'Oson', label: 'Oson', kind: 'online' },
  { id: 'Paynet', label: 'Paynet', kind: 'online' },
  { id: 'Uzcard', label: 'Uzcard', kind: 'card' },
  { id: 'Humo', label: 'Humo', kind: 'card' },
  { id: 'Xazna', label: 'Xazna', kind: 'online' },
  { id: 'Anorbank', label: 'Anorbank', kind: 'online' },
  { id: 'Alif', label: 'Alif', kind: 'online' },
  { id: 'Payze', label: 'Payze', kind: 'online' },
  { id: 'Apelsin', label: 'Apelsin', kind: 'online' },
  { id: 'Hamkor', label: 'Hamkor', kind: 'online' },
  { id: 'Ipak Yo‘li', label: 'Ipak Yo‘li', kind: 'online' },
  { id: 'TBC Bank', label: 'TBC Bank', kind: 'online' },
  { id: 'Qarz', label: 'Qarz', kind: 'debt' },
  { id: 'Boshqa', label: 'Boshqa', kind: 'other' },
];

export const BitoPosView: React.FC<BitoPosViewProps> = ({
  ownerId,
  userName,
  businessName,
  receiptFooter = 'Xaridingiz uchun rahmat!',
  selectedBranchId,
  products,
  warehouses,
  stockLevels,
  customers,
  cashboxes,
  cashboxShifts = [],
  sales,
  promoCodes,
  onOpenMenu,
  onOpenAddProduct,
  onOpenSales,
}) => {
  const { showSuccess, showError } = useToast();
  const [activeTab, setActiveTab] = useState<PosTab>('mahsulotlar');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('Barchasi');
  const [inStockOnly, setInStockOnly] = useState(true);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [openChecksModal, setOpenChecksModal] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  // Multiple open receipts ("Ochiq cheklar") — persisted so refresh never loses active cart
  const openChecksStorageKey = `bito_open_checks_${ownerId}`;
  const [receipts, setReceipts] = useState<OpenReceipt[]>(() => {
    try {
      const raw = localStorage.getItem(openChecksStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as OpenReceipt[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return [{ id: 'rec_1', label: 'Chek #1', items: [], customerId: '', discountAmount: 0 }];
  });
  const [activeRecId, setActiveRecId] = useState(() => {
    try {
      const saved = localStorage.getItem(`${openChecksStorageKey}_active`);
      if (saved) return saved;
    } catch {
      // ignore
    }
    return 'rec_1';
  });

  React.useEffect(() => {
    try {
      localStorage.setItem(openChecksStorageKey, JSON.stringify(receipts));
    } catch {
      // ignore
    }
  }, [receipts, openChecksStorageKey]);

  React.useEffect(() => {
    try {
      localStorage.setItem(`${openChecksStorageKey}_active`, activeRecId);
    } catch {
      // ignore
    }
  }, [activeRecId, openChecksStorageKey]);

  // Checkout payment split + discount + provider/bank names
  const [paidCash, setPaidCash] = useState('');
  const [paidCard, setPaidCard] = useState('');
  const [paidOnline, setPaidOnline] = useState('');
  const [paidTransfer, setPaidTransfer] = useState('');
  const [onlineProviderName, setOnlineProviderName] = useState('Click');
  const [bankTransferName, setBankTransferName] = useState('');
  const [discountMode, setDiscountMode] = useState<'uzs' | 'percent'>('uzs');
  const [discountInput, setDiscountInput] = useState('');
  const [qtyDrafts, setQtyDrafts] = useState<Record<string, string>>({});
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});
  const [payNote, setPayNote] = useState('');
  const [nasiyaDueDate, setNasiyaDueDate] = useState(
    new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)
  );
  const [appliedPromo, setAppliedPromo] = useState<PromoCode | null>(null);
  const [busy, setBusy] = useState(false);
  const [openShiftPromptOpen, setOpenShiftPromptOpen] = useState(false);
  const [otherPayOpen, setOtherPayOpen] = useState(false);
  const [selectedCardLabel, setSelectedCardLabel] = useState<'Uzcard' | 'Humo'>('Uzcard');
  const [activePayChannel, setActivePayChannel] = useState<'cash' | 'online' | 'card' | 'transfer'>('cash');
  const [editingPriceProductId, setEditingPriceProductId] = useState<string | null>(null);

  // Compact Thermal Receipt Modal ("kichkina chek")
  const [lastReceipt, setLastReceipt] = useState<Sale | null>(null);

  const activeWhId =
    selectedBranchId !== 'all' ? selectedBranchId : warehouses[0]?.id || '';

  const currentReceipt =
    receipts.find((r) => r.id === activeRecId) || receipts[0];

  const updateCurrentReceipt = (updater: (r: OpenReceipt) => OpenReceipt) => {
    setReceipts((prev) => prev.map((r) => (r.id === currentReceipt.id ? updater(r) : r)));
  };

  const getProductStock = (p: Product): number => {
    const baseTotal = Math.max(0, Number(p.stockQty) || 0);
    if (!activeWhId) return baseTotal;
    const found = stockLevels.find(
      (s) => s.productId === p.id && s.warehouseId === activeWhId
    );
    if (found) {
      return Math.max(0, Math.min(Number(found.quantity) || 0, baseTotal));
    }
    return p.warehouseId === activeWhId ? baseTotal : 0;
  };

  const getReservedInOtherReceipts = (productId: string): number => {
    return receipts
      .filter((r) => r.id !== currentReceipt.id)
      .reduce((sum, r) => {
        const hit = r.items.find((it) => it.productId === productId);
        return sum + (hit ? hit.qty : 0);
      }, 0);
  };

  const getMaxAllowedForCurrentReceipt = (p: Product): number => {
    return Math.max(
      0,
      Number((getProductStock(p) - getReservedInOtherReceipts(p.id)).toFixed(3))
    );
  };

  const categories = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (inStockOnly && getProductStock(p) <= 0) return;
      if (p.category) set.add(p.category);
    });
    return ['Barchasi', ...Array.from(set)];
  }, [products, inStockOnly, activeWhId, stockLevels]);

  const filteredProducts = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    const qNorm = normalizeSearchToken(q);
    return products.filter((p) => {
      if (categoryFilter !== 'Barchasi' && p.category !== categoryFilter) return false;
      if (inStockOnly && getProductStock(p) <= 0) return false;
      if (q) {
        const dim = p.dimensions || '';
        const nameLow = p.name.toLowerCase();
        const combinedNorm = normalizeSearchToken(`${p.name} ${dim} ${p.barcode} ${p.category} ${p.markingCode || ''}`);
        const hit =
          nameLow.includes(q) ||
          p.barcode.toLowerCase().includes(q) ||
          (p.category || '').toLowerCase().includes(q) ||
          dim.toLowerCase().includes(q) ||
          (p.markingCode || '').toLowerCase().includes(q) ||
          (qNorm.length > 0 && combinedNorm.includes(qNorm));
        if (!hit) return false;
      }
      return true;
    });
  }, [products, categoryFilter, inStockOnly, searchText, activeWhId, stockLevels]);

  const todayKey = getTodayDateKey();
  const latestShift = useMemo(() => {
    return [...cashboxShifts].sort((a, b) => {
      const ta =
        a.createdAt && typeof a.createdAt.toDate === 'function'
          ? a.createdAt.toDate().getTime()
          : new Date(a.openedAtIso).getTime();
      const tb =
        b.createdAt && typeof b.createdAt.toDate === 'function'
          ? b.createdAt.toDate().getTime()
          : new Date(b.openedAtIso).getTime();
      return tb - ta;
    })[0];
  }, [cashboxShifts]);
  const hasOpenShift = latestShift?.status === 'open';
  const totalUzsBalance = useMemo(
    () =>
      cashboxes
        .filter((c) => c.currency !== 'USD')
        .reduce((a, c) => a + c.balance, 0),
    [cashboxes]
  );

  const handleQuickOpenShift = async () => {
    setBusy(true);
    try {
      const countToday = cashboxShifts.filter((s) => s.dateKey === todayKey).length;
      const shiftId = createId(`shift_${todayKey.replace(/-/g, '')}`);
      const nowIso = new Date().toISOString();
      const [yy, mm, dd] = todayKey.split('-');
      await dataSetDoc('cashboxShifts', shiftId, {
        ownerId,
        dateKey: todayKey,
        shiftLabel: `${dd}.${mm}.${yy} · Smena #${countToday + 1}`,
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
        openingBalance: totalUzsBalance,
        closingBalance: totalUzsBalance,
        note: '',
        createdAt: tsNow(),
        updatedAt: tsNow(),
      });
      setOpenShiftPromptOpen(false);
      showSuccess('Yangi kassa ochildi! Endi bemalol savdo qilishingiz mumkin.');
    } catch (err) {
      showError(err, 'Kassani ochishda xatolik');
    } finally {
      setBusy(false);
    }
  };

  const cart = currentReceipt.items;
  const distinctCount = cart.length;
  const totalQtyCount = Number(
    cart.reduce((sum, item) => sum + item.qty, 0).toFixed(2)
  );
  const allSameUnit =
    cart.length > 0 && cart.every((it) => it.unit === cart[0].unit);
  const qtyUnitLabel = allSameUnit ? unitShort(cart[0].unit) : 'birlik';
  const subtotal = cart.reduce((sum, item) => sum + item.total, 0);
  const selectedCustomer = customers.find((c) => c.id === currentReceipt.customerId) || null;
  const promoDiscount = appliedPromo
    ? Math.round((subtotal * appliedPromo.discountPercent) / 100)
    : 0;
  const discountTotal = Math.min(subtotal, currentReceipt.discountAmount + promoDiscount);
  const grandTotal = Math.max(0, subtotal - discountTotal);

  const addToCart = (p: Product): boolean => {
    const maxAllowed = getMaxAllowedForCurrentReceipt(p);
    if (maxAllowed <= 0) {
      showError(new Error(`Omborda "${p.name}" qolmagan (0)! Ortiqcha sotib bo'lmaydi.`));
      return false;
    }
    const existing = currentReceipt.items.find((it) => it.productId === p.id);
    if (existing && existing.qty >= maxAllowed) {
      showError(
        new Error(
          `Omborda faqat ${fmtShortNum(maxAllowed)} ${unitShort(p.unit)} bor! Ortiqcha qo'shib bo'lmaydi.`
        )
      );
      return false;
    }
    updateCurrentReceipt((r) => {
      const found = r.items.find((it) => it.productId === p.id);
      if (found) {
        const nextQty = Number(Math.min(maxAllowed, found.qty + 1).toFixed(3));
        return {
          ...r,
          items: r.items.map((it) =>
            it.productId === p.id
              ? { ...it, qty: nextQty, total: Math.round(nextQty * it.unitPrice) }
              : it
          ),
        };
      }
      const addQty = Number(Math.min(1, maxAllowed).toFixed(3));
      return {
        ...r,
        items: [
          ...r.items,
          {
            productId: p.id,
            name: p.name,
            unit: p.unit,
            qty: addQty,
            unitPrice: p.salePrice,
            costPrice: p.costPrice,
            total: Math.round(addQty * p.salePrice),
          },
        ],
      };
    });
    return true;
  };

  const setItemQty = (productId: string, nextQty: number) => {
    if (!Number.isFinite(nextQty) || nextQty <= 0) {
      updateCurrentReceipt((r) => ({
        ...r,
        items: r.items.filter((it) => it.productId !== productId),
      }));
      return;
    }
    const prod = products.find((p) => p.id === productId);
    if (!prod) {
      updateCurrentReceipt((r) => ({
        ...r,
        items: r.items.filter((it) => it.productId !== productId),
      }));
      return;
    }
    const maxAllowed = getMaxAllowedForCurrentReceipt(prod);
    if (maxAllowed <= 0) {
      showError(new Error(`Omborda "${prod.name}" qolmagan (0)!`));
      updateCurrentReceipt((r) => ({
        ...r,
        items: r.items.filter((it) => it.productId !== productId),
      }));
      return;
    }
    let safe = Number(nextQty.toFixed(3));
    if (safe > maxAllowed) {
      safe = maxAllowed;
      showError(
        new Error(
          `Omborda faqat ${fmtShortNum(maxAllowed)} ${unitShort(prod.unit)} bor! Ortiqcha kiritib bo'lmaydi.`
        )
      );
    }
    updateCurrentReceipt((r) => ({
      ...r,
      items: r.items.map((it) =>
        it.productId === productId
          ? { ...it, qty: safe, total: Math.round(safe * it.unitPrice) }
          : it
      ),
    }));
  };

  const handleOpenCheckout = () => {
    if (!hasOpenShift) {
      setOpenShiftPromptOpen(true);
      showError(new Error('Savdo qilishdan oldin yangi kassa oching!'));
      return;
    }
    if (cart.length === 0) {
      setActiveTab('mahsulotlar');
      showError(new Error('Avval omborda bor tovarni tanlang!'));
      return;
    }
    setPriceDrafts({});
    setEditingPriceProductId(null);
    setOtherPayOpen(false);
    setActivePayChannel('cash');
    setDiscountMode('uzs');
    setDiscountInput(currentReceipt.discountAmount > 0 ? String(currentReceipt.discountAmount) : '');
    setPaidCash(String(grandTotal));
    setPaidCard('');
    setPaidOnline('');
    setPaidTransfer('');
    setOnlineProviderName((prev) => prev || 'Click');
    setBankTransferName('');
    setPayNote('');
    setCheckoutOpen(true);
  };

  const applyItemUnitPrice = (productId: string, raw: string) => {
    const clean = raw.replace(/[^0-9]/g, '');
    setPriceDrafts((prev) => ({ ...prev, [productId]: clean }));
    const nextPrice = clean === '' ? 0 : Math.max(0, Number(clean) || 0);
    const nextItems = cart.map((it) =>
      it.productId === productId
        ? { ...it, unitPrice: nextPrice, total: Math.round(it.qty * nextPrice) }
        : it
    );
    const nextSubtotal = nextItems.reduce((sum, item) => sum + item.total, 0);
    const nextPromoDisc = appliedPromo
      ? Math.round((nextSubtotal * appliedPromo.discountPercent) / 100)
      : 0;
    const nextRecDisc =
      discountMode === 'percent' && discountInput
        ? Math.min(nextSubtotal, Math.round((nextSubtotal * Math.min(100, Number(discountInput) || 0)) / 100))
        : Math.min(nextSubtotal, currentReceipt.discountAmount);
    updateCurrentReceipt((r) => ({ ...r, items: nextItems, discountAmount: nextRecDisc }));
    const nextGrand = Math.max(0, nextSubtotal - Math.min(nextSubtotal, nextRecDisc + nextPromoDisc));
    const hasSplit =
      (Number(paidCard) || 0) > 0 ||
      (Number(paidOnline) || 0) > 0 ||
      (Number(paidTransfer) || 0) > 0;
    if (!hasSplit) {
      setPaidCash(String(nextGrand));
    }
  };

  const resetItemUnitPrice = (productId: string) => {
    const prod = products.find((p) => p.id === productId);
    if (!prod) return;
    setPriceDrafts((prev) => {
      const next = { ...prev };
      delete next[productId];
      return next;
    });
    const nextItems = cart.map((it) =>
      it.productId === productId
        ? { ...it, unitPrice: prod.salePrice, total: Math.round(it.qty * prod.salePrice) }
        : it
    );
    const nextSubtotal = nextItems.reduce((sum, item) => sum + item.total, 0);
    const nextPromoDisc = appliedPromo
      ? Math.round((nextSubtotal * appliedPromo.discountPercent) / 100)
      : 0;
    const nextRecDisc = Math.min(nextSubtotal, currentReceipt.discountAmount);
    updateCurrentReceipt((r) => ({ ...r, items: nextItems, discountAmount: nextRecDisc }));
    const nextGrand = Math.max(0, nextSubtotal - Math.min(nextSubtotal, nextRecDisc + nextPromoDisc));
    const hasSplit =
      (Number(paidCard) || 0) > 0 ||
      (Number(paidOnline) || 0) > 0 ||
      (Number(paidTransfer) || 0) > 0;
    if (!hasSplit) {
      setPaidCash(String(nextGrand));
    }
  };

  const applyCheckoutDiscount = (raw: string, mode: 'uzs' | 'percent') => {
    const clean =
      mode === 'uzs'
        ? stripDigits(raw)
        : raw.replace(/[^0-9.,]/g, '').replace(',', '.');
    setDiscountInput(clean);
    const num = Math.max(0, Number(clean) || 0);
    const nextDisc =
      mode === 'percent'
        ? Math.min(subtotal, Math.round((subtotal * Math.min(100, num)) / 100))
        : Math.min(subtotal, Math.round(num));
    updateCurrentReceipt((r) => ({ ...r, discountAmount: nextDisc }));
    const nextGrand = Math.max(0, subtotal - Math.min(subtotal, nextDisc + promoDiscount));
    const hasSplit = (Number(paidCard) || 0) > 0 || (Number(paidOnline) || 0) > 0 || (Number(paidTransfer) || 0) > 0;
    if (!hasSplit) {
      setPaidCash(String(nextGrand));
    }
  };

  const cashNum = Number(paidCash) || 0;
  const cardNum = Number(paidCard) || 0;
  const onlineNum = Number(paidOnline) || 0;
  const transferNum = Number(paidTransfer) || 0;
  const paidSum = cashNum + cardNum + onlineNum + transferNum;
  const debtDiff = Math.max(0, grandTotal - paidSum);
  const remainingToAssign = Math.max(0, grandTotal - paidSum);

  const handleQuickPaySelect = (opt: (typeof QUICK_PAY_OPTIONS)[number]) => {
    if (opt.kind === 'cash') {
      setActivePayChannel('cash');
      setPaidCash(String(grandTotal));
      setPaidCard('');
      setPaidOnline('');
      setPaidTransfer('');
      setOtherPayOpen(false);
      return;
    }
    if (opt.kind === 'debt') {
      setPaidCash('');
      setPaidCard('');
      setPaidOnline('');
      setPaidTransfer('');
      setOtherPayOpen(false);
      return;
    }
    if (opt.kind === 'card') {
      setActivePayChannel('card');
      setSelectedCardLabel(opt.id === 'Humo' ? 'Humo' : 'Uzcard');
      setPaidCash('');
      setPaidCard(String(grandTotal));
      setPaidOnline('');
      setPaidTransfer('');
      setOtherPayOpen(true);
      return;
    }
    if (opt.kind === 'online') {
      setActivePayChannel('online');
      setOnlineProviderName(opt.label);
      setPaidCash('');
      setPaidCard('');
      setPaidOnline(String(grandTotal));
      setPaidTransfer('');
      setOtherPayOpen(true);
      return;
    }
    setOtherPayOpen(true);
  };

  const handleDebtInputChange = (rawValue: string) => {
    const rawDebt = Math.max(0, Math.min(grandTotal, Number(stripDigits(rawValue)) || 0));
    const targetPaid = Math.max(0, grandTotal - rawDebt);
    let nextCash = cashNum;
    let nextOnline = onlineNum;
    let nextCard = cardNum;
    let nextTransfer = transferNum;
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
      const toAdd = targetPaid - currentPaid;
      if (activePayChannel === 'online') {
        nextOnline += toAdd;
      } else if (activePayChannel === 'card') {
        nextCard += toAdd;
      } else if (activePayChannel === 'transfer') {
        nextTransfer += toAdd;
      } else {
        nextCash += toAdd;
      }
    }

    setPaidCash(nextCash > 0 ? String(nextCash) : '');
    setPaidOnline(nextOnline > 0 ? String(nextOnline) : '');
    setPaidCard(nextCard > 0 ? String(nextCard) : '');
    setPaidTransfer(nextTransfer > 0 ? String(nextTransfer) : '');
  };

  const handleCompleteSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasOpenShift) {
      setCheckoutOpen(false);
      setOpenShiftPromptOpen(true);
      showError(new Error('Savdo qilishdan oldin yangi kassa oching!'));
      return;
    }
    if (cart.length === 0) return;

    const safeWhId = activeWhId || warehouses[0]?.id || '';
    if (!safeWhId) {
      showError(new Error("Avval ombor yarating (Ombor bo'limidan)."));
      return;
    }

    for (const it of cart) {
      const prod = products.find((p) => p.id === it.productId);
      if (!prod) {
        showError(new Error(`Mahsulot topilmadi: ${it.name}`));
        return;
      }
      const maxAllowed = getMaxAllowedForCurrentReceipt(prod);
      if (maxAllowed <= 0) {
        showError(new Error(`Omborda "${it.name}" qolmagan (0)! Chekdan olib tashlang.`));
        return;
      }
      if (it.qty > maxAllowed + 1e-6) {
        showError(
          new Error(
            `"${it.name}" yetarli emas! Omborda faqat ${fmtShortNum(maxAllowed)} ${unitShort(prod.unit)} bor.`
          )
        );
        return;
      }
    }

    setBusy(true);
    try {
      const createdSale = await executePosSale({
        ownerId,
        warehouseId: safeWhId,
        customer: selectedCustomer,
        items: cart,
        subtotal,
        discountAmount: discountTotal,
        bonusRedeemed: 0,
        promoCode: appliedPromo,
        totalAmount: grandTotal,
        paidCash: cashNum,
        paidCard: cardNum,
        paidOnline: onlineNum,
        paidTransfer: transferNum,
        onlineProviderName: onlineNum > 0 ? onlineProviderName.trim() || 'Click / Payme' : '',
        bankTransferName: transferNum > 0 ? bankTransferName.trim() || 'Bank' : '',
        nasiyaDueDate,
        cashboxes,
        products,
        stockLevels,
        cashierName: userName,
        note: payNote.trim(),
      });

      // Clear active cart & payment inputs completely and show compact thermal receipt
      updateCurrentReceipt((r) => ({
        ...r,
        items: [],
        customerId: '',
        discountAmount: 0,
      }));
      setQtyDrafts({});
      setPriceDrafts({});
      setDiscountInput('');
      setPaidCash('');
      setPaidCard('');
      setPaidOnline('');
      setPaidTransfer('');
      setBankTransferName('');
      setPayNote('');
      setAppliedPromo(null);
      setCheckoutOpen(false);
      setLastReceipt(createdSale);
      showSuccess(`Savdo yakunlandi · Chek № ${createdSale.receiptNumber}`);
    } catch (err) {
      showError(err, 'Savdoni saqlashda xatolik');
    } finally {
      setBusy(false);
    }
  };

  const handleNewOpenReceipt = () => {
    const nextNum = receipts.length + 1;
    const id = `rec_${Date.now()}`;
    setReceipts((prev) => [
      ...prev,
      { id, label: `Chek #${nextNum}`, items: [], customerId: '', discountAmount: 0 },
    ]);
    setActiveRecId(id);
    setOpenChecksModal(false);
  };

  const handleBarcodeHit = (code: string) => {
    setScannerOpen(false);
    const match = products.find(
      (p) => p.barcode.toLowerCase() === code.trim().toLowerCase()
    );
    if (match) {
      if (addToCart(match)) {
        showSuccess(`Qo'shildi: ${match.name}`);
      }
    } else {
      setSearchText(code);
      setSearchOpen(true);
      setActiveTab('mahsulotlar');
    }
  };

  const formattedTotalHeader = new Intl.NumberFormat('en-US').format(Math.round(grandTotal));

  return (
    <div className="min-h-screen bg-white flex flex-col">
      {/* Electric Royal Blue POS Header — Exact Screenshot 4 */}
      <header className="sticky top-0 z-30 bg-[#0A3EFF] text-white no-print shadow-xs">
        <div className="h-14 px-2 sm:px-4 flex items-center justify-between gap-1">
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
              Chek {distinctCount}({totalQtyCount})
            </h1>
          </div>

          <div className="flex items-center shrink-0 relative">
            <button
              type="button"
              onClick={() => setInStockOnly((v) => !v)}
              title={inStockOnly ? 'Barchasini ko‘rsatish' : 'Faqat qoldiqlilar'}
              className={`w-10 h-10 flex items-center justify-center rounded-full cursor-pointer ${
                inStockOnly ? 'bg-white/25' : 'hover:bg-white/15'
              }`}
            >
              <Filter className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (lastReceipt) return;
                if (sales.length > 0) setLastReceipt(sales[0]);
                else showError(new Error('Hozircha cheklar mavjud emas.'));
              }}
              title="Oxirgi chek"
              className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-white/15 cursor-pointer"
            >
              <Printer className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setCustomerModalOpen(true)}
              title="Mijoz tanlash"
              className={`w-10 h-10 flex items-center justify-center rounded-full cursor-pointer ${
                selectedCustomer ? 'bg-white/25' : 'hover:bg-white/15'
              }`}
            >
              <UserPlus className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setMoreOpen((v) => !v)}
              title="Boshqa"
              className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-white/15 cursor-pointer"
            >
              <MoreVertical className="w-5 h-5" />
            </button>

            {moreOpen && (
              <div className="absolute right-0 top-12 w-48 bg-white text-slate-900 rounded-xl border border-slate-200 shadow-xl py-1.5 z-50 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setHistoryOpen(true);
                    setMoreOpen(false);
                  }}
                  className="w-full px-4 py-2.5 text-left hover:bg-slate-50 cursor-pointer"
                >
                  Cheklar tarixi ({sales.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onOpenAddProduct();
                    setMoreOpen(false);
                  }}
                  className="w-full px-4 py-2.5 text-left hover:bg-slate-50 cursor-pointer"
                >
                  + Yangi mahsulot
                </button>
                {cart.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      updateCurrentReceipt((r) => ({ ...r, items: [], discountAmount: 0 }));
                      setAppliedPromo(null);
                      setMoreOpen(false);
                    }}
                    className="w-full px-4 py-2.5 text-left text-rose-600 hover:bg-rose-50 cursor-pointer"
                  >
                    Chekni tozalash
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Two Big Pill Buttons + 5 Blue Circle Quick Icons — Exact Screenshot 4 */}
      <div className="px-3 pt-3 pb-2 bg-white space-y-2.5 no-print">
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => setOpenChecksModal(true)}
            className="min-h-[54px] rounded-l-full rounded-r-md bg-[#0A3EFF] hover:bg-[#0832D6] text-white text-[14px] font-semibold px-4 flex flex-col items-center justify-center cursor-pointer transition-colors"
          >
            <span>Ochiq cheklar</span>
            {receipts.length > 1 && (
              <span className="text-[11px] text-white/80 font-normal">
                {receipts.length} ta ochiq
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={handleOpenCheckout}
            className={`min-h-[54px] rounded-r-full rounded-l-md text-white text-[14px] font-semibold px-4 flex flex-col items-center justify-center cursor-pointer transition-colors ${
              cart.length > 0
                ? 'bg-[#0A3EFF] hover:bg-[#0832D6]'
                : 'bg-[#5B7CFF] hover:bg-[#496BFF]'
            }`}
          >
            <span>Rasmiylashtirish</span>
            <span className="text-[13px] font-medium opacity-95">
              so&apos;m {formattedTotalHeader}
            </span>
          </button>
        </div>

        {/* 5 Circular Quick-Action Buttons */}
        <div className="grid grid-cols-5 gap-2">
          <button
            type="button"
            onClick={() => setSearchOpen((v) => !v)}
            aria-label="Qidirish"
            className="h-10 rounded-full bg-[#0A3EFF] hover:bg-[#0832D6] text-white flex items-center justify-center cursor-pointer"
          >
            <Search className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            aria-label="QR skaner"
            className="h-10 rounded-full bg-[#0A3EFF] hover:bg-[#0832D6] text-white flex items-center justify-center cursor-pointer"
          >
            <QrCode className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            aria-label="Shtrix-kod"
            className="h-10 rounded-full bg-[#0A3EFF] hover:bg-[#0832D6] text-white flex items-center justify-center cursor-pointer"
          >
            <ScanBarcode className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('kategoriya')}
            aria-label="Kategoriya"
            className="h-10 rounded-full bg-[#0A3EFF] hover:bg-[#0832D6] text-white flex items-center justify-center cursor-pointer text-[11px] font-bold"
          >
            KAT
          </button>
          <button
            type="button"
            onClick={onOpenAddProduct}
            aria-label="Tovar qo'shish"
            className="h-10 rounded-full bg-[#0A3EFF] hover:bg-[#0832D6] text-white flex items-center justify-center cursor-pointer"
          >
            <Plus className="w-5 h-5" />
          </button>
        </div>

        {/* Optional Search Input */}
        {searchOpen && (
          <div className="flex items-center gap-2 border border-slate-200 rounded-xl px-3 py-2 bg-slate-50">
            <Search className="w-4 h-4 text-[#0A3EFF] shrink-0" />
            <input
              type="text"
              autoFocus
              value={searchText}
              onChange={(e) => {
                setSearchText(e.target.value);
                setActiveTab('mahsulotlar');
              }}
              placeholder="Nomi, razmeri (masalan 50x150) yoki shtrix-kod..."
              className="flex-1 bg-transparent text-sm focus:outline-none"
            />
            {searchText && (
              <button
                type="button"
                onClick={() => setSearchText('')}
                className="text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Exact 4 Tabs: Chek | Mahsulotlar | Chegirmalar | Kategoriya */}
      <div className="grid grid-cols-4 border-b border-slate-200 bg-white text-[14px] font-medium no-print">
        {(
          [
            { id: 'chek', label: 'Chek' },
            { id: 'mahsulotlar', label: 'Mahsulotlar' },
            { id: 'chegirmalar', label: 'Chegirmalar' },
            { id: 'kategoriya', label: 'Kategoriya' },
          ] as Array<{ id: PosTab; label: string }>
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`py-3 text-center truncate px-1 relative cursor-pointer transition-colors ${
                active ? 'text-[#0A3EFF] font-semibold' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {tab.label}
              {active && (
                <span className="absolute bottom-0 left-1 right-1 h-[3px] bg-[#0A3EFF] rounded-t-full" />
              )}
            </button>
          );
        })}
      </div>

      {/* Active Tab Content */}
      <div className="flex-1 bg-[#F2F3F5] p-2 sm:p-3 no-print">
        {!hasOpenShift && (
          <div className="mb-2.5 bg-amber-50 border border-amber-300 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
            <span className="text-amber-900 font-semibold">
              Savdo qilishdan oldin kassa oching!
            </span>
            <button
              type="button"
              onClick={() => setOpenShiftPromptOpen(true)}
              className="px-3.5 py-1.5 rounded-lg bg-[#0A3EFF] hover:bg-[#0832D6] text-white font-bold shrink-0 cursor-pointer"
            >
              Kassa ochish
            </button>
          </div>
        )}
        {/* === MAHSULOTLAR: 3-column Square Tile Grid (Exact Screenshot 4!) === */}
        {activeTab === 'mahsulotlar' && (
          <>
            {categoryFilter !== 'Barchasi' && (
              <div className="mb-2 flex items-center justify-between bg-white px-3 py-2 rounded-lg border border-slate-200 text-xs">
                <span className="text-slate-600">
                  Kategoriya: <strong className="text-[#0A3EFF]">{categoryFilter}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setCategoryFilter('Barchasi')}
                  className="text-rose-600 font-semibold cursor-pointer"
                >
                  Tozalash
                </button>
              </div>
            )}

            {filteredProducts.length === 0 ? (
              <div className="bg-white rounded-xl p-10 text-center space-y-2 border border-slate-200">
                <p className="text-sm text-slate-500">
                  {inStockOnly && products.length > 0 && !searchText.trim()
                    ? 'Sotuvda qolgan mahsulot yo‘q (tugagan)'
                    : 'Mahsulotlar topilmadi'}
                </p>
                <button
                  type="button"
                  onClick={onOpenAddProduct}
                  className="text-sm font-semibold text-[#0A3EFF] hover:underline cursor-pointer"
                >
                  + Yangi mahsulot qo&apos;shish
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-5 xl:grid-cols-6 gap-2">
                {filteredProducts.map((p) => {
                  const maxAllowed = getMaxAllowedForCurrentReceipt(p);
                  const inCart = cart.find((it) => it.productId === p.id);
                  const remaining = Math.max(
                    0,
                    Number((maxAllowed - (inCart ? inCart.qty : 0)).toFixed(3))
                  );
                  const hasRemaining = remaining > 0;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        if (inCart) {
                          setActiveTab('chek');
                          return;
                        }
                        if (addToCart(p)) {
                          setActiveTab('chek');
                        }
                      }}
                      className={`relative aspect-square bg-[#F8F9FB] rounded-lg border p-2 flex flex-col items-center justify-center text-center cursor-pointer transition-all overflow-hidden ${
                        !hasRemaining && !inCart
                          ? 'opacity-60 border-slate-200 hover:opacity-80'
                          : inCart
                          ? 'border-[#0A3EFF] ring-2 ring-[#0A3EFF]/25 bg-blue-50/40 active:scale-[0.97]'
                          : 'border-slate-200/80 hover:bg-white active:scale-[0.97]'
                      }`}
                    >
                      {/* Remaining Stock Pill top-left */}
                      <span
                        className={`absolute top-1 left-1 px-1.5 py-0.5 rounded text-[11px] font-semibold leading-tight text-white ${
                          hasRemaining ? 'bg-[#1D4ED8]' : 'bg-[#0F172A]'
                        }`}
                      >
                        {fmtShortNum(remaining)} {unitShort(p.unit)}
                      </span>

                      {inCart && (
                        <span className="absolute top-1 right-1 w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-2xs">
                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                        </span>
                      )}

                      <span className="text-[13.5px] font-normal text-slate-900 leading-snug line-clamp-2 mt-4 px-0.5">
                        {p.name}
                      </span>
                      {p.dimensions && (
                        <span className="text-[11px] font-mono text-[#0A3EFF]/80 mt-0.5 truncate max-w-full px-1">
                          {p.dimensions}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* === CHEK: Active Cart List === */}
        {activeTab === 'chek' && (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            {selectedCustomer && (
              <div className="px-4 py-2.5 bg-blue-50 border-b border-blue-100 flex items-center justify-between text-xs">
                <span className="font-semibold text-[#0A3EFF]">
                  Mijoz: {selectedCustomer.name}
                </span>
                <button
                  type="button"
                  onClick={() => updateCurrentReceipt((r) => ({ ...r, customerId: '' }))}
                  className="text-slate-500 cursor-pointer"
                >
                  Olib tashlash
                </button>
              </div>
            )}
            {cart.length === 0 ? (
              <div className="py-16 text-center space-y-2">
                <p className="text-sm text-slate-400">Chek bo&apos;sh</p>
                <button
                  type="button"
                  onClick={() => setActiveTab('mahsulotlar')}
                  className="text-sm font-semibold text-[#0A3EFF] hover:underline cursor-pointer"
                >
                  Mahsulot tanlash
                </button>
              </div>
            ) : (
              <>
                <div className="divide-y divide-slate-200">
                  {cart.map((it) => {
                    const prod = products.find((p) => p.id === it.productId);
                    const origPrice = prod?.salePrice ?? it.unitPrice;
                    const diffPerUnit = origPrice - it.unitPrice;
                    const maxAllowed = prod ? getMaxAllowedForCurrentReceipt(prod) : it.qty;
                    const atMax = it.qty >= maxAllowed;
                    const isEditingPrice = editingPriceProductId === it.productId;
                    const priceDraftVal =
                      priceDrafts[it.productId] !== undefined
                        ? priceDrafts[it.productId]
                        : String(it.unitPrice);
                    return (
                      <div key={it.productId} className="px-4 py-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="text-[15px] text-slate-900 font-medium truncate">
                              {it.name}
                            </p>
                            <div className="flex items-center gap-1.5 flex-wrap text-xs font-mono">
                              <span className="text-slate-600">
                                {formatUZS(it.unitPrice)} / {unitShort(it.unit)}
                              </span>
                              {diffPerUnit > 0 && (
                                <span className="text-[11px] font-semibold text-emerald-700">
                                  (-{formatUZS(Math.round(diffPerUnit * it.qty))})
                                </span>
                              )}
                            </div>
                            {diffPerUnit > 0 && (
                              <p className="text-[10.5px] text-slate-400 line-through font-mono">
                                Asl narx: {formatUZS(origPrice)}
                              </p>
                            )}
                            <p className="text-[11px] text-[#0A3EFF] font-semibold">
                              Omborda: {fmtShortNum(maxAllowed)} {unitShort(it.unit)}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                const next = Number(Math.max(0, it.qty - 1).toFixed(3));
                                setItemQty(it.productId, next);
                                setQtyDrafts((prev) => {
                                  const copy = { ...prev };
                                  delete copy[it.productId];
                                  return copy;
                                });
                              }}
                              className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center cursor-pointer"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <input
                              type="text"
                              inputMode="decimal"
                              value={
                                qtyDrafts[it.productId] !== undefined
                                  ? qtyDrafts[it.productId]
                                  : String(it.qty)
                              }
                              onFocus={(e) => e.currentTarget.select()}
                              onChange={(e) => {
                                const raw = e.target.value.replace(',', '.').replace(/[^0-9.]/g, '');
                                const dotIdx = raw.indexOf('.');
                                const cleaned =
                                  dotIdx >= 0
                                    ? raw.slice(0, dotIdx + 1) + raw.slice(dotIdx + 1).replace(/\./g, '')
                                    : raw;

                                setQtyDrafts((prev) => ({ ...prev, [it.productId]: cleaned }));

                                if (cleaned === '' || cleaned === '.' || cleaned.endsWith('.')) {
                                  return;
                                }
                                const parsed = Number(cleaned);
                                if (!Number.isFinite(parsed) || parsed <= 0) return;

                                if (parsed > maxAllowed) {
                                  const capped = String(maxAllowed);
                                  setQtyDrafts((prev) => ({ ...prev, [it.productId]: capped }));
                                  setItemQty(it.productId, maxAllowed);
                                  return;
                                }
                                setItemQty(it.productId, parsed);
                              }}
                              onBlur={() => {
                                const draft = qtyDrafts[it.productId];
                                if (draft !== undefined) {
                                  const parsed = Number(draft);
                                  if (Number.isFinite(parsed) && parsed > 0) {
                                    setItemQty(it.productId, parsed);
                                  }
                                }
                                setQtyDrafts((prev) => {
                                  const copy = { ...prev };
                                  delete copy[it.productId];
                                  return copy;
                                });
                              }}
                              className="w-16 text-center text-sm font-mono font-semibold border border-slate-300 focus:border-[#0A3EFF] focus:outline-none rounded-lg py-1"
                            />
                            <button
                              type="button"
                              disabled={atMax}
                              onClick={() => {
                                const next = Number(Math.min(maxAllowed, it.qty + 1).toFixed(3));
                                setItemQty(it.productId, next);
                                setQtyDrafts((prev) => {
                                  const copy = { ...prev };
                                  delete copy[it.productId];
                                  return copy;
                                });
                              }}
                              className="w-8 h-8 rounded-lg bg-[#E9EDFF] text-[#0A3EFF] hover:bg-[#DCE3FF] disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <div className="text-right shrink-0 w-24">
                            <p className="text-xs font-mono font-bold text-slate-900">
                              {formatUZS(it.total)}
                            </p>
                            <div className="flex items-center justify-end gap-2 mt-1">
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingPriceProductId(isEditingPrice ? null : it.productId)
                                }
                                title="Narxni o'zgartirish (arzonroq sotish)"
                                aria-label={`${it.name} narxini o'zgartirish`}
                                className={`p-1 rounded-md cursor-pointer transition-colors ${
                                  isEditingPrice || diffPerUnit !== 0
                                    ? 'text-[#0A3EFF] bg-blue-50'
                                    : 'text-slate-400 hover:text-[#0A3EFF] hover:bg-blue-50'
                                }`}
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (editingPriceProductId === it.productId) {
                                    setEditingPriceProductId(null);
                                  }
                                  setItemQty(it.productId, 0);
                                  setQtyDrafts((prev) => {
                                    const copy = { ...prev };
                                    delete copy[it.productId];
                                    return copy;
                                  });
                                }}
                                title="Chekdan olib tashlash"
                                aria-label={`${it.name} ni olib tashlash`}
                                className="p-1 rounded-md text-slate-300 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>

                        {/* Inline Selling Price Editor right in the Chek tab */}
                        {isEditingPrice && (
                          <div className="p-2.5 rounded-xl bg-blue-50/70 border border-blue-200 flex items-center justify-between gap-2 flex-wrap">
                            <div className="text-[11px] space-y-0.5 min-w-0">
                              <p className="font-semibold text-slate-800">
                                Yangi sotish narxi ({unitShort(it.unit)})
                              </p>
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-slate-500">
                                  Asl: <span className="font-mono">{formatUZS(origPrice)}</span>
                                </span>
                                {diffPerUnit > 0 && (
                                  <span className="text-emerald-700 font-semibold font-mono">
                                    -{formatUZS(Math.round(diffPerUnit * it.qty))} tushib berildi
                                  </span>
                                )}
                                {diffPerUnit !== 0 && (
                                  <button
                                    type="button"
                                    onClick={() => resetItemUnitPrice(it.productId)}
                                    className="text-[#0A3EFF] font-semibold underline cursor-pointer"
                                  >
                                    Asliga qaytarish
                                  </button>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <input
                                type="text"
                                inputMode="numeric"
                                autoFocus
                                value={fmtDotNumber(priceDraftVal)}
                                onChange={(e) => applyItemUnitPrice(it.productId, e.target.value)}
                                onFocus={(e) => e.currentTarget.select()}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    setEditingPriceProductId(null);
                                  }
                                }}
                                placeholder="0"
                                aria-label={`${it.name} yangi narxi`}
                                className="w-28 px-2.5 py-1.5 bg-white border border-blue-300 rounded-lg text-sm font-mono font-bold text-right text-slate-900 focus:border-[#0A3EFF] focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => setEditingPriceProductId(null)}
                                className="px-3 py-1.5 bg-[#0A3EFF] text-white text-xs font-semibold rounded-lg cursor-pointer"
                              >
                                OK
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                <div className="p-4 bg-slate-50 border-t border-slate-200 space-y-1.5 text-sm">
                  <div className="flex justify-between text-slate-600 text-xs">
                    <span>Xil soni / Jami miqdor:</span>
                    <span className="font-mono font-semibold">
                      {distinctCount} xil · {fmtShortNum(totalQtyCount)} {qtyUnitLabel}
                    </span>
                  </div>
                  {(() => {
                    const loweredTotal = cart.reduce((sum, it) => {
                      const origPrice = products.find((p) => p.id === it.productId)?.salePrice ?? it.unitPrice;
                      return sum + Math.max(0, Math.round((origPrice - it.unitPrice) * it.qty));
                    }, 0);
                    const totalSaved = loweredTotal + discountTotal;
                    if (totalSaved <= 0) return null;
                    return (
                      <div className="flex justify-between text-emerald-700 text-xs font-semibold">
                        <span>Tushib berildi (Chegirma):</span>
                        <span className="font-mono">-{formatUZS(totalSaved)}</span>
                      </div>
                    );
                  })()}
                  <div className="flex justify-between font-bold text-base text-slate-900 pt-1">
                    <span>Jami:</span>
                    <span className="font-mono text-[#0A3EFF]">{formatUZS(grandTotal)}</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleOpenCheckout}
                    className="mt-3 w-full py-3 rounded-xl bg-[#0A3EFF] hover:bg-[#0832D6] text-white font-semibold text-sm cursor-pointer"
                  >
                    Rasmiylashtirish · {formatUZS(grandTotal)}
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* === CHEGIRMALAR === */}
        {activeTab === 'chegirmalar' && (
          <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Qo&apos;lda chegirma (so&apos;m)
              </label>
              <input
                type="number"
                min="0"
                value={currentReceipt.discountAmount || ''}
                onChange={(e) =>
                  updateCurrentReceipt((r) => ({
                    ...r,
                    discountAmount: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
                placeholder="0"
                className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm font-mono"
              />
            </div>

            {promoCodes.filter((p) => p.isActive).length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-700">Faol promo-kodlar</p>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                  {promoCodes
                    .filter((p) => p.isActive)
                    .map((pc) => {
                      const active = appliedPromo?.id === pc.id;
                      return (
                        <button
                          key={pc.id}
                          type="button"
                          onClick={() => setAppliedPromo(active ? null : pc)}
                          className={`w-full px-4 py-3 flex items-center justify-between text-left cursor-pointer ${
                            active ? 'bg-blue-50 text-[#0A3EFF]' : 'hover:bg-slate-50'
                          }`}
                        >
                          <span className="font-mono font-bold text-sm">{pc.code}</span>
                          <span className="text-xs font-semibold">-{pc.discountPercent}%</span>
                        </button>
                      );
                    })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* === KATEGORIYA === */}
        {activeTab === 'kategoriya' && (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setCategoryFilter(cat);
                  setActiveTab('mahsulotlar');
                }}
                className={`p-4 rounded-xl border text-sm font-medium text-center cursor-pointer transition-colors ${
                  categoryFilter === cat
                    ? 'bg-[#0A3EFF] text-white border-[#0A3EFF]'
                    : 'bg-white text-slate-800 border-slate-200 hover:border-[#0A3EFF]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Checkout / Payment Modal */}
      {checkoutOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 no-print">
          <form
            onSubmit={handleCompleteSale}
            className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3.5 border border-slate-200 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <div>
                <h3 className="text-base font-bold text-slate-900">To&apos;lovni rasmiylashtirish</h3>
                <p className="text-xs text-slate-500">
                  {distinctCount} xil tovar · jami {fmtShortNum(totalQtyCount)} {qtyUnitLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCheckoutOpen(false)}
                className="p-1 text-slate-400 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Compact summary of any price lowered inside the Chek tab */}
            {(() => {
              const loweredTotal = cart.reduce((sum, it) => {
                const origPrice = products.find((p) => p.id === it.productId)?.salePrice ?? it.unitPrice;
                return sum + Math.max(0, Math.round((origPrice - it.unitPrice) * it.qty));
              }, 0);
              if (loweredTotal <= 0) return null;
              return (
                <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between text-xs font-semibold text-emerald-800">
                  <span>Chekda tushib berildi:</span>
                  <span className="font-mono">-{formatUZS(loweredTotal)}</span>
                </div>
              );
            })()}

            {/* Skidka (Chegirma) inside checkout modal */}
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-700">Skidka (Chegirma)</span>
                <div className="flex bg-white border border-slate-200 rounded-lg overflow-hidden">
                  <button
                    type="button"
                    onClick={() => {
                      setDiscountMode('uzs');
                      setDiscountInput(
                        currentReceipt.discountAmount > 0 ? String(currentReceipt.discountAmount) : ''
                      );
                    }}
                    className={`px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                      discountMode === 'uzs' ? 'bg-[#0A3EFF] text-white' : 'text-slate-600'
                    }`}
                  >
                    so&apos;m
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDiscountMode('percent');
                      const pct =
                        subtotal > 0 && currentReceipt.discountAmount > 0
                          ? Math.round((currentReceipt.discountAmount / subtotal) * 100)
                          : 0;
                      setDiscountInput(pct > 0 ? String(pct) : '');
                    }}
                    className={`px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                      discountMode === 'percent' ? 'bg-[#0A3EFF] text-white' : 'text-slate-600'
                    }`}
                  >
                    %
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  inputMode={discountMode === 'percent' ? 'decimal' : 'numeric'}
                  value={discountMode === 'uzs' ? fmtDotNumber(discountInput) : discountInput}
                  onChange={(e) => applyCheckoutDiscount(e.target.value, discountMode)}
                  placeholder={discountMode === 'percent' ? 'Masalan: 10' : 'Masalan: 50.000'}
                  className="flex-1 px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm font-mono focus:border-[#0A3EFF] focus:outline-none"
                />
                {discountTotal > 0 && (
                  <button
                    type="button"
                    onClick={() => applyCheckoutDiscount('', discountMode)}
                    className="px-2.5 py-2 text-rose-600 hover:bg-rose-50 rounded-lg font-semibold cursor-pointer"
                  >
                    Tozalash
                  </button>
                )}
              </div>
              {discountTotal > 0 && (
                <div className="flex justify-between text-emerald-700 font-medium pt-0.5">
                  <span>Asl summa: {formatUZS(subtotal)}</span>
                  <span className="font-mono">-{formatUZS(discountTotal)}</span>
                </div>
              )}
            </div>

            <div className="p-3 rounded-xl bg-blue-50 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">To&apos;lanishi kerak:</span>
              <span className="text-lg font-mono font-bold text-[#0A3EFF]">
                {formatUZS(grandTotal)}
              </span>
            </div>

            <div className="space-y-2.5 text-xs">
              {/* Universal quick payment methods row with Naqd FIRST */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold text-slate-600">To&apos;lov turi:</p>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_PAY_OPTIONS.map((opt) => {
                    const isActive =
                      opt.kind === 'cash'
                        ? cashNum > 0 && cardNum === 0 && onlineNum === 0 && transferNum === 0 && debtDiff === 0
                        : opt.kind === 'debt'
                        ? debtDiff > 0 && paidSum === 0
                        : opt.kind === 'online'
                        ? onlineNum > 0 && onlineProviderName === opt.label
                        : opt.kind === 'card'
                        ? cardNum > 0 && selectedCardLabel === opt.id
                        : transferNum > 0;
                    const activeCls =
                      opt.kind === 'cash'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : opt.kind === 'debt'
                        ? 'bg-amber-500 text-white border-amber-500'
                        : 'bg-[#0A3EFF] text-white border-[#0A3EFF]';
                    const idleCls =
                      opt.kind === 'cash'
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-300 font-bold'
                        : opt.kind === 'debt'
                        ? 'bg-amber-50 text-amber-800 border-amber-300 font-semibold'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50';
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleQuickPaySelect(opt)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] border transition-colors cursor-pointer ${
                          isActive ? activeCls : idleCls
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Primary simple choices: Naqd & Qarz */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="p-2.5 rounded-xl border border-emerald-200 bg-emerald-50/50 space-y-1.5">
                  <div className="flex items-center justify-between gap-1">
                    <label className="text-emerald-900 font-bold">Naqd</label>
                    <button
                      type="button"
                      onClick={() => {
                        setPaidCash(String(grandTotal));
                        setPaidCard('');
                        setPaidOnline('');
                        setPaidTransfer('');
                      }}
                      className="text-[10px] text-emerald-700 font-semibold cursor-pointer underline"
                    >
                      Hammasi
                    </button>
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={fmtDotNumber(paidCash)}
                    onChange={(e) => setPaidCash(stripDigits(e.target.value))}
                    placeholder="0"
                    className="w-full px-2.5 py-2 bg-white border border-emerald-300 rounded-lg text-sm font-mono font-bold text-emerald-800 focus:outline-none focus:border-[#0A3EFF]"
                  />
                </div>

                <div className="p-2.5 rounded-xl border border-amber-300 bg-amber-50/70 space-y-1.5">
                  <div className="flex items-center justify-between gap-1">
                    <label className="text-amber-900 font-bold">Qarz</label>
                    <button
                      type="button"
                      onClick={() => {
                        setPaidCash('');
                        setPaidCard('');
                        setPaidOnline('');
                        setPaidTransfer('');
                      }}
                      className="text-[10px] text-amber-800 font-semibold cursor-pointer underline"
                    >
                      Hammasi
                    </button>
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={debtDiff > 0 ? fmtDotNumber(debtDiff) : ''}
                    onChange={(e) => handleDebtInputChange(e.target.value)}
                    placeholder="0"
                    className="w-full px-2.5 py-2 bg-white border border-amber-300 rounded-lg text-sm font-mono font-bold text-amber-800 focus:outline-none focus:border-[#0A3EFF]"
                  />
                </div>
              </div>

              {/* Optional customer picker when Qarz > 0 (never blocks checkout!) */}
              {debtDiff > 0 && (
                <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-amber-50/40 border border-amber-200">
                  <button
                    type="button"
                    onClick={() => setCustomerModalOpen(true)}
                    className="text-xs font-semibold text-[#0A3EFF] hover:underline truncate cursor-pointer"
                  >
                    {selectedCustomer
                      ? `Mijoz: ${selectedCustomer.name}`
                      : '+ Mijoz tanlash (ixtiyoriy)'}
                  </button>
                  <label className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-900 shrink-0">
                    <span>Qachon:</span>
                    <input
                      type="date"
                      value={nasiyaDueDate}
                      onChange={(e) => setNasiyaDueDate(e.target.value)}
                      className="px-2 py-1 border border-amber-200 rounded-lg bg-white text-[11px] font-normal text-slate-800 shrink-0"
                    />
                  </label>
                </div>
              )}

              {/* Collapsible Terminal / Click / Payme / Bank section so main checkout stays ultra-simple */}
              <button
                type="button"
                onClick={() => setOtherPayOpen((v) => !v)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center justify-between text-xs font-semibold text-slate-700 cursor-pointer"
              >
                <span>
                  Boshqa to&apos;lov (Click / Payme / Uzum / Terminal / Bank)
                  {cardNum + onlineNum + transferNum > 0
                    ? ` · ${formatUZS(cardNum + onlineNum + transferNum)}`
                    : ''}
                </span>
                <span className="text-[#0A3EFF]">{otherPayOpen ? 'Yopish' : 'Ochish'}</span>
              </button>

              {(otherPayOpen || cardNum + onlineNum + transferNum > 0) && (
                <div className="space-y-2.5 p-2.5 rounded-xl border border-slate-200 bg-slate-50/60">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-slate-600 font-medium">Terminal</label>
                      {remainingToAssign > 0 && (
                        <button
                          type="button"
                          onClick={() => setPaidCard(String(cardNum + remainingToAssign))}
                          className="text-[10px] text-[#0A3EFF] font-semibold cursor-pointer"
                        >
                          Qoldiq
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={fmtDotNumber(paidCard)}
                      onChange={(e) => setPaidCard(stripDigits(e.target.value))}
                      placeholder="0"
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm font-mono"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-slate-600 font-medium">Klik / Payme / Onlayn</label>
                      {remainingToAssign > 0 && (
                        <button
                          type="button"
                          onClick={() => setPaidOnline(String(onlineNum + remainingToAssign))}
                          className="text-[10px] text-[#0A3EFF] font-semibold cursor-pointer"
                        >
                          Qoldiq
                        </button>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {ONLINE_PROVIDER_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setOnlineProviderName(preset)}
                          className={`px-2 py-0.5 rounded-md text-[11px] font-medium border cursor-pointer ${
                            onlineProviderName === preset
                              ? 'bg-[#0A3EFF] text-white border-[#0A3EFF]'
                              : 'bg-white text-slate-600 border-slate-200'
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={onlineProviderName}
                        onChange={(e) => setOnlineProviderName(e.target.value)}
                        placeholder="Nomi (Click...)"
                        className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-lg text-xs"
                      />
                      <input
                        type="text"
                        inputMode="numeric"
                        value={fmtDotNumber(paidOnline)}
                        onChange={(e) => setPaidOnline(stripDigits(e.target.value))}
                        placeholder="Summa"
                        className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-lg text-sm font-mono"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-slate-600 font-medium">Bank o&apos;tkazma</label>
                      {remainingToAssign > 0 && (
                        <button
                          type="button"
                          onClick={() => setPaidTransfer(String(transferNum + remainingToAssign))}
                          className="text-[10px] text-[#0A3EFF] font-semibold cursor-pointer"
                        >
                          Qoldiq
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={bankTransferName}
                        onChange={(e) => setBankTransferName(e.target.value)}
                        placeholder="Bank nomi..."
                        className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-lg text-xs"
                      />
                      <input
                        type="text"
                        inputMode="numeric"
                        value={fmtDotNumber(paidTransfer)}
                        onChange={(e) => setPaidTransfer(stripDigits(e.target.value))}
                        placeholder="Summa"
                        className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-lg text-sm font-mono"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div
              className={`p-2.5 rounded-xl border space-y-1.5 ${
                debtDiff > 0
                  ? 'bg-amber-50/70 border-amber-300'
                  : 'bg-slate-50 border-slate-200'
              }`}
            >
              <label
                className={`block text-[11px] font-semibold ${
                  debtDiff > 0 ? 'text-amber-900' : 'text-slate-700'
                }`}
              >
                {debtDiff > 0
                  ? 'Kommentariy / Qarz tafsiloti (kim oldi, qachon olib keladi):'
                  : 'Kommentariy / Izoh (chekda ham chiqadi):'}
              </label>
              <textarea
                rows={2}
                maxLength={220}
                value={payNote}
                onChange={(e) => setPayNote(e.target.value)}
                placeholder={
                  debtDiff > 0
                    ? 'Masalan: Ali aka, tel +99890..., juma kuni olib keladi'
                    : 'Mijoz ismi, telefoni, qachon olib keladi yoki qo‘shimcha izoh...'
                }
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm focus:border-[#0A3EFF] focus:outline-none resize-none"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full py-3 bg-[#0A3EFF] hover:bg-[#0832D6] disabled:opacity-60 text-white text-sm font-bold rounded-xl cursor-pointer"
            >
              {busy ? 'Saqlanmoqda...' : 'Sotish va chek chiqarish'}
            </button>
          </form>
        </div>
      )}

      {/* === COMPACT SMALL THERMAL RECEIPT ("kichkina chek") === */}
      {lastReceipt && (
        <BitoReceiptModal
          sale={lastReceipt}
          businessName={businessName}
          receiptFooter={receiptFooter}
          onClose={() => setLastReceipt(null)}
          onViewSalesList={onOpenSales}
        />
      )}

      {/* Open Checks Modal ("Ochiq cheklar") */}
      {openChecksModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 no-print">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-3 border border-slate-200">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Ochiq cheklar</h3>
              <button
                type="button"
                onClick={() => setOpenChecksModal(false)}
                className="p-1 text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
              {receipts.map((r) => {
                const active = r.id === currentReceipt.id;
                const sum = r.items.reduce((a, b) => a + b.total, 0);
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      setActiveRecId(r.id);
                      setOpenChecksModal(false);
                    }}
                    className={`w-full px-4 py-3 flex items-center justify-between text-left text-sm cursor-pointer ${
                      active ? 'bg-blue-50 text-[#0A3EFF] font-semibold' : 'hover:bg-slate-50'
                    }`}
                  >
                    <span>
                      {r.label} ({r.items.length} xil)
                    </span>
                    <span className="font-mono text-xs">{formatUZS(sum)}</span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={handleNewOpenReceipt}
              className="w-full py-2.5 bg-[#0A3EFF] text-white text-sm font-semibold rounded-xl cursor-pointer"
            >
              + Yangi ochiq chek
            </button>
          </div>
        </div>
      )}

      {/* Customer Picker Modal (z-[60] so it sits ABOVE checkout modal!) */}
      {customerModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-4 no-print">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-3 border border-slate-200 max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Mijoz tanlash</h3>
              <button
                type="button"
                onClick={() => setCustomerModalOpen(false)}
                className="p-1 text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  updateCurrentReceipt((r) => ({ ...r, customerId: '' }));
                  setCustomerModalOpen(false);
                }}
                className="w-full px-4 py-3 text-left text-sm hover:bg-slate-50 cursor-pointer"
              >
                Chakana mijoz
              </button>
              {customers.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    updateCurrentReceipt((r) => ({ ...r, customerId: c.id }));
                    setCustomerModalOpen(false);
                  }}
                  className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-slate-50 cursor-pointer"
                >
                  <div>
                    <p className="text-sm font-medium text-slate-900">{c.name}</p>
                    <p className="text-xs text-slate-500">{c.phone}</p>
                  </div>
                  {c.debtBalance > 0 && (
                    <span className="text-[11px] font-mono text-rose-600">
                      -{formatUZS(c.debtBalance)}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Recent Receipts History Modal */}
      {historyOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 no-print">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3 border border-slate-200 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Cheklar tarixi</h3>
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                className="p-1 text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
              {sales.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setHistoryOpen(false);
                    setLastReceipt(s);
                  }}
                  className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-slate-50 cursor-pointer"
                >
                  <div>
                    <p className="text-sm font-medium text-slate-900">
                      № {s.receiptNumber} · {s.customerName}
                    </p>
                    <p className="text-xs text-slate-500">
                      {formatDateTime(s.createdAt)} · {s.items.length} xil
                    </p>
                  </div>
                  <span className="text-xs font-mono font-bold text-[#0A3EFF]">
                    {formatUZS(s.totalAmount)}
                  </span>
                </button>
              ))}
              {sales.length === 0 && (
                <div className="py-10 text-center text-sm text-slate-400">Cheklar yo&apos;q</div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Mandatory Open Cashbox Prompt Modal */}
      {openShiftPromptOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 p-4 no-print">
          <div className="bg-white max-w-sm w-full rounded-2xl p-5 space-y-4 border border-slate-200 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Yangi kassa oching</h3>
              <button
                type="button"
                onClick={() => setOpenShiftPromptOpen(false)}
                className="p-1 text-slate-400 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Savdo qilishdan oldin bugungi <strong>yangi kassa</strong> ochilishi kerak. Shunda
              bugungi savdolar kechagi kassa bilan aralashib ketmaydi.
            </p>
            <div className="p-3 rounded-xl bg-blue-50 border border-blue-100 text-xs flex items-center justify-between">
              <span className="text-slate-700 font-medium">Boshlang‘ich qoldiq:</span>
              <span className="font-mono font-bold text-[#0A3EFF]">
                {formatUZS(totalUzsBalance)}
              </span>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={handleQuickOpenShift}
                className="flex-1 py-2.5 rounded-xl bg-[#0A3EFF] hover:bg-[#0832D6] text-white text-sm font-bold cursor-pointer"
              >
                {busy ? 'Ochilmoqda...' : 'Kassa ochish'}
              </button>
              <button
                type="button"
                onClick={() => setOpenShiftPromptOpen(false)}
                className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Bekor
              </button>
            </div>
          </div>
        </div>
      )}

      {scannerOpen && (
        <BarcodeScannerModal onScan={handleBarcodeHit} onClose={() => setScannerOpen(false)} />
      )}
    </div>
  );
};
