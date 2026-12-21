import React, { useEffect, useMemo, useState } from 'react';
import {
  Barcode,
  Calculator,
  Camera,
  CheckCircle2,
  Minus,
  Package,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { executePosSale, processSaleReturn } from '../../services/erpActions';
import {
  Cashbox,
  Customer,
  formatDateTime,
  formatQty,
  formatUZS,
  Product,
  PromoCode,
  Sale,
  SaleItem,
  StockLevel,
  Warehouse,
} from '../../types';
import { BarcodeScannerModal } from '../BarcodeScannerModal';
import { useToast } from '../ToastContext';

interface PosModuleProps {
  ownerId: string;
  userName: string;
  businessName?: string;
  receiptFooter?: string;
  selectedBranchId: string;
  products: Product[];
  warehouses: Warehouse[];
  stockLevels: StockLevel[];
  customers: Customer[];
  cashboxes: Cashbox[];
  sales: Sale[];
  promoCodes: PromoCode[];
  onOpenAddProduct: () => void;
}

export const PosModule: React.FC<PosModuleProps> = ({
  ownerId,
  userName,
  businessName = 'BITO SHAVKAT',
  receiptFooter = 'Xaridingiz uchun rahmat!',
  selectedBranchId,
  products,
  warehouses,
  stockLevels,
  customers,
  cashboxes,
  sales,
  promoCodes,
  onOpenAddProduct,
}) => {
  const { showSuccess, showError } = useToast();
  const [tab, setTab] = useState<'pos' | 'history'>('pos');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('Barchasi');
  const [inStockOnly, setInStockOnly] = useState(true);
  const [selectedWhId, setSelectedWhId] = useState<string>(
    selectedBranchId !== 'all' ? selectedBranchId : warehouses[0]?.id || ''
  );
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [cart, setCart] = useState<SaleItem[]>([]);
  const [extraDiscount, setExtraDiscount] = useState<number>(0);

  // Loyalty & Promo
  const [promoInput, setPromoInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<PromoCode | null>(null);
  const [redeemBonus, setRedeemBonus] = useState(false);

  // Split payments + channel
  const [paidCash, setPaidCash] = useState<string>('');
  const [paidCard, setPaidCard] = useState<string>('');
  const [paidOnline, setPaidOnline] = useState<string>('');
  const [paidTransfer, setPaidTransfer] = useState<string>('');
  const [onlineProvider, setOnlineProvider] = useState<'Click' | 'Payme' | 'Uzum'>('Click');
  const [nasiyaDueDate, setNasiyaDueDate] = useState<string>(
    new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)
  );
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [receiptSale, setReceiptSale] = useState<Sale | null>(null);
  const [receiptWidth, setReceiptWidth] = useState<'80mm' | '58mm' | 'A4'>('80mm');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [showScanner, setShowScanner] = useState(false);

  // Kubometr (m3) kalkulyatori
  const [showKubCalc, setShowKubCalc] = useState(false);
  const [kubT, setKubT] = useState('50');
  const [kubW, setKubW] = useState('150');
  const [kubL, setKubL] = useState('6');
  const [kubCount, setKubCount] = useState('10');
  const [kubProductId, setKubProductId] = useState('');

  useEffect(() => {
    if (selectedBranchId !== 'all') {
      setSelectedWhId(selectedBranchId);
    } else if (!selectedWhId && warehouses.length > 0) {
      setSelectedWhId(warehouses[0].id);
    }
  }, [selectedBranchId, warehouses, selectedWhId]);

  useEffect(() => {
    if (!kubProductId && products.length > 0) {
      const m3Prod = products.find((p) => p.unit === 'm3') || products[0];
      setKubProductId(m3Prod.id);
    }
  }, [products, kubProductId]);

  const activeWhId = selectedWhId || warehouses[0]?.id || '';

  const categories = useMemo(() => {
    const set = new Set<string>(['Barchasi']);
    products.forEach((p) => set.add(p.category));
    return Array.from(set);
  }, [products]);

  const getWhStock = (product: Product) => {
    if (!activeWhId) return product.stockQty;
    const lvl = stockLevels.find(
      (l) => l.productId === product.id && l.warehouseId === activeWhId
    );
    return lvl ? lvl.quantity : product.warehouseId === activeWhId ? product.stockQty : 0;
  };

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const stock = getWhStock(p);
      const stockOk = !inStockOnly || stock > 0;
      const catOk = categoryFilter === 'Barchasi' || p.category === categoryFilter;
      const searchOk =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        (p.markingCode || '').toLowerCase().includes(q) ||
        p.dimensions.toLowerCase().includes(q);
      return stockOk && catOk && searchOk;
    });
  }, [products, categoryFilter, search, inStockOnly, activeWhId, stockLevels]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) || null,
    [customers, selectedCustomerId]
  );

  const addToCart = (product: Product, qtyToAdd = 1) => {
    const avail = getWhStock(product);
    if (avail <= 0) {
      showError(new Error(`"${product.name}" tanlangan omborda tugagan (0 qoldiq).`));
      return;
    }

    setCart((prev) => {
      const existing = prev.find((i) => i.productId === product.id);
      if (existing) {
        if (existing.qty >= avail) {
          showError(
            new Error(`"${product.name}" bo‘yicha omborda jami ${formatQty(avail, product.unit)} qolgan.`)
          );
          return prev;
        }
        const nextQty = Math.min(avail, Number((existing.qty + qtyToAdd).toFixed(3)));
        return prev.map((i) =>
          i.productId === product.id
            ? {
                ...i,
                qty: nextQty,
                total: Math.round(nextQty * i.unitPrice),
              }
            : i
        );
      }
      const startQty = Math.min(avail, qtyToAdd);
      return [
        ...prev,
        {
          productId: product.id,
          name: product.name,
          unit: product.unit,
          qty: startQty,
          unitPrice: product.salePrice,
          costPrice: product.costPrice,
          total: Math.round(startQty * product.salePrice),
        },
      ];
    });
  };

  const handleScannedCode = (rawCode: string) => {
    const code = rawCode.trim();
    const match = products.find(
      (p) => p.barcode === code || (p.markingCode && p.markingCode === code)
    );
    if (match) {
      addToCart(match, 1);
      setSearch('');
      setFeedback(`Skaner orqali qo‘shildi: ${match.name}`);
      setTimeout(() => setFeedback(null), 2500);
    } else {
      setSearch(code);
      setFeedback(`Kod "${code}" bo‘yicha tovar topilmadi.`);
      setTimeout(() => setFeedback(null), 2500);
    }
  };

  const handleBarcodeKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && search.trim()) {
      handleScannedCode(search);
    }
  };

  const updateCartQty = (productId: string, nextQty: number) => {
    if (nextQty <= 0) {
      setCart((prev) => prev.filter((i) => i.productId !== productId));
      return;
    }
    const prod = products.find((p) => p.id === productId);
    const maxAvail = prod ? getWhStock(prod) : nextQty;
    const clampedQty = Math.min(maxAvail, nextQty);
    setCart((prev) =>
      prev.map((i) =>
        i.productId === productId
          ? { ...i, qty: clampedQty, total: Math.round(clampedQty * i.unitPrice) }
          : i
      )
    );
  };

  const updateCartPrice = (productId: string, nextPrice: number) => {
    const safePrice = Math.max(0, nextPrice);
    setCart((prev) =>
      prev.map((i) =>
        i.productId === productId
          ? { ...i, unitPrice: safePrice, total: Math.round(i.qty * safePrice) }
          : i
      )
    );
  };

  const subtotal = cart.reduce((acc, i) => acc + i.total, 0);
  const customerDiscount = selectedCustomer
    ? Math.round((subtotal * selectedCustomer.discountPercent) / 100)
    : 0;
  const promoDiscount = appliedPromo
    ? Math.round((subtotal * appliedPromo.discountPercent) / 100)
    : 0;
  const totalDiscount = Math.min(
    subtotal,
    customerDiscount + promoDiscount + (extraDiscount || 0)
  );
  const afterDiscount = Math.max(0, subtotal - totalDiscount);
  const bonusAvail = selectedCustomer?.bonusPoints || 0;
  const bonusRedeemed = redeemBonus ? Math.min(afterDiscount, bonusAvail) : 0;
  const totalAmount = Math.max(0, afterDiscount - bonusRedeemed);

  const cashNum = Number(paidCash) || 0;
  const cardNum = Number(paidCard) || 0;
  const onlineNum = Number(paidOnline) || 0;
  const transferNum = Number(paidTransfer) || 0;
  const paidTotal = cashNum + cardNum + onlineNum + transferNum;

  const effectiveDue = selectedCustomer
    ? Math.max(0, totalAmount - selectedCustomer.advanceBalance)
    : totalAmount;
  const diffAmount = paidTotal - effectiveDue;

  const kubMetrics = useMemo(() => {
    const t = (Number(kubT) || 0) / 1000;
    const w = (Number(kubW) || 0) / 1000;
    const l = Number(kubL) || 0;
    const c = Number(kubCount) || 0;
    const singleM3 = t * w * l;
    const totalM3 = Number((singleM3 * c).toFixed(3));
    const perCube = singleM3 > 0 ? Number((1 / singleM3).toFixed(1)) : 0;
    return { totalM3, perCube, singleM3: Number(singleM3.toFixed(4)) };
  }, [kubT, kubW, kubL, kubCount]);
  const kubResult = kubMetrics.totalM3;

  const handleApplyPromo = () => {
    const code = promoInput.trim().toUpperCase();
    if (!code) {
      setAppliedPromo(null);
      return;
    }
    const found = promoCodes.find((p) => p.code.toUpperCase() === code && p.isActive);
    if (found) {
      setAppliedPromo(found);
      setFeedback(`Promo-kod "${found.code}" (-${found.discountPercent}%) qo‘llandi.`);
    } else {
      setAppliedPromo(null);
      setFeedback('Promo-kod topilmadi yoki faol emas.');
    }
    setTimeout(() => setFeedback(null), 2500);
  };

  const setQuickPayment = (channel: 'cash' | 'card' | 'Click' | 'Payme' | 'Uzum' | 'transfer' | 'nasiya') => {
    setPaidCash(channel === 'cash' ? String(effectiveDue) : '');
    setPaidCard(channel === 'card' ? String(effectiveDue) : '');
    if (channel === 'Click' || channel === 'Payme' || channel === 'Uzum') {
      setOnlineProvider(channel);
      setPaidOnline(String(effectiveDue));
    } else {
      setPaidOnline('');
    }
    setPaidTransfer(channel === 'transfer' ? String(effectiveDue) : '');
  };

  const handleCheckout = async () => {
    if (cart.length === 0) {
      showError(new Error('Savat bo‘sh. Avval mahsulot tanlang.'));
      return;
    }
    if (!activeWhId) {
      showError(new Error('Ombor topilmadi. Omborxona bo‘limidan ombor yarating.'));
      return;
    }

    const finalNote =
      onlineNum > 0
        ? `[${onlineProvider}] ${note}`.trim()
        : note.trim();

    setSubmitting(true);
    try {
      const createdSale = await executePosSale({
        ownerId,
        warehouseId: activeWhId,
        customer: selectedCustomer,
        items: cart,
        subtotal,
        discountAmount: totalDiscount,
        bonusRedeemed,
        promoCode: appliedPromo,
        totalAmount,
        paidCash: cashNum,
        paidCard: cardNum,
        paidOnline: onlineNum,
        paidTransfer: transferNum,
        nasiyaDueDate,
        cashboxes,
        products,
        stockLevels,
        cashierName: userName,
        note: finalNote,
      });

      setReceiptSale(createdSale);
      setCart([]);
      setPaidCash('');
      setPaidCard('');
      setPaidOnline('');
      setPaidTransfer('');
      setExtraDiscount(0);
      setPromoInput('');
      setAppliedPromo(null);
      setRedeemBonus(false);
      setNote('');
      setSelectedCustomerId('');
      showSuccess(
        `Savdo yakunlandi (${createdSale.receiptNumber})! Sotilgan tovar qoldig‘i ombordan ayirildi.`
      );
    } catch (err) {
      showError(err, 'Savdoni yakunlashda xatolik');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReturn = async (sale: Sale) => {
    if (sale.status === 'returned') return;
    setSubmitting(true);
    try {
      await processSaleReturn(ownerId, sale, products, stockLevels, cashboxes, customers);
      showSuccess(`${sale.receiptNumber} cheki qaytarildi va ombor qoldig‘i tiklandi.`);
    } catch (err) {
      showError(err, 'Chekni qaytarishda xatolik');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl lg:text-2xl font-bold text-slate-900">Kassa (POS) va Savdo</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Naqd · Terminal · Click / Payme / Uzum · Bank · Nasiya · Avtomatik qoldiq ayirish
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200">
            <button
              onClick={() => setTab('pos')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'pos'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Yangi savdo
            </button>
            <button
              onClick={() => setTab('history')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'history'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Savdolar tarixi ({sales.length})
            </button>
          </div>

          <button
            onClick={onOpenAddProduct}
            className="flex items-center gap-1.5 px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Tovar qo‘shish</span>
          </button>

          <button
            onClick={() => setShowKubCalc((v) => !v)}
            className="flex items-center gap-1.5 px-3 py-2 border border-slate-200 bg-white hover:bg-slate-50 rounded-lg text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Calculator className="w-4 h-4 text-blue-600" />
            <span>m³ Kalkulyator</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs font-medium text-blue-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {showKubCalc && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Taxta Kubometr (m³) Hisoblagich
              </h3>
              <p className="text-[11px] text-slate-500">
                1 dona: <span className="font-mono">{kubMetrics.singleM3} m³</span> · 1 m³ da:{' '}
                <span className="font-mono font-semibold text-blue-700">
                  {kubMetrics.perCube} dona
                </span>
              </p>
            </div>
            <button
              onClick={() => setShowKubCalc(false)}
              className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              aria-label="Yopish"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 items-end">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Qalinlik (mm)</label>
              <input
                type="number"
                value={kubT}
                onChange={(e) => setKubT(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Eni (mm)</label>
              <input
                type="number"
                value={kubW}
                onChange={(e) => setKubW(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Uzunlik (metr)</label>
              <input
                type="number"
                value={kubL}
                onChange={(e) => setKubL(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Dona soni</label>
              <input
                type="number"
                value={kubCount}
                onChange={(e) => setKubCount(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono"
              />
            </div>
            <div className="p-2.5 rounded-lg bg-blue-50 border border-blue-200 text-center">
              <div className="text-[11px] text-blue-700">Natija hajmi</div>
              <div className="text-base font-bold font-mono text-blue-800 tabular-nums">
                {kubResult} m³
              </div>
            </div>
          </div>
          {products.length > 0 && kubResult > 0 && (
            <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <select
                value={kubProductId}
                onChange={(e) => setKubProductId(e.target.value)}
                className="flex-1 px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({formatQty(getWhStock(p), p.unit)} mavjud · {formatUZS(p.salePrice)})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  const target = products.find((p) => p.id === kubProductId);
                  if (target && kubResult > 0) {
                    addToCart(target, kubResult);
                    showSuccess(`${target.name} dan ${kubResult} ${target.unit} savatga qo‘shildi.`);
                  }
                }}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
              >
                Savatga {kubResult} m³ qo‘shish
              </button>
            </div>
          )}
        </div>
      )}

      {tab === 'pos' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Product Catalog */}
          <div className="lg:col-span-7 space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <div className="sm:col-span-7 relative flex gap-2">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      onKeyDown={handleBarcodeKeyDown}
                      placeholder="Shtrix-kod (Enter) yoki nom..."
                      className="w-full pl-9 pr-9 py-2.5 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-blue-600"
                    />
                    <Barcode className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowScanner(true)}
                    title="Kamera orqali skanerlash"
                    className="px-3 py-2.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg flex items-center gap-1.5 text-xs font-semibold shrink-0 cursor-pointer"
                  >
                    <Camera className="w-4 h-4" />
                    <span className="hidden sm:inline">Skaner</span>
                  </button>
                </div>

                <select
                  value={activeWhId}
                  onChange={(e) => setSelectedWhId(e.target.value)}
                  className="sm:col-span-5 px-3 py-2.5 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:border-blue-600"
                >
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      onClick={() => setCategoryFilter(cat)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        categoryFilter === cat
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none shrink-0">
                  <input
                    type="checkbox"
                    checked={inStockOnly}
                    onChange={(e) => setInStockOnly(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>Tugaganlarni yashirish (0 qoldiq)</span>
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {filteredProducts.map((product) => {
                const whStock = getWhStock(product);
                const inCartQty = cart.find((c) => c.productId === product.id)?.qty || 0;
                const remaining = Math.max(0, Number((whStock - inCartQty).toFixed(3)));
                const outOfStock = remaining <= 0;
                return (
                  <button
                    key={product.id}
                    onClick={() => addToCart(product, 1)}
                    disabled={outOfStock}
                    className={`text-left bg-white border rounded-xl p-3.5 transition-colors flex gap-3.5 items-center min-h-[88px] ${
                      outOfStock
                        ? 'border-slate-200 opacity-50 cursor-not-allowed'
                        : inCartQty > 0
                        ? 'border-blue-600 bg-blue-50/30 cursor-pointer'
                        : 'border-slate-200 hover:border-blue-500 cursor-pointer'
                    }`}
                  >
                    <div className="w-14 h-14 rounded-lg bg-slate-100 overflow-hidden shrink-0 flex items-center justify-center border border-slate-200/60">
                      {product.imageUrl ? (
                        <img
                          src={product.imageUrl}
                          alt={product.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Package className="w-6 h-6 text-blue-600" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-semibold text-slate-900 truncate">
                        {product.name}
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5 truncate">
                        {product.dimensions || product.category} ·{' '}
                        <span className="font-mono">{product.barcode}</span>
                      </p>
                      <div className="mt-1.5 flex items-center justify-between gap-2">
                        <span className="text-sm font-bold font-mono text-blue-700 tabular-nums">
                          {formatUZS(product.salePrice)}
                        </span>
                        <span
                          className={`text-xs font-mono tabular-nums ${
                            outOfStock
                              ? 'text-rose-600 font-semibold'
                              : remaining <= product.minStock
                              ? 'text-amber-700 font-semibold'
                              : 'text-slate-600'
                          }`}
                        >
                          {outOfStock
                            ? 'Tugadi (0)'
                            : `${formatQty(remaining, product.unit)} qoldi`}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}

              {filteredProducts.length === 0 && (
                <div className="sm:col-span-2 bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3">
                  <Package className="w-8 h-8 text-blue-600 mx-auto" />
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {products.length === 0
                        ? 'Kassa katalogi bo‘sh'
                        : 'Tanlangan omborda sotuvga tayyor tovar qolmadi'}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      {products.length === 0
                        ? 'O‘zingizning birinchi mahsulotingizni qo‘shing va darhol savdoni boshlang.'
                        : 'Yangi tovar kiriting yoki yuqoridagi "Tugaganlarni yashirish" belgisini olib tashlang.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <button
                      onClick={onOpenAddProduct}
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Tovar qo‘shish</span>
                    </button>
                    {products.length > 0 && inStockOnly && (
                      <button
                        onClick={() => setInStockOnly(false)}
                        className="px-3 py-2 border border-slate-200 text-slate-700 text-xs font-medium rounded-lg hover:bg-slate-50 cursor-pointer"
                      >
                        0 qoldiqli tovarlarni ham ko‘rsatish
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right: Cart & Multi-Payment Checkout */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                Savat ({cart.length})
              </h2>
              {cart.length > 0 && (
                <button
                  onClick={() => setCart([])}
                  className="text-xs text-rose-600 hover:underline cursor-pointer"
                >
                  Tozalash
                </button>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Mijoz (CRM va Nasiya)
              </label>
              <select
                value={selectedCustomerId}
                onChange={(e) => {
                  setSelectedCustomerId(e.target.value);
                  setRedeemBonus(false);
                }}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:border-blue-600"
              >
                <option value="">Umumiy xaridor (Naqd / Chek)</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.discountPercent > 0 ? `(-${c.discountPercent}%)` : ''}{' '}
                    {c.debtBalance > 0 ? `· Qarz: ${formatUZS(c.debtBalance)}` : ''}
                  </option>
                ))}
              </select>
              {selectedCustomer && (
                <div className="mt-1.5 space-y-1 text-xs text-slate-600 font-mono tabular-nums">
                  {(selectedCustomer.debtBalance > 0 || selectedCustomer.advanceBalance > 0) && (
                    <p>
                      {selectedCustomer.debtBalance > 0 &&
                        `Joriy qarzi: ${formatUZS(selectedCustomer.debtBalance)}`}
                      {selectedCustomer.debtBalance > 0 &&
                        selectedCustomer.advanceBalance > 0 &&
                        ' · '}
                      {selectedCustomer.advanceBalance > 0 &&
                        `Avans: ${formatUZS(selectedCustomer.advanceBalance)}`}
                    </p>
                  )}
                  {(selectedCustomer.bonusPoints || 0) > 0 && (
                    <label className="flex items-center gap-2 font-sans text-blue-700 font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={redeemBonus}
                        onChange={(e) => setRedeemBonus(e.target.checked)}
                        className="rounded border-slate-300 text-blue-600"
                      />
                      <span>
                        Bonus ballarni yechish ({formatUZS(selectedCustomer.bonusPoints || 0)})
                      </span>
                    </label>
                  )}
                </div>
              )}
            </div>

            {cart.length === 0 ? (
              <div className="py-10 text-center border border-dashed border-slate-200 rounded-xl text-xs text-slate-500">
                Mahsulotni tanlang yoki shtrix-kodni skanerlang
              </div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto pr-1">
                {cart.map((item) => (
                  <div key={item.productId} className="py-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-slate-900 truncate flex-1">
                        {item.name}
                      </p>
                      <span className="text-xs font-mono font-bold text-blue-700 tabular-nums shrink-0">
                        {formatUZS(item.total)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          value={item.unitPrice}
                          onChange={(e) =>
                            updateCartPrice(item.productId, Number(e.target.value) || 0)
                          }
                          className="w-24 px-2 py-1 border border-slate-200 rounded text-[11px] font-mono tabular-nums"
                          title="Narxni tahrirlash"
                        />
                        <span className="text-[11px] text-slate-500">/{item.unit}</span>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          onClick={() =>
                            updateCartQty(item.productId, Number((item.qty - 1).toFixed(3)))
                          }
                          className="w-7 h-7 rounded-md border border-slate-200 flex items-center justify-center hover:bg-slate-50 cursor-pointer"
                          aria-label="Kamaytirish"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <input
                          type="number"
                          step="any"
                          value={item.qty}
                          onChange={(e) => updateCartQty(item.productId, Number(e.target.value) || 0)}
                          className="w-14 text-center py-1 border border-slate-200 rounded-md text-xs font-mono tabular-nums"
                        />
                        <button
                          onClick={() =>
                            updateCartQty(item.productId, Number((item.qty + 1).toFixed(3)))
                          }
                          className="w-7 h-7 rounded-md border border-slate-200 flex items-center justify-center hover:bg-slate-50 cursor-pointer"
                          aria-label="Oshirish"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                        <button
                          onClick={() => updateCartQty(item.productId, 0)}
                          className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                          aria-label="O'chirish"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Promo Code & Discounts */}
            <div className="pt-3 border-t border-slate-200 space-y-2.5 text-xs">
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Tag className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={promoInput}
                    onChange={(e) => setPromoInput(e.target.value)}
                    placeholder="Promo-kod"
                    className="w-full pl-8 pr-2 py-1.5 border border-slate-200 rounded-lg text-xs font-mono uppercase"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleApplyPromo}
                  className="px-3 py-1.5 border border-blue-200 bg-blue-50 text-blue-700 font-semibold rounded-lg hover:bg-blue-100 cursor-pointer"
                >
                  Qo‘llash
                </button>
              </div>

              <div className="flex justify-between text-slate-600">
                <span>Oraliq summa</span>
                <span className="font-mono tabular-nums">{formatUZS(subtotal)}</span>
              </div>
              <div className="flex items-center justify-between text-slate-600">
                <span>Qo‘shimcha chegirma (so‘m)</span>
                <input
                  type="number"
                  value={extraDiscount || ''}
                  onChange={(e) => setExtraDiscount(Math.max(0, Number(e.target.value) || 0))}
                  placeholder="0"
                  className="w-28 text-right px-2 py-1 border border-slate-200 rounded-md font-mono tabular-nums"
                />
              </div>
              {(totalDiscount > 0 || bonusRedeemed > 0) && (
                <div className="flex justify-between text-blue-700">
                  <span>Jami chegirma va bonus</span>
                  <span className="font-mono tabular-nums">
                    -{formatUZS(totalDiscount + bonusRedeemed)}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-base font-bold text-slate-900 pt-1">
                <span>Jami to‘lov</span>
                <span className="font-mono tabular-nums text-blue-700">{formatUZS(totalAmount)}</span>
              </div>
            </div>

            {/* Payment Quick Buttons & Split Inputs */}
            <div className="pt-3 border-t border-slate-200 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-800">Tezkor to‘lov tanlovi:</span>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setQuickPayment('cash')}
                    className="px-2.5 py-1 rounded-md border border-blue-200 bg-blue-50 text-blue-700 text-[11px] font-semibold hover:bg-blue-100 cursor-pointer"
                  >
                    Naqd
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuickPayment('card')}
                    className="px-2.5 py-1 rounded-md border border-slate-200 bg-white text-slate-700 text-[11px] font-semibold hover:bg-slate-50 cursor-pointer"
                  >
                    Terminal
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuickPayment('Click')}
                    className="px-2.5 py-1 rounded-md border border-blue-200 bg-blue-50 text-blue-700 text-[11px] font-semibold hover:bg-blue-100 cursor-pointer"
                  >
                    Click
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuickPayment('Payme')}
                    className="px-2.5 py-1 rounded-md border border-blue-200 bg-blue-50 text-blue-700 text-[11px] font-semibold hover:bg-blue-100 cursor-pointer"
                  >
                    Payme
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuickPayment('Uzum')}
                    className="px-2.5 py-1 rounded-md border border-slate-200 bg-white text-slate-700 text-[11px] font-semibold hover:bg-slate-50 cursor-pointer"
                  >
                    Uzum
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuickPayment('transfer')}
                    className="px-2.5 py-1 rounded-md border border-slate-200 bg-white text-slate-700 text-[11px] font-semibold hover:bg-slate-50 cursor-pointer"
                  >
                    Bank
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuickPayment('nasiya')}
                    className="px-2.5 py-1 rounded-md border border-amber-200 bg-amber-50 text-amber-800 text-[11px] font-semibold hover:bg-amber-100 cursor-pointer"
                  >
                    Nasiya
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Naqd (so‘m)</label>
                  <input
                    type="number"
                    value={paidCash}
                    onChange={(e) => setPaidCash(e.target.value)}
                    placeholder="0"
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg text-xs font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">
                    Uzcard / Humo (Terminal)
                  </label>
                  <input
                    type="number"
                    value={paidCard}
                    onChange={(e) => setPaidCard(e.target.value)}
                    placeholder="0"
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg text-xs font-mono tabular-nums"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] text-slate-500">Onlayn ({onlineProvider})</label>
                    <select
                      value={onlineProvider}
                      onChange={(e) =>
                        setOnlineProvider(e.target.value as 'Click' | 'Payme' | 'Uzum')
                      }
                      className="text-[10px] text-blue-700 font-semibold bg-transparent focus:outline-none cursor-pointer"
                    >
                      <option value="Click">Click</option>
                      <option value="Payme">Payme</option>
                      <option value="Uzum">Uzum</option>
                    </select>
                  </div>
                  <input
                    type="number"
                    value={paidOnline}
                    onChange={(e) => setPaidOnline(e.target.value)}
                    placeholder="0"
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg text-xs font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">
                    Bank o‘tkazma (Hisob)
                  </label>
                  <input
                    type="number"
                    value={paidTransfer}
                    onChange={(e) => setPaidTransfer(e.target.value)}
                    placeholder="0"
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg text-xs font-mono tabular-nums"
                  />
                </div>
              </div>

              {cart.length > 0 && (
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-2">
                  {diffAmount < 0 ? (
                    <>
                      <div className="flex justify-between text-amber-700 font-medium">
                        <span>Nasiyaga (qarzga) yoziladi:</span>
                        <span className="font-mono tabular-nums">
                          {formatUZS(Math.abs(diffAmount))}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-600">To‘lash muddati:</span>
                        <input
                          type="date"
                          value={nasiyaDueDate}
                          onChange={(e) => setNasiyaDueDate(e.target.value)}
                          className="px-2 py-1 border border-slate-200 rounded bg-white text-[11px] font-mono"
                        />
                      </div>
                    </>
                  ) : diffAmount > 0 ? (
                    <div className="text-blue-700 font-medium">
                      Ortiqcha to‘lov ({formatUZS(diffAmount)}) mijozning qarziga/avansiga
                      yo‘naltiriladi.
                    </div>
                  ) : (
                    <div className="text-blue-700 font-medium">To‘liq to‘lov qoplandi.</div>
                  )}
                </div>
              )}

              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Izoh (masalan: Yetkazib berish manzili)..."
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs"
              />

              <button
                onClick={handleCheckout}
                disabled={cart.length === 0 || submitting}
                className="w-full py-3 px-4 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold text-sm rounded-xl transition-colors cursor-pointer min-h-[46px]"
              >
                {submitting ? 'Saqlanmoqda...' : 'Savdoni yakunlash va chek chiqarish'}
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* History & Returns */
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 font-medium">Chek</th>
                  <th className="py-2.5 font-medium">Mijoz</th>
                  <th className="py-2.5 font-medium">Sana</th>
                  <th className="py-2.5 font-medium text-right">Jami</th>
                  <th className="py-2.5 font-medium text-right">To‘landi</th>
                  <th className="py-2.5 font-medium text-right">Nasiya</th>
                  <th className="py-2.5 font-medium text-right">Holat</th>
                  <th className="py-2.5 font-medium text-right">Amallar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sales.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="py-3 font-mono font-semibold text-slate-900">
                      {s.receiptNumber}
                    </td>
                    <td className="py-3 text-slate-700">{s.customerName}</td>
                    <td className="py-3 font-mono tabular-nums text-slate-500">
                      {formatDateTime(s.createdAt)}
                    </td>
                    <td className="py-3 text-right font-mono tabular-nums font-medium text-slate-900">
                      {formatUZS(s.totalAmount)}
                    </td>
                    <td className="py-3 text-right font-mono tabular-nums text-blue-700">
                      {formatUZS(s.paidTotal)}
                    </td>
                    <td className="py-3 text-right font-mono tabular-nums text-amber-700">
                      {s.debtAdded > 0 ? formatUZS(s.debtAdded) : '—'}
                    </td>
                    <td className="py-3 text-right">
                      <span
                        className={
                          s.status === 'returned'
                            ? 'text-rose-600 font-medium'
                            : 'text-blue-700 font-medium'
                        }
                      >
                        {s.status === 'returned' ? 'Qaytarilgan' : 'Yakunlangan'}
                      </span>
                    </td>
                    <td className="py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => setReceiptSale(s)}
                          className="px-2.5 py-1 border border-slate-200 rounded-md text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          Chek
                        </button>
                        {s.status !== 'returned' && (
                          <button
                            onClick={() => handleReturn(s)}
                            disabled={submitting}
                            className="flex items-center gap-1 px-2.5 py-1 border border-rose-200 text-rose-700 rounded-md hover:bg-rose-50 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Qaytarish</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {sales.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-500">
                      0 so&apos;m — savdolar tarixi bo‘sh.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Camera Scanner Modal */}
      {showScanner && (
        <BarcodeScannerModal
          onScan={handleScannedCode}
          onClose={() => setShowScanner(false)}
        />
      )}

      {/* Printable Receipt & A4 Nakladnoy Modal */}
      {receiptSale && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div
            className={`bg-white border border-slate-200 rounded-2xl w-full p-6 space-y-4 max-h-[92vh] overflow-y-auto ${
              receiptWidth === 'A4' ? 'max-w-2xl' : 'max-w-md'
            }`}
          >
            <div className="flex items-center justify-between no-print">
              <h3 className="text-base font-semibold text-slate-900">
                {receiptWidth === 'A4' ? 'Yuk xati (Nakladnoy A4)' : 'Fiskal Savdo Cheki'}
              </h3>
              <div className="flex items-center gap-2">
                <div className="flex p-0.5 bg-slate-100 rounded-lg border border-slate-200 text-[11px]">
                  {(['58mm', '80mm', 'A4'] as const).map((fmt) => (
                    <button
                      key={fmt}
                      onClick={() => setReceiptWidth(fmt)}
                      className={`px-2 py-1 rounded cursor-pointer ${
                        receiptWidth === fmt
                          ? 'bg-white text-blue-700 font-semibold'
                          : 'text-slate-600'
                      }`}
                    >
                      {fmt}
                    </button>
                  ))}
                </div>
                <button
                  onClick={() => setReceiptSale(null)}
                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {receiptWidth === 'A4' ? (
              <div className="border border-slate-300 rounded-xl p-6 text-xs space-y-4 bg-white">
                <div className="flex items-start justify-between border-b border-slate-200 pb-4">
                  <div>
                    <h4 className="text-lg font-bold text-blue-700">BITO SHAVKAT · TAXTA BAZA</h4>
                    <p className="text-slate-500 mt-0.5">
                      Yuk xati / Hisob-faktura № <strong className="font-mono">{receiptSale.receiptNumber}</strong>
                    </p>
                  </div>
                  <div className="text-right font-mono text-slate-600">
                    <p>{formatDateTime(receiptSale.createdAt)}</p>
                    <p>Kassir: {receiptSale.cashierName}</p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4 bg-slate-50 p-3 rounded-lg border border-slate-200">
                  <div>
                    <span className="text-slate-500 block">Qabul qiluvchi (Mijoz):</span>
                    <span className="font-semibold text-slate-900 text-sm">
                      {receiptSale.customerName}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Izoh / Manzil:</span>
                    <span className="text-slate-800">{receiptSale.note || '—'}</span>
                  </div>
                </div>

                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b-2 border-slate-300 text-slate-600">
                      <th className="py-2 pr-2">№</th>
                      <th className="py-2 pr-2">Mahsulot nomi</th>
                      <th className="py-2 pr-2 text-right">Miqdor</th>
                      <th className="py-2 pr-2 text-right">Narxi</th>
                      <th className="py-2 text-right">Jami summa</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {receiptSale.items.map((it, idx) => (
                      <tr key={idx}>
                        <td className="py-2 pr-2 font-mono text-slate-500">{idx + 1}</td>
                        <td className="py-2 pr-2 font-medium text-slate-900">{it.name}</td>
                        <td className="py-2 pr-2 text-right font-mono tabular-nums">
                          {it.qty} {it.unit}
                        </td>
                        <td className="py-2 pr-2 text-right font-mono tabular-nums">
                          {formatUZS(it.unitPrice)}
                        </td>
                        <td className="py-2 text-right font-mono tabular-nums font-semibold">
                          {formatUZS(it.total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <div className="flex justify-end">
                  <div className="w-64 space-y-1.5 border-t border-slate-200 pt-3">
                    <div className="flex justify-between">
                      <span className="text-slate-600">Oraliq summa:</span>
                      <span className="font-mono">{formatUZS(receiptSale.subtotal)}</span>
                    </div>
                    {receiptSale.discountAmount > 0 && (
                      <div className="flex justify-between text-blue-700">
                        <span>Chegirma:</span>
                        <span className="font-mono">-{formatUZS(receiptSale.discountAmount)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-sm font-bold text-slate-900 border-t border-slate-200 pt-1.5">
                      <span>JAMI TO‘LOV:</span>
                      <span className="font-mono">{formatUZS(receiptSale.totalAmount)}</span>
                    </div>
                    <div className="flex justify-between text-blue-700">
                      <span>To‘landi:</span>
                      <span className="font-mono">{formatUZS(receiptSale.paidTotal)}</span>
                    </div>
                    {receiptSale.debtAdded > 0 && (
                      <div className="flex justify-between text-amber-700 font-semibold">
                        <span>Qolgan qarz (Nasiya):</span>
                        <span className="font-mono">{formatUZS(receiptSale.debtAdded)}</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-8 pt-8 border-t border-slate-200 text-slate-600">
                  <div>
                    <p>Topshirdi (Ombor / Kassir): ___________________</p>
                  </div>
                  <div className="text-right">
                    <p>Qabul qildi (Mijoz): ___________________</p>
                  </div>
                </div>
              </div>
            ) : (
              <div
                className={`mx-auto border border-dashed border-slate-300 rounded-xl p-4 font-mono text-xs space-y-3 ${
                  receiptWidth === '58mm' ? 'max-w-[260px]' : 'w-full'
                }`}
              >
                <div className="text-center border-b border-dashed border-slate-300 pb-3">
                  <p className="text-sm font-bold text-slate-900">{businessName}</p>
                  <p className="text-slate-500 mt-0.5">Chek № {receiptSale.receiptNumber}</p>
                  <p className="text-slate-500">{formatDateTime(receiptSale.createdAt)}</p>
                </div>

                <div className="space-y-1 text-slate-700">
                  <p>Mijoz: {receiptSale.customerName}</p>
                  <p>Kassir: {receiptSale.cashierName}</p>
                  {receiptSale.note && <p>Izoh: {receiptSale.note}</p>}
                </div>

                <div className="border-t border-b border-dashed border-slate-300 py-2.5 space-y-1.5">
                  {receiptSale.items.map((it, idx) => (
                    <div key={idx} className="flex justify-between gap-2">
                      <span className="truncate">
                        {it.name} ({it.qty} {it.unit})
                      </span>
                      <span className="tabular-nums shrink-0">{formatUZS(it.total)}</span>
                    </div>
                  ))}
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between">
                    <span>Summa:</span>
                    <span className="tabular-nums">{formatUZS(receiptSale.subtotal)}</span>
                  </div>
                  {receiptSale.discountAmount > 0 && (
                    <div className="flex justify-between text-blue-700">
                      <span>Chegirma / Bonus:</span>
                      <span className="tabular-nums">-{formatUZS(receiptSale.discountAmount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between font-bold text-sm text-slate-900 pt-1">
                    <span>JAMI:</span>
                    <span className="tabular-nums">{formatUZS(receiptSale.totalAmount)}</span>
                  </div>
                  <div className="flex justify-between text-blue-700">
                    <span>To‘landi:</span>
                    <span className="tabular-nums">{formatUZS(receiptSale.paidTotal)}</span>
                  </div>
                  {receiptSale.debtAdded > 0 && (
                    <div className="flex justify-between text-amber-700">
                      <span>Nasiya qoldi:</span>
                      <span className="tabular-nums">{formatUZS(receiptSale.debtAdded)}</span>
                    </div>
                  )}
                  {receiptSale.overpaymentAllocated > 0 && (
                    <div className="flex justify-between text-blue-700">
                      <span>Avvalgi qarzga o‘tkazildi:</span>
                      <span className="tabular-nums">
                        {formatUZS(receiptSale.overpaymentAllocated)}
                      </span>
                    </div>
                  )}
                </div>

                {/* OFD Soliq Fiskal QR Code */}
                <div className="pt-3 border-t border-dashed border-slate-300 flex flex-col items-center gap-1.5">
                  <svg
                    width="76"
                    height="76"
                    viewBox="0 0 24 24"
                    className="text-slate-900"
                    aria-label="OFD Fiskal QR"
                  >
                    <rect width="24" height="24" fill="#ffffff" />
                    <path
                      fill="currentColor"
                      d="M2 2h7v7H2V2zm2 2v3h3V4H4zm11-2h7v7h-7V2zm2 2v3h3V4h-3zM2 15h7v7H2v-7zm2 2v3h3v-3H4zm7-13h2v2h-2V4zm0 4h2v2h-2V8zm-2 3h2v2H9v-2zm4 0h2v2h-2v-2zm2 2h2v2h-2v-2zm-4 2h2v2h-2v-2zm4 2h2v2h-2v-2zm2-2h2v2h-2v-2zm0 4h2v2h-2v-2zm-4 0h2v2h-2v-2z"
                    />
                  </svg>
                  <span className="text-[10px] text-slate-500">
                    OFD Fiskal Belgi · {receiptSale.receiptNumber}
                  </span>
                  <p className="text-center text-slate-500">{receiptFooter || 'Xaridingiz uchun rahmat!'}</p>
                </div>
              </div>
            )}

            <div className="flex gap-2 no-print">
              <button
                onClick={() => window.print()}
                className="flex-1 py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-2 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>Chop etish ({receiptWidth})</span>
              </button>
              <button
                onClick={() => setReceiptSale(null)}
                className="py-2.5 px-4 border border-slate-200 text-slate-700 text-xs font-medium rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Yopish
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
