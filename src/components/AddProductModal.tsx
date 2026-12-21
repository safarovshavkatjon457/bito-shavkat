import React, { useEffect, useState } from 'react';
import { Camera, X } from 'lucide-react';
import { createProductAction, updateProductAction } from '../services/erpActions';
import { generateBarcode, Product, ProductUnit, StockLevel, Warehouse } from '../types';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { useToast } from './ToastContext';

interface AddProductModalProps {
  ownerId: string;
  warehouses: Warehouse[];
  stockLevels: StockLevel[];
  defaultWarehouseId?: string;
  editingProduct?: Product | null;
  onClose: () => void;
  onSaved?: (product?: Product) => void;
}

export const AddProductModal: React.FC<AddProductModalProps> = ({
  ownerId,
  warehouses,
  stockLevels,
  defaultWarehouseId,
  editingProduct,
  onClose,
  onSaved,
}) => {
  const { showSuccess, showError } = useToast();
  const [name, setName] = useState(editingProduct?.name || '');
  const [barcode, setBarcode] = useState(editingProduct?.barcode || generateBarcode());
  const [category, setCategory] = useState(editingProduct?.category || 'Taxta (Doska)');
  const [unit, setUnit] = useState<ProductUnit>(editingProduct?.unit || 'm3');
  const [dimensions, setDimensions] = useState(editingProduct?.dimensions || '');
  const [costPrice, setCostPrice] = useState(
    editingProduct ? String(editingProduct.costPrice) : ''
  );
  const [salePrice, setSalePrice] = useState(
    editingProduct ? String(editingProduct.salePrice) : ''
  );
  const [stockQty, setStockQty] = useState(
    editingProduct ? String(editingProduct.stockQty) : '1'
  );
  const [minStock, setMinStock] = useState(
    editingProduct ? String(editingProduct.minStock) : '5'
  );
  const [warehouseId, setWarehouseId] = useState(
    editingProduct?.warehouseId || defaultWarehouseId || warehouses[0]?.id || ''
  );
  const [requiresMarking, setRequiresMarking] = useState(Boolean(editingProduct?.requiresMarking));
  const [markingCode, setMarkingCode] = useState(editingProduct?.markingCode || '');
  const [showScanner, setShowScanner] = useState(false);
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!warehouseId && warehouses.length > 0) {
      setWarehouseId(defaultWarehouseId && defaultWarehouseId !== 'all' ? defaultWarehouseId : warehouses[0].id);
    }
  }, [warehouses, warehouseId, defaultWarehouseId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (!name.trim()) {
      setLocalError('Tovar nomini kiriting.');
      return;
    }

    setBusy(true);
    try {
      if (editingProduct) {
        await updateProductAction({
          ownerId,
          product: editingProduct,
          updates: {
            name,
            barcode,
            category,
            unit,
            dimensions,
            costPrice: Number(costPrice) || 0,
            salePrice: Number(salePrice) || 0,
            minStock: Number(minStock) || 0,
            stockQty: Number(stockQty) || 0,
            warehouseId: warehouseId || warehouses[0]?.id || editingProduct.warehouseId,
            requiresMarking,
            markingCode,
          },
          stockLevels,
        });
        showSuccess(`"${name.trim()}" tovari yangilandi.`);
        onSaved?.();
      } else {
        const created = await createProductAction({
          ownerId,
          name,
          barcode,
          category,
          unit,
          dimensions,
          costPrice: Number(costPrice) || 0,
          salePrice: Number(salePrice) || 0,
          minStock: Number(minStock) || 0,
          stockQty: Number(stockQty) || 0,
          warehouseId: warehouseId || warehouses[0]?.id || '',
          warehouses,
          requiresMarking,
          markingCode,
        });
        showSuccess(`"${created.name}" omborga va Kassa (POS) ga qo‘shildi.`);
        onSaved?.(created);
      }
      onClose();
    } catch (err) {
      showError(err, 'Tovarni saqlashda xatolik');
      setLocalError('Saqlashda xatolik yuz berdi. Yuqoridagi xabarni tekshiring.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-6 space-y-4 max-h-[92vh] overflow-y-auto"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {editingProduct ? 'Tovarni tahrirlash' : 'Yangi tovar qo‘shish'}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Tovar saqlangandan so‘ng darhol Kassa (POS) va Omborxona ro‘yxatida ko‘rinadi
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              aria-label="Yopish"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {localError && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
              {localError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tovar nomi *
              </label>
              <input
                type="text"
                required
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Masalan: Qarag'ay Taxta 50x150x6000"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Shtrix-kod</label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  required
                  value={barcode}
                  onChange={(e) => setBarcode(e.target.value)}
                  className="flex-1 min-w-0 px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono focus:outline-none focus:border-blue-600"
                />
                <button
                  type="button"
                  onClick={() => setShowScanner(true)}
                  className="px-2.5 py-2 border border-blue-200 bg-blue-50 text-blue-700 rounded-lg hover:bg-blue-100 cursor-pointer shrink-0"
                  title="Kamera orqali skanerlash"
                >
                  <Camera className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Kategoriya</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:border-blue-600"
              >
                <option value="Taxta (Doska)">Taxta (Doska)</option>
                <option value="Brus / Balka">Brus / Balka</option>
                <option value="Fanera / OSB">Fanera / OSB</option>
                <option value="Reyka / Plintus">Reyka / Plintus</option>
                <option value="Xomashyo">Xomashyo</option>
                <option value="Mix va Aksesuar">Mix va Aksesuar</option>
                <option value="Boshqa">Boshqa</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">O‘lchov birligi</label>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value as ProductUnit)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:border-blue-600"
              >
                <option value="m3">Kubometr (m³)</option>
                <option value="dona">Dona</option>
                <option value="metr">Metr</option>
                <option value="m2">Kvadrat metr (m²)</option>
                <option value="komplekt">Komplekt</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                O‘lchamlari (ixtiyoriy)
              </label>
              <input
                type="text"
                value={dimensions}
                onChange={(e) => setDimensions(e.target.value)}
                placeholder="50x150x6000 mm"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Xarid narxi (Tannarx, so‘m)
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value)}
                placeholder="0"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Sotuv narxi (so‘m) *
              </label>
              <input
                type="number"
                required
                min="0"
                step="any"
                value={salePrice}
                onChange={(e) => setSalePrice(e.target.value)}
                placeholder="3250000"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Miqdori (Qoldiq) *
              </label>
              <input
                type="number"
                required
                min="0"
                step="0.001"
                value={stockQty}
                onChange={(e) => setStockQty(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Kam qolish chegarasi
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={minStock}
                onChange={(e) => setMinStock(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono focus:outline-none focus:border-blue-600"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Ombor / Filial</label>
              <select
                value={warehouseId}
                onChange={(e) => setWarehouseId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:border-blue-600"
              >
                {warehouses.length === 0 ? (
                  <option value="">Asosiy Taxta Baza (avtomatik yaratiladi)</option>
                ) : (
                  warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="sm:col-span-2 p-3 rounded-xl bg-blue-50/70 border border-blue-100 space-y-2">
              <label className="flex items-center gap-2 text-xs font-semibold text-blue-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={requiresMarking}
                  onChange={(e) => setRequiresMarking(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600"
                />
                <span>Raqamli markirovka (Asl Belgisi)</span>
              </label>
              {requiresMarking && (
                <input
                  type="text"
                  value={markingCode}
                  onChange={(e) => setMarkingCode(e.target.value)}
                  placeholder="DataMatrix kodi..."
                  className="w-full px-3 py-2 border border-blue-200 rounded-lg text-xs font-mono bg-white"
                />
              )}
            </div>
          </div>

          <div className="flex gap-2 pt-2">
            <button
              type="submit"
              disabled={busy}
              className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              {busy ? 'Saqlanmoqda...' : editingProduct ? 'O‘zgarishlarni saqlash' : 'Tovarni saqlash'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 border border-slate-200 text-slate-700 text-xs font-medium rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Bekor qilish
            </button>
          </div>
        </form>
      </div>

      {showScanner && (
        <BarcodeScannerModal
          onScan={(code) => setBarcode(code)}
          onClose={() => setShowScanner(false)}
        />
      )}
    </>
  );
};
