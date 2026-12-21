import React, { useEffect, useMemo, useState } from 'react';
import { Calculator, CheckCircle2, Factory, Play } from 'lucide-react';
import { dataSetDoc, dataUpdateDoc, tsNow } from '../../services/dataClient';
import { completeProductionBatch } from '../../services/erpActions';
import {
  AccessRole,
  createId,
  formatDateTime,
  formatQty,
  formatUZS,
  Product,
  Production,
  StockLevel,
  Warehouse,
} from '../../types';
import { useToast } from '../ToastContext';

interface ProductionModuleProps {
  ownerId: string;
  accessRole: AccessRole;
  productions: Production[];
  products: Product[];
  warehouses: Warehouse[];
  stockLevels: StockLevel[];
}

export const ProductionModule: React.FC<ProductionModuleProps> = ({
  ownerId,
  accessRole,
  productions,
  products,
  warehouses,
  stockLevels,
}) => {
  const { showSuccess, showError } = useToast();
  const [rawId, setRawId] = useState(products[products.length - 1]?.id || products[0]?.id || '');
  const [finId, setFinId] = useState(products[0]?.id || '');
  const [rawQty, setRawQty] = useState('5');
  const [finQty, setFinQty] = useState('350');
  const [wasteQty, setWasteQty] = useState('0.3');
  const [laborCost, setLaborCost] = useState('300000');
  const [whId, setWhId] = useState(warehouses[2]?.id || warehouses[0]?.id || '');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const isCashier = accessRole === 'kassir';

  useEffect(() => {
    if (!rawId && products.length > 0) setRawId(products[products.length - 1].id);
    if (!finId && products.length > 0) setFinId(products[0].id);
  }, [products, rawId, finId]);

  useEffect(() => {
    if (!whId && warehouses.length > 0) {
      setWhId(warehouses[2]?.id || warehouses[0].id);
    }
  }, [warehouses, whId]);

  const selectedRawProduct = useMemo(
    () => products.find((p) => p.id === (rawId || products[0]?.id)) || null,
    [products, rawId]
  );

  const calcUnitCost = useMemo(() => {
    const rq = Math.max(0.1, Number(rawQty) || 0);
    const fq = Math.max(0.1, Number(finQty) || 0);
    const lc = Math.max(0, Number(laborCost) || 0);
    const rawUnit = selectedRawProduct?.costPrice || 0;
    return Math.round((rawUnit * rq + lc) / fq);
  }, [selectedRawProduct, rawQty, finQty, laborCost]);

  const handleCreateBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawP = products.find((p) => p.id === (rawId || products[0]?.id));
    const finP = products.find((p) => p.id === (finId || products[0]?.id));
    const targetWh = whId || warehouses[0]?.id;
    if (!rawP || !finP || !targetWh) {
      showError(new Error('Avval Omborxona bo‘limida kamida bitta tovar qo‘shing.'));
      return;
    }

    setBusy(true);
    const id = createId('prd');
    const batchNumber = `ISH-${Math.floor(100 + (Date.now() % 900))}`;
    try {
      await dataSetDoc('productions', id, {
        ownerId,
        batchNumber,
        rawProductId: rawP.id,
        rawProductName: rawP.name,
        rawQty: Math.max(0.1, Number(rawQty) || 1),
        finishedProductId: finP.id,
        finishedProductName: finP.name,
        finishedQty: Math.max(0.1, Number(finQty) || 1),
        wasteQty: Math.max(0, Number(wasteQty) || 0),
        laborCost: Math.max(0, Number(laborCost) || 0),
        warehouseId: targetWh,
        status: 'planned',
        note: note.trim(),
        createdAt: tsNow(),
        updatedAt: tsNow(),
      });
      setNote('');
      showSuccess(`Ishlab chiqarish partiyasi (${batchNumber}) yaratildi.`);
    } catch (err) {
      showError(err, 'Partiya yaratishda xatolik');
    } finally {
      setBusy(false);
    }
  };

  const handleStart = async (p: Production) => {
    setBusy(true);
    try {
      await dataUpdateDoc('productions', p.id, {
        status: 'in_progress',
        updatedAt: tsNow(),
      });
      showSuccess(`${p.batchNumber} jarayonga olindi.`);
    } catch (err) {
      showError(err, 'Partiyani boshlashda xatolik');
    } finally {
      setBusy(false);
    }
  };

  const handleComplete = async (p: Production) => {
    setBusy(true);
    try {
      await completeProductionBatch({
        ownerId,
        production: p,
        products,
        stockLevels,
      });
      showSuccess(`${p.batchNumber} yakunlandi va tayyor mahsulot omborga o‘tkazildi.`);
    } catch (err) {
      showError(err, 'Partiyani yakunlashda xatolik');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl lg:text-2xl font-bold text-slate-900">
          Ishlab chiqarish (Arrakashlik sexi)
        </h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Retseptura va kalkulyatsiya · Xomashyo sarfi · Tayyor mahsulot tannarxini shakllantirish
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleCreateBatch}
          className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4 h-fit"
        >
          <div className="flex items-center gap-2">
            <Factory className="w-5 h-5 text-blue-600" />
            <h2 className="text-base font-semibold text-slate-900">
              Yangi ishlab chiqarish partiyasi
            </h2>
          </div>

          <div>
            <label className="block text-xs text-slate-600 mb-1">Xomashyo (Sarflanadigan)</label>
            <select
              value={rawId || products[0]?.id || ''}
              onChange={(e) => setRawId(e.target.value)}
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

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-600 mb-1">Xomashyo miqdori</label>
              <input
                type="number"
                step="any"
                required
                value={rawQty}
                onChange={(e) => setRawQty(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Chiqindi / Qipiq</label>
              <input
                type="number"
                step="any"
                value={wasteQty}
                onChange={(e) => setWasteQty(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-600 mb-1">Tayyor mahsulot (Chiqadigan)</label>
            <select
              value={finId || products[0]?.id || ''}
              onChange={(e) => setFinId(e.target.value)}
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

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-600 mb-1">Tayyor chiqish miqdori</label>
              <input
                type="number"
                step="any"
                required
                value={finQty}
                onChange={(e) => setFinQty(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Ish haqi xarajati</label>
              <input
                type="number"
                value={laborCost}
                onChange={(e) => setLaborCost(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono"
              />
            </div>
          </div>

          {!isCashier && (
            <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 text-blue-800 font-medium">
                <Calculator className="w-4 h-4 text-blue-600" />
                Kalkulyatsiya (1 birlik tannarxi):
              </span>
              <span className="font-mono font-bold text-blue-900 tabular-nums">
                {formatUZS(calcUnitCost)}
              </span>
            </div>
          )}

          <div>
            <label className="block text-xs text-slate-600 mb-1">Sex / Ombor</label>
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

          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Partiya izohi..."
            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
          />

          <button
            type="submit"
            disabled={busy || products.length === 0}
            className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg cursor-pointer"
          >
            {busy ? 'Saqlanmoqda...' : 'Partiya yaratish'}
          </button>
        </form>

        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-base font-semibold text-slate-900 mb-4">
            Ishlab chiqarish jarayonlari
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 font-medium">Partiya</th>
                  <th className="py-2.5 font-medium">Xomashyo sarfi</th>
                  <th className="py-2.5 font-medium">Tayyor mahsulot</th>
                  {!isCashier && <th className="py-2.5 font-medium text-right">1 birlik tannarxi</th>}
                  <th className="py-2.5 font-medium text-right">Ish haqi</th>
                  <th className="py-2.5 font-medium text-right">Holat</th>
                  <th className="py-2.5 font-medium text-right">Amal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {productions.map((p) => {
                  const rawProd = products.find((pr) => pr.id === p.rawProductId);
                  const unitCostEst =
                    rawProd && p.finishedQty > 0
                      ? Math.round((rawProd.costPrice * p.rawQty + p.laborCost) / p.finishedQty)
                      : 0;
                  return (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="py-3 pr-2">
                        <div className="font-mono font-semibold text-slate-900">{p.batchNumber}</div>
                        <div className="text-[11px] text-slate-500">{formatDateTime(p.createdAt)}</div>
                      </td>
                      <td className="py-3 pr-2">
                        <div className="text-slate-800">{p.rawProductName}</div>
                        <div className="text-[11px] font-mono text-slate-500">
                          Sarf: {p.rawQty} · Chiqindi: {p.wasteQty}
                        </div>
                      </td>
                      <td className="py-3 pr-2">
                        <div className="text-slate-900 font-medium">{p.finishedProductName}</div>
                        <div className="text-[11px] font-mono text-blue-700">
                          Chiqish: {p.finishedQty}
                        </div>
                      </td>
                      {!isCashier && (
                        <td className="py-3 text-right font-mono tabular-nums text-slate-700">
                          {unitCostEst > 0 ? formatUZS(unitCostEst) : '—'}
                        </td>
                      )}
                      <td className="py-3 text-right font-mono tabular-nums text-slate-700">
                        {formatUZS(p.laborCost)}
                      </td>
                      <td className="py-3 text-right">
                        <span
                          className={
                            p.status === 'completed'
                              ? 'text-blue-700 font-semibold'
                              : p.status === 'in_progress'
                              ? 'text-amber-700 font-semibold'
                              : 'text-slate-600 font-medium'
                          }
                        >
                          {p.status === 'completed'
                            ? 'Yakunlandi'
                            : p.status === 'in_progress'
                            ? 'Jarayonda'
                            : 'Rejalashtirilgan'}
                        </span>
                      </td>
                      <td className="py-3 text-right">
                        {p.status === 'planned' && (
                          <button
                            onClick={() => handleStart(p)}
                            disabled={busy}
                            className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-200 rounded-md text-slate-700 hover:bg-slate-100 cursor-pointer"
                          >
                            <Play className="w-3 h-3" />
                            <span>Boshlash</span>
                          </button>
                        )}
                        {p.status === 'in_progress' && (
                          <button
                            onClick={() => handleComplete(p)}
                            disabled={busy}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-md font-medium cursor-pointer"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Yakunlash</span>
                          </button>
                        )}
                        {p.status === 'completed' && (
                          <span className="text-slate-400">Omborga o‘tgan</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {productions.length === 0 && (
                  <tr>
                    <td colSpan={isCashier ? 6 : 7} className="py-8 text-center text-slate-500">
                      Ishlab chiqarish partiyalari mavjud emas.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
