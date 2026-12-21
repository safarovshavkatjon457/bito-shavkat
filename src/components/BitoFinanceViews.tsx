import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { dataUpdateDoc, tsNow } from '../services/dataClient';
import { recordFinanceTransaction } from '../services/erpActions';
import {
  Cashbox,
  Customer,
  formatCurrency,
  formatDateTime,
  formatUZS,
  Sale,
  Supplier,
  toDateObj,
  Transaction,
  UserProfile,
} from '../types';
import { useToast } from './ToastContext';

interface BitoFinanceViewsProps {
  subItemId: string;
  searchQuery: string;
  ownerId: string;
  profile: UserProfile | null;
  usdRate: number;
  cashboxes: Cashbox[];
  transactions: Transaction[];
  sales: Sale[];
  customers: Customer[];
  suppliers: Supplier[];
  triggerAddNonce: number;
}

interface LocalNamedItem {
  id: string;
  name: string;
  kind?: 'income' | 'expense';
  subtitle?: string;
  amount?: number;
  date?: string;
  party?: string;
  status?: 'Faol' | 'Yopilgan';
}

function pad(n: number) {
  return String(n).padStart(2, '0');
}

function formatBitoTimestamp(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(
    d.getMinutes()
  )}`;
}

function loadLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw) as T;
  } catch {
    // ignore
  }
  return fallback;
}

export const BitoFinanceViews: React.FC<BitoFinanceViewsProps> = ({
  subItemId,
  searchQuery,
  ownerId,
  profile,
  usdRate,
  cashboxes,
  transactions,
  sales,
  customers,
  suppliers,
  triggerAddNonce,
}) => {
  const { showSuccess, showError } = useToast();
  const q = searchQuery.trim().toLowerCase();

  // Currency edit modal (Screenshot 5: Valyutalar)
  const [editUsdOpen, setEditUsdOpen] = useState(false);
  const [usdInput, setUsdInput] = useState(String(usdRate));
  const [busy, setBusy] = useState(false);

  // Tax rate edit modal
  const [editTaxOpen, setEditTaxOpen] = useState(false);
  const [taxInput, setTaxInput] = useState(String(profile?.taxRate ?? 0));

  // Local persisted Bito lists (per user)
  const txTypesKey = `bito_tx_types_${ownerId}`;
  const contractsKey = `bito_contracts_${ownerId}`;
  const [txTypes, setTxTypes] = useState<LocalNamedItem[]>(() =>
    loadLocal<LocalNamedItem[]>(txTypesKey, [
      { id: 'tt_1', name: 'Savdo tushumi', kind: 'income' },
      { id: 'tt_2', name: 'Xizmat haqi', kind: 'income' },
      { id: 'tt_3', name: 'Xomashyo xaridi', kind: 'expense' },
      { id: 'tt_4', name: 'Transport va yetkazib berish', kind: 'expense' },
      { id: 'tt_5', name: 'Xodimlar oylik maoshi', kind: 'expense' },
      { id: 'tt_6', name: 'Baza ijarasi va kommunal', kind: 'expense' },
      { id: 'tt_7', name: 'Soliq va bojxona', kind: 'expense' },
    ])
  );
  const [contracts, setContracts] = useState<LocalNamedItem[]>(() =>
    loadLocal<LocalNamedItem[]>(contractsKey, [])
  );

  // Add modals
  const [addTypeOpen, setAddTypeOpen] = useState(false);
  const [newTypeName, setNewTypeName] = useState('');
  const [newTypeKind, setNewTypeKind] = useState<'income' | 'expense'>('expense');

  const [addExpenseOpen, setAddExpenseOpen] = useState(false);
  const [expTitle, setExpTitle] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expCbId, setExpCbId] = useState(cashboxes[0]?.id || '');

  const [addContractOpen, setAddContractOpen] = useState(false);
  const [ctName, setCtName] = useState('');
  const [ctParty, setCtParty] = useState('');
  const [ctAmount, setCtAmount] = useState('');

  useEffect(() => {
    setUsdInput(String(usdRate));
  }, [usdRate]);

  useEffect(() => {
    setTaxInput(String(profile?.taxRate ?? 0));
  }, [profile?.taxRate]);

  useEffect(() => {
    if (!expCbId && cashboxes[0]?.id) setExpCbId(cashboxes[0].id);
  }, [cashboxes, expCbId]);

  useEffect(() => {
    if (triggerAddNonce <= 0) return;
    if (subItemId === 'fin_tranzaksiya_turlari') setAddTypeOpen(true);
    if (subItemId === 'fin_qoshimcha_xarajatlar') setAddExpenseOpen(true);
    if (subItemId === 'fin_shartnomalar') setAddContractOpen(true);
    if (subItemId === 'fin_soliqlar') setEditTaxOpen(true);
  }, [triggerAddNonce, subItemId]);

  const saveTxTypes = (next: LocalNamedItem[]) => {
    setTxTypes(next);
    try {
      localStorage.setItem(txTypesKey, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const saveContracts = (next: LocalNamedItem[]) => {
    setContracts(next);
    try {
      localStorage.setItem(contractsKey, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const updatedLabel = useMemo(() => {
    if (profile?.updatedAt) {
      return formatBitoTimestamp(toDateObj(profile.updatedAt));
    }
    return formatBitoTimestamp(new Date());
  }, [profile?.updatedAt]);

  const handleSaveUsd = async (e: React.FormEvent) => {
    e.preventDefault();
    const next = Math.max(1000, Number(usdInput) || 12850);
    setBusy(true);
    try {
      await dataUpdateDoc('users', ownerId, {
        usdRate: next,
        updatedAt: tsNow(),
      });
      setEditUsdOpen(false);
      showSuccess(`Dollar kursi yangilandi: 1 USD = ${formatUZS(next)}`);
    } catch (err) {
      showError(err, 'Kursni saqlashda xatolik');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveTax = async (e: React.FormEvent) => {
    e.preventDefault();
    const next = Math.min(30, Math.max(0, Number(taxInput) || 0));
    setBusy(true);
    try {
      await dataUpdateDoc('users', ownerId, {
        taxRate: next,
        updatedAt: tsNow(),
      });
      setEditTaxOpen(false);
      showSuccess(`Soliq stavkasi yangilandi: ${next}%`);
    } catch (err) {
      showError(err, 'Soliq stavkasini saqlashda xatolik');
    } finally {
      setBusy(false);
    }
  };

  const handleAddExtraExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const cb = cashboxes.find((c) => c.id === (expCbId || cashboxes[0]?.id));
    const amt = Number(expAmount);
    if (!cb || !amt || amt <= 0) {
      showError(new Error("To'g'ri kassa va summa kiriting."));
      return;
    }
    setBusy(true);
    try {
      await recordFinanceTransaction({
        ownerId,
        type: 'expense',
        category: "Qo'shimcha xarajat",
        amount: amt,
        cashbox: cb,
        usdRate,
        description: expTitle.trim() || "Qo'shimcha xarajat",
      });
      setAddExpenseOpen(false);
      setExpTitle('');
      setExpAmount('');
      showSuccess("Qo'shimcha xarajat saqlandi.");
    } catch (err) {
      showError(err, 'Xarajatni saqlashda xatolik');
    } finally {
      setBusy(false);
    }
  };

  // === 1. VALYUTALAR — Exact match to Screenshot 5! ===
  if (subItemId === 'fin_valyutalar') {
    const currencies = [
      {
        id: 'usd',
        title: 'Dollar',
        subtitle: `Yangilangan: ${updatedLabel}`,
        meta: `1 USD = ${formatUZS(usdRate)}`,
        editable: true,
      },
      {
        id: 'uzs',
        title: "So'm",
        subtitle: `Yangilangan: ${updatedLabel}`,
        meta: 'Asosiy valyuta',
        editable: false,
      },
    ].filter((c) => !q || c.title.toLowerCase().includes(q) || c.meta.toLowerCase().includes(q));

    return (
      <div className="bg-white border-b border-slate-200 divide-y divide-slate-200">
        {currencies.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => {
              if (c.editable) {
                setUsdInput(String(usdRate));
                setEditUsdOpen(true);
              }
            }}
            className="w-full px-4 sm:px-6 py-4 flex items-center justify-between text-left hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <div>
              <p className="text-[16px] font-normal text-slate-900">{c.title}</p>
              <p className="text-[13px] text-slate-500 mt-0.5">{c.subtitle}</p>
            </div>
            <span className="text-xs font-mono font-medium text-[#1442E6] shrink-0 ml-3">
              {c.meta}
            </span>
          </button>
        ))}

        {currencies.length === 0 && (
          <div className="py-12 text-center text-sm text-slate-400">Topilmadi</div>
        )}

        {editUsdOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
            <form
              onSubmit={handleSaveUsd}
              className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4 border border-slate-200"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900">Dollar kursini yangilash</h3>
                <button
                  type="button"
                  onClick={() => setEditUsdOpen(false)}
                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">1 USD necha so'm?</label>
                <input
                  type="number"
                  required
                  min="1000"
                  autoFocus
                  value={usdInput}
                  onChange={(e) => setUsdInput(e.target.value)}
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm font-mono focus:outline-none focus:border-[#0A3EFF]"
                />
              </div>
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
      </div>
    );
  }

  // === 2. HISOB-FAKTURA ===
  if (subItemId === 'fin_hisob_faktura') {
    const invoices = sales.filter(
      (s) =>
        !q ||
        s.receiptNumber.toLowerCase().includes(q) ||
        s.customerName.toLowerCase().includes(q)
    );
    return (
      <div className="bg-white border-b border-slate-200 divide-y divide-slate-200">
        {invoices.map((s) => (
          <div key={s.id} className="px-4 sm:px-6 py-4 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[15px] font-medium text-slate-900 truncate">
                Faktura #{s.receiptNumber} · {s.customerName}
              </p>
              <p className="text-[13px] text-slate-500 mt-0.5">
                {formatDateTime(s.createdAt)} · {s.status === 'returned' ? 'Qaytarilgan' : 'Yakunlangan'}
              </p>
            </div>
            <span className="text-sm font-mono font-semibold text-slate-900 shrink-0">
              {formatUZS(s.totalAmount)}
            </span>
          </div>
        ))}
        {invoices.length === 0 && (
          <div className="py-12 text-center text-sm text-slate-400">
            Hisob-fakturalar mavjud emas
          </div>
        )}
      </div>
    );
  }

  // === 3. SOLIQLAR ===
  if (subItemId === 'fin_soliqlar') {
    const activeSales = sales.filter((s) => s.status !== 'returned');
    const taxRate = profile?.taxRate ?? 0;
    const totalSalesSum = activeSales.reduce((a, s) => a + s.totalAmount, 0);
    const estTax = Math.round((totalSalesSum * taxRate) / 100);
    return (
      <div className="bg-white border-b border-slate-200 divide-y divide-slate-200">
        <button
          type="button"
          onClick={() => {
            setTaxInput(String(taxRate));
            setEditTaxOpen(true);
          }}
          className="w-full px-4 sm:px-6 py-4 flex items-center justify-between text-left hover:bg-slate-50 cursor-pointer"
        >
          <div>
            <p className="text-[16px] text-slate-900">QQS / Soliq stavkasi</p>
            <p className="text-[13px] text-slate-500 mt-0.5">Yangilangan: {updatedLabel}</p>
          </div>
          <span className="text-sm font-mono font-semibold text-[#1442E6]">{taxRate}%</span>
        </button>

        <div className="px-4 sm:px-6 py-4 flex items-center justify-between">
          <div>
            <p className="text-[15px] text-slate-900">Hisoblangan soliq summasi</p>
            <p className="text-[13px] text-slate-500 mt-0.5">
              Jami savdo: {formatUZS(totalSalesSum)}
            </p>
          </div>
          <span className="text-sm font-mono font-semibold text-slate-900">
            {formatUZS(estTax)}
          </span>
        </div>

        {editTaxOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
            <form
              onSubmit={handleSaveTax}
              className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4 border border-slate-200"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900">Soliq stavkasi (%)</h3>
                <button
                  type="button"
                  onClick={() => setEditTaxOpen(false)}
                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <input
                type="number"
                min="0"
                max="30"
                step="0.1"
                autoFocus
                value={taxInput}
                onChange={(e) => setTaxInput(e.target.value)}
                className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm font-mono"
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
      </div>
    );
  }

  // === 4. TRANZAKSIYA TURLARI ===
  if (subItemId === 'fin_tranzaksiya_turlari') {
    const filtered = txTypes.filter((t) => !q || t.name.toLowerCase().includes(q));
    return (
      <div className="bg-white border-b border-slate-200">
        <div className="divide-y divide-slate-200">
          {filtered.map((t) => (
            <div key={t.id} className="px-4 sm:px-6 py-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-[16px] text-slate-900">{t.name}</p>
                <p className="text-[13px] text-slate-500 mt-0.5">
                  {t.kind === 'income' ? 'Kirim turi' : 'Chiqim turi'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => saveTxTypes(txTypes.filter((x) => x.id !== t.id))}
                className="p-2 text-slate-400 hover:text-rose-600 cursor-pointer"
                aria-label="O'chirish"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>

        <div className="p-4">
          <button
            type="button"
            onClick={() => setAddTypeOpen(true)}
            className="w-full py-3 rounded-xl bg-[#E9EDFF] hover:bg-[#DCE3FF] text-[#1442E6] text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Yangi tur qo'shish</span>
          </button>
        </div>

        {addTypeOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newTypeName.trim()) return;
                saveTxTypes([
                  ...txTypes,
                  { id: `tt_${Date.now()}`, name: newTypeName.trim(), kind: newTypeKind },
                ]);
                setNewTypeName('');
                setAddTypeOpen(false);
                showSuccess("Tranzaksiya turi qo'shildi");
              }}
              className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4 border border-slate-200"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900">Yangi tranzaksiya turi</h3>
                <button
                  type="button"
                  onClick={() => setAddTypeOpen(false)}
                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <input
                type="text"
                required
                autoFocus
                placeholder="Masalan: Yoqilg'i xarajati"
                value={newTypeName}
                onChange={(e) => setNewTypeName(e.target.value)}
                className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm"
              />
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setNewTypeKind('income')}
                  className={`py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                    newTypeKind === 'income'
                      ? 'bg-[#0A3EFF] text-white'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  Kirim
                </button>
                <button
                  type="button"
                  onClick={() => setNewTypeKind('expense')}
                  className={`py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                    newTypeKind === 'expense'
                      ? 'bg-rose-600 text-white'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  Chiqim
                </button>
              </div>
              <button
                type="submit"
                className="w-full py-2.5 bg-[#0A3EFF] text-white text-sm font-semibold rounded-xl cursor-pointer"
              >
                Saqlash
              </button>
            </form>
          </div>
        )}
      </div>
    );
  }

  // === 5. QO'SHIMCHA XARAJATLAR ===
  if (subItemId === 'fin_qoshimcha_xarajatlar') {
    const expenses = transactions
      .filter((t) => t.type === 'expense')
      .filter(
        (t) =>
          !q ||
          t.category.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q)
      );

    return (
      <div className="bg-white border-b border-slate-200">
        <div className="divide-y divide-slate-200">
          {expenses.map((t) => (
            <div key={t.id} className="px-4 sm:px-6 py-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[15px] text-slate-900 truncate">{t.description || t.category}</p>
                <p className="text-[13px] text-slate-500 mt-0.5">
                  {t.cashboxName} · {formatDateTime(t.createdAt)}
                </p>
              </div>
              <span className="text-sm font-mono font-semibold text-rose-600 shrink-0">
                -{formatUZS(t.amount)}
              </span>
            </div>
          ))}
          {expenses.length === 0 && (
            <div className="py-12 text-center text-sm text-slate-400">
              Qo'shimcha xarajatlar kiritilmagan (0 so'm)
            </div>
          )}
        </div>

        <div className="p-4">
          <button
            type="button"
            onClick={() => setAddExpenseOpen(true)}
            className="w-full py-3 rounded-xl bg-[#E9EDFF] hover:bg-[#DCE3FF] text-[#1442E6] text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Xarajat qo'shish</span>
          </button>
        </div>

        {addExpenseOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
            <form
              onSubmit={handleAddExtraExpense}
              className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4 border border-slate-200"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900">Qo'shimcha xarajat</h3>
                <button
                  type="button"
                  onClick={() => setAddExpenseOpen(false)}
                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <input
                type="text"
                required
                autoFocus
                placeholder="Xarajat nomi (masalan: Yuk tushirish)"
                value={expTitle}
                onChange={(e) => setExpTitle(e.target.value)}
                className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm"
              />
              <input
                type="number"
                required
                min="1"
                placeholder="Summa"
                value={expAmount}
                onChange={(e) => setExpAmount(e.target.value)}
                className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm font-mono"
              />
              <select
                value={expCbId}
                onChange={(e) => setExpCbId(e.target.value)}
                className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm bg-white"
              >
                {cashboxes.map((cb) => (
                  <option key={cb.id} value={cb.id}>
                    {cb.name} ({formatCurrency(cb.balance, cb.currency)})
                  </option>
                ))}
              </select>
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
  }

  // === 6. SHARTNOMALAR ===
  if (subItemId === 'fin_shartnomalar') {
    const filtered = contracts.filter(
      (c) =>
        !q ||
        c.name.toLowerCase().includes(q) ||
        (c.party || '').toLowerCase().includes(q)
    );
    return (
      <div className="bg-white border-b border-slate-200">
        <div className="divide-y divide-slate-200">
          {filtered.map((c) => (
            <div key={c.id} className="px-4 sm:px-6 py-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[15px] text-slate-900 truncate">{c.name}</p>
                <p className="text-[13px] text-slate-500 mt-0.5">
                  {c.party || '—'} · {c.date}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-sm font-mono font-semibold text-slate-900">
                  {formatUZS(c.amount || 0)}
                </span>
                <button
                  type="button"
                  onClick={() => saveContracts(contracts.filter((x) => x.id !== c.id))}
                  className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
          {filtered.length === 0 && (
            <div className="py-12 text-center text-sm text-slate-400">
              Shartnomalar qo'shilmagan
            </div>
          )}
        </div>

        <div className="p-4">
          <button
            type="button"
            onClick={() => setAddContractOpen(true)}
            className="w-full py-3 rounded-xl bg-[#E9EDFF] hover:bg-[#DCE3FF] text-[#1442E6] text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Yangi shartnoma</span>
          </button>
        </div>

        {addContractOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!ctName.trim()) return;
                saveContracts([
                  {
                    id: `ct_${Date.now()}`,
                    name: ctName.trim(),
                    party: ctParty.trim(),
                    amount: Number(ctAmount) || 0,
                    date: formatBitoTimestamp(new Date()),
                    status: 'Faol',
                  },
                  ...contracts,
                ]);
                setCtName('');
                setCtParty('');
                setCtAmount('');
                setAddContractOpen(false);
                showSuccess('Shartnoma saqlandi');
              }}
              className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4 border border-slate-200"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900">Yangi shartnoma</h3>
                <button
                  type="button"
                  onClick={() => setAddContractOpen(false)}
                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <input
                type="text"
                required
                autoFocus
                placeholder="Shartnoma raqami / nomi"
                value={ctName}
                onChange={(e) => setCtName(e.target.value)}
                className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm"
              />
              <input
                type="text"
                placeholder="Mijoz yoki ta'minotchi"
                value={ctParty}
                onChange={(e) => setCtParty(e.target.value)}
                className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm"
              />
              <input
                type="number"
                min="0"
                placeholder="Summa (so'm)"
                value={ctAmount}
                onChange={(e) => setCtAmount(e.target.value)}
                className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm font-mono"
              />
              <button
                type="submit"
                className="w-full py-2.5 bg-[#0A3EFF] text-white text-sm font-semibold rounded-xl cursor-pointer"
              >
                Saqlash
              </button>
            </form>
          </div>
        )}
      </div>
    );
  }

  // === 7. 3-SHAXS BALANSI ===
  const rows = [
    ...customers.map((c) => ({
      id: c.id,
      name: c.name,
      role: 'Mijoz',
      balance: c.advanceBalance - c.debtBalance,
      sub: c.phone || c.address || 'Mijoz balansi',
    })),
    ...suppliers.map((s) => ({
      id: s.id,
      name: s.name,
      role: "Ta'minotchi",
      balance: -s.balanceOwed,
      sub: s.company || s.phone || "Ta'minotchi balansi",
    })),
  ].filter(
    (r) =>
      !q ||
      r.name.toLowerCase().includes(q) ||
      r.sub.toLowerCase().includes(q)
  );

  return (
    <div className="bg-white border-b border-slate-200 divide-y divide-slate-200">
      {rows.map((r) => (
        <div key={r.id} className="px-4 sm:px-6 py-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[15px] text-slate-900 truncate">
              {r.name} <span className="text-xs text-slate-400">· {r.role}</span>
            </p>
            <p className="text-[13px] text-slate-500 mt-0.5 truncate">{r.sub}</p>
          </div>
          <span
            className={`text-sm font-mono font-semibold shrink-0 ${
              r.balance < 0 ? 'text-rose-600' : r.balance > 0 ? 'text-emerald-600' : 'text-slate-500'
            }`}
          >
            {r.balance > 0 ? '+' : ''}
            {formatUZS(r.balance)}
          </span>
        </div>
      ))}
      {rows.length === 0 && (
        <div className="py-12 text-center text-sm text-slate-400">
          3-shaxslar balansi yo'q (0 so'm)
        </div>
      )}
    </div>
  );
};
