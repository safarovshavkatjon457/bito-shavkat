import React, { useMemo, useState } from 'react';
import {
  ChevronRight,
  LogIn,
  LogOut,
  Plus,
  ShoppingCart,
  User,
  Wallet,
  X,
} from 'lucide-react';
import { dataSetDoc, dataUpdateDoc, tsNow } from '../services/dataClient';
import { collectCustomerDebt, receiveSupplyOrder } from '../services/erpActions';
import {
  Cashbox,
  createId,
  Customer,
  Employee,
  formatDateTime,
  formatUZS,
  Product,
  Sale,
  StockLevel,
  Supplier,
  SupplyOrder,
  TaskItem,
  toDateObj,
  UserProfile,
  Warehouse,
} from '../types';
import { useScript } from '../i18n/scriptContext';
import { AddProductModal } from './AddProductModal';
import { PWAInstallButton } from './PWAInstallButton';
import { useToast } from './ToastContext';

function fmtShort(n: number): string {
  if (Number.isInteger(n)) return new Intl.NumberFormat('en-US').format(n);
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(n);
}

/* =====================================================
   1. SIMPLE BITO DASHBOARD (Analitika -> Dashbord)
   ===================================================== */
export const BitoDashboardView: React.FC<{
  usdRate: number;
  sales: Sale[];
  cashboxes: Cashbox[];
  products: Product[];
  customers: Customer[];
  onOpenPos: () => void;
  onOpenCashbox: () => void;
  onOpenSales: () => void;
  onOpenAddProduct: () => void;
}> = ({
  usdRate,
  sales,
  cashboxes,
  products,
  customers,
  onOpenPos,
  onOpenCashbox,
  onOpenSales,
  onOpenAddProduct,
}) => {
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const activeSales = sales.filter((s) => s.status !== 'returned');
  const todaySales = activeSales.filter((s) => toDateObj(s.createdAt).getTime() >= todayStart);
  const todaySum = todaySales.reduce((a, s) => a + s.totalAmount, 0);

  const totalCashUzs =
    cashboxes.filter((c) => c.currency !== 'USD').reduce((a, c) => a + c.balance, 0) +
    Math.round(
      cashboxes.filter((c) => c.currency === 'USD').reduce((a, c) => a + c.balance, 0) * usdRate
    );
  const totalDebt = customers.reduce((a, c) => a + c.debtBalance, 0);

  return (
    <div className="space-y-3 pb-10">
      {/* Big Blue Today Card */}
      <div className="bg-white border-b border-slate-200 p-4 sm:p-6 space-y-4">
        <div className="rounded-2xl bg-[#0A3EFF] text-white p-5">
          <p className="text-xs text-white/80">Bugungi savdo ({todaySales.length} ta chek)</p>
          <p className="mt-1 text-3xl font-bold font-mono tabular-nums">{formatUZS(todaySum)}</p>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={onOpenPos}
            className="min-h-[48px] rounded-xl bg-[#E9EDFF] hover:bg-[#DCE3FF] text-[#0A3EFF] text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 px-2 cursor-pointer"
          >
            <ShoppingCart className="w-4 h-4 shrink-0" />
            <span className="truncate">Sotish (POS)</span>
          </button>
          <button
            type="button"
            onClick={onOpenAddProduct}
            className="min-h-[48px] rounded-xl bg-[#0A3EFF] hover:bg-[#0832D6] text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 px-2 cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span className="truncate">Tovar</span>
          </button>
          <button
            type="button"
            onClick={onOpenCashbox}
            className="min-h-[48px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 px-2 cursor-pointer"
          >
            <Wallet className="w-4 h-4 text-[#0A3EFF] shrink-0" />
            <span className="truncate">Kassa</span>
          </button>
        </div>
      </div>

      {/* 3 Simple Key Rows */}
      <div className="bg-white border-y border-slate-200 divide-y divide-slate-200">
        <div className="px-4 sm:px-6 py-4 flex items-center justify-between">
          <span className="text-[15px] text-slate-700">Umumiy kassa</span>
          <span className="text-[15px] font-mono font-bold text-slate-900">
            {formatUZS(totalCashUzs)}
          </span>
        </div>
        <div className="px-4 sm:px-6 py-4 flex items-center justify-between">
          <span className="text-[15px] text-slate-700">Mijozlar qarzi (Nasiya)</span>
          <span className="text-[15px] font-mono font-bold text-rose-600">
            {formatUZS(totalDebt)}
          </span>
        </div>
        <div className="px-4 sm:px-6 py-4 flex items-center justify-between">
          <span className="text-[15px] text-slate-700">Jami tovarlar</span>
          <span className="text-[15px] font-mono font-bold text-[#0A3EFF]">
            {products.length} xil
          </span>
        </div>
      </div>

      {/* Last 5 Sales */}
      <div className="bg-white border-y border-slate-200">
        <div className="px-4 sm:px-6 py-3 flex items-center justify-between border-b border-slate-100">
          <span className="text-sm font-semibold text-[#1F3A93]">Oxirgi savdolar</span>
          <button
            type="button"
            onClick={onOpenSales}
            className="text-xs font-semibold text-[#0A3EFF] hover:underline cursor-pointer"
          >
            Barchasi
          </button>
        </div>
        <div className="divide-y divide-slate-100">
          {sales.slice(0, 5).map((s) => (
            <div key={s.id} className="px-4 sm:px-6 py-3.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[15px] text-slate-900 truncate">№ {s.receiptNumber}</p>
                <p className="text-xs text-slate-500">{formatDateTime(s.createdAt)}</p>
              </div>
              <span className="text-sm font-mono font-semibold text-slate-900 shrink-0">
                {formatUZS(s.totalAmount)}
              </span>
            </div>
          ))}
          {sales.length === 0 && (
            <div className="py-10 text-center text-sm text-slate-400">Hozircha savdo yo&apos;q</div>
          )}
        </div>
      </div>
    </div>
  );
};

