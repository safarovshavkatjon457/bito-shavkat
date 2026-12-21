import React, { useEffect, useMemo, useState } from 'react';
import { Calendar, MessageSquare, Plus, Search, Tag, Wallet, X } from 'lucide-react';
import { dataSetDoc, dataUpdateDoc, tsNow } from '../../services/dataClient';
import { collectCustomerDebt } from '../../services/erpActions';
import {
  Cashbox,
  createId,
  Customer,
  formatDateTime,
  formatUZS,
  Installment,
  PromoCode,
  Sale,
} from '../../types';
import { useToast } from '../ToastContext';

interface CrmModuleProps {
  ownerId: string;
  customers: Customer[];
  sales: Sale[];
  cashboxes: Cashbox[];
  installments: Installment[];
  promoCodes: PromoCode[];
  initialTab?: 'customers' | 'installments' | 'loyalty';
}

export const CrmModule: React.FC<CrmModuleProps> = ({
  ownerId,
  customers,
  sales,
  cashboxes,
  installments,
  promoCodes,
  initialTab = 'customers',
}) => {
  const { showSuccess, showError } = useToast();
  const [subTab, setSubTab] = useState<'customers' | 'installments' | 'loyalty'>(initialTab);

  useEffect(() => {
    setSubTab(initialTab);
  }, [initialTab]);
  const [search, setSearch] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [payCustomer, setPayCustomer] = useState<Customer | null>(null);
  const [payInstallment, setPayInstallment] = useState<Installment | null>(null);
  const [historyCustomer, setHistoryCustomer] = useState<Customer | null>(null);

  // Add customer form
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [discount, setDiscount] = useState('0');
  const [cashback, setCashback] = useState('2');
  const [creditLimit, setCreditLimit] = useState('10000000');
  const [notes, setNotes] = useState('');

  // Debt payment form
  const [payAmount, setPayAmount] = useState('');
  const [payCashboxId, setPayCashboxId] = useState(cashboxes[0]?.id || '');
  const [payNote, setPayNote] = useState('');

  // Promo code form
  const [promoCodeInput, setPromoCodeInput] = useState('');
  const [promoPercent, setPromoPercent] = useState('5');

  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const uzsCb = cashboxes.find((c) => c.currency !== 'USD') || cashboxes[0];
    if (!payCashboxId && uzsCb?.id) {
      setPayCashboxId(uzsCb.id);
    }
  }, [cashboxes, payCashboxId]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter(
      (c) =>
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.address.toLowerCase().includes(q)
    );
  }, [customers, search]);

  const totalDebt = customers.reduce((a, c) => a + c.debtBalance, 0);
  const totalAdvance = customers.reduce((a, c) => a + c.advanceBalance, 0);
  const totalBonus = customers.reduce((a, c) => a + (c.bonusPoints || 0), 0);

  const handleAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    const id = createId('cust');
    try {
      await dataSetDoc('customers', id, {
        ownerId,
        name: name.trim(),
        phone: phone.trim(),
        address: address.trim(),
        discountPercent: Math.min(100, Math.max(0, Number(discount) || 0)),
        cashbackPercent: Math.min(50, Math.max(0, Number(cashback) || 0)),
        bonusPoints: 0,
        creditLimit: Math.max(0, Number(creditLimit) || 0),
        debtBalance: 0,
        advanceBalance: 0,
        totalPurchases: 0,
        notes: notes.trim(),
        createdAt: tsNow(),
        updatedAt: tsNow(),
      });
      showSuccess(`Mijoz "${name.trim()}" qo‘shildi.`);
      setShowAdd(false);
      setName('');
      setPhone('');
      setAddress('');
      setDiscount('0');
      setCashback('2');
      setNotes('');
    } catch (err) {
      showError(err, 'Mijoz qo‘shishda xatolik');
    } finally {
      setBusy(false);
    }
  };

  const handleCollectDebt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payCustomer) return;
    const amt = Number(payAmount) || 0;
    const cb = cashboxes.find((c) => c.id === (payCashboxId || cashboxes[0]?.id));
    if (amt <= 0 || !cb) {
      showError(new Error('To‘lov summasi va kassani tanlang.'));
      return;
    }
    setBusy(true);
    try {
      await collectCustomerDebt({
        ownerId,
        customer: payCustomer,
        amount: amt,
        cashbox: cb,
        note: payNote.trim(),
        installment: payInstallment,
      });
      showSuccess(`${payCustomer.name} to‘lovi (${formatUZS(amt)}) qabul qilindi.`);
      setPayCustomer(null);
      setPayInstallment(null);
      setPayAmount('');
      setPayNote('');
    } catch (err) {
      showError(err, 'To‘lovni qabul qilishda xatolik');
    } finally {
      setBusy(false);
    }
  };

  const handleCreatePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = promoCodeInput.trim().toUpperCase();
    const pct = Math.min(100, Math.max(1, Number(promoPercent) || 5));
    if (!code) return;
    setBusy(true);
    const id = createId('promo');
    try {
      await dataSetDoc('promoCodes', id, {
        ownerId,
        code,
        discountPercent: pct,
        usageCount: 0,
        isActive: true,
        createdAt: tsNow(),
        updatedAt: tsNow(),
      });
      setPromoCodeInput('');
      showSuccess(`Promo-kod "${code}" (-${pct}%) yaratildi.`);
    } catch (err) {
      showError(err, 'Promo-kod yaratishda xatolik');
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePromo = async (p: PromoCode) => {
    try {
      await dataUpdateDoc('promoCodes', p.id, {
        isActive: !p.isActive,
        updatedAt: tsNow(),
      });
      showSuccess(`Promo-kod "${p.code}" holati yangilandi.`);
    } catch (err) {
      showError(err, 'Promo-kodni yangilashda xatolik');
    }
  };

  const handleCopyDebtReminder = (c: Customer) => {
    const nextInst = installments
      .filter((i) => i.customerId === c.id && i.status === 'pending')
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];
    const msg = `Assalomu alaykum, ${c.name}! BITO SHAVKAT taxta bazasi bo'yicha joriy qarzingiz: ${formatUZS(
      c.debtBalance
    )}.${nextInst ? ` To'lov muddati: ${nextInst.dueDate}.` : ''} Rahmat!`;
    navigator.clipboard?.writeText(msg);
    showSuccess(`${c.name} uchun qarz eslatmasi nusxalandi (Telegram/SMS ga yuboring).`);
  };

  const customerSales = useMemo(() => {
    if (!historyCustomer) return [];
    return sales.filter((s) => s.customerId === historyCustomer.id);
  }, [sales, historyCustomer]);

  const sortedInstallments = useMemo(
    () => [...installments].sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    [installments]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl lg:text-2xl font-bold text-slate-900">
            CRM — Mijozlar, Nasiya va Sodiqlik
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Mijozlar bazasi · To‘lov jadvallari (Nasiya) · Keshbek, bonus ballar va promo-kodlar
          </p>
        </div>
        <button
          onClick={() => setShowAdd(true)}
          className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Yangi mijoz</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Jami mijozlar · Bonus ballar</p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
            {customers.length} ta · {formatUZS(totalBonus)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Mijozlar qarzi (Debitor)</p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-amber-700">
            {formatUZS(totalDebt)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Mijozlar avans qoldig‘i</p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-blue-700">
            {formatUZS(totalAdvance)}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200 w-fit overflow-x-auto">
        <button
          onClick={() => setSubTab('customers')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
            subTab === 'customers' ? 'bg-blue-600 text-white' : 'text-slate-600'
          }`}
        >
          Mijozlar ({customers.length})
        </button>
        <button
          onClick={() => setSubTab('installments')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
            subTab === 'installments' ? 'bg-blue-600 text-white' : 'text-slate-600'
          }`}
        >
          To‘lov jadvallari ({installments.length})
        </button>
        <button
          onClick={() => setSubTab('loyalty')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
            subTab === 'loyalty' ? 'bg-blue-600 text-white' : 'text-slate-600'
          }`}
        >
          Sodiqlik va Promo-kodlar ({promoCodes.length})
        </button>
      </div>

      {subTab === 'customers' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Mijoz ismi, telefon raqami..."
              className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-blue-600"
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 font-medium">Mijoz</th>
                  <th className="py-2.5 font-medium">Telefon</th>
                  <th className="py-2.5 font-medium text-right">Chegirma / Keshbek</th>
                  <th className="py-2.5 font-medium text-right">Bonus ball</th>
                  <th className="py-2.5 font-medium text-right">Jami xarid</th>
                  <th className="py-2.5 font-medium text-right">Joriy qarz</th>
                  <th className="py-2.5 font-medium text-right">Amallar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="py-3 pr-3">
                      <div className="font-semibold text-slate-900">{c.name}</div>
                      <div className="text-[11px] text-slate-500">{c.address || '—'}</div>
                    </td>
                    <td className="py-3 font-mono text-slate-700">{c.phone}</td>
                    <td className="py-3 text-right font-mono tabular-nums text-blue-700">
                      {c.discountPercent}% · {c.cashbackPercent || 0}%
                    </td>
                    <td className="py-3 text-right font-mono tabular-nums text-blue-700 font-medium">
                      {formatUZS(c.bonusPoints || 0)}
                    </td>
                    <td className="py-3 text-right font-mono tabular-nums text-slate-900">
                      {formatUZS(c.totalPurchases)}
                    </td>
                    <td className="py-3 text-right font-mono tabular-nums font-semibold text-amber-700">
                      {c.debtBalance > 0 ? formatUZS(c.debtBalance) : '0 so‘m'}
                    </td>
                    <td className="py-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {c.debtBalance > 0 && (
                          <button
                            onClick={() => handleCopyDebtReminder(c)}
                            title="Qarz eslatmasini nusxalash (Telegram / SMS)"
                            className="inline-flex items-center gap-1 px-2 py-1 border border-amber-200 bg-amber-50 text-amber-800 rounded-md font-medium hover:bg-amber-100 cursor-pointer"
                          >
                            <MessageSquare className="w-3 h-3" />
                            <span>Eslatma</span>
                          </button>
                        )}
                        <button
                          onClick={() => {
                            setPayCustomer(c);
                            setPayInstallment(null);
                            setPayAmount(c.debtBalance > 0 ? String(c.debtBalance) : '');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-md font-medium cursor-pointer"
                        >
                          <Wallet className="w-3 h-3" />
                          <span>To‘lov</span>
                        </button>
                        <button
                          onClick={() => setHistoryCustomer(c)}
                          className="px-2.5 py-1 border border-slate-200 rounded-md text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          Tarix
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      Mijozlar ro‘yxati bo‘sh. Yuqoridagi &ldquo;Yangi mijoz&rdquo; tugmasini bosing.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'installments' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Calendar className="w-5 h-5 text-blue-600" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Nasiya va Bo‘lib to‘lash jadvali
              </h2>
              <p className="text-xs text-slate-500">
                Qarzga sotilgan cheklar bo‘yicha to‘lov muddatlari va qarzdorlik nazorati
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 font-medium">Chek</th>
                  <th className="py-2.5 font-medium">Mijoz</th>
                  <th className="py-2.5 font-medium">To‘lash muddati</th>
                  <th className="py-2.5 font-medium text-right">Jami qarz</th>
                  <th className="py-2.5 font-medium text-right">To‘landi</th>
                  <th className="py-2.5 font-medium text-right">Qolgan</th>
                  <th className="py-2.5 font-medium text-right">Holat / Amal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sortedInstallments.map((inst) => {
                  const remaining = Math.max(0, inst.amount - inst.paidAmount);
                  const cust = customers.find((c) => c.id === inst.customerId) || null;
                  const isOverdue =
                    inst.status === 'pending' &&
                    inst.dueDate < new Date().toISOString().slice(0, 10);
                  return (
                    <tr key={inst.id} className="hover:bg-slate-50">
                      <td className="py-3 font-mono font-semibold text-slate-900">
                        {inst.receiptNumber}
                      </td>
                      <td className="py-3 text-slate-800 font-medium">{inst.customerName}</td>
                      <td
                        className={`py-3 font-mono tabular-nums ${
                          isOverdue ? 'text-rose-600 font-semibold' : 'text-slate-600'
                        }`}
                      >
                        {inst.dueDate} {isOverdue ? '(Kechikkan)' : ''}
                      </td>
                      <td className="py-3 text-right font-mono tabular-nums text-slate-900">
                        {formatUZS(inst.amount)}
                      </td>
                      <td className="py-3 text-right font-mono tabular-nums text-blue-700">
                        {formatUZS(inst.paidAmount)}
                      </td>
                      <td className="py-3 text-right font-mono tabular-nums font-semibold text-amber-700">
                        {formatUZS(remaining)}
                      </td>
                      <td className="py-3 text-right">
                        {inst.status === 'paid' ? (
                          <span className="text-blue-700 font-semibold">Yopilgan</span>
                        ) : (
                          <button
                            disabled={!cust}
                            onClick={() => {
                              if (cust) {
                                setPayCustomer(cust);
                                setPayInstallment(inst);
                                setPayAmount(String(remaining));
                              }
                            }}
                            className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white rounded-md font-medium cursor-pointer"
                          >
                            Qabul qilish
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {sortedInstallments.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      0 so&apos;m — hozircha nasiya to‘lov jadvallari mavjud emas.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'loyalty' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleCreatePromo}
            className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4 h-fit"
          >
            <div className="flex items-center gap-2">
              <Tag className="w-5 h-5 text-blue-600" />
              <h2 className="text-base font-semibold text-slate-900">Yangi Promo-kod</h2>
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Promo-kod nomi</label>
              <input
                type="text"
                required
                value={promoCodeInput}
                onChange={(e) => setPromoCodeInput(e.target.value)}
                placeholder="Masalan: BAHOR15"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono uppercase"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Chegirma foizi (%)</label>
              <input
                type="number"
                min="1"
                max="100"
                required
                value={promoPercent}
                onChange={(e) => setPromoPercent(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              Promo-kod yaratish
            </button>
          </form>

          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h2 className="text-base font-semibold text-slate-900">
              Faol promo-kodlar ({promoCodes.length})
            </h2>
            <div className="divide-y divide-slate-100">
              {promoCodes.map((p) => (
                <div key={p.id} className="py-3 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-bold font-mono text-slate-900">{p.code}</p>
                    <p className="text-xs text-slate-500">
                      Chegirma: <strong className="text-blue-700">-{p.discountPercent}%</strong> ·
                      Ishlatildi: {p.usageCount} marta
                    </p>
                  </div>
                  <button
                    onClick={() => handleTogglePromo(p)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                      p.isActive
                        ? 'border-blue-200 text-blue-700 bg-blue-50'
                        : 'border-slate-200 text-slate-600 bg-slate-50'
                    }`}
                  >
                    {p.isActive ? 'Faol' : 'Nofaol'}
                  </button>
                </div>
              ))}
              {promoCodes.length === 0 && (
                <p className="py-8 text-center text-xs text-slate-500">Promo-kodlar yo‘q.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add Customer Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleAddCustomer}
            className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Yangi mijoz qo‘shish</h3>
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Ism / Kompaniya nomi</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-600 mb-1">Telefon</label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+998 90 ..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Nasiya limiti (so‘m)</label>
                <input
                  type="number"
                  value={creditLimit}
                  onChange={(e) => setCreditLimit(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-600 mb-1">Chegirma (%)</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Keshbek (%)</label>
                <input
                  type="number"
                  min="0"
                  max="50"
                  value={cashback}
                  onChange={(e) => setCashback(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Manzil</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Izoh</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              {busy ? 'Saqlanmoqda...' : 'Mijozni saqlash'}
            </button>
          </form>
        </div>
      )}

      {/* Collect Debt Payment Modal */}
      {payCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleCollectDebt}
            className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                To‘lov qabul qilish: {payCustomer.name}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setPayCustomer(null);
                  setPayInstallment(null);
                }}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 font-mono">
              Joriy qarz: <strong>{formatUZS(payCustomer.debtBalance)}</strong> · Ortiqcha to‘lov
              avansga o‘tadi.
            </p>
            <div>
              <label className="block text-xs text-slate-600 mb-1">To‘lov summasi (so‘m)</label>
              <input
                type="number"
                required
                min="1"
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Qaysi kassaga</label>
              <select
                value={payCashboxId || cashboxes[0]?.id || ''}
                onChange={(e) => setPayCashboxId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
              >
                {cashboxes
                  .filter((c) => c.currency !== 'USD')
                  .map((cb) => (
                    <option key={cb.id} value={cb.id}>
                      {cb.name}
                    </option>
                  ))}
              </select>
            </div>
            <input
              type="text"
              value={payNote}
              onChange={(e) => setPayNote(e.target.value)}
              placeholder="Izoh..."
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              {busy ? 'Saqlanmoqda...' : 'To‘lovni tasdiqlash'}
            </button>
          </form>
        </div>
      )}

      {/* Customer Purchase History Modal */}
      {historyCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full p-6 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Xaridlar tarixi: {historyCustomer.name}
              </h3>
              <button
                onClick={() => setHistoryCustomer(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {customerSales.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                Ushbu mijoz bo‘yicha xaridlar tarixi topilmadi.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {customerSales.map((s) => (
                  <div key={s.id} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <p className="font-mono font-semibold text-slate-900">{s.receiptNumber}</p>
                      <p className="text-slate-500">
                        {formatDateTime(s.createdAt)} · {s.items.length} ta mahsulot
                      </p>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <p className="font-semibold text-slate-900">{formatUZS(s.totalAmount)}</p>
                      <p className="text-blue-700">To‘landi: {formatUZS(s.paidTotal)}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
