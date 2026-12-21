import React, { useEffect, useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  ArrowRightLeft,
  Download,
  Edit3,
  Lock,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Trash2,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { db } from '../../firebase';
import {
  deleteTransactionAction,
  recordFinanceTransaction,
  setCashboxBalanceAction,
  zeroCashboxesOnlyAction,
} from '../../services/erpActions';
import {
  AccessRole,
  Cashbox,
  createId,
  formatCurrency,
  formatDateTime,
  formatUSD,
  formatUZS,
  Transaction,
} from '../../types';
import { useToast } from '../ToastContext';

interface FinanceModuleProps {
  ownerId: string;
  accessRole: AccessRole;
  usdRate: number;
  cashboxes: Cashbox[];
  transactions: Transaction[];
}

const EXPENSE_CATEGORIES = [
  'Yog‘och va xomashyo xaridi',
  'Transport va yuk mashina',
  'Xodimlar oylik maoshi',
  'Baza ijarasi va kommunal',
  'Soliq va bojxona to‘lovlari',
  'Uskuna taʼmirlash va arra',
  'Boshqa xarajatlar',
];

const INCOME_CATEGORIES = [
  'Qo‘shimcha daromad',
  'Xizmat haqi (Arrakashlik / Yuklash)',
  'Investor / Taʼsischi kiritimi',
  'Boshqa kirim',
];

export const FinanceModule: React.FC<FinanceModuleProps> = ({
  ownerId,
  accessRole,
  usdRate,
  cashboxes,
  transactions,
}) => {
  const { showSuccess, showError } = useToast();
  const [txType, setTxType] = useState<'income' | 'expense' | 'transfer'>('expense');
  const [filterType, setFilterType] = useState<'all' | 'income' | 'expense' | 'transfer'>('all');
  const [cashboxId, setCashboxId] = useState(cashboxes[0]?.id || '');
  const [toCashboxId, setToCashboxId] = useState(cashboxes[1]?.id || cashboxes[0]?.id || '');
  const [category, setCategory] = useState(EXPENSE_CATEGORIES[0]);
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);

  const [rateInput, setRateInput] = useState(String(usdRate));
  const [rateSaved, setRateSaved] = useState(false);

  const [showAddCashbox, setShowAddCashbox] = useState(false);
  const [cbName, setCbName] = useState('');
  const [cbType, setCbType] = useState<Cashbox['type']>('naqd');
  const [cbCurrency, setCbCurrency] = useState<'UZS' | 'USD'>('UZS');
  const [cbBalance, setCbBalance] = useState('0');

  // Direct balance editing modal
  const [editingCashbox, setEditingCashbox] = useState<Cashbox | null>(null);
  const [editBalInput, setEditBalInput] = useState('0');
  const [editBalNote, setEditBalNote] = useState('');
  const [confirmZeroCashboxes, setConfirmZeroCashboxes] = useState(false);

  useEffect(() => {
    setRateInput(String(usdRate));
  }, [usdRate]);

  useEffect(() => {
    if (!cashboxId && cashboxes[0]?.id) setCashboxId(cashboxes[0].id);
    if (!toCashboxId && (cashboxes[1]?.id || cashboxes[0]?.id)) {
      setToCashboxId(cashboxes[1]?.id || cashboxes[0].id);
    }
  }, [cashboxes, cashboxId, toCashboxId]);

  const totalUzs = cashboxes
    .filter((c) => c.currency !== 'USD')
    .reduce((a, b) => a + b.balance, 0);
  const totalUsd = cashboxes
    .filter((c) => c.currency === 'USD')
    .reduce((a, b) => a + b.balance, 0);
  const totalBalanceInUzs = totalUzs + Math.round(totalUsd * usdRate);

  const totalIncome = transactions
    .filter((t) => t.type === 'income')
    .reduce((a, b) => a + b.amount, 0);
  const totalExpense = transactions
    .filter((t) => t.type === 'expense')
    .reduce((a, b) => a + b.amount, 0);

  const filteredTx = useMemo(() => {
    if (filterType === 'all') return transactions;
    return transactions.filter((t) => t.type === filterType);
  }, [transactions, filterType]);

  if (accessRole === 'kassir') {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
        <Lock className="w-8 h-8 text-blue-600 mx-auto" />
        <h2 className="text-base font-bold text-slate-900">
          Kassir rolida Moliya va Kassalar bo‘limi cheklangan
        </h2>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          Umumiy kassa balanslari, foyda va xarajatlarni ko‘rish uchun yuqori paneldan Admin yoki
          Menejer roliga o‘ting.
        </p>
      </div>
    );
  }

  const handleSaveRate = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextRate = Math.max(1000, Number(rateInput) || 12850);
    setBusy(true);
    try {
      await updateDoc(doc(db, 'users', ownerId), {
        usdRate: nextRate,
        updatedAt: serverTimestamp(),
      });
      setRateSaved(true);
      showSuccess(`USD kursi yangilandi: 1 USD = ${formatUZS(nextRate)}`);
      setTimeout(() => setRateSaved(false), 2000);
    } catch (err) {
      showError(err, 'Kursni saqlashda xatolik');
    } finally {
      setBusy(false);
    }
  };

  const handleTypeSwitch = (next: 'income' | 'expense' | 'transfer') => {
    setTxType(next);
    if (next === 'expense') setCategory(EXPENSE_CATEGORIES[0]);
    else if (next === 'income') setCategory(INCOME_CATEGORIES[0]);
    else setCategory('Kassalararo pul o‘tkazma');
  };

  const handleSubmitTx = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(amount) || 0;
    const fromCb = cashboxes.find((c) => c.id === (cashboxId || cashboxes[0]?.id));
    const toCb =
      txType === 'transfer'
        ? cashboxes.find((c) => c.id === (toCashboxId || cashboxes[1]?.id))
        : null;
    if (!fromCb || num <= 0) {
      showError(new Error('Kassa va 0 dan katta summani kiriting.'));
      return;
    }
    if (txType === 'transfer' && (!toCb || toCb.id === fromCb.id)) {
      showError(new Error('O‘tkazma uchun ikki xil kassa tanlang.'));
      return;
    }

    setBusy(true);
    try {
      await recordFinanceTransaction({
        ownerId,
        type: txType,
        category,
        amount: num,
        cashbox: fromCb,
        toCashbox: toCb,
        usdRate,
        description: description.trim() || category,
      });
      setAmount('');
      setDescription('');
      showSuccess('Moliyaviy operatsiya muvaffaqiyatli saqlandi.');
    } catch (err) {
      showError(err, 'Operatsiyani saqlashda xatolik');
    } finally {
      setBusy(false);
    }
  };

  const handleSetBalance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCashbox) return;
    const nextVal = Number(editBalInput);
    if (isNaN(nextVal) || nextVal < 0) {
      showError(new Error('Balans 0 yoki musbat son bo‘lishi kerak.'));
      return;
    }
    setBusy(true);
    try {
      await setCashboxBalanceAction({
        ownerId,
        cashbox: editingCashbox,
        newBalance: nextVal,
        logDifference: true,
        note: editBalNote.trim() || 'Kassa balansi qo‘lda kiritildi',
      });
      showSuccess(
        `"${editingCashbox.name}" balansi ${formatCurrency(nextVal, editingCashbox.currency)} ga o‘rnatildi.`
      );
      setEditingCashbox(null);
      setEditBalNote('');
    } catch (err) {
      showError(err, 'Kassa balansini saqlashda xatolik');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateCashbox = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cbName.trim()) return;
    setBusy(true);
    const id = createId('cb');
    try {
      await setDoc(doc(db, 'cashboxes', id), {
        ownerId,
        name: cbName.trim(),
        type: cbType,
        currency: cbCurrency,
        balance: Number(cbBalance) || 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setShowAddCashbox(false);
      setCbName('');
      setCbBalance('0');
      showSuccess('Yangi kassa yaratildi.');
    } catch (err) {
      showError(err, 'Kassa yaratishda xatolik');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteTx = async (tx: Transaction) => {
    setBusy(true);
    try {
      await deleteTransactionAction({ tx, cashboxes, usdRate });
      showSuccess('Operatsiya o‘chirildi va kassa balansi asl holiga qaytarildi.');
    } catch (err) {
      showError(err, 'Operatsiyani o‘chirishda xatolik');
    } finally {
      setBusy(false);
    }
  };

  const handleZeroAllCashboxes = async () => {
    setBusy(true);
    try {
      await zeroCashboxesOnlyAction(cashboxes);
      setConfirmZeroCashboxes(false);
      showSuccess('Barcha kassa balanslari 0 ga tushirildi.');
    } catch (err) {
      showError(err, 'Kassalarni 0 ga tushirishda xatolik');
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = () => {
    const rows = [
      ['Turi', 'Kategoriya', 'Kassa', 'Summa', 'Izoh', 'Sana'],
      ...filteredTx.map((t) => [
        t.type,
        t.category,
        t.cashboxName,
        String(t.amount),
        t.description,
        formatDateTime(t.createdAt),
      ]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `moliya-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const selectedFromCb = cashboxes.find((c) => c.id === (cashboxId || cashboxes[0]?.id));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl lg:text-2xl font-bold text-slate-900">Moliya va Kassalar</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Kassa balanslarini kiritish (UZS / USD) · Kirim-chiqim nazorati · Kassalararo o‘tkazma
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <form
            onSubmit={handleSaveRate}
            className="flex items-center gap-2 bg-white border border-slate-200 rounded-lg px-3 py-1.5"
          >
            <span className="text-xs text-slate-500 font-medium">1 USD =</span>
            <input
              type="number"
              value={rateInput}
              onChange={(e) => setRateInput(e.target.value)}
              className="w-20 text-xs font-mono font-semibold text-slate-900 focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy}
              className="text-xs text-blue-600 hover:text-blue-700 font-semibold flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              <span>{rateSaved ? 'Saqlandi' : 'Kurs'}</span>
            </button>
          </form>

          <button
            onClick={() => setConfirmZeroCashboxes(true)}
            className="flex items-center gap-1.5 px-3 py-2 border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 text-blue-600" />
            <span>Kassalarni 0 qilish</span>
          </button>

          <button
            onClick={() => window.print()}
            className="flex items-center gap-1.5 px-3 py-2 border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 cursor-pointer no-print"
          >
            <Printer className="w-3.5 h-3.5 text-blue-600" />
            <span>X/Z Hisobot</span>
          </button>

          <button
            onClick={() => setShowAddCashbox(true)}
            className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Yangi kassa qo‘shish</span>
          </button>
        </div>
      </div>

      {/* Cashboxes Grid with Direct Balance Edit */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {cashboxes.map((cb) => (
          <div key={cb.id} className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="truncate font-medium">{cb.name}</span>
                <span className="uppercase font-mono text-[11px] text-blue-600 shrink-0 ml-1">
                  {cb.currency}
                </span>
              </div>
              <p className="mt-2 text-lg font-bold font-mono tabular-nums text-slate-900">
                {formatCurrency(cb.balance, cb.currency)}
              </p>
              {cb.currency === 'USD' && (
                <p className="mt-0.5 text-[11px] font-mono text-slate-500 tabular-nums">
                  ≈ {formatUZS(Math.round(cb.balance * usdRate))}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingCashbox(cb);
                setEditBalInput(String(cb.balance));
                setEditBalNote('');
              }}
              className="mt-3 pt-2 border-t border-slate-100 flex items-center gap-1.5 text-[11px] font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
            >
              <Edit3 className="w-3 h-3" />
              <span>Summa kiritish / tahrirlash</span>
            </button>
          </div>
        ))}
      </div>

      {/* Totals strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-500">Umumiy balans (So‘mga hisoblangan)</p>
            <p className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900">
              {formatUZS(totalBalanceInUzs)}
            </p>
            <p className="text-[11px] font-mono text-slate-500 tabular-nums">
              {formatUZS(totalUzs)} + {formatUSD(totalUsd)}
            </p>
          </div>
          <ArrowRightLeft className="w-5 h-5 text-blue-600" />
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-500">Jami kirimlar</p>
            <p className="mt-1 text-lg font-bold font-mono tabular-nums text-blue-700">
              +{formatUZS(totalIncome)}
            </p>
          </div>
          <TrendingUp className="w-5 h-5 text-blue-600" />
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-500">Jami chiqimlar</p>
            <p className="mt-1 text-lg font-bold font-mono tabular-nums text-rose-600">
              -{formatUZS(totalExpense)}
            </p>
          </div>
          <TrendingDown className="w-5 h-5 text-rose-500" />
        </div>
      </div>

      {/* Operation Form + Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleSubmitTx}
          className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4 h-fit"
        >
          <h2 className="text-base font-semibold text-slate-900">Yangi moliyaviy amal</h2>

          <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => handleTypeSwitch('expense')}
              className={`py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                txType === 'expense' ? 'bg-rose-600 text-white' : 'text-slate-600'
              }`}
            >
              Chiqim
            </button>
            <button
              type="button"
              onClick={() => handleTypeSwitch('income')}
              className={`py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                txType === 'income' ? 'bg-blue-600 text-white' : 'text-slate-600'
              }`}
            >
              Kirim
            </button>
            <button
              type="button"
              onClick={() => handleTypeSwitch('transfer')}
              className={`py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                txType === 'transfer' ? 'bg-slate-900 text-white' : 'text-slate-600'
              }`}
            >
              O‘tkazma
            </button>
          </div>

          <div>
            <label className="block text-xs text-slate-600 mb-1">
              {txType === 'transfer' ? 'Qaysi kassadan' : 'Kassa'}
            </label>
            <select
              value={cashboxId || cashboxes[0]?.id || ''}
              onChange={(e) => setCashboxId(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
            >
              {cashboxes.map((cb) => (
                <option key={cb.id} value={cb.id}>
                  {cb.name} ({formatCurrency(cb.balance, cb.currency)})
                </option>
              ))}
            </select>
          </div>

          {txType === 'transfer' && (
            <div>
              <label className="block text-xs text-slate-600 mb-1">
                Qaysi kassaga (UZS/USD avtomatik konvertatsiya)
              </label>
              <select
                value={toCashboxId || cashboxes[1]?.id || ''}
                onChange={(e) => setToCashboxId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
              >
                {cashboxes.map((cb) => (
                  <option key={cb.id} value={cb.id}>
                    {cb.name} ({cb.currency})
                  </option>
                ))}
              </select>
            </div>
          )}

          {txType !== 'transfer' && (
            <div>
              <label className="block text-xs text-slate-600 mb-1">Kategoriya</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
              >
                {(txType === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs text-slate-600 mb-1">
              Summa ({selectedFromCb?.currency === 'USD' ? 'USD $' : 'so‘m'})
            </label>
            <input
              type="number"
              required
              min="0.01"
              step="any"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono"
            />
          </div>

          <div>
            <label className="block text-xs text-slate-600 mb-1">Izoh (nima uchun?)</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Masalan: Yuk tushirish xizmati..."
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={busy || cashboxes.length === 0}
            className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg cursor-pointer"
          >
            {busy ? 'Saqlanmoqda...' : 'Operatsiyani saqlash'}
          </button>
        </form>

        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200">
              {[
                { id: 'all', label: 'Barchasi' },
                { id: 'income', label: 'Kirimlar' },
                { id: 'expense', label: 'Chiqimlar' },
                { id: 'transfer', label: 'O‘tkazmalar' },
              ].map((t) => (
                <button
                  key={t.id}
                  onClick={() => setFilterType(t.id as typeof filterType)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                    filterType === t.id ? 'bg-blue-600 text-white' : 'text-slate-600'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <button
              onClick={exportCsv}
              className="flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV yuklab olish</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 font-medium">Kategoriya / Izoh</th>
                  <th className="py-2.5 font-medium">Kassa</th>
                  <th className="py-2.5 font-medium">Sana</th>
                  <th className="py-2.5 font-medium text-right">Summa</th>
                  <th className="py-2.5 font-medium text-right no-print">Amal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTx.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50">
                    <td className="py-3 pr-3">
                      <div className="font-semibold text-slate-900">{t.category}</div>
                      <div className="text-[11px] text-slate-500">{t.description}</div>
                    </td>
                    <td className="py-3 text-slate-700">
                      {t.cashboxName}
                      {t.toCashboxName ? ` -> ${t.toCashboxName}` : ''}
                    </td>
                    <td className="py-3 font-mono tabular-nums text-slate-500">
                      {formatDateTime(t.createdAt)}
                    </td>
                    <td
                      className={`py-3 text-right font-mono tabular-nums font-semibold ${
                        t.type === 'income'
                          ? 'text-blue-700'
                          : t.type === 'expense'
                          ? 'text-rose-600'
                          : 'text-slate-800'
                      }`}
                    >
                      {t.type === 'income' ? '+' : t.type === 'expense' ? '-' : ''}
                      {formatUZS(t.amount)}
                    </td>
                    <td className="py-3 text-right no-print">
                      <button
                        type="button"
                        onClick={() => handleDeleteTx(t)}
                        disabled={busy}
                        title="O‘chirish va kassa balansini qaytarish"
                        className="p-1.5 border border-slate-200 rounded-md text-slate-500 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
                {filteredTx.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      0 so&apos;m — moliyaviy amallar qayd etilmagan.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Zero Cashboxes Confirmation Modal */}
      {confirmZeroCashboxes && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-sm w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Barcha kassalarni 0 qilish</h3>
              <button
                type="button"
                onClick={() => setConfirmZeroCashboxes(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Barcha {cashboxes.length} ta kassa balansi <strong>0 so‘m / $0</strong> holatiga
              tushiriladi. Keyin har bir kassa summasini o‘zingiz kiritishingiz mumkin.
            </p>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={handleZeroAllCashboxes}
                disabled={busy}
                className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                {busy ? 'Bajarilmoqda...' : 'Ha, 0 ga tushirish'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmZeroCashboxes(false)}
                className="px-4 py-2.5 border border-slate-200 text-slate-700 text-xs font-medium rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Bekor qilish
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Cashbox Balance Modal */}
      {editingCashbox && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleSetBalance}
            className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Kassa balansini kiritish: {editingCashbox.name}
              </h3>
              <button
                type="button"
                onClick={() => setEditingCashbox(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">
                Yangi balans ({editingCashbox.currency})
              </label>
              <input
                type="number"
                required
                min="0"
                step="any"
                autoFocus
                value={editBalInput}
                onChange={(e) => setEditBalInput(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono focus:outline-none focus:border-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Izoh (ixtiyoriy)</label>
              <input
                type="text"
                value={editBalNote}
                onChange={(e) => setEditBalNote(e.target.value)}
                placeholder="Boshlang‘ich qoldiq yoki tuzatish..."
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={busy}
                className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                {busy ? 'Saqlanmoqda...' : 'Balansni saqlash'}
              </button>
              <button
                type="button"
                onClick={() => setEditingCashbox(null)}
                className="px-4 py-2.5 border border-slate-200 text-slate-700 text-xs font-medium rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Bekor qilish
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Cashbox Modal */}
      {showAddCashbox && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleCreateCashbox}
            className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Yangi kassa qo‘shish</h3>
              <button
                type="button"
                onClick={() => setShowAddCashbox(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Kassa nomi</label>
              <input
                type="text"
                required
                value={cbName}
                onChange={(e) => setCbName(e.target.value)}
                placeholder="Masalan: Kassa #2 (Sergeli)"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-600 mb-1">Turi</label>
                <select
                  value={cbType}
                  onChange={(e) => setCbType(e.target.value as Cashbox['type'])}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
                >
                  <option value="naqd">Naqd kassa</option>
                  <option value="terminal">Plastik terminal</option>
                  <option value="online">Click / Payme / Uzum</option>
                  <option value="bank">Bank hisob raqami</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Valyuta</label>
                <select
                  value={cbCurrency}
                  onChange={(e) => setCbCurrency(e.target.value as 'UZS' | 'USD')}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
                >
                  <option value="UZS">So‘m (UZS)</option>
                  <option value="USD">Dollar (USD)</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Boshlang‘ich balans</label>
              <input
                type="number"
                value={cbBalance}
                onChange={(e) => setCbBalance(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              Saqlash
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