/* =====================================================
   2. SIMPLE BITO PRODUCTS LIST (Ombor -> Mahsulotlar)
   ===================================================== */
export const BitoProductsView: React.FC<{
  ownerId: string;
  searchQuery: string;
  products: Product[];
  warehouses: Warehouse[];
  stockLevels: StockLevel[];
  onOpenAddProduct: () => void;
}> = ({ ownerId, searchQuery, products, warehouses, stockLevels, onOpenAddProduct }) => {
  const [editing, setEditing] = useState<Product | null>(null);
  const q = searchQuery.trim().toLowerCase();

  const filtered = useMemo(
    () =>
      products.filter(
        (p) =>
          !q ||
          p.name.toLowerCase().includes(q) ||
          p.barcode.toLowerCase().includes(q) ||
          (p.category || '').toLowerCase().includes(q)
      ),
    [products, q]
  );

  return (
    <div className="min-h-[calc(100vh-56px)] bg-[#F2F3F5] pb-24">
      <div className="bg-white border-b border-slate-200 divide-y divide-slate-200">
        {filtered.map((p) => {
          const hasStock = p.stockQty > 0;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => setEditing(p)}
              className="w-full px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 cursor-pointer"
            >
              <div className="min-w-0">
                <p className="text-[15.5px] text-slate-900 font-normal truncate">{p.name}</p>
                <div className="mt-1 flex items-center gap-2">
                  <span
                    className={`px-1.5 py-0.5 rounded text-[11px] font-semibold text-white ${
                      hasStock ? 'bg-[#1D4ED8]' : 'bg-[#0F172A]'
                    }`}
                  >
                    {fmtShort(p.stockQty)} {p.unit}
                  </span>
                  <span className="text-xs text-slate-400 truncate">
                    {p.category || 'Umumiy'}
                  </span>
                </div>
              </div>
              <div className="text-right shrink-0">
                <p className="text-[14.5px] font-mono font-semibold text-slate-900">
                  {formatUZS(p.salePrice)}
                </p>
                <p className="text-[11px] text-slate-400 font-mono">
                  Kirish: {formatUZS(p.costPrice)}
                </p>
              </div>
            </button>
          );
        })}
        {filtered.length === 0 && (
          <div className="py-16 text-center text-sm text-slate-400">
            Mahsulotlar topilmadi
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={onOpenAddProduct}
        aria-label="Mahsulot qo'shish"
        className="fixed right-5 bottom-6 z-30 w-14 h-14 rounded-2xl bg-[#0A3EFF] hover:bg-[#0832D6] text-white shadow-lg flex items-center justify-center cursor-pointer active:scale-95"
      >
        <Plus className="w-7 h-7 stroke-[2.2]" />
      </button>

      {editing && (
        <AddProductModal
          ownerId={ownerId}
          warehouses={warehouses}
          stockLevels={stockLevels}
          editingProduct={editing}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
};

/* =====================================================
   3. SIMPLE BITO CUSTOMERS (Mijozlar)
   ===================================================== */
export const BitoCustomersView: React.FC<{
  ownerId: string;
  searchQuery: string;
  customers: Customer[];
  cashboxes: Cashbox[];
  initialTab?: 'all' | 'debt';
}> = ({ ownerId, searchQuery, customers, cashboxes, initialTab = 'all' }) => {
  const { showSuccess, showError } = useToast();
  const [tab, setTab] = useState<'all' | 'debt'>(initialTab);
  const [addOpen, setAddOpen] = useState(false);
  const [payCustomer, setPayCustomer] = useState<Customer | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payCbId, setPayCbId] = useState(cashboxes[0]?.id || '');
  const [busy, setBusy] = useState(false);

  const q = searchQuery.trim().toLowerCase();
  const list = customers.filter((c) => {
    if (tab === 'debt' && c.debtBalance <= 0) return false;
    if (q && !c.name.toLowerCase().includes(q) && !c.phone.toLowerCase().includes(q)) return false;
    return true;
  });

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      await dataSetDoc('customers', createId('cust'), {
        ownerId,
        name: name.trim(),
        phone: phone.trim(),
        address: '',
        discountPercent: 0,
        cashbackPercent: 0,
        bonusPoints: 0,
        creditLimit: 50000000,
        debtBalance: 0,
        advanceBalance: 0,
        totalPurchases: 0,
        notes: '',
        createdAt: tsNow(),
        updatedAt: tsNow(),
      });
      setName('');
      setPhone('');
      setAddOpen(false);
      showSuccess("Mijoz qo'shildi");
    } catch (err) {
      showError(err, 'Xatolik');
    } finally {
      setBusy(false);
    }
  };

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payCustomer) return;
    const cb = cashboxes.find((c) => c.id === (payCbId || cashboxes[0]?.id));
    const amt = Number(payAmount);
    if (!cb || !amt || amt <= 0) {
      showError(new Error("To'g'ri summa kiriting"));
      return;
    }
    setBusy(true);
    try {
      await collectCustomerDebt({
        ownerId,
        customer: payCustomer,
        cashbox: cb,
        amount: amt,
        note: "Qarz to'lovi",
      });
      setPayCustomer(null);
      setPayAmount('');
      showSuccess("To'lov qabul qilindi");
    } catch (err) {
      showError(err, 'Xatolik');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-56px)] bg-[#F2F3F5] pb-24">
      <div className="bg-white border-b border-slate-200 grid grid-cols-2 text-sm font-medium">
        <button
          type="button"
          onClick={() => setTab('all')}
          className={`py-3 relative cursor-pointer ${
            tab === 'all' ? 'text-[#0A3EFF] font-semibold' : 'text-slate-500'
          }`}
        >
          Hammasi ({customers.length})
          {tab === 'all' && (
            <span className="absolute bottom-0 left-4 right-4 h-[3px] bg-[#0A3EFF] rounded-t-full" />
          )}
        </button>
        <button
          type="button"
          onClick={() => setTab('debt')}
          className={`py-3 relative cursor-pointer ${
            tab === 'debt' ? 'text-[#0A3EFF] font-semibold' : 'text-slate-500'
          }`}
        >
          Qarzdorlar ({customers.filter((c) => c.debtBalance > 0).length})
          {tab === 'debt' && (
            <span className="absolute bottom-0 left-4 right-4 h-[3px] bg-[#0A3EFF] rounded-t-full" />
          )}
        </button>
      </div>

      <div className="bg-white border-b border-slate-200 divide-y divide-slate-200">
        {list.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => {
              setPayCustomer(c);
              setPayAmount(c.debtBalance > 0 ? String(c.debtBalance) : '');
            }}
            className="w-full px-4 sm:px-6 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50 cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-full bg-[#E9EDFF] text-[#0A3EFF] flex items-center justify-center shrink-0">
                <User className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-[15.5px] text-slate-900 truncate">{c.name}</p>
                <p className="text-xs text-slate-500 truncate">{c.phone || 'Telefon yo‘q'}</p>
              </div>
            </div>
            <span
              className={`text-sm font-mono font-semibold shrink-0 ${
                c.debtBalance > 0 ? 'text-rose-600' : 'text-slate-400'
              }`}
            >
              {c.debtBalance > 0 ? `-${formatUZS(c.debtBalance)}` : "0 so'm"}
            </span>
          </button>
        ))}
        {list.length === 0 && (
          <div className="py-16 text-center text-sm text-slate-400">Mijozlar yo&apos;q</div>
        )}
      </div>

      <button
        type="button"
        onClick={() => setAddOpen(true)}
        aria-label="Mijoz qo'shish"
        className="fixed right-5 bottom-6 z-30 w-14 h-14 rounded-2xl bg-[#0A3EFF] hover:bg-[#0832D6] text-white shadow-lg flex items-center justify-center cursor-pointer active:scale-95"
      >
        <Plus className="w-7 h-7 stroke-[2.2]" />
      </button>

      {addOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form onSubmit={handleAdd} className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Yangi mijoz</h3>
              <button type="button" onClick={() => setAddOpen(false)} className="cursor-pointer">
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <input
              type="text"
              required
              autoFocus
              placeholder="Ism / Do'kon nomi"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm"
            />
            <input
              type="tel"
              placeholder="+998 90 123 45 67"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm"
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

      {payCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form onSubmit={handlePay} className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">{payCustomer.name}</h3>
              <button
                type="button"
                onClick={() => setPayCustomer(null)}
                className="cursor-pointer"
              >
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <p className="text-xs text-slate-500">
              Qarz: <strong className="text-rose-600">{formatUZS(payCustomer.debtBalance)}</strong>
            </p>
            <input
              type="number"
              required
              min="1"
              autoFocus
              placeholder="To'lov summasi"
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
              className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm font-mono"
            />
            <select
              value={payCbId || cashboxes[0]?.id || ''}
              onChange={(e) => setPayCbId(e.target.value)}
              className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm bg-white"
            >
              {cashboxes.map((cb) => (
                <option key={cb.id} value={cb.id}>
                  {cb.name}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 bg-[#0A3EFF] text-white text-sm font-semibold rounded-xl cursor-pointer"
            >
              To&apos;lovni qabul qilish
            </button>
          </form>
        </div>
      )}
    </div>
  );
};

/* =====================================================
   4. SIMPLE BITO SUPPLIERS (Ta'minot)
   ===================================================== */
export const BitoSuppliersView: React.FC<{
  ownerId: string;
  searchQuery: string;
  suppliers: Supplier[];
  orders: SupplyOrder[];
  products: Product[];
  warehouses: Warehouse[];
  stockLevels: StockLevel[];
  cashboxes: Cashbox[];
}> = ({ ownerId, searchQuery, suppliers, orders, products, warehouses, stockLevels, cashboxes }) => {
  const { showSuccess, showError } = useToast();
  const [tab, setTab] = useState<'suppliers' | 'orders'>('suppliers');
  const [addSupOpen, setAddSupOpen] = useState(false);
  const [sName, setSName] = useState('');
  const [sPhone, setSPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const q = searchQuery.trim().toLowerCase();

  const handleAddSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sName.trim()) return;
    setBusy(true);
    try {
      await dataSetDoc('suppliers', createId('sup'), {
        ownerId,
        name: sName.trim(),
        company: '',
        phone: sPhone.trim(),
        category: 'Umumiy',
        balanceOwed: 0,
        createdAt: tsNow(),
        updatedAt: tsNow(),
      });
      setSName('');
      setSPhone('');
      setAddSupOpen(false);
      showSuccess("Ta'minotchi qo'shildi");
    } catch (err) {
      showError(err, 'Xatolik');
    } finally {
      setBusy(false);
    }
  };

  const handleReceiveOrder = async (o: SupplyOrder) => {
    const p = products.find((x) => x.id === o.productId);
    if (!p) {
      showError(new Error('Mahsulot topilmadi'));
      return;
    }
    setBusy(true);
    try {
      await receiveSupplyOrder({
        ownerId,
        order: o,
        products,
        stockLevels,
        supplier: suppliers.find((s) => s.id === o.supplierId) || null,
        paymentMode: 'none',
        cashbox: cashboxes[0] || null,
        usdRate: 12850,
      });
      showSuccess('Buyurtma qabul qilindi');
    } catch (err) {
      showError(err, 'Xatolik');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-56px)] bg-[#F2F3F5] pb-24">
      <div className="bg-white border-b border-slate-200 grid grid-cols-2 text-sm font-medium">
        <button
          type="button"
          onClick={() => setTab('suppliers')}
          className={`py-3 relative cursor-pointer ${
            tab === 'suppliers' ? 'text-[#0A3EFF] font-semibold' : 'text-slate-500'
          }`}
        >
          Ta&apos;minotchilar ({suppliers.length})
          {tab === 'suppliers' && (
            <span className="absolute bottom-0 left-4 right-4 h-[3px] bg-[#0A3EFF] rounded-t-full" />
          )}
        </button>
        <button
          type="button"
          onClick={() => setTab('orders')}
          className={`py-3 relative cursor-pointer ${
            tab === 'orders' ? 'text-[#0A3EFF] font-semibold' : 'text-slate-500'
          }`}
        >
          Xaridlar ({orders.length})
          {tab === 'orders' && (
            <span className="absolute bottom-0 left-4 right-4 h-[3px] bg-[#0A3EFF] rounded-t-full" />
          )}
        </button>
      </div>

      {tab === 'suppliers' ? (
        <div className="bg-white border-b border-slate-200 divide-y divide-slate-200">
          {suppliers
            .filter((s) => !q || s.name.toLowerCase().includes(q))
            .map((s) => (
              <div key={s.id} className="px-4 sm:px-6 py-4 flex items-center justify-between gap-3">
                <div>
                  <p className="text-[15.5px] text-slate-900">{s.name}</p>
                  <p className="text-xs text-slate-500">{s.phone || 'Telefon yo‘q'}</p>
                </div>
                <span className="text-sm font-mono font-semibold text-rose-600">
                  {formatUZS(s.balanceOwed)}
                </span>
              </div>
            ))}
          {suppliers.length === 0 && (
            <div className="py-16 text-center text-sm text-slate-400">
              Ta&apos;minotchilar yo&apos;q
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white border-b border-slate-200 divide-y divide-slate-200">
          {orders
            .filter((o) => !q || o.productName.toLowerCase().includes(q))
            .map((o) => (
              <div key={o.id} className="px-4 sm:px-6 py-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[15px] text-slate-900 truncate">{o.productName}</p>
                  <p className="text-xs text-slate-500">
                    {o.supplierName} · {o.quantity} dona
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-sm font-mono font-semibold text-slate-900">
                    {formatUZS(o.totalCost)}
                  </p>
                  {o.status !== 'received' && warehouses.length > 0 && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleReceiveOrder(o)}
                      className="text-xs font-semibold text-[#0A3EFF] hover:underline cursor-pointer"
                    >
                      Qabul qilish
                    </button>
                  )}
                </div>
              </div>
            ))}
          {orders.length === 0 && (
            <div className="py-16 text-center text-sm text-slate-400">
              Xarid buyurtmalari yo&apos;q
            </div>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={() => setAddSupOpen(true)}
        aria-label="Ta'minotchi qo'shish"
        className="fixed right-5 bottom-6 z-30 w-14 h-14 rounded-2xl bg-[#0A3EFF] hover:bg-[#0832D6] text-white shadow-lg flex items-center justify-center cursor-pointer active:scale-95"
      >
        <Plus className="w-7 h-7 stroke-[2.2]" />
      </button>

      {addSupOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleAddSupplier}
            className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Yangi ta&apos;minotchi</h3>
              <button type="button" onClick={() => setAddSupOpen(false)} className="cursor-pointer">
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <input
              type="text"
              required
              autoFocus
              placeholder="Ismi / Kompaniya"
              value={sName}
              onChange={(e) => setSName(e.target.value)}
              className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm"
            />
            <input
              type="tel"
              placeholder="+998 ..."
              value={sPhone}
              onChange={(e) => setSPhone(e.target.value)}
              className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm"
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
    </div>
  );
};

/* =====================================================
   5. SIMPLE BITO HR (Xodimlar / Vazifalar)
   ===================================================== */
export const BitoHrView: React.FC<{
  ownerId: string;
  employees: Employee[];
  tasks: TaskItem[];
  initialTab?: 'emp' | 'task';
}> = ({ ownerId, employees, tasks, initialTab = 'emp' }) => {
  const { showSuccess, showError } = useToast();
  const [tab, setTab] = useState<'emp' | 'task'>(initialTab);
  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      if (tab === 'emp') {
        await dataSetDoc('employees', createId('emp'), {
          ownerId,
          name: name.trim(),
          phone: phone.trim(),
          role: 'kassir',
          salary: 0,
          rating: 5,
          status: 'active',
          createdAt: tsNow(),
          updatedAt: tsNow(),
        });
        showSuccess("Xodim qo'shildi");
      } else {
        await dataSetDoc('tasks', createId('task'), {
          ownerId,
          title: name.trim(),
          employeeId: employees[0]?.id || '',
          employeeName: employees[0]?.name || 'Umumiy',
          priority: 'medium',
          dueDate: new Date().toISOString().slice(0, 10),
          status: 'pending',
          createdAt: tsNow(),
          updatedAt: tsNow(),
        });
        showSuccess("Vazifa qo'shildi");
      }
      setName('');
      setPhone('');
      setAddOpen(false);
    } catch (err) {
      showError(err, 'Xatolik');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-56px)] bg-[#F2F3F5] pb-24">
      <div className="bg-white border-b border-slate-200 grid grid-cols-2 text-sm font-medium">
        <button
          type="button"
          onClick={() => setTab('emp')}
          className={`py-3 relative cursor-pointer ${
            tab === 'emp' ? 'text-[#0A3EFF] font-semibold' : 'text-slate-500'
          }`}
        >
          Xodimlar ({employees.length})
          {tab === 'emp' && (
            <span className="absolute bottom-0 left-4 right-4 h-[3px] bg-[#0A3EFF] rounded-t-full" />
          )}
        </button>
        <button
          type="button"
          onClick={() => setTab('task')}
          className={`py-3 relative cursor-pointer ${
            tab === 'task' ? 'text-[#0A3EFF] font-semibold' : 'text-slate-500'
          }`}
        >
          Vazifalar ({tasks.length})
          {tab === 'task' && (
            <span className="absolute bottom-0 left-4 right-4 h-[3px] bg-[#0A3EFF] rounded-t-full" />
          )}
        </button>
      </div>

      <div className="bg-white border-b border-slate-200 divide-y divide-slate-200">
        {tab === 'emp' ? (
          employees.length === 0 ? (
            <div className="py-16 text-center text-sm text-slate-400">Xodimlar yo&apos;q</div>
          ) : (
            employees.map((e) => (
              <div key={e.id} className="px-4 sm:px-6 py-4 flex items-center justify-between">
                <div>
                  <p className="text-[15.5px] text-slate-900">{e.name}</p>
                  <p className="text-xs text-slate-500">{e.phone || e.role}</p>
                </div>
                <span className="text-xs font-semibold text-[#1442E6] uppercase">{e.role}</span>
              </div>
            ))
          )
        ) : tasks.length === 0 ? (
          <div className="py-16 text-center text-sm text-slate-400">Vazifalar yo&apos;q</div>
        ) : (
          tasks.map((t) => {
            const isDone = t.status === 'done';
            return (
              <button
                key={t.id}
                type="button"
                onClick={async () => {
                  try {
                    await dataUpdateDoc('tasks', t.id, {
                      status: isDone ? 'pending' : 'done',
                      updatedAt: tsNow(),
                    });
                    showSuccess(isDone ? 'Vazifa qayta ochildi' : 'Vazifa bajarildi');
                  } catch (err) {
                    showError(err, 'Xatolik');
                  }
                }}
                className="w-full px-4 sm:px-6 py-4 flex items-center justify-between text-left hover:bg-slate-50 cursor-pointer"
              >
                <div>
                  <p
                    className={`text-[15.5px] ${
                      isDone ? 'line-through text-slate-400' : 'text-slate-900'
                    }`}
                  >
                    {t.title}
                  </p>
                  <p className="text-xs text-slate-500">{t.employeeName}</p>
                </div>
                <span
                  className={`text-xs font-semibold ${
                    isDone ? 'text-emerald-600' : 'text-amber-600'
                  }`}
                >
                  {isDone ? 'Bajarildi' : 'Kutilmoqda'}
                </span>
              </button>
            );
          })
        )}
      </div>

      <button
        type="button"
        onClick={() => setAddOpen(true)}
        aria-label="Qo'shish"
        className="fixed right-5 bottom-6 z-30 w-14 h-14 rounded-2xl bg-[#0A3EFF] hover:bg-[#0832D6] text-white shadow-lg flex items-center justify-center cursor-pointer active:scale-95"
      >
        <Plus className="w-7 h-7 stroke-[2.2]" />
      </button>

      {addOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form onSubmit={handleAdd} className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">
                {tab === 'emp' ? 'Yangi xodim' : 'Yangi vazifa'}
              </h3>
              <button type="button" onClick={() => setAddOpen(false)} className="cursor-pointer">
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <input
              type="text"
              required
              autoFocus
              placeholder={tab === 'emp' ? 'Ism familiya' : 'Vazifa nomi'}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm"
            />
            {tab === 'emp' && (
              <input
                type="tel"
                placeholder="+998 ..."
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm"
              />
            )}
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
    </div>
  );
};

/* =====================================================
   6. SIMPLE BITO SETTINGS (Sozlamalar)
   ===================================================== */
export const BitoSettingsView: React.FC<{
  ownerId: string;
  profile: UserProfile | null;
  isGuest?: boolean;
  onOpenAuth?: () => void;
  onSignOut: () => void;
}> = ({ ownerId, profile, isGuest = false, onOpenAuth, onSignOut }) => {
  const { showSuccess, showError } = useToast();
  const { script, setScript } = useScript();
  const [editingField, setEditingField] = useState<
    null | 'displayName' | 'businessName' | 'phone' | 'usdRate' | 'taxRate' | 'receiptFooter' | 'adminPin'
  >(null);
  const [val, setVal] = useState('');
  const [busy, setBusy] = useState(false);

  const fields: Array<{
    key: NonNullable<typeof editingField>;
    label: string;
    value: string;
  }> = [
    { key: 'displayName', label: 'Ism familiya', value: profile?.displayName || '—' },
    { key: 'businessName', label: "Do'kon / Korxona nomi", value: profile?.businessName || 'BITO SHAVKAT' },
    { key: 'phone', label: 'Telefon raqam', value: profile?.phone || 'Kiritilmagan' },
    { key: 'usdRate', label: 'Dollar kursi (USD)', value: formatUZS(profile?.usdRate || 12850) },
    { key: 'taxRate', label: 'Soliq (QQS)', value: `${profile?.taxRate ?? 0}%` },
    { key: 'receiptFooter', label: 'Chek osti yozuvi', value: profile?.receiptFooter || 'Xaridingiz uchun rahmat!' },
    { key: 'adminPin', label: 'Admin PIN kodi', value: '••••' },
  ];

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingField) return;
    if (editingField === 'adminPin' && val.trim().length < 4) {
      showError(new Error("PIN kod kamida 4 ta belgidan iborat bo'lishi kerak"), 'Xatolik');
      return;
    }
    setBusy(true);
    try {
      const payload: Record<string, unknown> = { updatedAt: tsNow() };
      if (editingField === 'usdRate') payload.usdRate = Math.max(1000, Number(val) || 12850);
      else if (editingField === 'taxRate') payload.taxRate = Math.min(30, Math.max(0, Number(val) || 0));
      else payload[editingField] = val.trim();
      await dataUpdateDoc('users', ownerId, payload);
      setEditingField(null);
      showSuccess('Saqlandi');
    } catch (err) {
      showError(err, 'Saqlashda xatolik');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-56px)] bg-[#F2F3F5] pb-12">
      <div className="bg-white border-b border-slate-200 divide-y divide-slate-200">
        {fields.map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => {
              setEditingField(f.key);
              setVal(
                f.key === 'usdRate'
                  ? String(profile?.usdRate || 12850)
                  : f.key === 'taxRate'
                  ? String(profile?.taxRate ?? 0)
                  : f.key === 'adminPin'
                  ? String(profile?.adminPin || '1234')
                  : String(profile?.[f.key] || '')
              );
            }}
            className="w-full px-4 sm:px-6 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50 cursor-pointer"
          >
            <div className="min-w-0">
              <p className="text-[15px] text-slate-900">{f.label}</p>
              <p className="text-[13px] text-slate-500 mt-0.5 truncate">{f.value}</p>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
          </button>
        ))}
      </div>

      <div className="mt-3 bg-white border-y border-slate-200 px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[15px] text-slate-900">Til / Alifbo</p>
          <p className="text-[12px] text-slate-500">Lotin yoki Kirill yozuvi</p>
        </div>
        <div
          className="inline-flex rounded-xl border border-slate-200 overflow-hidden text-xs font-semibold shrink-0"
          data-no-translit="true"
        >
          <button
            type="button"
            onClick={() => setScript('latn')}
            className={`px-3 py-1.5 cursor-pointer transition-colors ${
              script === 'latn' ? 'bg-[#0A3EFF] text-white' : 'bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            Lotin
          </button>
          <button
            type="button"
            onClick={() => setScript('cyrl')}
            className={`px-3 py-1.5 cursor-pointer transition-colors ${
              script === 'cyrl' ? 'bg-[#0A3EFF] text-white' : 'bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            Кирилл
          </button>
        </div>
      </div>

      <div className="mt-3 bg-white border-y border-slate-200 px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[15px] text-slate-900">Ilovani o‘rnatish</p>
          <p className="text-[12px] text-slate-500">Telefon ekraniga ilova sifatida qo‘shish</p>
        </div>
        <PWAInstallButton />
      </div>

      <div className="mt-3 bg-white border-y border-slate-200">
        {isGuest && onOpenAuth ? (
          <button
            type="button"
            onClick={onOpenAuth}
            className="w-full px-4 sm:px-6 py-4 flex items-center gap-3 text-[#0A3EFF] font-medium text-[15px] hover:bg-blue-50 cursor-pointer"
          >
            <LogIn className="w-5 h-5" />
            <span>Akkauntga kirish</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onSignOut}
            className="w-full px-4 sm:px-6 py-4 flex items-center gap-3 text-rose-600 font-medium text-[15px] hover:bg-rose-50 cursor-pointer"
          >
            <LogOut className="w-5 h-5" />
            <span>Hisobdan chiqish</span>
          </button>
        )}
      </div>

      {editingField && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form onSubmit={handleSave} className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">
                {fields.find((x) => x.key === editingField)?.label}
              </h3>
              <button
                type="button"
                onClick={() => setEditingField(null)}
                className="cursor-pointer"
              >
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <input
              type={editingField === 'usdRate' || editingField === 'taxRate' ? 'number' : 'text'}
              step={editingField === 'usdRate' || editingField === 'taxRate' ? 'any' : undefined}
              autoFocus
              value={val}
              onChange={(e) => setVal(e.target.value)}
              className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 bg-[#0A3EFF] text-white text-sm font-semibold rounded-xl cursor-pointer"
            >
              {busy ? 'Saqlanmoqda...' : 'Saqlash'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
