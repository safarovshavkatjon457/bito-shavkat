import React, { useMemo } from 'react';
import { Download, Lock, Printer, ScanBarcode, ShieldCheck, Smartphone } from 'lucide-react';
import {
  Cashbox,
  Customer,
  formatDateTime,
  formatQty,
  formatUZS,
  Product,
  Sale,
  Supplier,
  toDateObj,
  Transaction,
  Warehouse,
} from '../types';
import { PWAInstallButton } from './PWAInstallButton';

interface BitoExtraViewsProps {
  subItemId: string;
  searchQuery: string;
  sales: Sale[];
  transactions: Transaction[];
  products: Product[];
  customers: Customer[];
  suppliers: Supplier[];
  warehouses: Warehouse[];
  cashboxes: Cashbox[];
  usdRate: number;
  adminPin: string;
  onOpenScanner: () => void;
  onOpenPinLock: () => void;
  onOpenAddProduct: () => void;
  onExportBackup: () => void;
}

export const BitoExtraViews: React.FC<BitoExtraViewsProps> = ({
  subItemId,
  searchQuery,
  sales,
  transactions,
  products,
  customers,
  suppliers,
  warehouses,
  cashboxes,
  usdRate,
  adminPin,
  onOpenScanner,
  onOpenPinLock,
  onOpenAddProduct,
  onExportBackup,
}) => {
  const q = searchQuery.trim().toLowerCase();
  const activeSales = useMemo(() => sales.filter((s) => s.status !== 'returned'), [sales]);

  // === ANALITIKA: Savdo xulosasi ===
  if (subItemId === 'an_savdo_xulosasi') {
    const totalRev = activeSales.reduce((a, s) => a + s.totalAmount, 0);
    const totalCash = activeSales.reduce((a, s) => a + s.paidCash, 0);
    const totalCard = activeSales.reduce((a, s) => a + s.paidCard, 0);
    const totalOnline = activeSales.reduce((a, s) => a + s.paidOnline, 0);
    const totalTransfer = activeSales.reduce((a, s) => a + s.paidTransfer, 0);
    const totalDebt = activeSales.reduce((a, s) => a + s.debtAdded, 0);
    const rows = [
      { label: 'Jami savdo', sub: `${activeSales.length} ta chek`, value: formatUZS(totalRev) },
      { label: 'Naqd pul', sub: 'Kassaga tushgan', value: formatUZS(totalCash) },
      { label: 'Terminal (Uzcard / Humo)', sub: 'Plastik karta', value: formatUZS(totalCard) },
      { label: 'Click / Payme / Uzum', sub: 'Online tolov', value: formatUZS(totalOnline) },
      { label: "Bank o'tkazma", sub: 'Hisob raqam', value: formatUZS(totalTransfer) },
      { label: 'Nasiya', sub: 'Mijoz qarzi', value: formatUZS(totalDebt) },
    ].filter((r) => !q || r.label.toLowerCase().includes(q));

    return (
      <div className="bg-white border-b border-slate-200 divide-y divide-slate-200">
        {rows.map((r) => (
          <div key={r.label} className="px-4 sm:px-6 py-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-[15px] text-slate-900">{r.label}</p>
              <p className="text-[13px] text-slate-500 mt-0.5">{r.sub}</p>
            </div>
            <span className="text-sm font-mono font-semibold text-slate-900">{r.value}</span>
          </div>
        ))}
      </div>
    );
  }

  // === ANALITIKA: Kirimlar - Chiqimlar ===
  if (subItemId === 'an_kirim_chiqim') {
    const saleMap = new Map<string, Sale>();
    for (const s of sales) saleMap.set(s.id, s);

    const rows: Array<{
      id: string;
      title: string;
      meta: string;
      amount: number;
      kind: 'income' | 'expense' | 'debt' | 'transfer';
      timeMs: number;
    }> = [];

    const seenDebtSaleIds = new Set<string>();
    for (const t of transactions) {
      const s = t.referenceId ? saleMap.get(t.referenceId) : undefined;
      if (s && s.debtAdded > 0 && t.type === 'income') seenDebtSaleIds.add(s.id);
      const title =
        s && s.items?.length
          ? s.items.map((it) => `${it.name} (${it.qty})`).join(', ')
          : t.description || t.category;
      rows.push({
        id: t.id,
        title,
        meta: `${t.cashboxName} · ${formatDateTime(t.createdAt)}`,
        amount: t.amount,
        kind: t.type === 'income' ? 'income' : t.type === 'expense' ? 'expense' : 'transfer',
        timeMs: toDateObj(t.createdAt).getTime(),
      });
    }

    for (const s of sales) {
      if (s.status === 'returned' || s.debtAdded <= 0 || seenDebtSaleIds.has(s.id)) continue;
      rows.push({
        id: `debt_${s.id}`,
        title: s.items?.length
          ? s.items.map((it) => `${it.name} (${it.qty})`).join(', ')
          : `Chek № ${s.receiptNumber}`,
        meta: `Qarz (Nasiya) · ${s.customerName} · ${formatDateTime(s.createdAt)}`,
        amount: s.debtAdded,
        kind: 'debt',
        timeMs: toDateObj(s.createdAt).getTime(),
      });
    }

    const filtered = rows
      .filter((r) => !q || r.title.toLowerCase().includes(q) || r.meta.toLowerCase().includes(q))
      .sort((a, b) => b.timeMs - a.timeMs);

    const inc = filtered.filter((r) => r.kind === 'income').reduce((a, r) => a + r.amount, 0);
    const exp = filtered.filter((r) => r.kind === 'expense').reduce((a, r) => a + r.amount, 0);

    return (
      <div className="bg-white border-b border-slate-200 divide-y divide-slate-200">
        <div className="px-4 py-3 flex items-center justify-between bg-slate-50">
          <span className="text-sm font-mono font-bold text-emerald-700">+{formatUZS(inc)}</span>
          <span className="text-sm font-mono font-bold text-rose-600">-{formatUZS(exp)}</span>
        </div>
        {filtered.map((r) => (
          <div key={r.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[13.5px] font-semibold text-slate-900 truncate">{r.title}</p>
              <p className="text-[11px] text-slate-500 mt-0.5 truncate">{r.meta}</p>
            </div>
            <span
              className={`text-[13px] font-mono font-bold shrink-0 ${
                r.kind === 'income'
                  ? 'text-emerald-700'
                  : r.kind === 'expense'
                  ? 'text-rose-600'
                  : r.kind === 'debt'
                  ? 'text-amber-700'
                  : 'text-slate-700'
              }`}
            >
              {r.kind === 'income' ? '+' : r.kind === 'expense' ? '-' : ''}
              {formatUZS(r.amount)}
            </span>
          </div>
        ))}
        {filtered.length === 0 && (
          <div className="py-12 text-center text-sm text-slate-400">
            Kirim-chiqim yozuvlari yo&apos;q (0 so&apos;m)
          </div>
        )}
      </div>
    );
  }

  // === ANALITIKA: Debit - Kredit ===
  if (subItemId === 'an_debit_kredit') {
    const debitTotal = customers.reduce((a, c) => a + c.debtBalance, 0);
    const creditTotal = suppliers.reduce((a, s) => a + s.balanceOwed, 0);
    const rows = [
      ...customers
        .filter((c) => c.debtBalance > 0)
        .map((c) => ({
          id: c.id,
          name: c.name,
          sub: 'Mijoz qarzi (Debit)',
          amount: c.debtBalance,
          isDebit: true,
        })),
      ...suppliers
        .filter((s) => s.balanceOwed > 0)
        .map((s) => ({
          id: s.id,
          name: s.name,
          sub: "Ta'minotchiga qarz (Kredit)",
          amount: s.balanceOwed,
          isDebit: false,
        })),
    ].filter((r) => !q || r.name.toLowerCase().includes(q) || r.sub.toLowerCase().includes(q));

    return (
      <div className="bg-white border-b border-slate-200 divide-y divide-slate-200">
        <div className="px-4 sm:px-6 py-4 grid grid-cols-2 gap-4 bg-slate-50">
          <div>
            <p className="text-xs text-slate-500">Jami Debit (bizga qarz)</p>
            <p className="text-base font-mono font-bold text-[#1442E6] mt-0.5">
              {formatUZS(debitTotal)}
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs text-slate-500">Jami Kredit (bizning qarz)</p>
            <p className="text-base font-mono font-bold text-rose-600 mt-0.5">
              {formatUZS(creditTotal)}
            </p>
          </div>
        </div>
        {rows.map((r) => (
          <div key={r.id} className="px-4 sm:px-6 py-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-[15px] text-slate-900">{r.name}</p>
              <p className="text-[13px] text-slate-500 mt-0.5">{r.sub}</p>
            </div>
            <span
              className={`text-sm font-mono font-semibold ${
                r.isDebit ? 'text-[#1442E6]' : 'text-rose-600'
              }`}
            >
              {formatUZS(r.amount)}
            </span>
          </div>
        ))}
        {rows.length === 0 && (
          <div className="py-12 text-center text-sm text-slate-400">
            Qarzdorliklar mavjud emas (0 so'm)
          </div>
        )}
      </div>
    );
  }

  // === ANALITIKA: Mahsulotlar ===
  if (subItemId === 'an_mahsulotlar') {
    const filtered = products.filter(
      (p) =>
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q)
    );
    return (
      <div className="bg-white border-b border-slate-200 divide-y divide-slate-200">
        {filtered.map((p) => (
          <div key={p.id} className="px-4 sm:px-6 py-4 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[15px] text-slate-900 truncate">{p.name}</p>
              <p className="text-[13px] text-slate-500 mt-0.5">
                {p.category || 'Umumiy'} · Qoldiq: {formatQty(p.stockQty, p.unit)}
              </p>
            </div>
            <div className="text-right shrink-0">
              <p className="text-sm font-mono font-semibold text-slate-900">
                {formatUZS(p.salePrice)}
              </p>
              <p className="text-[12px] font-mono text-slate-400">
                Tannarx: {formatUZS(p.costPrice)}
              </p>
            </div>
          </div>
        ))}
        {filtered.length === 0 && (
          <div className="py-12 text-center space-y-2">
            <p className="text-sm text-slate-400">Hozircha mahsulotlar yo'q</p>
            <button
              type="button"
              onClick={onOpenAddProduct}
              className="text-sm font-semibold text-[#1442E6] hover:underline cursor-pointer"
            >
              + Mahsulot qo'shish
            </button>
          </div>
        )}
      </div>
    );
  }

  // === ANALITIKA: Kategoriya bo'yicha tannarx ===
  if (subItemId === 'an_kategoriya_tannarx') {
    const map = new Map<string, { count: number; costVal: number; saleVal: number }>();
    for (const p of products) {
      const cat = p.category || 'Umumiy';
      const prev = map.get(cat) || { count: 0, costVal: 0, saleVal: 0 };
      map.set(cat, {
        count: prev.count + 1,
        costVal: prev.costVal + p.stockQty * p.costPrice,
        saleVal: prev.saleVal + p.stockQty * p.salePrice,
      });
    }
    const rows = Array.from(map.entries())
      .map(([cat, v]) => ({ cat, ...v }))
      .filter((r) => !q || r.cat.toLowerCase().includes(q));

    return (
      <div className="bg-white border-b border-slate-200 divide-y divide-slate-200">
        {rows.map((r) => (
          <div key={r.cat} className="px-4 sm:px-6 py-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-[15px] text-slate-900">{r.cat}</p>
              <p className="text-[13px] text-slate-500 mt-0.5">{r.count} xil mahsulot</p>
            </div>
            <div className="text-right">
              <p className="text-sm font-mono font-semibold text-slate-900">
                {formatUZS(r.costVal)}
              </p>
              <p className="text-[12px] font-mono text-slate-400">
                Sotuv: {formatUZS(r.saleVal)}
              </p>
            </div>
          </div>
        ))}
        {rows.length === 0 && (
          <div className="py-12 text-center text-sm text-slate-400">
            Kategoriyalar bo'yicha ma'lumot yo'q (0 so'm)
          </div>
        )}
      </div>
    );
  }

  // === MA'LUMOTLAR: O'lchov birliklari ===
  if (subItemId === 'md_birliklar') {
    const units = [
      { name: 'Kub metr (m³)', code: 'm3' },
      { name: 'Dona', code: 'dona' },
      { name: 'Metr (m)', code: 'metr' },
      { name: 'Kvadrat metr (m²)', code: 'm2' },
      { name: 'Komplekt', code: 'komplekt' },
    ].filter((u) => !q || u.name.toLowerCase().includes(q));
    return (
      <div className="bg-white border-b border-slate-200 divide-y divide-slate-200">
        {units.map((u) => (
          <div key={u.code} className="px-4 sm:px-6 py-4 flex items-center justify-between">
            <span className="text-[16px] text-slate-900">{u.name}</span>
            <span className="text-xs font-mono text-slate-500">{u.code}</span>
          </div>
        ))}
      </div>
    );
  }

  // === MA'LUMOTLAR: Zaxira nusxa ===
  if (subItemId === 'md_zaxira') {
    return (
      <div className="bg-white border-b border-slate-200 p-5 sm:p-6 space-y-4">
        <p className="text-sm text-slate-600">
          Barcha mahsulotlar, savdolar, kassalar va mijozlar ma'lumotlarini JSON fayl sifatida
          saqlab olishingiz mumkin.
        </p>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={onExportBackup}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#0A3EFF] hover:bg-[#0832D6] text-white text-sm font-semibold rounded-xl cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>JSON zaxira yuklab olish</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2.5 border border-slate-200 text-slate-700 text-sm font-semibold rounded-xl hover:bg-slate-50 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Chop etish</span>
          </button>
        </div>
      </div>
    );
  }

  // === ADMIN PANEL ===
  if (subItemId === 'adm_roles' || subItemId === 'adm_pin' || subItemId === 'adm_status') {
    return (
      <div className="bg-white border-b border-slate-200 divide-y divide-slate-200">
        <div className="px-4 sm:px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <ShieldCheck className="w-5 h-5 text-[#1442E6]" />
            <div>
              <p className="text-[15px] text-slate-900">Filiallar / Omborlar</p>
              <p className="text-[13px] text-slate-500">{warehouses.length} ta faol</p>
            </div>
          </div>
          <span className="text-sm font-mono font-semibold text-slate-900">
            {cashboxes.length} kassa
          </span>
        </div>
        <div className="px-4 sm:px-6 py-4 flex items-center justify-between">
          <div>
            <p className="text-[15px] text-slate-900">Mahsulotlar / Mijozlar</p>
            <p className="text-[13px] text-slate-500">1 USD = {formatUZS(usdRate)}</p>
          </div>
          <span className="text-sm font-mono font-semibold text-slate-900">
            {products.length} / {customers.length}
          </span>
        </div>
        <button
          type="button"
          onClick={onOpenPinLock}
          className="w-full px-4 sm:px-6 py-4 flex items-center justify-between hover:bg-slate-50 cursor-pointer text-left"
        >
          <div className="flex items-center gap-3">
            <Lock className="w-5 h-5 text-[#1442E6]" />
            <div>
              <p className="text-[15px] text-slate-900">Admin PIN qulfi</p>
              <p className="text-[13px] text-slate-500">
                Joriy PIN: {adminPin ? '••••' : 'Belgilanmagan'}
              </p>
            </div>
          </div>
          <span className="text-xs font-semibold text-[#1442E6]">Qulflash</span>
        </button>
      </div>
    );
  }

  // === ILOVALAR ===
  if (subItemId === 'app_pwa' || subItemId === 'app_scanner' || subItemId === 'app_integrations') {
    return (
      <div className="bg-white border-b border-slate-200 divide-y divide-slate-200">
        <div className="px-4 sm:px-6 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Smartphone className="w-5 h-5 text-[#1442E6]" />
            <div>
              <p className="text-[15px] text-slate-900">Ilovani o'rnatish</p>
              <p className="text-[13px] text-slate-500">Telefon va kompyuter ekraniga qo'shing</p>
            </div>
          </div>
          <PWAInstallButton />
        </div>
        <button
          type="button"
          onClick={onOpenScanner}
          className="w-full px-4 sm:px-6 py-4 flex items-center justify-between hover:bg-slate-50 cursor-pointer text-left"
        >
          <div className="flex items-center gap-3">
            <ScanBarcode className="w-5 h-5 text-[#1442E6]" />
            <div>
              <p className="text-[15px] text-slate-900">Shtrix-kod skaner</p>
              <p className="text-[13px] text-slate-500">Kamera orqali mahsulot qidirish</p>
            </div>
          </div>
          <span className="text-xs font-semibold text-[#1442E6]">Ochish</span>
        </button>
      </div>
    );
  }

  // === YORDAM ===
  return (
    <div className="bg-white border-b border-slate-200 divide-y divide-slate-200">
      <div className="px-4 sm:px-6 py-4">
        <p className="text-[15px] font-medium text-slate-900">1. Tezkor boshlash</p>
        <p className="text-[13px] text-slate-500 mt-1">
          Yuqori chapdagi 3 chiziq (☰) orqali istalgan bo'limga o'ting. Har bir bo'lim ichidagi
          yulduzcha (★) ni bossangiz, u «Asosiy ekran» ga qo'shiladi.
        </p>
      </div>
      <div className="px-4 sm:px-6 py-4">
        <p className="text-[15px] font-medium text-slate-900">2. Savdo va Kassa</p>
        <p className="text-[13px] text-slate-500 mt-1">
          Menyudan «POS» ni tanlang, mahsulotni bosing va to'lov turini belgilab chek chiqaring.
        </p>
      </div>
      <div className="px-4 sm:px-6 py-4">
        <p className="text-[15px] font-medium text-slate-900">3. Valyuta va Sozlamalar</p>
        <p className="text-[13px] text-slate-500 mt-1">
          «Moliya → Valyutalar» bo'limida Dollar kursini o'zgartirishingiz mumkin.
        </p>
      </div>
    </div>
  );
};
