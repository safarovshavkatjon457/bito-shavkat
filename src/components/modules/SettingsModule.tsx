import React, { useEffect, useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  Building2,
  CheckCircle2,
  Code2,
  Download,
  Lock,
  Plug,
  Plus,
  RotateCcw,
  ShieldCheck,
  Store,
  Trash2,
} from 'lucide-react';
import { db } from '../../firebase';
import {
  resetAllReportsAndFinancesToZero,
  wipeWorkspaceCompletely,
} from '../../services/seedService';
import {
  AccessRole,
  Cashbox,
  createId,
  Customer,
  Product,
  Production,
  Sale,
  SupplyOrder,
  Transaction,
  UserProfile,
  Warehouse,
  WebhookConfig,
} from '../../types';
import { useToast } from '../ToastContext';

interface SettingsModuleProps {
  ownerId: string;
  accessRole: AccessRole;
  profile: UserProfile | null;
  warehouses: Warehouse[];
  cashboxes: Cashbox[];
  products: Product[];
  customers: Customer[];
  sales: Sale[];
  transactions: Transaction[];
  productions: Production[];
  supplyOrders: SupplyOrder[];
  webhooks: WebhookConfig[];
  onRoleChange: (role: AccessRole) => void;
}

type SettingsTab = 'profile' | 'branches' | 'security' | 'integrations' | 'api' | 'data';

