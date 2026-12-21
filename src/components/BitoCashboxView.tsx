import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  MoreVertical,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { dataSetDoc, tsNow } from '../services/dataClient';
import {
  deleteTransactionAction,
  recordFinanceTransaction,
  setCashboxBalanceAction,
} from '../services/erpActions';
import {
  Cashbox,
  createId,
  formatCurrency,
  formatUZS,
  toDateObj,
  Transaction,
} from '../types';
import { useToast } from './ToastContext';

interface BitoCashboxViewProps {
  ownerId: string;
  userName: string;
  usdRate: number;
  cashboxes: Cashbox[];
  transactions: Transaction[];
  onBack: () => void;
}

type CashTab = 'all' | 'income' | 'expense' | 'transfer';

function pad(n: number) {
  return String(n).padStart(2, '0');
}

function getDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function getTimeStr(d: Date): string {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function getCashboxTypeLabel(cb?: Cashbox): string {
  if (!cb) return 'Naqd';
  if (cb.type === 'terminal') return 'Terminal';
  if (cb.type === 'online') return 'Klik';
  if (cb.type === 'bank') return "Pul o'tkazish";
  return 'Naqd';
}

export const BitoCashboxView: React.FC<BitoCashboxViewProps> = ({
  ownerId,
  userName,
  usdRate,
  cashboxes,
  transactions,
  onBack,
}) => {
  const { showSuccess, showError } = useToast();
  const [selectedCbId, setSelectedCbId] = useState<string>('all');
  const [cbDropdownOpen, setCbDropdownOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<CashTab>('all');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [moreOpen, setMoreOpen] = useState(false);

  // Add Transaction Modal
  const [addModalOpen, setAddModalOpen] = useState(false);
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

  const activeCashbox = useMemo(
    () => (selectedCbId === 'all' ? undefined : cashboxes.find((c) => c.id === selectedCbId)),
    [selectedCbId, cashboxes]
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

  const headerLabel = activeCashbox ? activeCashbox.name : `Cashbox ${userName}`;

  const filteredTx = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return transactions.filter((t) => {
      if (selectedCbId !== 'all' && t.cashboxId !== selectedCbId && t.toCashboxId !== selectedCbId) {
        return false;
      }
      if (activeTab !== 'all' && t.type !== activeTab) return false;
      if (q) {
        const hit =
          t.category.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q) ||
          t.cashboxName.toLowerCase().includes(q) ||
          String(t.amount).includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [transactions, selectedCbId, activeTab, searchText]);

  const groupedByDate = useMemo(() => {
    const map = new Map<string, Transaction[]>();
    for (const tx of filteredTx) {
      const key = getDateKey(toDateObj(tx.createdAt));
      const arr = map.get(key) || [];
      arr.push(tx);
      map.set(key, arr);
    }
    return Array.from(map.entries()).sort((a, b) => (a[0] < b[0] ? 1 : -1));
  }, [filteredTx]);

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
        cashbox: fromCb,
        toCashbox: toCb,
        usdRate,
        description:
          formDesc.trim() ||
          (txType === 'transfer'
            ? `Kassadan kassaga pul o'tkazish`
            : txType === 'income'
            ? 'Kirim'
            : 'Xarajat'),
      });
      setAddModalOpen(false);
      setFormAmount('');
      setFormDesc('');
      showSuccess('Saqlandi');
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

  return (
    <div className="min-h-screen bg-[#F2F3F5] flex flex-col relative">
      {/* Electric Royal Blue Cashbox Header — Exact Screenshot 2 */}
      <header className="sticky top-0 z-30 bg-[#0A3EFF] text-white shadow-xs">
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
                placeholder="Tranzaksiya qidirish..."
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
                  className="flex items-center gap-1 text-[17px] font-semibold truncate cursor-pointer py-1"
                >
                  <span className="truncate max-w-[200px] sm:max-w-[320px]">{headerLabel}</span>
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

              <div className="flex items-center shrink-0 relative">
                <button
                  type="button"
                  onClick={() => setSearchOpen(true)}
                  aria-label="Qidirish"
                  className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-white/15 cursor-pointer"
                >
                  <Search className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => setMoreOpen((v) => !v)}
                  aria-label="Boshqa amallar"
                  className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-white/15 cursor-pointer"
                >
                  <MoreVertical className="w-5 h-5" />
                </button>

                {moreOpen && (
                  <div className="absolute right-0 top-12 w-48 bg-white text-slate-900 rounded-xl border border-slate-200 shadow-xl py-1.5 z-50 text-xs">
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
                      Yangi kassa qo'shish
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMoreOpen(false);
                        window.print();
                      }}
                      className="w-full px-4 py-2.5 text-left hover:bg-slate-50 cursor-pointer"
                    >
                      Chop etish
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Exact 4 Tabs: Hammasi | Kirim | Xarajat | Ayirboshlash */}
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
                className={`py-3 text-center transition-colors relative cursor-pointer ${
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

      {/* Date-grouped Cashbox List — Exact Screenshot 2 */}
      <div className="flex-1 pb-24">
        {/* Subtle current balance strip */}
        <div className="px-4 py-2.5 bg-white border-b border-slate-200 flex items-center justify-between text-xs">
          <span className="text-slate-500">
            {activeCashbox ? activeCashbox.name : 'Umumiy kassa balansi'}:
          </span>
          <span className="font-mono font-bold text-[#0A3EFF]">
            {activeCashbox
              ? formatCurrency(activeCashbox.balance, activeCashbox.currency)
              : formatUZS(totalBalanceUzs)}
          </span>
        </div>

        {groupedByDate.length === 0 ? (
          <div className="py-16 text-center text-sm text-slate-400">
            Operatsiyalar yo'q (0 so'm)
          </div>
        ) : (
          groupedByDate.map(([dateKey, items]) => (
            <div key={dateKey}>
              <div className="px-4 pt-4 pb-2 text-[13px] font-bold text-[#1442E6]">{dateKey}</div>
              <div className="bg-white border-y border-slate-200 divide-y divide-slate-200">
                {items.map((tx, idx) => {
                  const cb = cashboxes.find((c) => c.id === tx.cashboxId);
                  const txNum = tx.referenceId || `${17000 + filteredTx.length - idx}`;
                  const typeLabel =
                    tx.type === 'income'
                      ? 'Kirim'
                      : tx.type === 'expense'
                      ? 'Xarajat'
                      : 'Ayirboshlash';
                  const amountColor =
                    tx.type === 'income'
                      ? 'text-emerald-600'
                      : tx.type === 'expense'
                      ? 'text-rose-600'
                      : 'text-slate-800';
                  const cornerColor =
                    tx.type === 'income' ? 'border-t-emerald-500' : 'border-t-emerald-500';
                  const formattedNum = new Intl.NumberFormat('en-US').format(Math.round(tx.amount));

                  return (
                    <div
                      key={tx.id}
                      className="relative px-4 py-3.5 flex flex-col gap-1 hover:bg-slate-50/70"
                    >
                      {/* Corner status triangle like Screenshot 2 */}
                      <span
                        aria-hidden="true"
                        className={`absolute top-0 left-0 w-0 h-0 border-t-[16px] border-r-[16px] ${cornerColor} border-r-transparent`}
                      />
                      <div className="flex items-center justify-between text-[13px] pl-1">
                        <span className="text-[#1442E6] font-medium">№ {txNum.slice(-6)}</span>
                        <span className="text-emerald-600 font-medium">Bajarilgan</span>
                      </div>
                      <div className="flex items-center justify-between gap-3 pl-1">
                        <span className="text-[15px] text-slate-900 truncate">
                          {tx.description || tx.category}
                        </span>
                        <span className="text-[14px] font-medium shrink-0 whitespace-nowrap">
                          <span className={amountColor}>so'm {formattedNum}</span>
                          <span className="text-slate-300 mx-1">|</span>
                          <span className="text-slate-800">{getCashboxTypeLabel(cb)}</span>
                        </span>
                      </div>
                      <div className="flex items-center justify-between pl-1 pt-0.5">
                        <button
                          type="button"
                          onClick={() => handleDeleteTx(tx)}
                          disabled={busy}
                          className="text-slate-300 hover:text-rose-600 cursor-pointer"
                          aria-label="O'chirish"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                        <span className="text-[12px] text-slate-400">
                          {typeLabel} · {getTimeStr(toDateObj(tx.createdAt))}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Floating Blue + Button — Exact Screenshot 2 */}
      <button
        type="button"
        onClick={() => {
          setTxType(activeTab === 'all' ? 'expense' : activeTab);
          if (!formCbId && cashboxes[0]?.id) setFormCbId(cashboxes[0].id);
          setAddModalOpen(true);
        }}
        aria-label="Yangi operatsiya"
        className="fixed right-5 bottom-6 z-30 w-14 h-14 rounded-2xl bg-[#0A3EFF] hover:bg-[#0832D6] text-white shadow-lg flex items-center justify-center cursor-pointer transition-transform active:scale-95"
      >
        <Plus className="w-7 h-7 stroke-[2.2]" />
      </button>

      {/* Add Transaction Modal */}
      {addModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleSaveTx}
            className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4 border border-slate-200"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Yangi kassa amali</h3>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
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
                <option value="online">Klik / Payme</option>
                <option value="bank">Bank</option>
              </select>
              <select
                value={cbCurrency}
                onChange={(e) => setCbCurrency(e.target.value as 'UZS' | 'USD')}
                className="px-3 py-2.5 border border-slate-200 rounded-xl text-sm bg-white"
              >
                <option value="UZS">So'm</option>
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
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
    </div>
  );
};
