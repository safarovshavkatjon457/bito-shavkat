import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Boxes,
  ClipboardCheck,
  Download,
  Lock,
  Plus,
  Printer,
  ShoppingCart,
  Wallet,
  X,
} from 'lucide-react';
import { recordFinanceTransaction, setCashboxBalanceAction } from '../../services/erpActions';
import {
  AccessRole,
  Cashbox,
  Customer,
  formatCurrency,
  formatDateTime,
  formatQty,
  formatUSD,
  formatUZS,
  ModuleId,
  Product,
  Sale,
  toDateObj,
  Transaction,
  Warehouse,
} from '../../types';
import { useToast } from '../ToastContext';

interface DashboardModuleProps {
  ownerId: string;
  accessRole: AccessRole;
  usdRate: number;
  selectedBranchId: string;
  warehouses: Warehouse[];
  sales: Sale[];
  transactions: Transaction[];
  cashboxes: Cashbox[];
  products: Product[];
  customers: Customer[];
  onNavigate: (mod: ModuleId) => void;
  onOpenAddProduct: () => void;
}

export const DashboardModule: React.FC<DashboardModuleProps> = ({
  ownerId,
  accessRole,
  usdRate,
  selectedBranchId,
  warehouses,
  sales,
  transactions,
  cashboxes,
  products,
  customers,
  onNavigate,
  onOpenAddProduct,
}) => {
  const { showSuccess, showError } = useToast();
  const [period, setPeriod] = useState<'today' | '7d' | '30d'>('7d');

  // Quick Kirim / Chiqim / Balans modal
  const [quickMoneyOpen, setQuickMoneyOpen] = useState(false);
  const [qmMode, setQmMode] = useState<'income' | 'expense' | 'set_balance'>('income');
  const [qmCashboxId, setQmCashboxId] = useState(cashboxes[0]?.id || '');
  const [qmAmount, setQmAmount] = useState('');
  const [qmCategory, setQmCategory] = useState('Kirim / Tushum');
  const [qmNote, setQmNote] = useState('');
  const [qmBusy, setQmBusy] = useState(false);

  useEffect(() => {
    if (!qmCashboxId && cashboxes.length > 0) {
      setQmCashboxId(cashboxes[0].id);
    }
  }, [cashboxes, qmCashboxId]);

  const isCashier = accessRole === 'kassir';

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const periodDays = period === 'today' ? 1 : period === '7d' ? 7 : 30;
  const periodStart = startOfToday - (periodDays - 1) * 86400000;

  const branchSales = useMemo(
    () =>
      selectedBranchId === 'all'
        ? sales
        : sales.filter((s) => s.warehouseId === selectedBranchId),
    [sales, selectedBranchId]
  );

  const activeSales = useMemo(
    () => branchSales.filter((s) => s.status !== 'returned'),
    [branchSales]
  );

  const todaySales = useMemo(
    () => activeSales.filter((s) => toDateObj(s.createdAt).getTime() >= startOfToday),
    [activeSales, startOfToday]
  );

  const periodSales = useMemo(
    () => activeSales.filter((s) => toDateObj(s.createdAt).getTime() >= periodStart),
    [activeSales, periodStart]
  );

  const periodTx = useMemo(
    () => transactions.filter((t) => toDateObj(t.createdAt).getTime() >= periodStart),
    [transactions, periodStart]
  );

  const branchProducts = useMemo(
    () =>
      selectedBranchId === 'all'
        ? products
        : products.filter((p) => p.warehouseId === selectedBranchId),
    [products, selectedBranchId]
  );

  const todayTotal = todaySales.reduce((acc, s) => acc + s.totalAmount, 0);
  const periodTotal = periodSales.reduce((acc, s) => acc + s.totalAmount, 0);
  const totalUzsCash = cashboxes
    .filter((c) => c.currency !== 'USD')
    .reduce((acc, c) => acc + c.balance, 0);
  const totalUsdCash = cashboxes
    .filter((c) => c.currency === 'USD')
    .reduce((acc, c) => acc + c.balance, 0);
  const totalCashBalanceUzs = totalUzsCash + Math.round(totalUsdCash * usdRate);

  const totalDebt = customers.reduce((acc, c) => acc + c.debtBalance, 0);
  const inventoryValue = branchProducts.reduce((acc, p) => acc + p.stockQty * p.costPrice, 0);

  const periodIncome = periodTx
    .filter((t) => t.type === 'income')
    .reduce((acc, t) => acc + t.amount, 0);
  const periodExpense = periodTx
    .filter((t) => t.type === 'expense')
    .reduce((acc, t) => acc + t.amount, 0);

  const expenseCategories = useMemo(() => {
    const map = new Map<string, number>();
    for (const tx of periodTx) {
      if (tx.type === 'expense') {
        map.set(tx.category, (map.get(tx.category) || 0) + tx.amount);
      }
    }
    return Array.from(map.entries())
      .map(([category, amount]) => ({ category, amount }))
      .sort((a, b) => b.amount - a.amount);
  }, [periodTx]);

  const chartDays = useMemo(() => {
    const days: Array<{ label: string; income: number; expense: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(startOfToday - i * 86400000);
      const dayStart = d.getTime();
      const dayEnd = dayStart + 86400000;
      const dayIncome = transactions
        .filter((t) => {
          const ts = toDateObj(t.createdAt).getTime();
          return t.type === 'income' && ts >= dayStart && ts < dayEnd;
        })
        .reduce((a, b) => a + b.amount, 0);
      const dayExpense = transactions
        .filter((t) => {
          const ts = toDateObj(t.createdAt).getTime();
          return t.type === 'expense' && ts >= dayStart && ts < dayEnd;
        })
        .reduce((a, b) => a + b.amount, 0);
      days.push({
        label: `${d.getDate().toString().padStart(2, '0')}.${(d.getMonth() + 1)
          .toString()
          .padStart(2, '0')}`,
        income: dayIncome,
        expense: dayExpense,
      });
    }
    return days;
  }, [transactions, startOfToday]);

  const maxChartVal = Math.max(1, ...chartDays.map((d) => Math.max(d.income, d.expense)));

  const dailyCash = todaySales.reduce((a, s) => a + s.paidCash, 0);
  const dailyCard = todaySales.reduce((a, s) => a + s.paidCard, 0);
  const dailyOnline = todaySales.reduce((a, s) => a + s.paidOnline, 0);
  const dailyTransfer = todaySales.reduce((a, s) => a + s.paidTransfer, 0);
  const dailyDebt = todaySales.reduce((a, s) => a + s.debtAdded, 0);
  const dailyCostOfGoods = todaySales.reduce(
    (sum, s) => sum + s.items.reduce((isum, it) => isum + it.costPrice * it.qty, 0),
    0
  );
  const dailyExpenses = transactions
    .filter((t) => t.type === 'expense' && toDateObj(t.createdAt).getTime() >= startOfToday)
    .reduce((a, t) => a + t.amount, 0);
  const dailyEstimatedProfit = todayTotal - dailyCostOfGoods - dailyExpenses;

  const lowStockProducts = useMemo(
    () => branchProducts.filter((p) => p.stockQty <= p.minStock),
    [branchProducts]
  );

  const topProducts = useMemo(() => {
    const map = new Map<string, { name: string; unit: string; qty: number; revenue: number }>();
    for (const s of periodSales) {
      for (const it of s.items) {
        const prev = map.get(it.productId) || {
          name: it.name,
          unit: it.unit,
          qty: 0,
          revenue: 0,
        };
        map.set(it.productId, {
          name: it.name,
          unit: it.unit,
          qty: Number((prev.qty + it.qty).toFixed(3)),
          revenue: prev.revenue + it.total,
        });
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);
  }, [periodSales]);

  const activeBranchName =
    selectedBranchId === 'all'
      ? 'Barcha filiallar'
      : warehouses.find((w) => w.id === selectedBranchId)?.name || 'Filial';

  const handleQuickMoneySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetCb = cashboxes.find((c) => c.id === (qmCashboxId || cashboxes[0]?.id));
    if (!targetCb) {
      showError(new Error('Avval Moliya bo‘limida kassa yarating.'));
      return;
    }
    const num = Number(qmAmount);
    if (
      isNaN(num) ||
      (qmMode !== 'set_balance' && num <= 0) ||
      (qmMode === 'set_balance' && num < 0)
    ) {
      showError(new Error('To‘g‘ri summa kiriting.'));
      return;
    }

    setQmBusy(true);
    try {
      if (qmMode === 'set_balance') {
        await setCashboxBalanceAction({
          ownerId,
          cashbox: targetCb,
          newBalance: num,
          logDifference: true,
          note: qmNote.trim() || 'Kassa balansi kiritildi',
        });
        showSuccess(`${targetCb.name}: ${formatCurrency(num, targetCb.currency)}`);
      } else {
        await recordFinanceTransaction({
          ownerId,
          type: qmMode,
          category: qmCategory.trim() || (qmMode === 'income' ? 'Kirim' : 'Xarajat'),
          amount: num,
          cashbox: targetCb,
          usdRate,
          description: qmNote.trim() || qmCategory,
        });
        showSuccess(
          qmMode === 'income'
            ? `+${formatCurrency(num, targetCb.currency)}`
            : `-${formatCurrency(num, targetCb.currency)}`
        );
      }
      setQuickMoneyOpen(false);
      setQmAmount('');
      setQmNote('');
    } catch (err) {
      showError(err, 'Amalni saqlashda xatolik');
    } finally {
      setQmBusy(false);
    }
  };

  const exportDailyCsv = () => {
    const rows = [
      ['Chek', 'Mijoz', 'Jami summa', 'Naqd', 'Terminal', 'Click/Payme', 'Bank', 'Nasiya', 'Sana'],
      ...periodSales.map((s) => [
        s.receiptNumber,
        s.customerName,
        String(s.totalAmount),
        String(s.paidCash),
        String(s.paidCard),
        String(s.paidOnline),
        String(s.paidTransfer),
        String(s.debtAdded),
        formatDateTime(s.createdAt),
      ]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bito-hisobot-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Bito Blue + White Primary Balance & Sales Summary */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-slate-500">
            <span className="font-semibold text-blue-600">{activeBranchName}</span>
            <span aria-hidden="true"> · </span>
            <span className="font-mono">1$ = {formatUZS(usdRate)}</span>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl w-fit no-print">
            {(['today', '7d', '30d'] as const).map((p) => (
              <button
                key={p}
                onClick={() => setPeriod(p)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  period === p
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {p === 'today' ? 'Bugun' : p === '7d' ? '7 kun' : '30 kun'}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl bg-blue-600 text-white">
            <div className="flex items-center justify-between text-xs text-blue-100">
              <span>Bugungi savdo</span>
              <span className="font-mono">{todaySales.length} chek</span>
            </div>
            <p className="mt-1.5 text-2xl sm:text-3xl font-bold font-mono tabular-nums">
              {formatUZS(todayTotal)}
            </p>
            {!isCashier && (
              <p className="mt-1 text-xs text-blue-100 font-mono tabular-nums">
                Sof foyda: {formatUZS(dailyEstimatedProfit)}
              </p>
            )}
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Umumiy kassa</span>
              {!isCashier && (
                <button
                  onClick={() => {
                    setQmMode('set_balance');
                    setQuickMoneyOpen(true);
                  }}
                  className="text-blue-600 font-semibold hover:underline cursor-pointer"
                >
                  Tahrirlash
                </button>
              )}
            </div>
            <p className="mt-1.5 text-2xl sm:text-3xl font-bold text-slate-900 font-mono tabular-nums">
              {formatUZS(totalCashBalanceUzs)}
            </p>
            <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
              {cashboxes.length} ta kassa
              {totalUsdCash !== 0 ? ` · ${formatUSD(totalUsdCash)}` : ''}
            </p>
          </div>
        </div>

        {/* 4 Bito Quick Action Tiles */}
        <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2.5 no-print">
          <button
            onClick={() => onNavigate('pos')}
            className="min-h-[44px] flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            <ShoppingCart className="w-4 h-4 shrink-0" />
            <span>Sotish (POS)</span>
          </button>

          <button
            onClick={() => {
              if (isCashier) {
                onNavigate('crm');
              } else {
                setQmMode('income');
                setQmCategory('Kirim');
                setQuickMoneyOpen(true);
              }
            }}
            className="min-h-[44px] flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-semibold transition-colors cursor-pointer"
          >
            <Wallet className="w-4 h-4 shrink-0" />
            <span>{isCashier ? 'Mijozlar' : 'Kirim / Chiqim'}</span>
          </button>

          <button
            onClick={onOpenAddProduct}
            className="min-h-[44px] flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 text-xs font-semibold transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4 text-blue-600 shrink-0" />
            <span>Tovar qo‘shish</span>
          </button>

          <button
            onClick={() => onNavigate('warehouse')}
            className="min-h-[44px] flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 text-xs font-semibold transition-colors cursor-pointer"
          >
            <ClipboardCheck className="w-4 h-4 text-blue-600 shrink-0" />
            <span>Ombor</span>
          </button>
        </div>
      </div>

      {/* 4 Compact KPI Cards */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Davr savdosi</span>
            <ArrowUpRight className="w-4 h-4 text-blue-600" />
          </div>
          <p className="mt-1.5 text-lg sm:text-xl font-bold text-slate-900 font-mono tabular-nums truncate">
            {formatUZS(periodTotal)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 font-mono">{periodSales.length} ta chek</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Kirim / Chiqim</span>
            <Wallet className="w-4 h-4 text-blue-600" />
          </div>
          <p className="mt-1.5 text-lg sm:text-xl font-bold text-blue-700 font-mono tabular-nums truncate">
            {formatUZS(periodIncome)}
          </p>
          <p className="mt-1 text-[11px] text-rose-600 font-mono truncate">
            Chiqim: {formatUZS(periodExpense)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Nasiya qarzi</span>
            <ArrowDownRight className="w-4 h-4 text-blue-600" />
          </div>
          <p className="mt-1.5 text-lg sm:text-xl font-bold text-slate-900 font-mono tabular-nums truncate">
            {formatUZS(totalDebt)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {customers.filter((c) => c.debtBalance > 0).length} ta qarzdor
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{isCashier ? 'Tovarlar' : 'Ombor qiymati'}</span>
            {isCashier ? (
              <Boxes className="w-4 h-4 text-blue-600" />
            ) : (
              <AlertTriangle
                className={`w-4 h-4 ${
                  lowStockProducts.length > 0 ? 'text-amber-600' : 'text-slate-400'
                }`}
              />
            )}
          </div>
          <p className="mt-1.5 text-lg sm:text-xl font-bold text-slate-900 font-mono tabular-nums truncate">
            {isCashier ? (
              <span className="inline-flex items-center gap-1 text-xs font-normal text-slate-500">
                <Lock className="w-3.5 h-3.5" /> Yopiq
              </span>
            ) : (
              formatUZS(inventoryValue)
            )}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {branchProducts.length} xil · {lowStockProducts.length} kam qoldi
          </p>
        </div>
      </div>

      {/* Bito Blue Chart + Expenses Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm sm:text-base font-semibold text-slate-900">
                Kirim va chiqim (7 kun)
              </h2>
              <p className="text-xs text-slate-500 tabular-nums">
                {formatUZS(periodIncome)} / {formatUZS(periodExpense)}
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs text-slate-600">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 inline-block" />
                Kirim
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-slate-300 inline-block" />
                Chiqim
              </span>
            </div>
          </div>

          <div className="mt-5 h-48 flex items-end justify-between gap-2 sm:gap-4 border-b border-slate-200 pb-2">
            {chartDays.map((day) => {
              const incH =
                day.income > 0 ? Math.max(8, Math.round((day.income / maxChartVal) * 150)) : 4;
              const expH =
                day.expense > 0 ? Math.max(8, Math.round((day.expense / maxChartVal) * 150)) : 4;
              return (
                <div
                  key={day.label}
                  className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end"
                >
                  <div className="w-full flex items-end justify-center gap-1 h-40">
                    <div
                      title={`Kirim: ${formatUZS(day.income)}`}
                      style={{ height: `${incH}px` }}
                      className={`w-3 sm:w-5 rounded-t-sm transition-all ${
                        day.income > 0 ? 'bg-blue-600' : 'bg-blue-100'
                      }`}
                    />
                    <div
                      title={`Chiqim: ${formatUZS(day.expense)}`}
                      style={{ height: `${expH}px` }}
                      className={`w-3 sm:w-5 rounded-t-sm transition-all ${
                        day.expense > 0 ? 'bg-rose-500' : 'bg-slate-200'
                      }`}
                    />
                  </div>
                  <span className="text-[10px] font-mono text-slate-500 tabular-nums">
                    {day.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="text-sm sm:text-base font-semibold text-slate-900">
                Pul qayerga ketayabdi?
              </h2>
              {!isCashier && (
                <button
                  onClick={() => onNavigate('finance')}
                  className="text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
                >
                  Kassalar
                </button>
              )}
            </div>

            {expenseCategories.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400">
                Xarajatlar kiritilmagan (0 so&apos;m)
              </div>
            ) : (
              <div className="mt-4 space-y-3.5">
                {expenseCategories.slice(0, 5).map((item) => {
                  const pct =
                    periodExpense > 0 ? Math.round((item.amount / periodExpense) * 100) : 0;
                  return (
                    <div key={item.category}>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-800 truncate max-w-[60%]">
                          {item.category}
                        </span>
                        <span className="font-mono tabular-nums text-slate-700">
                          {formatUZS(item.amount)} ({pct}%)
                        </span>
                      </div>
                      <div className="mt-1 h-2 w-full bg-blue-50 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-blue-600 rounded-full"
                          style={{ width: `${Math.max(4, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="text-slate-500">Jami chiqim:</span>
            <span className="font-mono font-semibold text-rose-600 tabular-nums">
              {formatUZS(periodExpense)}
            </span>
          </div>
        </div>
      </div>

      {/* Daily Payment Breakdown + Top Products */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="text-sm sm:text-base font-semibold text-slate-900">Bugungi to‘lovlar</h2>
            <div className="flex items-center gap-1.5 no-print">
              <button
                onClick={exportDailyCsv}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV</span>
              </button>
              <button
                onClick={() => window.print()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Chop</span>
              </button>
            </div>
          </div>

          <div className="divide-y divide-slate-100 text-xs sm:text-sm">
            <div className="py-2 flex justify-between">
              <span className="text-slate-600">Naqd</span>
              <span className="font-mono tabular-nums font-medium">{formatUZS(dailyCash)}</span>
            </div>
            <div className="py-2 flex justify-between">
              <span className="text-slate-600">Terminal (Uzcard / Humo)</span>
              <span className="font-mono tabular-nums font-medium">{formatUZS(dailyCard)}</span>
            </div>
            <div className="py-2 flex justify-between">
              <span className="text-slate-600">Click / Payme / Uzum</span>
              <span className="font-mono tabular-nums font-medium">{formatUZS(dailyOnline)}</span>
            </div>
            <div className="py-2 flex justify-between">
              <span className="text-slate-600">Bank o‘tkazma</span>
              <span className="font-mono tabular-nums font-medium">{formatUZS(dailyTransfer)}</span>
            </div>
            <div className="py-2 flex justify-between">
              <span className="text-slate-600">Nasiya</span>
              <span className="font-mono tabular-nums font-medium text-amber-700">
                {formatUZS(dailyDebt)}
              </span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm sm:text-base font-semibold text-slate-900">
              Top sotilgan tovarlar
            </h2>
            <button
              onClick={() => onNavigate('reports')}
              className="text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
            >
              Hisobotlar
            </button>
          </div>
          {topProducts.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              Hozircha savdo yo‘q (0 so&apos;m)
            </div>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {topProducts.map((tp, idx) => (
                <div key={idx} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0 flex items-center gap-2.5">
                    <span className="w-5 h-5 rounded-md bg-blue-50 text-blue-700 font-mono font-bold flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">{tp.name}</p>
                      <p className="text-[11px] font-mono text-slate-500">
                        {tp.qty} {tp.unit}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono font-semibold text-blue-700 tabular-nums shrink-0">
                    {formatUZS(tp.revenue)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent Receipts + Low Stock */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm sm:text-base font-semibold text-slate-900">Oxirgi savdolar</h2>
            <button
              onClick={() => onNavigate('pos')}
              className="text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
            >
              Kassa (POS)
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 font-medium">Chek</th>
                  <th className="py-2 font-medium">Mijoz</th>
                  <th className="py-2 font-medium text-right">Summa</th>
                  <th className="py-2 font-medium text-right">Holat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {branchSales.slice(0, 5).map((s) => (
                  <tr key={s.id}>
                    <td className="py-2.5 font-mono font-medium text-slate-900">
                      {s.receiptNumber}
                    </td>
                    <td className="py-2.5 text-slate-700 truncate max-w-[140px]">
                      {s.customerName}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums font-medium text-slate-900">
                      {formatUZS(s.totalAmount)}
                    </td>
                    <td className="py-2.5 text-right">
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
                  </tr>
                ))}
                {branchSales.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-400">
                      Savdo cheklari yo‘q
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm sm:text-base font-semibold text-slate-900">
              Kam qolgan tovarlar
            </h2>
            <button
              onClick={() => onNavigate('warehouse')}
              className="text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
            >
              Ombor
            </button>
          </div>
          {lowStockProducts.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              {products.length === 0 ? (
                <button
                  onClick={onOpenAddProduct}
                  className="text-blue-600 font-semibold hover:underline cursor-pointer"
                >
                  + Birinchi tovarni qo‘shish
                </button>
              ) : (
                'Barcha tovarlar zaxirasi yetarli'
              )}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {lowStockProducts.slice(0, 5).map((p) => (
                <div key={p.id} className="py-2.5 flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-900 truncate">{p.name}</span>
                  <span className="font-mono tabular-nums text-rose-600 font-semibold shrink-0">
                    {formatQty(p.stockQty, p.unit)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Quick Kirim / Chiqim / Balance Modal */}
      {quickMoneyOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleQuickMoneySubmit}
            className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">Kirim / Chiqim</h3>
              <button
                type="button"
                onClick={() => setQuickMoneyOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setQmMode('income');
                  setQmCategory('Kirim');
                }}
                className={`py-2 text-xs font-semibold rounded-lg cursor-pointer ${
                  qmMode === 'income' ? 'bg-blue-600 text-white' : 'text-slate-600'
                }`}
              >
                + Kirim
              </button>
              <button
                type="button"
                onClick={() => {
                  setQmMode('expense');
                  setQmCategory('Xarajat');
                }}
                className={`py-2 text-xs font-semibold rounded-lg cursor-pointer ${
                  qmMode === 'expense' ? 'bg-rose-600 text-white' : 'text-slate-600'
                }`}
              >
                - Chiqim
              </button>
              <button
                type="button"
                onClick={() => setQmMode('set_balance')}
                className={`py-2 text-xs font-semibold rounded-lg cursor-pointer ${
                  qmMode === 'set_balance' ? 'bg-slate-900 text-white' : 'text-slate-600'
                }`}
              >
                Balans
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Kassa</label>
              <select
                value={qmCashboxId}
                onChange={(e) => setQmCashboxId(e.target.value)}
                className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm bg-white"
              >
                {cashboxes.map((cb) => (
                  <option key={cb.id} value={cb.id}>
                    {cb.name} ({formatCurrency(cb.balance, cb.currency)})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {qmMode === 'set_balance' ? 'Yangi balans' : 'Summa'}
              </label>
              <input
                type="number"
                required
                min={qmMode === 'set_balance' ? '0' : '1'}
                step="any"
                autoFocus
                value={qmAmount}
                onChange={(e) => setQmAmount(e.target.value)}
                placeholder="0"
                className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm font-mono focus:outline-none focus:border-blue-600"
              />
            </div>

            {qmMode !== 'set_balance' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Sabab</label>
                <input
                  type="text"
                  value={qmCategory}
                  onChange={(e) => setQmCategory(e.target.value)}
                  placeholder="Masalan: Yuk tushirish, Ijara..."
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Izoh</label>
              <input
                type="text"
                value={qmNote}
                onChange={(e) => setQmNote(e.target.value)}
                placeholder="Ixtiyoriy..."
                className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm"
              />
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="submit"
                disabled={qmBusy}
                className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold rounded-xl cursor-pointer"
              >
                {qmBusy ? 'Saqlanmoqda...' : 'Saqlash'}
              </button>
              <button
                type="button"
                onClick={() => setQuickMoneyOpen(false)}
                className="px-4 py-2.5 border border-slate-200 text-slate-700 text-xs font-medium rounded-xl hover:bg-slate-50 cursor-pointer"
              >
                Bekor
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
