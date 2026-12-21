import React from 'react';
import { Download, Lock, Printer } from 'lucide-react';
import {
  AccessRole,
  formatDateTime,
  formatUZS,
  Product,
  Production,
  Sale,
  SupplyOrder,
  Transaction,
} from '../../types';

interface ReportsModuleProps {
  accessRole: AccessRole;
  sales: Sale[];
  transactions: Transaction[];
  products: Product[];
  productions: Production[];
  supplyOrders: SupplyOrder[];
}

export const ReportsModule: React.FC<ReportsModuleProps> = ({
  accessRole,
  sales,
  transactions,
  products,
  productions,
  supplyOrders,
}) => {
  const isCashier = accessRole === 'kassir';

  const activeSales = sales.filter((s) => s.status !== 'returned');
  const totalRevenue = activeSales.reduce((a, s) => a + s.totalAmount, 0);
  const totalCOGS = activeSales.reduce(
    (sum, s) => sum + s.items.reduce((isum, it) => isum + it.costPrice * it.qty, 0),
    0
  );
  const grossProfit = totalRevenue - totalCOGS;
  const totalOpExpenses = transactions
    .filter((t) => t.type === 'expense')
    .reduce((a, t) => a + t.amount, 0);
  const prodLabor = productions.reduce((a, p) => a + p.laborCost, 0);
  const deliveryFees = supplyOrders.reduce((a, o) => a + o.deliveryFee, 0);
  const netProfit = grossProfit - totalOpExpenses - prodLabor - deliveryFees;

  const inventoryCostVal = products.reduce((a, p) => a + p.stockQty * p.costPrice, 0);
  const inventorySaleVal = products.reduce((a, p) => a + p.stockQty * p.salePrice, 0);

  const exportSalesCsv = () => {
    const rows = [
      ['Chek', 'Mijoz', 'Jami', 'Naqd', 'Terminal', 'Click/Payme', 'Bank', 'Nasiya', 'Sana'],
      ...activeSales.map((s) => [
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
    a.download = `bito-savdo-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Hisobotlar</h1>
          <p className="text-xs text-slate-500 mt-0.5">Foyda va zarar (P&amp;L) · Ombor bahosi</p>
        </div>
        <div className="flex items-center gap-2 no-print">
          <button
            onClick={exportSalesCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-xl cursor-pointer"
          >
            <Download className="w-4 h-4 text-blue-600" />
            <span>CSV Eksport</span>
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Chop etish</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
          <h2 className="text-base font-semibold text-slate-900">Foyda va zarar (P&amp;L)</h2>
          {isCashier ? (
            <div className="py-10 text-center space-y-2 text-xs text-slate-500">
              <Lock className="w-6 h-6 text-blue-600 mx-auto" />
              <p>Kassir rejimida sof foyda hisobotlari yopilgan.</p>
            </div>
          ) : (
            <div className="mt-4 divide-y divide-slate-100 text-sm">
              <div className="py-3 flex justify-between">
                <span className="text-slate-600">Savdo tushumi ({activeSales.length} chek)</span>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {formatUZS(totalRevenue)}
                </span>
              </div>
              <div className="py-3 flex justify-between">
                <span className="text-slate-600">Tovar tannarxi</span>
                <span className="font-mono tabular-nums text-rose-600">
                  -{formatUZS(totalCOGS)}
                </span>
              </div>
              <div className="py-3 flex justify-between font-medium">
                <span className="text-slate-800">Yalpi foyda</span>
                <span className="font-mono tabular-nums text-blue-700">
                  {formatUZS(grossProfit)}
                </span>
              </div>
              <div className="py-3 flex justify-between">
                <span className="text-slate-600">Operatsion xarajatlar</span>
                <span className="font-mono tabular-nums text-rose-600">
                  -{formatUZS(totalOpExpenses)}
                </span>
              </div>
              <div className="py-3 flex justify-between">
                <span className="text-slate-600">Ishlab chiqarish xarajati</span>
                <span className="font-mono tabular-nums text-rose-600">
                  -{formatUZS(prodLabor)}
                </span>
              </div>
              <div className="py-3 flex justify-between">
                <span className="text-slate-600">Yetkazib berish</span>
                <span className="font-mono tabular-nums text-rose-600">
                  -{formatUZS(deliveryFees)}
                </span>
              </div>
              <div className="pt-4 flex justify-between text-base font-bold">
                <span className="text-slate-900">Sof foyda</span>
                <span
                  className={`font-mono tabular-nums ${
                    netProfit >= 0 ? 'text-blue-700' : 'text-rose-600'
                  }`}
                >
                  {formatUZS(netProfit)}
                </span>
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-3 h-fit">
          <h2 className="text-base font-semibold text-slate-900">Ombor bahosi</h2>
          {isCashier ? (
            <p className="py-6 text-center text-xs text-slate-500">
              Admin yoki Menejer rejimida ko‘rinadi.
            </p>
          ) : (
            <div className="space-y-3 text-sm">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-xs text-slate-500">Tannarx bo‘yicha</p>
                <p className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
                  {formatUZS(inventoryCostVal)}
                </p>
              </div>
              <div className="p-4 rounded-xl bg-blue-50 border border-blue-200">
                <p className="text-xs text-blue-700">Sotuv narxi bo‘yicha</p>
                <p className="mt-1 text-xl font-bold font-mono tabular-nums text-blue-800">
                  {formatUZS(inventorySaleVal)}
                </p>
              </div>
              <div className="flex justify-between text-xs text-slate-600 pt-1">
                <span>Kutilayotgan foyda:</span>
                <span className="font-mono font-semibold text-blue-700">
                  +{formatUZS(inventorySaleVal - inventoryCostVal)}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
