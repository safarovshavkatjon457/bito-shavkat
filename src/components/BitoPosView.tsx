import React, { useMemo, useState } from 'react';
import {
  Filter,
  Menu,
  Minus,
  MoreVertical,
  Plus,
  Printer,
  QrCode,
  ScanBarcode,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { executePosSale } from '../services/erpActions';
import {
  Cashbox,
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

function unitShort(unit: Product['unit']): string {
  if (unit === 'm3') return 'm³';
  if (unit === 'm2') return 'm²';
  if (unit === 'metr') return 'm';
  if (unit === 'komplekt') return 'komp';
  return 'dona';
}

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

  // Checkout payment split
  const [paidCash, setPaidCash] = useState('');
  const [paidCard, setPaidCard] = useState('');
  const [paidOnline, setPaidOnline] = useState('');
  const [paidTransfer, setPaidTransfer] = useState('');
  const [payNote, setPayNote] = useState('');
  const [nasiyaDueDate, setNasiyaDueDate] = useState(
    new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)
  );
  const [appliedPromo, setAppliedPromo] = useState<PromoCode | null>(null);
  const [busy, setBusy] = useState(false);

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
    return products.filter((p) => {
      if (categoryFilter !== 'Barchasi' && p.category !== categoryFilter) return false;
      if (inStockOnly && getProductStock(p) <= 0) return false;
      if (q) {
        const hit =
          p.name.toLowerCase().includes(q) ||
          p.barcode.toLowerCase().includes(q) ||
          (p.category || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [products, categoryFilter, inStockOnly, searchText, activeWhId, stockLevels]);

  const cart = currentReceipt.items;
  const distinctCount = cart.length;
  const totalQtyCount = Number(
    cart.reduce((sum, item) => sum + item.qty, 0).toFixed(2)
  );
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
    if (cart.length === 0) {
      setActiveTab('mahsulotlar');
      showError(new Error('Avval omborda bor tovarni tanlang!'));
      return;
    }
    setPaidCash(String(grandTotal));
    setPaidCard('');
    setPaidOnline('');
    setPaidTransfer('');
    setPayNote('');
    setCheckoutOpen(true);
  };

  const cashNum = Number(paidCash) || 0;
  const cardNum = Number(paidCard) || 0;
  const onlineNum = Number(paidOnline) || 0;
  const transferNum = Number(paidTransfer) || 0;
  const paidSum = cashNum + cardNum + onlineNum + transferNum;
  const debtDiff = Math.max(0, grandTotal - paidSum);

  const handleCompleteSale = async (e: React.FormEvent) => {
    e.preventDefault();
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

    if (debtDiff > 0 && !selectedCustomer) {
      showError(new Error("Nasiya savdo uchun mijozni tanlang (👤+ tugmasi)."));
      return;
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
      setPaidCash('');
      setPaidCard('');
      setPaidOnline('');
      setPaidTransfer('');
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
              placeholder="Tovar nomi yoki shtrix-kod..."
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
                      onClick={() => addToCart(p)}
                      className={`relative aspect-square bg-[#F8F9FB] rounded-lg border p-2 flex flex-col items-center justify-center text-center cursor-pointer transition-all overflow-hidden ${
                        !hasRemaining
                          ? 'opacity-60 border-slate-200 hover:opacity-80'
                          : inCart
                          ? 'border-[#0A3EFF] ring-2 ring-[#0A3EFF]/20 bg-white active:scale-[0.97]'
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
                        <span className="absolute top-1 right-1 w-5 h-5 rounded-full bg-emerald-500 text-white text-[10px] font-bold flex items-center justify-center">
                          {fmtShortNum(inCart.qty)}
                        </span>
                      )}

                      <span className="text-[13.5px] font-normal text-slate-900 leading-snug line-clamp-3 mt-4 px-0.5">
                        {p.name}
                      </span>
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
                    const maxAllowed = prod ? getMaxAllowedForCurrentReceipt(prod) : it.qty;
                    const atMax = it.qty >= maxAllowed;
                    return (
                      <div key={it.productId} className="px-4 py-3 flex items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="text-[15px] text-slate-900 font-medium truncate">
                            {it.name}
                          </p>
                          <p className="text-xs text-slate-500 font-mono">
                            {formatUZS(it.unitPrice)} / {unitShort(it.unit)}
                          </p>
                          <p className="text-[11px] text-[#0A3EFF] font-semibold">
                            Omborda: {fmtShortNum(maxAllowed)} {unitShort(it.unit)}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setItemQty(it.productId, it.qty - 1)}
                            className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <input
                            type="number"
                            step="any"
                            min="0"
                            max={maxAllowed}
                            value={it.qty}
                            onKeyDown={(e) => {
                              if (e.key === '-' || e.key === 'e' || e.key === 'E') {
                                e.preventDefault();
                              }
                            }}
                            onChange={(e) => {
                              const raw = e.target.value;
                              if (raw === '') return;
                              const parsed = Number(raw);
                              if (!Number.isFinite(parsed)) {
                                e.target.value = String(it.qty);
                                return;
                              }
                              if (parsed > maxAllowed) {
                                e.target.value = String(maxAllowed);
                              }
                              setItemQty(it.productId, parsed);
                            }}
                            className="w-14 text-center text-sm font-mono font-semibold border border-slate-200 rounded-lg py-1"
                          />
                          <button
                            type="button"
                            disabled={atMax}
                            onClick={() => setItemQty(it.productId, it.qty + 1)}
                            className="w-8 h-8 rounded-lg bg-[#E9EDFF] text-[#0A3EFF] hover:bg-[#DCE3FF] disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="text-right shrink-0 w-24">
                          <p className="text-xs font-mono font-bold text-slate-900">
                            {formatUZS(it.total)}
                          </p>
                          <button
                            type="button"
                            onClick={() => setItemQty(it.productId, 0)}
                            className="text-slate-300 hover:text-rose-600 cursor-pointer mt-0.5"
                          >
                            <Trash2 className="w-3.5 h-3.5 ml-auto" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="p-4 bg-slate-50 border-t border-slate-200 space-y-1.5 text-sm">
                  <div className="flex justify-between text-slate-600 text-xs">
                    <span>Xil soni / Jami miqdor:</span>
                    <span className="font-mono font-semibold">
                      {distinctCount} xil · {totalQtyCount} dona
                    </span>
                  </div>
                  {discountTotal > 0 && (
                    <div className="flex justify-between text-emerald-700 text-xs">
                      <span>Chegirma:</span>
                      <span className="font-mono">-{formatUZS(discountTotal)}</span>
                    </div>
                  )}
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
                  {distinctCount} xil tovar · jami {totalQtyCount} dona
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

            <div className="p-3 rounded-xl bg-blue-50 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">To&apos;lanishi kerak:</span>
              <span className="text-lg font-mono font-bold text-[#0A3EFF]">
                {formatUZS(grandTotal)}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div>
                <label className="block text-slate-600 mb-1">Naqd</label>
                <input
                  type="number"
                  min="0"
                  value={paidCash}
                  onChange={(e) => setPaidCash(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Terminal</label>
                <input
                  type="number"
                  min="0"
                  value={paidCard}
                  onChange={(e) => setPaidCard(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Klik / Payme</label>
                <input
                  type="number"
                  min="0"
                  value={paidOnline}
                  onChange={(e) => setPaidOnline(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Bank o&apos;tkazma</label>
                <input
                  type="number"
                  min="0"
                  value={paidTransfer}
                  onChange={(e) => setPaidTransfer(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm font-mono"
                />
              </div>
            </div>

            {debtDiff > 0 && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-2 text-xs">
                <div className="flex justify-between font-semibold text-amber-800">
                  <span>Nasiyaga yoziladi:</span>
                  <span className="font-mono">{formatUZS(debtDiff)}</span>
                </div>
                {!selectedCustomer ? (
                  <button
                    type="button"
                    onClick={() => setCustomerModalOpen(true)}
                    className="text-[#0A3EFF] font-semibold hover:underline cursor-pointer"
                  >
                    + Mijozni tanlash (majburiy)
                  </button>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-700">Mijoz: {selectedCustomer.name}</span>
                    <input
                      type="date"
                      value={nasiyaDueDate}
                      onChange={(e) => setNasiyaDueDate(e.target.value)}
                      className="px-2 py-1 border border-amber-200 rounded-lg bg-white"
                    />
                  </div>
                )}
              </div>
            )}

            <input
              type="text"
              value={payNote}
              onChange={(e) => setPayNote(e.target.value)}
              placeholder="Izoh (ixtiyoriy)"
              className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm"
            />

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

      {/* Customer Picker Modal */}
      {customerModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 no-print">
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

      {scannerOpen && (
        <BarcodeScannerModal onScan={handleBarcodeHit} onClose={() => setScannerOpen(false)} />
      )}
    </div>
  );
};