export const SettingsModule: React.FC<SettingsModuleProps> = ({
  ownerId,
  accessRole,
  profile,
  warehouses,
  cashboxes,
  products,
  customers,
  sales,
  transactions,
  productions,
  supplyOrders,
  webhooks,
  onRoleChange,
}) => {
  const { showSuccess, showError } = useToast();
  const [activeTab, setActiveTab] = useState<SettingsTab>('profile');

  // Profile & Business Settings
  const [bName, setBName] = useState(profile?.businessName || 'BITO SHAVKAT — Taxta Baza');
  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [phoneVal, setPhoneVal] = useState(profile?.phone || '');
  const [rateVal, setRateVal] = useState(String(profile?.usdRate || 12850));
  const [taxVal, setTaxVal] = useState(String(profile?.taxRate ?? 0));
  const [receiptFooter, setReceiptFooter] = useState(
    profile?.receiptFooter || 'Xaridingiz uchun rahmat!'
  );
  const [pinVal, setPinVal] = useState(profile?.adminPin || '1234');
  const [savedNotice, setSavedNotice] = useState(false);

  // Branch create
  const [whName, setWhName] = useState('');
  const [whLocation, setWhLocation] = useState('');
  const [whType, setWhType] = useState<Warehouse['type']>('baza');

  // Integrations
  const [integrations, setIntegrations] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem('bito_integrations');
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return {
      click: true,
      payme: true,
      uzum: true,
      ofd: true,
      printer: true,
      scale: false,
      telegram: true,
      amocrm: false,
    };
  });

  // Webhooks
  const [whTitle, setWhTitle] = useState('');
  const [whUrl, setWhUrl] = useState('');
  const [whEvent, setWhEvent] = useState('sale.completed');

  // Reset
  const [confirmZero, setConfirmZero] = useState(false);
  const [resetMode, setResetMode] = useState<'finances' | 'all'>('finances');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setBName(profile.businessName || 'BITO SHAVKAT — Taxta Baza');
    setDisplayName(profile.displayName || '');
    setPhoneVal(profile.phone || '');
    setRateVal(String(profile.usdRate || 12850));
    setTaxVal(String(profile.taxRate ?? 0));
    setReceiptFooter(profile.receiptFooter || 'Xaridingiz uchun rahmat!');
    setPinVal(profile.adminPin || '1234');
  }, [profile]);

  const isCashier = accessRole === 'kassir';

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bName.trim() || !displayName.trim()) return;
    setBusy(true);
    try {
      await updateDoc(doc(db, 'users', ownerId), {
        businessName: bName.trim(),
        displayName: displayName.trim(),
        phone: phoneVal.trim(),
        usdRate: Math.max(1000, Number(rateVal) || 12850),
        taxRate: Math.min(30, Math.max(0, Number(taxVal) || 0)),
        receiptFooter: receiptFooter.trim(),
        updatedAt: serverTimestamp(),
      });
      setSavedNotice(true);
      showSuccess('Biznes sozlamalari saqlandi.');
      setTimeout(() => setSavedNotice(false), 2500);
    } catch (err) {
      showError(err, 'Sozlamalarni saqlashda xatolik');
    } finally {
      setBusy(false);
    }
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = pinVal.trim();
    if (cleaned.length < 4) {
      showError(new Error('PIN kod kamida 4 ta belgidan iborat bo‘lsin.'));
      return;
    }
    setBusy(true);
    try {
      await updateDoc(doc(db, 'users', ownerId), {
        adminPin: cleaned,
        updatedAt: serverTimestamp(),
      });
      showSuccess('Admin PIN kodi yangilandi.');
    } catch (err) {
      showError(err, 'PIN kodni saqlashda xatolik');
    } finally {
      setBusy(false);
    }
  };

  const handleAddBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!whName.trim()) return;
    setBusy(true);
    try {
      await setDoc(doc(db, 'warehouses', createId('wh')), {
        ownerId,
        name: whName.trim(),
        location: whLocation.trim(),
        type: whType,
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setWhName('');
      setWhLocation('');
      showSuccess('Yangi filial / ombor qo‘shildi.');
    } catch (err) {
      showError(err, 'Filial qo‘shishda xatolik');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleBranch = async (w: Warehouse) => {
    try {
      await updateDoc(doc(db, 'warehouses', w.id), {
        isActive: !w.isActive,
        updatedAt: serverTimestamp(),
      });
      showSuccess(`"${w.name}" holati yangilandi.`);
    } catch (err) {
      showError(err, 'Filial holatini yangilashda xatolik');
    }
  };

  const toggleIntegration = (key: string) => {
    setIntegrations((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem('bito_integrations', JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleAddWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!whTitle.trim() || !whUrl.trim()) return;
    setBusy(true);
    try {
      await setDoc(doc(db, 'webhooks', createId('whk')), {
        ownerId,
        name: whTitle.trim(),
        url: whUrl.trim(),
        events: [whEvent],
        secretToken: `bs_live_${Math.random().toString(36).slice(2, 14)}`,
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setWhTitle('');
      setWhUrl('');
      showSuccess('Webhook qo‘shildi.');
    } catch (err) {
      showError(err, 'Webhook qo‘shishda xatolik');
    } finally {
      setBusy(false);
    }
  };

  const toggleWebhook = async (w: WebhookConfig) => {
    try {
      await updateDoc(doc(db, 'webhooks', w.id), {
        isActive: !w.isActive,
        updatedAt: serverTimestamp(),
      });
      showSuccess(`Webhook "${w.name}" yangilandi.`);
    } catch (err) {
      showError(err, 'Webhookni yangilashda xatolik');
    }
  };

  const exportFullBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      businessName: bName,
      warehouses,
      products,
      cashboxes,
      customers,
      sales,
      transactions,
      productions,
      supplyOrders,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bito-shavkat-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleZeroReset = async () => {
    setBusy(true);
    try {
      if (resetMode === 'all') {
        await wipeWorkspaceCompletely(ownerId);
        showSuccess('Barcha tovarlar, savdolar va kassa balanslari 0 ga tushirildi.');
      } else {
        await resetAllReportsAndFinancesToZero(ownerId);
        showSuccess('Barcha kassa balanslari va hisobotlar 0 qilindi.');
      }
      setConfirmZero(false);
    } catch (err) {
      showError(err, 'Nolga tushirishda xatolik');
    } finally {
      setBusy(false);
    }
  };

  const TABS: Array<{ id: SettingsTab; label: string; icon: React.FC<{ className?: string }> }> = [
    { id: 'profile', label: 'Korxona va Profil', icon: Store },
    { id: 'branches', label: 'Filiallar va Omborlar', icon: Building2 },
    { id: 'security', label: 'Rollar va PIN', icon: ShieldCheck },
    { id: 'integrations', label: 'To‘lov va Uskunalar', icon: Plug },
    { id: 'api', label: 'API va Webhook', icon: Code2 },
    { id: 'data', label: 'Zaxira va Tozalash', icon: RotateCcw },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Sozlamalar</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Biznes profili, filiallar, to‘lov tizimlari va xavfsizlik
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Settings Navigation List */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-2 flex lg:flex-col gap-1 overflow-x-auto">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id)}
                className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-700 hover:bg-blue-50 hover:text-blue-700'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-blue-600'}`} />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Settings Panel Content */}
        <div className="lg:col-span-8">
          {activeTab === 'profile' && (
            <form
              onSubmit={handleSaveProfile}
              className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4"
            >
              <h2 className="text-base font-semibold text-slate-900">Korxona va chek sozlamalari</h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Biznes / Taxta baza nomi
                  </label>
                  <input
                    type="text"
                    required
                    value={bName}
                    onChange={(e) => setBName(e.target.value)}
                    className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Mas’ul shaxs (F.I.Sh.)
                  </label>
                  <input
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Aloqa telefoni
                  </label>
                  <input
                    type="text"
                    value={phoneVal}
                    onChange={(e) => setPhoneVal(e.target.value)}
                    placeholder="+998 90 123 45 67"
                    className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm font-mono focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    USD kursi (so‘m)
                  </label>
                  <input
                    type="number"
                    required
                    min="1000"
                    value={rateVal}
                    onChange={(e) => setRateVal(e.target.value)}
                    className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm font-mono focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    QQS / Soliq (%)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="30"
                    value={taxVal}
                    onChange={(e) => setTaxVal(e.target.value)}
                    className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm font-mono focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Savdo cheki ostidagi matn
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={receiptFooter}
                  onChange={(e) => setReceiptFooter(e.target.value)}
                  placeholder="Xaridingiz uchun rahmat!"
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-blue-600"
                />
              </div>

              {savedNotice && (
                <p className="text-xs text-blue-700 font-medium flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  Sozlamalar saqlandi
                </p>
              )}

              <button
                type="submit"
                disabled={busy || isCashier}
                className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold rounded-xl cursor-pointer"
              >
                {busy ? 'Saqlanmoqda...' : 'Saqlash'}
              </button>
            </form>
          )}

          {activeTab === 'branches' && (
            <div className="space-y-4">
              <form
                onSubmit={handleAddBranch}
                className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
              >
                <h2 className="text-base font-semibold text-slate-900">Yangi filial / ombor</h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    required
                    value={whName}
                    onChange={(e) => setWhName(e.target.value)}
                    placeholder="Nomi (masalan: Sergeli Baza)"
                    className="px-3 py-2.5 border border-slate-200 rounded-xl text-sm"
                  />
                  <input
                    type="text"
                    value={whLocation}
                    onChange={(e) => setWhLocation(e.target.value)}
                    placeholder="Manzil (ixtiyoriy)"
                    className="px-3 py-2.5 border border-slate-200 rounded-xl text-sm"
                  />
                  <select
                    value={whType}
                    onChange={(e) => setWhType(e.target.value as Warehouse['type'])}
                    className="px-3 py-2.5 border border-slate-200 rounded-xl text-sm bg-white"
                  >
                    <option value="baza">Taxta baza</option>
                    <option value="ombor">Omborxona</option>
                    <option value="sex">Arrakashlik sexi</option>
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={busy || isCashier}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold rounded-xl cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Filial qo‘shish</span>
                </button>
              </form>

              <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
                {warehouses.map((w) => (
                  <div key={w.id} className="p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">{w.name}</p>
                      <p className="text-xs text-slate-500 truncate">
                        {w.type === 'baza'
                          ? 'Taxta baza'
                          : w.type === 'sex'
                          ? 'Sex'
                          : 'Ombor'}{' '}
                        · {w.location || 'Manzil kiritilmagan'}
                      </p>
                    </div>
                    <button
                      onClick={() => handleToggleBranch(w)}
                      disabled={isCashier}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer shrink-0 ${
                        w.isActive
                          ? 'border-blue-200 bg-blue-50 text-blue-700'
                          : 'border-slate-200 bg-slate-50 text-slate-500'
                      }`}
                    >
                      {w.isActive ? 'Faol' : 'Nofaol'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'security' && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                <h2 className="text-base font-semibold text-slate-900">Faol ish rejimi (Rol)</h2>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(
                    [
                      { id: 'admin', label: 'Admin' },
                      { id: 'manager', label: 'Menejer' },
                      { id: 'kassir', label: 'Kassir' },
                      { id: 'omborchi', label: 'Omborchi' },
                    ] as const
                  ).map((r) => (
                    <button
                      key={r.id}
                      onClick={() => onRoleChange(r.id)}
                      className={`py-2.5 px-3 rounded-xl text-xs font-semibold border cursor-pointer ${
                        accessRole === r.id
                          ? 'bg-blue-600 border-blue-600 text-white'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>

              {!isCashier ? (
                <form
                  onSubmit={handleSavePin}
                  className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
                >
                  <div className="flex items-center gap-2">
                    <Lock className="w-4 h-4 text-blue-600" />
                    <h3 className="text-sm font-semibold text-slate-900">Admin PIN kodini yangilash</h3>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <input
                      type="text"
                      required
                      maxLength={10}
                      value={pinVal}
                      onChange={(e) => setPinVal(e.target.value)}
                      className="w-44 px-3 py-2.5 border border-slate-200 rounded-xl text-sm font-mono"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl cursor-pointer"
                    >
                      PIN saqlash
                    </button>
                  </div>
                </form>
              ) : (
                <div className="bg-white border border-slate-200 rounded-2xl p-5 text-xs text-slate-500">
                  PIN kodni o‘zgartirish uchun Admin rejimiga o‘ting.
                </div>
              )}
            </div>
          )}

          {activeTab === 'integrations' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                { key: 'click', title: 'Click', desc: 'POS kassa orqali Click to‘lovlari' },
                { key: 'payme', title: 'Payme', desc: 'Payme QR va ilova to‘lovlari' },
                { key: 'uzum', title: 'Uzum Bank', desc: 'Uzum to‘lov va buyurtmalar' },
                { key: 'ofd', title: 'Soliq OFD / Asl Belgisi', desc: 'Fiskal chek va markirovka' },
                { key: 'printer', title: '58mm / 80mm Printer', desc: 'Termal chek va narx yorlig‘i' },
                { key: 'scale', title: 'Tarozi va Skaner', desc: 'USB / Kamera shtrix-kod skaneri' },
                { key: 'telegram', title: 'Telegram-bot', desc: 'Onlayn buyurtma va bildirishnoma' },
                { key: 'amocrm', title: 'amoCRM / Webhook', desc: 'Mijozlar va savdo almashinuvi' },
              ].map((item) => {
                const active = !!integrations[item.key];
                return (
                  <div
                    key={item.key}
                    className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900">{item.title}</p>
                      <p className="text-xs text-slate-500 truncate mt-0.5">{item.desc}</p>
                    </div>
                    <button
                      onClick={() => toggleIntegration(item.key)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border shrink-0 cursor-pointer ${
                        active
                          ? 'border-blue-200 bg-blue-50 text-blue-700'
                          : 'border-slate-200 bg-slate-50 text-slate-500'
                      }`}
                    >
                      {active ? 'Yoqilgan' : 'O‘chiq'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {activeTab === 'api' && (
            <div className="space-y-4">
              <form
                onSubmit={handleAddWebhook}
                className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
              >
                <h2 className="text-base font-semibold text-slate-900">API va Webhooklar</h2>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 font-mono text-xs space-y-1 text-slate-700">
                  <p>GET /api/v1/products · Ombor qoldiqlari</p>
                  <p>POST /api/v1/sales · Yangi savdo cheki</p>
                  <p>GET /api/v1/finance/daily · Kunlik hisobot</p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    value={whTitle}
                    onChange={(e) => setWhTitle(e.target.value)}
                    placeholder="Webhook nomi"
                    className="px-3 py-2 border border-slate-200 rounded-xl text-sm"
                  />
                  <input
                    type="url"
                    required
                    value={whUrl}
                    onChange={(e) => setWhUrl(e.target.value)}
                    placeholder="https://example.com/webhook"
                    className="px-3 py-2 border border-slate-200 rounded-xl text-sm font-mono"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <select
                    value={whEvent}
                    onChange={(e) => setWhEvent(e.target.value)}
                    className="px-3 py-2 border border-slate-200 rounded-xl text-sm bg-white"
                  >
                    <option value="sale.completed">sale.completed — Yangi savdo</option>
                    <option value="stock.low">stock.low — Zaxira kam qolganda</option>
                    <option value="finance.expense">finance.expense — Yangi xarajat</option>
                  </select>
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Qo‘shish</span>
                  </button>
                </div>
              </form>

              <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
                {webhooks.length === 0 ? (
                  <p className="p-6 text-center text-xs text-slate-500">
                    Webhooklar qo‘shilmagan.
                  </p>
                ) : (
                  webhooks.map((w) => (
                    <div key={w.id} className="p-4 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900">{w.name}</p>
                        <p className="text-xs font-mono text-slate-500 truncate">{w.url}</p>
                      </div>
                      <button
                        onClick={() => toggleWebhook(w)}
                        className={`px-3 py-1 rounded-lg text-xs font-medium border shrink-0 cursor-pointer ${
                          w.isActive
                            ? 'border-blue-200 bg-blue-50 text-blue-700'
                            : 'border-slate-200 bg-slate-50 text-slate-500'
                        }`}
                      >
                        {w.isActive ? 'Faol' : 'O‘chiq'}
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {activeTab === 'data' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <h2 className="text-base font-semibold text-slate-900">Zaxira nusxa va tozalash</h2>
              <div className="flex flex-wrap gap-3">
                <button
                  onClick={exportFullBackup}
                  className="inline-flex items-center gap-2 px-4 py-2.5 border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-xl cursor-pointer"
                >
                  <Download className="w-4 h-4 text-blue-600" />
                  <span>JSON Zaxira yuklab olish</span>
                </button>
                {!isCashier && (
                  <button
                    onClick={() => {
                      setResetMode('finances');
                      setConfirmZero(true);
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2.5 border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold rounded-xl cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>0 ga tushirish</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {confirmZero && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900">0 ga tushirish</h3>
            <div className="space-y-2.5">
              <label
                className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer ${
                  resetMode === 'finances' ? 'border-blue-600 bg-blue-50/50' : 'border-slate-200'
                }`}
              >
                <input
                  type="radio"
                  name="setResetMode"
                  checked={resetMode === 'finances'}
                  onChange={() => setResetMode('finances')}
                  className="mt-0.5"
                />
                <div className="text-xs">
                  <p className="font-semibold text-slate-900">Faqat kassa va hisobotlarni 0 qilish</p>
                  <p className="text-slate-500 mt-0.5">Kiritilgan tovarlar saqlanib qoladi.</p>
                </div>
              </label>

              <label
                className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer ${
                  resetMode === 'all' ? 'border-rose-500 bg-rose-50/50' : 'border-slate-200'
                }`}
              >
                <input
                  type="radio"
                  name="setResetMode"
                  checked={resetMode === 'all'}
                  onChange={() => setResetMode('all')}
                  className="mt-0.5"
                />
                <div className="text-xs">
                  <p className="font-semibold text-rose-800 flex items-center gap-1">
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Hamma tovar va summalarni o‘chirish</span>
                  </p>
                  <p className="text-slate-500 mt-0.5">Butun tizim boshidan tozalanadi.</p>
                </div>
              </label>
            </div>
            <div className="flex gap-2">
              <button
                onClick={handleZeroReset}
                disabled={busy}
                className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl cursor-pointer"
              >
                {busy ? 'Bajarilmoqda...' : 'Tasdiqlash'}
              </button>
              <button
                onClick={() => setConfirmZero(false)}
                className="px-4 py-2.5 border border-slate-200 text-slate-700 text-xs font-medium rounded-xl cursor-pointer"
              >
                Bekor qilish
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
