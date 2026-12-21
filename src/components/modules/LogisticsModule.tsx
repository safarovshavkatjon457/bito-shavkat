import React, { useEffect, useState } from 'react';
import { CheckCircle2, Copy, Globe, Plus, Truck, Wallet, X } from 'lucide-react';
import { dataSetDoc, dataUpdateDoc, tsNow } from '../../services/dataClient';
import { paySupplierAction, receiveSupplyOrder } from '../../services/erpActions';
import {
  Cashbox,
  createId,
  formatCurrency,
  formatDateTime,
  formatUZS,
  OnlineOrder,
  Product,
  StockLevel,
  StockMovement,
  Supplier,
  SupplyOrder,
  Warehouse,
} from '../../types';
import { useToast } from '../ToastContext';

interface LogisticsModuleProps {
  ownerId: string;
  suppliers: Supplier[];
  orders: SupplyOrder[];
  products: Product[];
  warehouses: Warehouse[];
  stockLevels: StockLevel[];
  movements: StockMovement[];
  onlineOrders: OnlineOrder[];
  cashboxes: Cashbox[];
  usdRate: number;
  initialTab?: 'orders' | 'distribution' | 'suppliers' | 'transfers';
}

export const LogisticsModule: React.FC<LogisticsModuleProps> = ({
  ownerId,
  suppliers,
  orders,
  products,
  warehouses,
  stockLevels,
  movements,
  onlineOrders,
  cashboxes,
  usdRate,
  initialTab = 'orders',
}) => {
  const { showSuccess, showError } = useToast();
  const [subTab, setSubTab] = useState<'orders' | 'distribution' | 'suppliers' | 'transfers'>(
    initialTab
  );

  useEffect(() => {
    setSubTab(initialTab);
  }, [initialTab]);
  const [showAddOrder, setShowAddOrder] = useState(false);
  const [showAddSupplier, setShowAddSupplier] = useState(false);
  const [showAddOnline, setShowAddOnline] = useState(false);
  const [copiedMsg, setCopiedMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Receive Order Modal (with credit/cashbox choice)
  const [receiveOrderModal, setReceiveOrderModal] = useState<SupplyOrder | null>(null);
  const [receivePayMode, setReceivePayMode] = useState<'none' | 'credit' | 'paid'>('credit');
  const [receiveCbId, setReceiveCbId] = useState(cashboxes[0]?.id || '');

  // Pay Supplier Modal
  const [paySup, setPaySup] = useState<Supplier | null>(null);
  const [paySupAmount, setPaySupAmount] = useState('');
  const [paySupCbId, setPaySupCbId] = useState(cashboxes[0]?.id || '');
  const [paySupNote, setPaySupNote] = useState('');

  // Supply Order form
  const [supId, setSupId] = useState(suppliers[0]?.id || '');
  const [prodId, setProdId] = useState(products[0]?.id || '');
  const [whId, setWhId] = useState(warehouses[0]?.id || '');
  const [qty, setQty] = useState('10');
  const [unitCost, setUnitCost] = useState('');
  const [deliveryFee, setDeliveryFee] = useState('0');
  const [driverInfo, setDriverInfo] = useState('');

  // Supplier form
  const [sName, setSName] = useState('');
  const [sCompany, setSCompany] = useState('');
  const [sPhone, setSPhone] = useState('');
  const [sCategory, setSCategory] = useState('Taxta va Brus');

  // Online / Distribution order form
  const [onSource, setOnSource] = useState<OnlineOrder['source']>('telegram');
  const [onCustomer, setOnCustomer] = useState('');
  const [onPhone, setOnPhone] = useState('');
  const [onAddress, setOnAddress] = useState('');
  const [onCourier, setOnCourier] = useState('');
  const [onSummary, setOnSummary] = useState('');
  const [onTotal, setOnTotal] = useState('');

  useEffect(() => {
    if (!supId && suppliers[0]?.id) setSupId(suppliers[0].id);
    if (!prodId && products[0]?.id) setProdId(products[0].id);
    if (!whId && warehouses[0]?.id) setWhId(warehouses[0].id);
    if (!receiveCbId && cashboxes[0]?.id) setReceiveCbId(cashboxes[0].id);
    if (!paySupCbId && cashboxes[0]?.id) setPaySupCbId(cashboxes[0].id);
  }, [suppliers, products, warehouses, cashboxes, supId, prodId, whId, receiveCbId, paySupCbId]);

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    const sup = suppliers.find((s) => s.id === (supId || suppliers[0]?.id));
    const prod = products.find((p) => p.id === (prodId || products[0]?.id));
    const wh = warehouses.find((w) => w.id === (whId || warehouses[0]?.id));
    if (!sup || !prod || !wh) {
      showError(new Error('Avval Yetkazib beruvchi, Mahsulot va Ombor mavjudligini tekshiring.'));
      return;
    }

    const q = Math.max(0.1, Number(qty) || 1);
    const cost = Number(unitCost) || prod.costPrice;
    const total = Math.round(q * cost);
    setBusy(true);
    const id = createId('ord');
    const orderNumber = `ORD-${Math.floor(1000 + (Date.now() % 9000))}`;
    try {
      await dataSetDoc('supplyOrders', id, {
        ownerId,
        orderNumber,
        supplierId: sup.id,
        supplierName: sup.name,
        warehouseId: wh.id,
        productId: prod.id,
        productName: prod.name,
        quantity: q,
        unitCost: cost,
        totalCost: total,
        deliveryFee: Math.max(0, Number(deliveryFee) || 0),
        driverInfo: driverInfo.trim() || 'Belgilanmagan',
        status: 'ordered',
        createdAt: tsNow(),
        updatedAt: tsNow(),
      });
      setShowAddOrder(false);
      setDriverInfo('');
      showSuccess(`Ta'minot buyurtmasi (${orderNumber}) yaratildi.`);
    } catch (err) {
      showError(err, 'Buyurtma yaratishda xatolik');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateOnlineOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCustomer.trim() || !onSummary.trim()) return;
    setBusy(true);
    const id = createId('onl');
    const orderNumber = `ONL-${Math.floor(1000 + (Date.now() % 9000))}`;
    try {
      await dataSetDoc('onlineOrders', id, {
        ownerId,
        orderNumber,
        source: onSource,
        customerName: onCustomer.trim(),
        customerPhone: onPhone.trim(),
        address: onAddress.trim(),
        courierName: onCourier.trim() || 'Tayinlanmagan',
        itemsSummary: onSummary.trim(),
        totalAmount: Math.max(0, Number(onTotal) || 0),
        status: 'new',
        createdAt: tsNow(),
        updatedAt: tsNow(),
      });
      setShowAddOnline(false);
      setOnCustomer('');
      setOnPhone('');
      setOnAddress('');
      setOnCourier('');
      setOnSummary('');
      setOnTotal('');
      showSuccess(`Onlayn buyurtma (${orderNumber}) saqlandi.`);
    } catch (err) {
      showError(err, 'Onlayn buyurtma yaratishda xatolik');
    } finally {
      setBusy(false);
    }
  };

  const handleOnlineStatus = async (o: OnlineOrder, status: OnlineOrder['status']) => {
    try {
      await dataUpdateDoc('onlineOrders', o.id, {
        status,
        updatedAt: tsNow(),
      });
      showSuccess(`${o.orderNumber} holati yangilandi.`);
    } catch (err) {
      showError(err, 'Holatni yangilashda xatolik');
    }
  };

  const handleCopySupplierBot = (o: SupplyOrder) => {
    const text = `BITO SHAVKAT Buyurtma ${o.orderNumber}\nTa'minotchi: ${o.supplierName}\nMahsulot: ${o.productName}\nMiqdor: ${o.quantity}\nSumma: ${formatUZS(o.totalCost)}`;
    navigator.clipboard?.writeText(text);
    setCopiedMsg(`"${o.orderNumber}" buyurtma matni Telegram botga yuborish uchun nusxalandi.`);
    setTimeout(() => setCopiedMsg(null), 2500);
  };

  const handleInTransit = async (o: SupplyOrder) => {
    setBusy(true);
    try {
      await dataUpdateDoc('supplyOrders', o.id, {
        status: 'in_transit',
        updatedAt: tsNow(),
      });
      showSuccess(`${o.orderNumber} yo‘lga chiqarildi.`);
    } catch (err) {
      showError(err, 'Holatni o‘zgartirishda xatolik');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmReceive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receiveOrderModal) return;
    const o = receiveOrderModal;
    const sup = suppliers.find((s) => s.id === o.supplierId) || null;
    const cb = cashboxes.find((c) => c.id === (receiveCbId || cashboxes[0]?.id)) || null;
    setBusy(true);
    try {
      await receiveSupplyOrder({
        ownerId,
        order: o,
        products,
        stockLevels,
        paymentMode: receivePayMode,
        supplier: sup,
        cashbox: cb,
        usdRate,
      });
      setReceiveOrderModal(null);
      showSuccess(`${o.orderNumber} omborga muvaffaqiyatli qabul qilindi.`);
    } catch (err) {
      showError(err, 'Omborga qabul qilishda xatolik');
    } finally {
      setBusy(false);
    }
  };

  const handlePaySupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paySup) return;
    const amt = Number(paySupAmount) || 0;
    const cb = cashboxes.find((c) => c.id === (paySupCbId || cashboxes[0]?.id));
    if (amt <= 0 || !cb) {
      showError(new Error('To‘lov summasi va kassani tanlang.'));
      return;
    }
    setBusy(true);
    try {
      await paySupplierAction({
        ownerId,
        supplier: paySup,
        amount: amt,
        cashbox: cb,
        usdRate,
        note: paySupNote.trim(),
      });
      showSuccess(`${paySup.name} ga ${formatCurrency(amt, cb.currency)} to‘landi.`);
      setPaySup(null);
      setPaySupAmount('');
      setPaySupNote('');
    } catch (err) {
      showError(err, 'Taʼminotchiga to‘lovda xatolik');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sName.trim()) return;
    setBusy(true);
    const id = createId('sup');
    try {
      await dataSetDoc('suppliers', id, {
        ownerId,
        name: sName.trim(),
        company: sCompany.trim(),
        phone: sPhone.trim(),
        category: sCategory,
        balanceOwed: 0,
        createdAt: tsNow(),
        updatedAt: tsNow(),
      });
      showSuccess(`Yetkazib beruvchi "${sName.trim()}" qo‘shildi.`);
      setShowAddSupplier(false);
      setSName('');
      setSCompany('');
      setSPhone('');
    } catch (err) {
      showError(err, 'Yetkazib beruvchi qo‘shishda xatolik');
    } finally {
      setBusy(false);
    }
  };

  const transferMovements = movements.filter((m) => m.type === 'transfer');

  const sourceLabels: Record<OnlineOrder['source'], string> = {
    telegram: 'Telegram-bot',
    website: 'Veb-sayt',
    uzum: 'Uzum Market',
    preseller: 'Savdo agenti (Pre-seller)',
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl lg:text-2xl font-bold text-slate-900">
            Ta&apos;minot, Distributsiya va Onlayn Savdo
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Ta&apos;minotchi boti · Kuryer va Pre-seller marshrutlari · Telegram / Uzum buyurtmalar
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setShowAddSupplier(true)}
            className="flex items-center gap-1.5 px-3 py-2 border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium rounded-lg cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Yetkazib beruvchi</span>
          </button>
          <button
            onClick={() => setShowAddOnline(true)}
            className="flex items-center gap-1.5 px-3 py-2 border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold rounded-lg cursor-pointer"
          >
            <Globe className="w-4 h-4" />
            <span>Onlayn buyurtma</span>
          </button>
          <button
            onClick={() => setShowAddOrder(true)}
            className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
          >
            <Truck className="w-4 h-4" />
            <span>Ta&apos;minot buyurtmasi</span>
          </button>
        </div>
      </div>

      {copiedMsg && (
        <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-800 font-medium">
          {copiedMsg}
        </div>
      )}

      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200 w-fit overflow-x-auto">
        {[
          { id: 'orders', label: `Ta'minot (${orders.length})` },
          { id: 'distribution', label: `Onlayn / Distributsiya (${onlineOrders.length})` },
          { id: 'suppliers', label: `Yetkazib beruvchilar (${suppliers.length})` },
          { id: 'transfers', label: `Filiallar aylanmasi (${transferMovements.length})` },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setSubTab(t.id as typeof subTab)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
              subTab === t.id ? 'bg-blue-600 text-white' : 'text-slate-600'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {subTab === 'orders' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2.5 font-medium">Buyurtma</th>
                <th className="py-2.5 font-medium">Yetkazib beruvchi / Haydovchi</th>
                <th className="py-2.5 font-medium">Mahsulot</th>
                <th className="py-2.5 font-medium text-right">Summa</th>
                <th className="py-2.5 font-medium text-right">Yo‘l kira</th>
                <th className="py-2.5 font-medium text-right">Holat</th>
                <th className="py-2.5 font-medium text-right">Amal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {orders.map((o) => (
                <tr key={o.id} className="hover:bg-slate-50">
                  <td className="py-3 font-mono font-semibold text-slate-900">{o.orderNumber}</td>
                  <td className="py-3 pr-2">
                    <div className="font-medium text-slate-900">{o.supplierName}</div>
                    <div className="text-[11px] text-slate-500">{o.driverInfo}</div>
                  </td>
                  <td className="py-3 pr-2">
                    <div className="text-slate-800">{o.productName}</div>
                    <div className="text-[11px] font-mono text-slate-500">Miqdor: {o.quantity}</div>
                  </td>
                  <td className="py-3 text-right font-mono tabular-nums font-medium text-slate-900">
                    {formatUZS(o.totalCost)}
                  </td>
                  <td className="py-3 text-right font-mono tabular-nums text-slate-600">
                    {formatUZS(o.deliveryFee)}
                  </td>
                  <td className="py-3 text-right">
                    <span
                      className={
                        o.status === 'received'
                          ? 'text-blue-700 font-semibold'
                          : o.status === 'in_transit'
                          ? 'text-amber-700 font-semibold'
                          : 'text-slate-600 font-medium'
                      }
                    >
                      {o.status === 'received'
                        ? 'Qabul qilindi'
                        : o.status === 'in_transit'
                        ? 'Yo‘lda'
                        : 'Buyurtma berildi'}
                    </span>
                  </td>
                  <td className="py-3 text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        onClick={() => handleCopySupplierBot(o)}
                        title="Telegram botga nusxalash"
                        className="p-1.5 border border-slate-200 rounded-md text-slate-600 hover:bg-slate-100 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      {o.status === 'ordered' && (
                        <button
                          onClick={() => handleInTransit(o)}
                          disabled={busy}
                          className="px-2.5 py-1 border border-slate-200 rounded-md text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          Yo‘lga chiqdi
                        </button>
                      )}
                      {o.status === 'in_transit' && (
                        <button
                          onClick={() => {
                            setReceiveOrderModal(o);
                            setReceivePayMode('credit');
                          }}
                          disabled={busy}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-md font-medium cursor-pointer"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Omborga qabul</span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {orders.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    Ta&apos;minot buyurtmalari hozircha mavjud emas.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'distribution' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2.5 font-medium">Buyurtma / Manba</th>
                <th className="py-2.5 font-medium">Mijoz / Manzil</th>
                <th className="py-2.5 font-medium">Buyurtma tarkibi</th>
                <th className="py-2.5 font-medium">Kuryer</th>
                <th className="py-2.5 font-medium text-right">Summa</th>
                <th className="py-2.5 font-medium text-right">Holat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {onlineOrders.map((o) => (
                <tr key={o.id} className="hover:bg-slate-50">
                  <td className="py-3 pr-2">
                    <div className="font-mono font-semibold text-slate-900">{o.orderNumber}</div>
                    <div className="text-[11px] text-blue-600 font-medium">
                      {sourceLabels[o.source]}
                    </div>
                  </td>
                  <td className="py-3 pr-2">
                    <div className="font-medium text-slate-900">{o.customerName}</div>
                    <div className="text-[11px] text-slate-500">
                      {o.customerPhone} · {o.address || 'Manzil kiritilmagan'}
                    </div>
                  </td>
                  <td className="py-3 pr-2 text-slate-700">{o.itemsSummary}</td>
                  <td className="py-3 pr-2 text-slate-700">{o.courierName}</td>
                  <td className="py-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                    {formatUZS(o.totalAmount)}
                  </td>
                  <td className="py-3 text-right">
                    <select
                      value={o.status}
                      onChange={(e) =>
                        handleOnlineStatus(o, e.target.value as OnlineOrder['status'])
                      }
                      className="px-2 py-1 border border-slate-200 rounded-md text-xs bg-white"
                    >
                      <option value="new">Yangi</option>
                      <option value="delivering">Yo‘lda (Kuryerda)</option>
                      <option value="delivered">Yetkazildi</option>
                      <option value="cancelled">Bekor qilindi</option>
                    </select>
                  </td>
                </tr>
              ))}
              {onlineOrders.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    Telegram-bot, veb-sayt yoki pre-seller buyurtmalari mavjud emas.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'suppliers' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {suppliers.map((s) => (
            <div key={s.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
              <h3 className="text-sm font-semibold text-slate-900">{s.name}</h3>
              <p className="text-xs text-slate-500">
                {s.company || 'Kompaniya'} · {s.category}
              </p>
              <p className="text-xs font-mono text-slate-700">{s.phone}</p>
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs gap-2">
                <div>
                  <span className="text-slate-500 block">Bizning qarz:</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {formatUZS(s.balanceOwed)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPaySup(s);
                    setPaySupAmount(s.balanceOwed > 0 ? String(s.balanceOwed) : '');
                    setPaySupNote('');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg text-[11px] font-semibold cursor-pointer"
                >
                  <Wallet className="w-3 h-3" />
                  <span>To‘lov qilish</span>
                </button>
              </div>
            </div>
          ))}
          {suppliers.length === 0 && (
            <div className="md:col-span-2 lg:col-span-3 bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
              Yetkazib beruvchilar ro‘yxati bo‘sh. Yuqoridagi &ldquo;Yetkazib beruvchi&rdquo;
              tugmasi orqali qo‘shing.
            </div>
          )}
        </div>
      )}

      {subTab === 'transfers' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 font-medium">Mahsulot</th>
                <th className="py-2 font-medium">Qayerdan</th>
                <th className="py-2 font-medium">Qayerga</th>
                <th className="py-2 font-medium text-right">Miqdor</th>
                <th className="py-2 font-medium text-right">Sana</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {transferMovements.map((m) => (
                <tr key={m.id}>
                  <td className="py-2.5 font-medium text-slate-900">{m.productName}</td>
                  <td className="py-2.5 text-slate-600">
                    {warehouses.find((w) => w.id === m.fromWarehouseId)?.name || m.fromWarehouseId}
                  </td>
                  <td className="py-2.5 text-slate-600">
                    {warehouses.find((w) => w.id === m.toWarehouseId)?.name || m.toWarehouseId}
                  </td>
                  <td className="py-2.5 text-right font-mono tabular-nums">{m.quantity}</td>
                  <td className="py-2.5 text-right font-mono text-slate-500">
                    {formatDateTime(m.createdAt)}
                  </td>
                </tr>
              ))}
              {transferMovements.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">
                    Omborlar o‘rtasida ko‘chirishlar hali bajarilmagan.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Add Supply Order Modal */}
      {showAddOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleCreateOrder}
            className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Yangi ta&apos;minot buyurtmasi
              </h3>
              <button
                type="button"
                onClick={() => setShowAddOrder(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Yetkazib beruvchi</label>
              <select
                value={supId || suppliers[0]?.id || ''}
                onChange={(e) => setSupId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
              >
                {suppliers.length === 0 && <option value="">Avval yetkazib beruvchi qo‘shing</option>}
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Mahsulot</label>
              <select
                value={prodId || products[0]?.id || ''}
                onChange={(e) => setProdId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
              >
                {products.length === 0 && <option value="">Avval tovar qo‘shing</option>}
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Qabul qiluvchi ombor</label>
              <select
                value={whId || warehouses[0]?.id || ''}
                onChange={(e) => setWhId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
              >
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-600 mb-1">Miqdor</label>
                <input
                  type="number"
                  step="any"
                  required
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Birlik narxi</label>
                <input
                  type="number"
                  value={unitCost}
                  onChange={(e) => setUnitCost(e.target.value)}
                  placeholder="Katalog narxi"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-600 mb-1">Yo‘l kira (so‘m)</label>
                <input
                  type="number"
                  value={deliveryFee}
                  onChange={(e) => setDeliveryFee(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Haydovchi / Mashina</label>
                <input
                  type="text"
                  value={driverInfo}
                  onChange={(e) => setDriverInfo(e.target.value)}
                  placeholder="KamAZ 01..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={busy || suppliers.length === 0 || products.length === 0}
              className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              {busy ? 'Saqlanmoqda...' : 'Buyurtma yaratish'}
            </button>
          </form>
        </div>
      )}

      {/* Add Online / Distribution Order Modal */}
      {showAddOnline && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleCreateOnlineOrder}
            className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Yangi Onlayn / Distributsiya buyurtmasi
              </h3>
              <button
                type="button"
                onClick={() => setShowAddOnline(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Manba</label>
              <select
                value={onSource}
                onChange={(e) => setOnSource(e.target.value as OnlineOrder['source'])}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
              >
                <option value="telegram">Telegram-bot</option>
                <option value="website">Veb-sayt</option>
                <option value="uzum">Uzum Market</option>
                <option value="preseller">Savdo agenti (Pre-seller)</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={onCustomer}
                onChange={(e) => setOnCustomer(e.target.value)}
                placeholder="Mijoz ismi"
                className="px-3 py-2 border border-slate-200 rounded-lg text-sm"
              />
              <input
                type="text"
                value={onPhone}
                onChange={(e) => setOnPhone(e.target.value)}
                placeholder="+998 90..."
                className="px-3 py-2 border border-slate-200 rounded-lg text-sm"
              />
            </div>
            <input
              type="text"
              value={onAddress}
              onChange={(e) => setOnAddress(e.target.value)}
              placeholder="Yetkazib berish manzili / marshrut"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
            />
            <input
              type="text"
              required
              value={onSummary}
              onChange={(e) => setOnSummary(e.target.value)}
              placeholder="Mahsulotlar (masalan: 3 m³ taxta, 10 ta fanera)"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                type="text"
                value={onCourier}
                onChange={(e) => setOnCourier(e.target.value)}
                placeholder="Kuryer / Haydovchi"
                className="px-3 py-2 border border-slate-200 rounded-lg text-sm"
              />
              <input
                type="number"
                value={onTotal}
                onChange={(e) => setOnTotal(e.target.value)}
                placeholder="Summa (so'm)"
                className="px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              {busy ? 'Saqlanmoqda...' : 'Buyurtmani qo‘shish'}
            </button>
          </form>
        </div>
      )}

      {/* Add Supplier Modal */}
      {showAddSupplier && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleCreateSupplier}
            className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Yangi yetkazib beruvchi</h3>
              <button
                type="button"
                onClick={() => setShowAddSupplier(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              required
              value={sName}
              onChange={(e) => setSName(e.target.value)}
              placeholder="Nomi (masalan: Kirov Les)"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
            />
            <input
              type="text"
              value={sCompany}
              onChange={(e) => setSCompany(e.target.value)}
              placeholder="Kompaniya (MChJ / OOO)"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
            />
            <input
              type="text"
              value={sPhone}
              onChange={(e) => setSPhone(e.target.value)}
              placeholder="Telefon raqami"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
            />
            <input
              type="text"
              value={sCategory}
              onChange={(e) => setSCategory(e.target.value)}
              placeholder="Mahsulot yo‘nalishi"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              {busy ? 'Saqlanmoqda...' : 'Saqlash'}
            </button>
          </form>
        </div>
      )}

      {/* Receive Order Payment Mode Modal */}
      {receiveOrderModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleConfirmReceive}
            className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Omborga qabul: {receiveOrderModal.orderNumber}
              </h3>
              <button
                type="button"
                onClick={() => setReceiveOrderModal(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
              <p className="font-semibold text-slate-900">{receiveOrderModal.productName}</p>
              <p className="text-slate-600">
                Miqdor: <strong className="font-mono">{receiveOrderModal.quantity}</strong> · Jami:{' '}
                <strong className="font-mono">
                  {formatUZS(receiveOrderModal.totalCost + (receiveOrderModal.deliveryFee || 0))}
                </strong>
              </p>
            </div>
            <div className="space-y-2 text-xs">
              <label className="flex items-center gap-2 p-2.5 border border-slate-200 rounded-lg cursor-pointer">
                <input
                  type="radio"
                  name="recPay"
                  checked={receivePayMode === 'credit'}
                  onChange={() => setReceivePayMode('credit')}
                />
                <span>Qarzga qabul qilish (Yetkazib beruvchidan qarzga qo‘shiladi)</span>
              </label>
              <label className="flex items-center gap-2 p-2.5 border border-slate-200 rounded-lg cursor-pointer">
                <input
                  type="radio"
                  name="recPay"
                  checked={receivePayMode === 'paid'}
                  onChange={() => setReceivePayMode('paid')}
                />
                <span>Hozir kassadan to‘lash (Kassa balansidan yechiladi)</span>
              </label>
              <label className="flex items-center gap-2 p-2.5 border border-slate-200 rounded-lg cursor-pointer">
                <input
                  type="radio"
                  name="recPay"
                  checked={receivePayMode === 'none'}
                  onChange={() => setReceivePayMode('none')}
                />
                <span>Faqat omborga kirim qilish (Hisob-kitobsiz)</span>
              </label>
            </div>
            {receivePayMode === 'paid' && (
              <div>
                <label className="block text-xs text-slate-600 mb-1">Qaysi kassadan to‘lanadi</label>
                <select
                  value={receiveCbId || cashboxes[0]?.id || ''}
                  onChange={(e) => setReceiveCbId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
                >
                  {cashboxes.map((cb) => (
                    <option key={cb.id} value={cb.id}>
                      {cb.name} ({formatCurrency(cb.balance, cb.currency)})
                    </option>
                  ))}
                </select>
              </div>
            )}
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              {busy ? 'Qabul qilinmoqda...' : 'Omborga kirimni tasdiqlash'}
            </button>
          </form>
        </div>
      )}

      {/* Pay Supplier Modal */}
      {paySup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handlePaySupplier}
            className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Ta&apos;minotchiga to‘lov: {paySup.name}
              </h3>
              <button
                type="button"
                onClick={() => setPaySup(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 font-mono">
              Joriy qarzimiz: <strong>{formatUZS(paySup.balanceOwed)}</strong>
            </p>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Kassa</label>
              <select
                value={paySupCbId || cashboxes[0]?.id || ''}
                onChange={(e) => setPaySupCbId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
              >
                {cashboxes.map((cb) => (
                  <option key={cb.id} value={cb.id}>
                    {cb.name} ({formatCurrency(cb.balance, cb.currency)})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">To‘lov summasi</label>
              <input
                type="number"
                required
                min="0.01"
                step="any"
                value={paySupAmount}
                onChange={(e) => setPaySupAmount(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono"
              />
            </div>
            <input
              type="text"
              value={paySupNote}
              onChange={(e) => setPaySupNote(e.target.value)}
              placeholder="Izoh (ixtiyoriy)..."
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              {busy ? 'To‘lanmoqda...' : 'To‘lovni tasdiqlash'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
