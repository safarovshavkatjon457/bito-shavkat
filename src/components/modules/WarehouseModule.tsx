import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowRightLeft,
  Camera,
  ClipboardCheck,
  Edit3,
  Package,
  Plus,
  Printer,
  QrCode,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { dataSetDoc, dataUpdateDoc, tsNow } from '../../services/dataClient';
import {
  adjustWarehouseStock,
  deleteProductAction,
  transferWarehouseStock,
} from '../../services/erpActions';
import {
  AccessRole,
  createId,
  formatDateTime,
  formatQty,
  formatUZS,
  Product,
  StockLevel,
  StockMovement,
  Warehouse,
} from '../../types';
import { AddProductModal } from '../AddProductModal';
import { BarcodeScannerModal } from '../BarcodeScannerModal';
import { useToast } from '../ToastContext';

interface WarehouseModuleProps {
  ownerId: string;
  accessRole: AccessRole;
  selectedBranchId: string;
  products: Product[];
  warehouses: Warehouse[];
  stockLevels: StockLevel[];
  movements: StockMovement[];
  onOpenAddProduct: () => void;
  initialTab?: 'stock' | 'inout' | 'transfer' | 'inventory' | 'warehouses';
  initialIoType?: 'in' | 'out';
}

export const WarehouseModule: React.FC<WarehouseModuleProps> = ({
  ownerId,
  accessRole,
  selectedBranchId,
  products,
  warehouses,
  stockLevels,
  movements,
  onOpenAddProduct,
  initialTab = 'stock',
  initialIoType = 'in',
}) => {
  const { showSuccess, showError } = useToast();
  const [subTab, setSubTab] = useState<'stock' | 'inout' | 'transfer' | 'inventory' | 'warehouses'>(
    initialTab
  );
  const [search, setSearch] = useState('');
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [labelProduct, setLabelProduct] = useState<Product | null>(null);
  const [scannerMode, setScannerMode] = useState<'none' | 'inventory'>('none');

  const isCashier = accessRole === 'kassir';

  // In/Out form
  const [ioType, setIoType] = useState<'in' | 'out'>(initialIoType);

  useEffect(() => {
    setSubTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setIoType(initialIoType);
  }, [initialIoType]);
  const [ioProductId, setIoProductId] = useState(products[0]?.id || '');
  const [ioWhId, setIoWhId] = useState(
    selectedBranchId !== 'all' ? selectedBranchId : warehouses[0]?.id || ''
  );
  const [ioQty, setIoQty] = useState('');
  const [ioCost, setIoCost] = useState('');
  const [ioNote, setIoNote] = useState('');

  // Transfer form
  const [trProductId, setTrProductId] = useState(products[0]?.id || '');
  const [trFromWh, setTrFromWh] = useState(warehouses[0]?.id || '');
  const [trToWh, setTrToWh] = useState(warehouses[1]?.id || warehouses[0]?.id || '');
  const [trQty, setTrQty] = useState('');
  const [trNote, setTrNote] = useState('');

  // Inventory Audit counts
  const [auditWhId, setAuditWhId] = useState(
    selectedBranchId !== 'all' ? selectedBranchId : warehouses[0]?.id || ''
  );
  const [auditCounts, setAuditCounts] = useState<Record<string, string>>({});
  const [auditFocusId, setAuditFocusId] = useState<string | null>(null);

  // Warehouse add form
  const [whName, setWhName] = useState('');
  const [whLoc, setWhLoc] = useState('');
  const [whType, setWhType] = useState<Warehouse['type']>('baza');

  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!ioProductId && products.length > 0) setIoProductId(products[0].id);
    if (!trProductId && products.length > 0) setTrProductId(products[0].id);
  }, [products, ioProductId, trProductId]);

  useEffect(() => {
    const defWh = selectedBranchId !== 'all' ? selectedBranchId : warehouses[0]?.id || '';
    if (!ioWhId && defWh) setIoWhId(defWh);
    if (!auditWhId && defWh) setAuditWhId(defWh);
    if (!trFromWh && warehouses[0]?.id) setTrFromWh(warehouses[0].id);
    if (!trToWh && (warehouses[1]?.id || warehouses[0]?.id)) {
      setTrToWh(warehouses[1]?.id || warehouses[0].id);
    }
  }, [warehouses, selectedBranchId, ioWhId, auditWhId, trFromWh, trToWh]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const branchOk = selectedBranchId === 'all' || p.warehouseId === selectedBranchId;
      const qOk =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        (p.markingCode || '').toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q);
      return branchOk && qOk;
    });
  }, [products, search, selectedBranchId]);

  const getWhStock = (productId: string, warehouseId: string) => {
    const lvl = stockLevels.find((l) => l.productId === productId && l.warehouseId === warehouseId);
    if (lvl) return lvl.quantity;
    const prod = products.find((p) => p.id === productId);
    return prod && prod.warehouseId === warehouseId ? prod.stockQty : 0;
  };

  const handleDeleteProduct = async (product: Product) => {
    setBusy(true);
    try {
      await deleteProductAction(product, stockLevels);
      showSuccess(`"${product.name}" o‘chirildi.`);
    } catch (err) {
      showError(err, 'Tovarni o‘chirishda xatolik');
    } finally {
      setBusy(false);
    }
  };

  const handleStockInOut = async (e: React.FormEvent) => {
    e.preventDefault();
    const prod = products.find((p) => p.id === (ioProductId || products[0]?.id));
    const whId = ioWhId || warehouses[0]?.id;
    const qty = Number(ioQty) || 0;
    if (!prod || !whId || qty <= 0) {
      showError(new Error('Mahsulot, ombor va 0 dan katta miqdor kiriting.'));
      return;
    }
    setBusy(true);
    try {
      await adjustWarehouseStock({
        ownerId,
        type: ioType,
        product: prod,
        warehouseId: whId,
        quantityInput: qty,
        unitCost: Number(ioCost) || prod.costPrice,
        note: ioNote || (ioType === 'in' ? 'Omborga kirim' : 'Ombordan chiqim'),
        stockLevels,
      });
      setIoQty('');
      setIoNote('');
      showSuccess(
        ioType === 'in'
          ? `"${prod.name}" ga +${qty} ${prod.unit} kirim qilindi.`
          : `"${prod.name}" dan -${qty} ${prod.unit} chiqim qilindi.`
      );
    } catch (err) {
      showError(err, 'Ombor harakatini saqlashda xatolik');
    } finally {
      setBusy(false);
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    const prod = products.find((p) => p.id === (trProductId || products[0]?.id));
    const qty = Number(trQty) || 0;
    if (!prod || !trFromWh || !trToWh || trFromWh === trToWh || qty <= 0) {
      showError(new Error('Har xil omborlar va to‘g‘ri miqdor tanlang.'));
      return;
    }
    setBusy(true);
    try {
      await transferWarehouseStock({
        ownerId,
        product: prod,
        fromWarehouseId: trFromWh,
        toWarehouseId: trToWh,
        quantity: qty,
        note: trNote || 'Omborlararo ko‘chirish',
        stockLevels,
      });
      setTrQty('');
      setTrNote('');
      showSuccess(`"${prod.name}" muvaffaqiyatli ko‘chirildi.`);
    } catch (err) {
      showError(err, 'Ko‘chirishda xatolik');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveAudit = async (product: Product) => {
    const whId = auditWhId || warehouses[0]?.id;
    const rawVal = auditCounts[product.id];
    if (!whId || rawVal === undefined || rawVal === '') return;
    const actual = Math.max(0, Number(rawVal) || 0);
    setBusy(true);
    try {
      await adjustWarehouseStock({
        ownerId,
        type: 'inventory',
        product,
        warehouseId: whId,
        quantityInput: actual,
        unitCost: product.costPrice,
        note: 'Inventarizatsiya tekshiruvi',
        stockLevels,
      });
      setAuditCounts((prev) => {
        const copy = { ...prev };
        delete copy[product.id];
        return copy;
      });
      setAuditFocusId(null);
      showSuccess(`"${product.name}" qoldig‘i ${actual} ${product.unit} ga yangilandi.`);
    } catch (err) {
      showError(err, 'Inventarizatsiya saqlanmadi');
    } finally {
      setBusy(false);
    }
  };

  const handleAddWarehouse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!whName.trim()) return;
    setBusy(true);
    const id = createId('wh');
    try {
      await dataSetDoc('warehouses', id, {
        ownerId,
        name: whName.trim(),
        location: whLoc.trim(),
        type: whType,
        isActive: true,
        createdAt: tsNow(),
        updatedAt: tsNow(),
      });
      setWhName('');
      setWhLoc('');
      showSuccess('Yangi ombor qo‘shildi.');
    } catch (err) {
      showError(err, 'Ombor qo‘shishda xatolik');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleWarehouse = async (w: Warehouse) => {
    try {
      await dataUpdateDoc('warehouses', w.id, {
        isActive: !w.isActive,
        updatedAt: tsNow(),
      });
      showSuccess(`"${w.name}" holati yangilandi.`);
    } catch (err) {
      showError(err, 'Omborni yangilashda xatolik');
    }
  };

  const handleScannerResult = (code: string) => {
    if (scannerMode === 'inventory') {
      const match = products.find(
        (p) => p.barcode === code || (p.markingCode && p.markingCode === code)
      );
      if (match) {
        setAuditFocusId(match.id);
        showSuccess(`Topildi: ${match.name}`);
      } else {
        showError(new Error(`Kod "${code}" bo‘yicha tovar topilmadi.`));
      }
    }
    setScannerMode('none');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl lg:text-2xl font-bold text-slate-900">Ombor boshqaruvi</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Yangi tovar qo‘shish · Kirim / Chiqim · Qoldiq tahriri · Kamerali inventarizatsiya
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => {
              setIoType('in');
              setSubTab('inout');
            }}
            className="flex items-center gap-1.5 px-3.5 py-2 border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowDownToLine className="w-4 h-4" />
            <span>Omborga kirim</span>
          </button>
          <button
            onClick={onOpenAddProduct}
            className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Yangi tovar qo‘shish</span>
          </button>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200 overflow-x-auto">
        {[
          { id: 'stock', label: `Qoldiqlar (${filteredProducts.length})` },
          { id: 'inout', label: 'Kirim / Chiqim' },
          { id: 'transfer', label: 'Ko‘chirish' },
          { id: 'inventory', label: 'Inventarizatsiya' },
          { id: 'warehouses', label: `Ombor va Filiallar (${warehouses.length})` },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setSubTab(t.id as typeof subTab)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              subTab === t.id
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {subTab === 'stock' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Mahsulot nomi, shtrix-kod yoki Asl Belgisi..."
                className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-blue-600"
              />
            </div>
            <button
              onClick={onOpenAddProduct}
              className="flex items-center gap-1.5 px-3 py-2 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Tovar qo‘shish</span>
            </button>
          </div>

          {filteredProducts.length === 0 ? (
            <div className="py-12 text-center space-y-3 border border-dashed border-slate-200 rounded-xl">
              <Package className="w-8 h-8 text-blue-600 mx-auto" />
              <p className="text-sm font-semibold text-slate-900">
                Omborda mahsulotlar ro‘yxati bo‘sh
              </p>
              <p className="text-xs text-slate-500">
                Yangi tovar qo‘shish tugmasi orqali o‘z mahsulotlaringizni kiriting.
              </p>
              <button
                onClick={onOpenAddProduct}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Birinchi tovarni qo‘shish</span>
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 font-medium">Mahsulot</th>
                    <th className="py-2.5 font-medium">Shtrix-kod / Markirovka</th>
                    {!isCashier && <th className="py-2.5 font-medium text-right">Xarid narxi</th>}
                    <th className="py-2.5 font-medium text-right">Sotuv narxi</th>
                    <th className="py-2.5 font-medium text-right">Qoldiq</th>
                    <th className="py-2.5 font-medium text-right">Holat</th>
                    <th className="py-2.5 font-medium text-right">Amallar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredProducts.map((p) => {
                    const isLow = p.stockQty <= p.minStock;
                    return (
                      <tr key={p.id} className="hover:bg-slate-50">
                        <td className="py-3 pr-3">
                          <div className="font-semibold text-slate-900">{p.name}</div>
                          <div className="text-[11px] text-slate-500">
                            {p.category} {p.dimensions ? `· ${p.dimensions}` : ''}
                          </div>
                        </td>
                        <td className="py-3 font-mono text-slate-600">
                          <div>{p.barcode}</div>
                          {p.requiresMarking && (
                            <div className="text-[11px] text-blue-600 flex items-center gap-1 mt-0.5">
                              <QrCode className="w-3 h-3" />
                              <span>Asl Belgisi: {p.markingCode || 'Faol'}</span>
                            </div>
                          )}
                        </td>
                        {!isCashier && (
                          <td className="py-3 text-right font-mono tabular-nums text-slate-600">
                            {formatUZS(p.costPrice)}
                          </td>
                        )}
                        <td className="py-3 text-right font-mono tabular-nums font-medium text-slate-900">
                          {formatUZS(p.salePrice)}
                        </td>
                        <td className="py-3 text-right font-mono tabular-nums font-bold text-slate-900">
                          {formatQty(p.stockQty, p.unit)}
                        </td>
                        <td className="py-3 text-right">
                          <span
                            className={
                              p.stockQty <= 0
                                ? 'text-rose-600 font-semibold'
                                : isLow
                                ? 'text-amber-700 font-semibold'
                                : 'text-blue-700 font-medium'
                            }
                          >
                            {p.stockQty <= 0 ? 'Tugagan (0)' : isLow ? 'Kam qoldi' : 'Meʼyorda'}
                          </span>
                        </td>
                        <td className="py-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => setLabelProduct(p)}
                              className="p-1.5 border border-slate-200 rounded-md text-slate-600 hover:bg-blue-50 hover:text-blue-700 cursor-pointer"
                              title="Narx yorlig'i (Sennik) chop etish"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => setEditingProduct(p)}
                              className="p-1.5 border border-slate-200 rounded-md text-slate-600 hover:bg-blue-50 hover:text-blue-700 cursor-pointer"
                              title="Tahrirlash"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            {!isCashier && (
                              <button
                                onClick={() => handleDeleteProduct(p)}
                                disabled={busy}
                                className="p-1.5 border border-slate-200 rounded-md text-slate-500 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                                title="O'chirish"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {subTab === 'inout' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleStockInOut}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900">Omborga kirim / chiqim</h2>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setIoType('in')}
                className={`flex-1 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                  ioType === 'in' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700'
                }`}
              >
                Kirim (Tovar keldi)
              </button>
              <button
                type="button"
                onClick={() => setIoType('out')}
                className={`flex-1 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                  ioType === 'out' ? 'bg-rose-600 text-white' : 'bg-slate-100 text-slate-700'
                }`}
              >
                Chiqim (Hisobdan chiqarish)
              </button>
            </div>

            <div>
              <label className="block text-xs text-slate-600 mb-1">Mahsulot</label>
              <select
                value={ioProductId || products[0]?.id || ''}
                onChange={(e) => setIoProductId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
              >
                {products.length === 0 && <option value="">Avval tovar qo‘shing</option>}
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({formatQty(p.stockQty, p.unit)})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-600 mb-1">Ombor</label>
              <select
                value={ioWhId || warehouses[0]?.id || ''}
                onChange={(e) => setIoWhId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
              >
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>

            <div className={`grid ${isCashier ? 'grid-cols-1' : 'grid-cols-2'} gap-3`}>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Miqdor</label>
                <input
                  type="number"
                  step="any"
                  required
                  value={ioQty}
                  onChange={(e) => setIoQty(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono"
                />
              </div>
              {!isCashier && (
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Tannarx (so‘m)</label>
                  <input
                    type="number"
                    value={ioCost}
                    onChange={(e) => setIoCost(e.target.value)}
                    placeholder="Ixtiyoriy"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono"
                  />
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs text-slate-600 mb-1">Izoh</label>
              <input
                type="text"
                value={ioNote}
                onChange={(e) => setIoNote(e.target.value)}
                placeholder="Vagon raqami yoki sabab..."
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={busy || products.length === 0}
              className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              {busy ? 'Saqlanmoqda...' : 'Tasdiqlash'}
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-base font-semibold text-slate-900 mb-4">
              Ombor harakatlari tarixi
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 font-medium">Tur</th>
                    <th className="py-2 font-medium">Mahsulot</th>
                    <th className="py-2 font-medium text-right">Miqdor</th>
                    <th className="py-2 font-medium">Izoh</th>
                    <th className="py-2 font-medium text-right">Sana</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {movements.slice(0, 15).map((m) => (
                    <tr key={m.id}>
                      <td className="py-2.5 font-medium text-blue-700 uppercase">{m.type}</td>
                      <td className="py-2.5 text-slate-700">{m.productName}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums">{m.quantity}</td>
                      <td className="py-2.5 text-slate-500">{m.note}</td>
                      <td className="py-2.5 text-right font-mono text-slate-500">
                        {formatDateTime(m.createdAt)}
                      </td>
                    </tr>
                  ))}
                  {movements.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-500">
                        Harakatlar tarixi bo‘sh.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {subTab === 'transfer' && (
        <form
          onSubmit={handleTransfer}
          className="max-w-xl bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center gap-2">
            <ArrowRightLeft className="w-5 h-5 text-blue-600" />
            <h2 className="text-base font-semibold text-slate-900">
              Omborlar o‘rtasida mahsulot ko‘chirish
            </h2>
          </div>

          <div>
            <label className="block text-xs text-slate-600 mb-1">Mahsulot</label>
            <select
              value={trProductId || products[0]?.id || ''}
              onChange={(e) => setTrProductId(e.target.value)}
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-600 mb-1">Qaysi ombordan</label>
              <select
                value={trFromWh}
                onChange={(e) => setTrFromWh(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
              >
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Qaysi omborga</label>
              <select
                value={trToWh}
                onChange={(e) => setTrToWh(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
              >
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-600 mb-1">Ko‘chiriladigan miqdor</label>
            <input
              type="number"
              step="any"
              required
              value={trQty}
              onChange={(e) => setTrQty(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono"
            />
          </div>

          <input
            type="text"
            value={trNote}
            onChange={(e) => setTrNote(e.target.value)}
            placeholder="Ko‘chirish sababi..."
            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
          />

          <button
            type="submit"
            disabled={busy || trFromWh === trToWh || products.length === 0}
            className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg cursor-pointer"
          >
            {busy ? 'Bajarilmoqda...' : 'Omborga ko‘chirish'}
          </button>
        </form>
      )}

      {subTab === 'inventory' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <ClipboardCheck className="w-5 h-5 text-blue-600" />
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Inventarizatsiya (Qoldiqni sanash)
                </h2>
                <p className="text-xs text-slate-500">
                  Telefon kamerasi bilan shtrix-kodni o‘qing yoki haqiqiy sanoqni kiriting
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setScannerMode('inventory')}
                className="flex items-center gap-1.5 px-3 py-2 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg text-xs font-semibold cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                <span>Kamera bilan sanash</span>
              </button>
              <select
                value={auditWhId || warehouses[0]?.id || ''}
                onChange={(e) => setAuditWhId(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
              >
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 font-medium">Mahsulot</th>
                  <th className="py-2.5 font-medium text-right">Tizim qoldig‘i</th>
                  <th className="py-2.5 font-medium text-right">Haqiqiy sanoq</th>
                  <th className="py-2.5 font-medium text-right">Farq</th>
                  <th className="py-2.5 font-medium text-right">Amal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {products.map((p) => {
                  const sysQty = getWhStock(p.id, auditWhId || warehouses[0]?.id || '');
                  const entered = auditCounts[p.id];
                  const diff =
                    entered !== undefined && entered !== ''
                      ? Number(entered) - sysQty
                      : null;
                  const highlighted = auditFocusId === p.id;
                  return (
                    <tr key={p.id} className={highlighted ? 'bg-blue-50/70' : ''}>
                      <td className="py-3 font-medium text-slate-900">
                        <div>{p.name}</div>
                        <div className="text-[11px] font-mono text-slate-500">{p.barcode}</div>
                      </td>
                      <td className="py-3 text-right font-mono tabular-nums text-slate-700">
                        {formatQty(sysQty, p.unit)}
                      </td>
                      <td className="py-3 text-right">
                        <input
                          type="number"
                          step="any"
                          autoFocus={highlighted}
                          value={entered ?? ''}
                          onChange={(e) =>
                            setAuditCounts((prev) => ({ ...prev, [p.id]: e.target.value }))
                          }
                          placeholder={String(sysQty)}
                          className="w-24 text-right px-2 py-1 border border-slate-200 rounded-md font-mono bg-white"
                        />
                      </td>
                      <td className="py-3 text-right font-mono tabular-nums">
                        {diff === null ? (
                          '—'
                        ) : (
                          <span
                            className={
                              diff < 0
                                ? 'text-rose-600'
                                : diff > 0
                                ? 'text-blue-700'
                                : 'text-slate-500'
                            }
                          >
                            {diff > 0 ? `+${diff.toFixed(2)}` : diff.toFixed(2)}
                          </span>
                        )}
                      </td>
                      <td className="py-3 text-right">
                        <button
                          onClick={() => handleSaveAudit(p)}
                          disabled={busy || entered === undefined || entered === ''}
                          className="px-3 py-1 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white rounded-md font-medium cursor-pointer"
                        >
                          Tasdiqlash
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {products.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      Inventarizatsiya uchun mahsulotlar mavjud emas.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'warehouses' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleAddWarehouse}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900">
              Yangi ombor / filial qo‘shish
            </h2>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Nomi</label>
              <input
                type="text"
                required
                value={whName}
                onChange={(e) => setWhName(e.target.value)}
                placeholder="Masalan: Chilonzor Taxta Ombori"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Manzil</label>
              <input
                type="text"
                value={whLoc}
                onChange={(e) => setWhLoc(e.target.value)}
                placeholder="Tuman, ko'cha..."
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Turi</label>
              <select
                value={whType}
                onChange={(e) => setWhType(e.target.value as Warehouse['type'])}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
              >
                <option value="baza">Ochiq Taxta Baza</option>
                <option value="ombor">Yopiq Ombor</option>
                <option value="sex">Ishlab chiqarish sexi</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              Ombor qo‘shish
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h2 className="text-base font-semibold text-slate-900">
              Mavjud omborlar ({warehouses.length})
            </h2>
            <div className="divide-y divide-slate-100">
              {warehouses.map((w) => (
                <div key={w.id} className="py-3 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{w.name}</p>
                    <p className="text-xs text-slate-500">
                      {w.location || 'Manzil kiritilmagan'} · {w.type.toUpperCase()}
                    </p>
                  </div>
                  <button
                    onClick={() => handleToggleWarehouse(w)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                      w.isActive
                        ? 'border-blue-200 text-blue-700 bg-blue-50'
                        : 'border-slate-200 text-slate-600 bg-slate-50'
                    }`}
                  >
                    {w.isActive ? 'Faol' : 'Nofaol'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {editingProduct && (
        <AddProductModal
          ownerId={ownerId}
          warehouses={warehouses}
          stockLevels={stockLevels}
          editingProduct={editingProduct}
          onClose={() => setEditingProduct(null)}
        />
      )}

      {scannerMode !== 'none' && (
        <BarcodeScannerModal
          onScan={handleScannerResult}
          onClose={() => setScannerMode('none')}
        />
      )}

      {/* Printable Price Tag / Barcode Label Modal */}
      {labelProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-sm w-full p-6 space-y-4">
            <div className="flex items-center justify-between no-print">
              <h3 className="text-base font-semibold text-slate-900">Narx yorlig&apos;i (Sennik)</h3>
              <button
                onClick={() => setLabelProduct(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="border-2 border-slate-900 rounded-xl p-4 space-y-2 text-center bg-white">
              <p className="text-[10px] font-bold uppercase tracking-wider text-blue-700">
                BITO SHAVKAT · TAXTA BAZA
              </p>
              <h4 className="text-base font-bold text-slate-900 leading-tight">
                {labelProduct.name}
              </h4>
              {(labelProduct.dimensions || labelProduct.category) && (
                <p className="text-xs text-slate-600">
                  {labelProduct.category} {labelProduct.dimensions ? `· ${labelProduct.dimensions}` : ''}
                </p>
              )}
              <div className="py-2 border-y border-dashed border-slate-300 my-2">
                <span className="text-2xl font-bold font-mono text-slate-900 tabular-nums">
                  {formatUZS(labelProduct.salePrice)}
                </span>
                <span className="text-xs text-slate-600 ml-1">/ {labelProduct.unit}</span>
              </div>
              <div className="flex flex-col items-center gap-1 pt-1">
                <div className="h-8 w-44 flex items-stretch justify-center gap-[2px]">
                  {labelProduct.barcode.split('').map((ch, idx) => (
                    <span
                      key={idx}
                      className="bg-slate-900 inline-block"
                      style={{ width: Number(ch) % 2 === 0 ? '3px' : '1.5px' }}
                    />
                  ))}
                </div>
                <span className="text-[11px] font-mono tracking-widest text-slate-700">
                  {labelProduct.barcode}
                </span>
              </div>
            </div>

            <div className="flex gap-2 no-print">
              <button
                onClick={() => window.print()}
                className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-2 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>Chop etish</span>
              </button>
              <button
                onClick={() => setLabelProduct(null)}
                className="px-4 py-2.5 border border-slate-200 text-slate-700 text-xs font-medium rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Yopish
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
