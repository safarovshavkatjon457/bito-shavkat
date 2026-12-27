import { handleFirestoreError, OperationType } from '../firebase';
import { dataWriteBatch, tsNow } from './dataClient';
import {
  Cashbox,
  createId,
  Customer,
  generateBarcode,
  Installment,
  parseSaleNoteMeta,
  Product,
  Production,
  ProductUnit,
  PromoCode,
  Sale,
  SaleItem,
  StockLevel,
  Supplier,
  SupplyOrder,
  Transaction,
  Warehouse,
} from '../types';

export interface CreateProductInput {
  ownerId: string;
  name: string;
  barcode: string;
  category: string;
  unit: ProductUnit;
  dimensions: string;
  costPrice: number;
  salePrice: number;
  minStock: number;
  stockQty: number;
  warehouseId: string;
  warehouses: Warehouse[];
  requiresMarking?: boolean;
  markingCode?: string;
}

export async function createProductAction(input: CreateProductInput): Promise<Product> {
  const {
    ownerId,
    name,
    barcode,
    category,
    unit,
    dimensions,
    costPrice,
    salePrice,
    minStock,
    stockQty,
    warehouseId,
    warehouses,
    requiresMarking = false,
    markingCode = '',
  } = input;

  const now = tsNow();
  const batch = dataWriteBatch();
  const id = createId('prod');

  let targetWhId = warehouseId || warehouses[0]?.id || '';
  if (!targetWhId) {
    targetWhId = `wh_baza_${ownerId.slice(0, 6)}`;
    batch.set('warehouses', targetWhId, {
      ownerId,
      name: 'Asosiy Taxta Baza',
      location: 'Asosiy hudud',
      type: 'baza',
      isActive: true,
      createdAt: now,
      updatedAt: now,
    });
  }

  const safeQty = Math.max(0, Number(stockQty) || 0);
  const safeCost = Math.max(0, Number(costPrice) || 0);
  const safeSale = Math.max(0, Number(salePrice) || 0);
  const safeMin = Math.max(0, Number(minStock) || 0);
  const cleanBarcode = barcode.trim() || generateBarcode();

  const payload = {
    ownerId,
    name: name.trim().slice(0, 160),
    barcode: cleanBarcode.slice(0, 64),
    category: (category || 'Taxta (Doska)').slice(0, 80),
    unit,
    dimensions: dimensions.trim().slice(0, 80),
    costPrice: safeCost,
    salePrice: safeSale,
    minStock: safeMin,
    stockQty: safeQty,
    warehouseId: targetWhId,
    imageUrl: '',
    requiresMarking,
    markingCode: markingCode.trim().slice(0, 120),
    createdAt: now,
    updatedAt: now,
  };

  batch.set('products', id, payload);
  batch.set('stockLevels', `${id}_${targetWhId}`, {
    ownerId,
    productId: id,
    warehouseId: targetWhId,
    quantity: safeQty,
    createdAt: now,
    updatedAt: now,
  });

  if (safeQty > 0) {
    batch.set('stockMovements', createId('mov'), {
      ownerId,
      type: 'in',
      productId: id,
      productName: payload.name,
      fromWarehouseId: '',
      toWarehouseId: targetWhId,
      quantity: safeQty,
      systemQty: 0,
      actualQty: safeQty,
      unitCost: safeCost,
      note: 'Yangi tovar boshlang‘ich qoldig‘i',
      createdAt: now,
      updatedAt: now,
    });
  }

  try {
    await batch.commit();
    return { id, ...payload } as unknown as Product;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `products/${id}`);
  }
}

export async function updateProductAction(params: {
  ownerId: string;
  product: Product;
  updates: {
    name: string;
    barcode: string;
    category: string;
    unit: ProductUnit;
    dimensions: string;
    costPrice: number;
    salePrice: number;
    minStock: number;
    stockQty: number;
    warehouseId: string;
    requiresMarking: boolean;
    markingCode: string;
  };
  stockLevels: StockLevel[];
}): Promise<void> {
  const { ownerId, product, updates, stockLevels } = params;
  const now = tsNow();
  const batch = dataWriteBatch();

  const safeQty = Math.max(0, Number(updates.stockQty) || 0);
  const targetWh = updates.warehouseId || product.warehouseId;

  batch.update('products', product.id, {
    name: updates.name.trim().slice(0, 160),
    barcode: (updates.barcode.trim() || product.barcode).slice(0, 64),
    category: updates.category.slice(0, 80),
    unit: updates.unit,
    dimensions: updates.dimensions.trim().slice(0, 80),
    costPrice: Math.max(0, Number(updates.costPrice) || 0),
    salePrice: Math.max(0, Number(updates.salePrice) || 0),
    minStock: Math.max(0, Number(updates.minStock) || 0),
    stockQty: safeQty,
    warehouseId: targetWh,
    requiresMarking: updates.requiresMarking,
    markingCode: updates.markingCode.trim().slice(0, 120),
    updatedAt: now,
  });

  const lvlId = `${product.id}_${targetWh}`;
  const existingLvl = stockLevels.find((l) => l.id === lvlId);
  if (existingLvl) {
    batch.update('stockLevels', lvlId, {
      quantity: safeQty,
      updatedAt: now,
    });
  } else {
    batch.set('stockLevels', lvlId, {
      ownerId,
      productId: product.id,
      warehouseId: targetWh,
      quantity: safeQty,
      createdAt: now,
      updatedAt: now,
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `products/${product.id}`);
  }
}

export async function deleteProductAction(
  product: Product,
  stockLevels: StockLevel[]
): Promise<void> {
  const batch = dataWriteBatch();
  batch.delete('products', product.id);
  stockLevels
    .filter((l) => l.productId === product.id)
    .forEach((l) => batch.delete('stockLevels', l.id));

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `products/${product.id}`);
  }
}

export async function setCashboxBalanceAction(params: {
  ownerId: string;
  cashbox: Cashbox;
  newBalance: number;
  logDifference?: boolean;
  note?: string;
}): Promise<void> {
  const { ownerId, cashbox, newBalance, logDifference = true, note } = params;
  const now = tsNow();
  const batch = dataWriteBatch();

  const delta = Number((newBalance - cashbox.balance).toFixed(2));
  batch.update('cashboxes', cashbox.id, {
    balance: newBalance,
    updatedAt: now,
  });

  if (logDifference && delta !== 0) {
    batch.set('transactions', createId('tx'), {
      ownerId,
      type: delta > 0 ? 'income' : 'expense',
      category: delta > 0 ? 'Kassa boshlang‘ich / tuzatish kirimi' : 'Kassa tuzatish chiqimi',
      amount: Math.abs(delta),
      cashboxId: cashbox.id,
      cashboxName: cashbox.name,
      toCashboxId: '',
      toCashboxName: '',
      referenceId: cashbox.id,
      description: note || `Balans yangilandi: ${cashbox.balance} → ${newBalance}`,
      createdAt: now,
      updatedAt: now,
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `cashboxes/${cashbox.id}`);
  }
}

export interface CheckoutInput {
  ownerId: string;
  warehouseId: string;
  customer: Customer | null;
  items: SaleItem[];
  subtotal: number;
  discountAmount: number;
  bonusRedeemed: number;
  promoCode: PromoCode | null;
  totalAmount: number;
  paidCash: number;
  paidCard: number;
  paidOnline: number;
  paidTransfer: number;
  onlineProviderName?: string;
  bankTransferName?: string;
  nasiyaDueDate: string;
  cashboxes: Cashbox[];
  products: Product[];
  stockLevels: StockLevel[];
  cashierName: string;
  note: string;
}

export async function executePosSale(input: CheckoutInput): Promise<Sale> {
  const {
    ownerId,
    warehouseId,
    customer,
    items,
    subtotal,
    discountAmount,
    bonusRedeemed,
    promoCode,
    totalAmount,
    paidCash,
    paidCard,
    paidOnline,
    paidTransfer,
    onlineProviderName = '',
    bankTransferName = '',
    nasiyaDueDate,
    cashboxes,
    products,
    stockLevels,
    cashierName,
    note,
  } = input;

  if (!warehouseId) {
    throw new Error('Ombor tanlanmagan. Avval ombor yarating.');
  }
  if (items.length === 0) {
    throw new Error('Savat bo‘sh.');
  }

  const cleanOnlineName = onlineProviderName.trim().slice(0, 50);
  const cleanBankName = bankTransferName.trim().slice(0, 50);
  const paidTotal = paidCash + paidCard + paidOnline + paidTransfer;

  let debtAdded = 0;
  let overpaymentAllocated = 0;
  let newCustomerDebt = customer ? customer.debtBalance : 0;
  let newCustomerAdvance = customer ? customer.advanceBalance : 0;
  let newCustomerBonus = customer ? customer.bonusPoints || 0 : 0;

  if (customer && bonusRedeemed > 0) {
    newCustomerBonus = Math.max(0, newCustomerBonus - bonusRedeemed);
  }

  let effectiveTotalToPay = totalAmount;
  if (customer && newCustomerAdvance > 0) {
    const usedAdvance = Math.min(newCustomerAdvance, effectiveTotalToPay);
    newCustomerAdvance -= usedAdvance;
    effectiveTotalToPay -= usedAdvance;
  }

  if (paidTotal < effectiveTotalToPay) {
    debtAdded = effectiveTotalToPay - paidTotal;
    newCustomerDebt += debtAdded;
  } else if (paidTotal > effectiveTotalToPay) {
    const extra = paidTotal - effectiveTotalToPay;
    if (customer && newCustomerDebt > 0) {
      const towardDebt = Math.min(newCustomerDebt, extra);
      newCustomerDebt -= towardDebt;
      overpaymentAllocated = towardDebt;
      const remainingExtra = extra - towardDebt;
      if (remainingExtra > 0) {
        newCustomerAdvance += remainingExtra;
      }
    } else if (customer) {
      newCustomerAdvance += extra;
    }
  }

  const providerTags: string[] = [];
  if (paidOnline > 0 && cleanOnlineName) {
    providerTags.push(`Onlayn: ${cleanOnlineName}`);
  }
  if (paidTransfer > 0 && cleanBankName) {
    providerTags.push(`Bank: ${cleanBankName}`);
  }
  if (debtAdded > 0 && nasiyaDueDate && /^\d{4}-\d{2}-\d{2}$/.test(nasiyaDueDate)) {
    providerTags.push(`Muddat: ${nasiyaDueDate}`);
  }
  const tagsSuffix = providerTags.length > 0 ? ` · ${providerTags.join(' · ')}` : '';
  const cleanUserNote = note.trim().replace(/\s+/g, ' ');
  const maxUserLen = Math.max(0, 300 - tagsSuffix.length);
  const combinedNote =
    cleanUserNote && providerTags.length > 0
      ? `${cleanUserNote.slice(0, maxUserLen)}${tagsSuffix}`.slice(0, 300)
      : cleanUserNote
      ? cleanUserNote.slice(0, 300)
      : providerTags.join(' · ').slice(0, 300);

  if (customer && (customer.cashbackPercent || 0) > 0 && paidTotal > 0) {
    const earned = Math.round((paidTotal * (customer.cashbackPercent || 0)) / 100);
    newCustomerBonus += earned;
  }

  const saleId = createId('sale');
  const receiptNumber = `CHK-${Math.floor(1000 + (Date.now() % 90000))}`;
  const now = tsNow();
  const batch = dataWriteBatch();

  const salePayload = {
    ownerId,
    receiptNumber,
    customerId: customer ? customer.id : '',
    customerName: customer ? customer.name : 'Umumiy xaridor',
    warehouseId,
    items,
    subtotal,
    discountAmount: discountAmount + bonusRedeemed,
    totalAmount,
    paidCash,
    paidCard,
    paidOnline,
    paidTransfer,
    paidTotal,
    debtAdded,
    overpaymentAllocated,
    status: 'completed' as const,
    cashierName: cashierName || 'Kassir',
    note: combinedNote,
    createdAt: now,
    updatedAt: now,
  };

  batch.set('sales', saleId, salePayload);

  if (debtAdded > 0) {
    const instId = createId('inst');
    batch.set('installments', instId, {
      ownerId,
      saleId,
      receiptNumber,
      customerId: customer ? customer.id : '',
      customerName: customer ? customer.name : 'Umumiy xaridor',
      amount: debtAdded,
      paidAmount: 0,
      dueDate: nasiyaDueDate || new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    });
  }

  if (promoCode) {
    batch.update('promoCodes', promoCode.id, {
      usageCount: promoCode.usageCount + 1,
      updatedAt: now,
    });
  }

  // Strict stock validation BEFORE building/committing the sale batch
  const requestedByProduct = new Map<string, { qty: number; name: string }>();
  for (const item of items) {
    const cleanQty = Number(item.qty);
    if (!Number.isFinite(cleanQty) || cleanQty <= 0) {
      throw new Error(`"${item.name}" uchun noto'g'ri miqdor kiritilgan.`);
    }
    const prev = requestedByProduct.get(item.productId);
    requestedByProduct.set(item.productId, {
      qty: Number(((prev ? prev.qty : 0) + cleanQty).toFixed(3)),
      name: item.name,
    });
  }

  const stockDeductions: Array<{
    prod: Product;
    levelId: string;
    existingLevel: StockLevel | undefined;
    currentWhQty: number;
    nextWhQty: number;
    nextTotal: number;
    qty: number;
  }> = [];

  for (const [productId, req] of requestedByProduct.entries()) {
    const prod = products.find((p) => p.id === productId);
    if (!prod) {
      throw new Error(`Mahsulot topilmadi: "${req.name}".`);
    }
    const levelId = `${prod.id}_${warehouseId}`;
    const existingLevel = stockLevels.find((l) => l.id === levelId);
    const totalAvail = Math.max(0, Number(prod.stockQty) || 0);
    const rawWhQty = existingLevel
      ? Math.max(0, Number(existingLevel.quantity) || 0)
      : prod.warehouseId === warehouseId
      ? totalAvail
      : 0;
    const available = existingLevel ? Math.min(rawWhQty, totalAvail) : rawWhQty;

    if (available <= 0) {
      throw new Error(`Omborda "${prod.name}" qolmagan (0)! Sotib bo'lmaydi.`);
    }
    if (req.qty > available + 1e-6) {
      throw new Error(
        `"${prod.name}" yetarli emas! Omborda faqat ${available} bor, siz ${req.qty} kiritdingiz.`
      );
    }

    stockDeductions.push({
      prod,
      levelId,
      existingLevel,
      currentWhQty: rawWhQty,
      nextWhQty: Math.max(0, Number((rawWhQty - req.qty).toFixed(3))),
      nextTotal: Math.max(0, Number((totalAvail - req.qty).toFixed(3))),
      qty: req.qty,
    });
  }

  // Deduct stock from BOTH warehouse level & total product stock (once per product)
  for (const d of stockDeductions) {
    batch.update('products', d.prod.id, {
      stockQty: d.nextTotal,
      updatedAt: now,
    });

    if (d.existingLevel) {
      batch.update('stockLevels', d.levelId, {
        quantity: d.nextWhQty,
        updatedAt: now,
      });
    } else {
      batch.set('stockLevels', d.levelId, {
        ownerId,
        productId: d.prod.id,
        warehouseId,
        quantity: d.nextWhQty,
        createdAt: now,
        updatedAt: now,
      });
    }

    batch.set('stockMovements', createId('mov'), {
      ownerId,
      type: 'out',
      productId: d.prod.id,
      productName: d.prod.name,
      fromWarehouseId: warehouseId,
      toWarehouseId: '',
      quantity: d.qty,
      systemQty: d.currentWhQty,
      actualQty: d.nextWhQty,
      unitCost: d.prod.costPrice,
      note: `POS savdo ${receiptNumber}`,
      createdAt: now,
      updatedAt: now,
    });
  }

  // Aggregate cashbox updates so we NEVER call batch.update twice on the same cashbox doc
  const uzsBoxes = cashboxes.filter((c) => c.currency === 'UZS');
  const paymentMap: Array<{
    type: Cashbox['type'];
    amount: number;
    label: string;
    detail?: string;
  }> = [
    { type: 'naqd', amount: paidCash, label: 'Naqd savdo tushumi' },
    { type: 'terminal', amount: paidCard, label: 'Terminal (Uzcard / Humo)' },
    {
      type: 'online',
      amount: paidOnline,
      label: (cleanOnlineName ? `${cleanOnlineName} tushumi` : 'Click / Payme / Uzum tushumi').slice(0, 100),
      detail: cleanOnlineName || 'Click / Payme',
    },
    {
      type: 'bank',
      amount: paidTransfer,
      label: (cleanBankName ? `${cleanBankName} (Bank o‘tkazma)` : 'Bank o‘tkazma tushumi').slice(0, 100),
      detail: cleanBankName || 'Bank o‘tkazma',
    },
  ];

  const cashboxAgg = new Map<string, { cb: Cashbox; delta: number }>();

  for (const pay of paymentMap) {
    if (pay.amount > 0) {
      const cb = uzsBoxes.find((c) => c.type === pay.type) || uzsBoxes[0] || cashboxes[0];
      if (cb) {
        const prev = cashboxAgg.get(cb.id);
        cashboxAgg.set(cb.id, {
          cb,
          delta: (prev ? prev.delta : 0) + pay.amount,
        });

        const txDesc = [
          receiptNumber,
          pay.detail || '',
          `(${customer ? customer.name : 'Umumiy xaridor'})`,
        ]
          .filter(Boolean)
          .join(' · ')
          .slice(0, 300);

        batch.set('transactions', createId('tx'), {
          ownerId,
          type: 'income',
          category: pay.label,
          amount: pay.amount,
          cashboxId: cb.id,
          cashboxName: cb.name,
          toCashboxId: '',
          toCashboxName: '',
          referenceId: saleId,
          description: txDesc,
          createdAt: now,
          updatedAt: now,
        });
      }
    }
  }

  for (const [cbId, entry] of cashboxAgg.entries()) {
    batch.update('cashboxes', cbId, {
      balance: entry.cb.balance + entry.delta,
      updatedAt: now,
    });
  }

  if (customer) {
    batch.update('customers', customer.id, {
      debtBalance: Math.max(0, newCustomerDebt),
      advanceBalance: Math.max(0, newCustomerAdvance),
      totalPurchases: customer.totalPurchases + totalAmount,
      bonusPoints: Math.max(0, newCustomerBonus),
      updatedAt: now,
    });
  }

  try {
    await batch.commit();
    return { id: saleId, ...salePayload } as unknown as Sale;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'sales');
  }
}

export async function processSaleReturn(
  ownerId: string,
  sale: Sale,
  products: Product[],
  stockLevels: StockLevel[],
  cashboxes: Cashbox[],
  customers: Customer[]
): Promise<void> {
  const now = tsNow();
  const batch = dataWriteBatch();

  batch.update('sales', sale.id, {
    status: 'returned',
    note: `${sale.note ? sale.note + ' · ' : ''}Qaytarildi`,
    updatedAt: now,
  });

  for (const item of sale.items) {
    const prod = products.find((p) => p.id === item.productId);
    if (prod) {
      const nextTotal = Number((prod.stockQty + item.qty).toFixed(3));
      batch.update('products', prod.id, {
        stockQty: nextTotal,
        updatedAt: now,
      });

      const levelId = `${prod.id}_${sale.warehouseId}`;
      const existingLevel = stockLevels.find((l) => l.id === levelId);
      const currentWhQty = existingLevel ? existingLevel.quantity : prod.stockQty;
      const nextWhQty = Number((currentWhQty + item.qty).toFixed(3));

      if (existingLevel) {
        batch.update('stockLevels', levelId, {
          quantity: nextWhQty,
          updatedAt: now,
        });
      } else {
        batch.set('stockLevels', levelId, {
          ownerId,
          productId: prod.id,
          warehouseId: sale.warehouseId,
          quantity: nextWhQty,
          createdAt: now,
          updatedAt: now,
        });
      }

      batch.set('stockMovements', createId('mov'), {
        ownerId,
        type: 'return',
        productId: prod.id,
        productName: prod.name,
        fromWarehouseId: '',
        toWarehouseId: sale.warehouseId,
        quantity: item.qty,
        systemQty: currentWhQty,
        actualQty: nextWhQty,
        unitCost: item.costPrice,
        note: `Tovar qaytarish ${sale.receiptNumber}`,
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  if (sale.paidTotal > 0) {
    const cashCb =
      cashboxes.find((c) => c.type === 'naqd' && c.currency === 'UZS') || cashboxes[0];
    if (cashCb) {
      batch.update('cashboxes', cashCb.id, {
        balance: cashCb.balance - sale.paidTotal,
        updatedAt: now,
      });
      batch.set('transactions', createId('tx'), {
        ownerId,
        type: 'expense',
        category: 'Tovar qaytarish (Vozvrat)',
        amount: sale.paidTotal,
        cashboxId: cashCb.id,
        cashboxName: cashCb.name,
        toCashboxId: '',
        toCashboxName: '',
        referenceId: sale.id,
        description: `${sale.receiptNumber} cheki qaytarildi`,
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  if (sale.customerId) {
    const cust = customers.find((c) => c.id === sale.customerId);
    if (cust) {
      batch.update('customers', cust.id, {
        debtBalance: Math.max(0, cust.debtBalance - sale.debtAdded),
        totalPurchases: Math.max(0, cust.totalPurchases - sale.totalAmount),
        updatedAt: now,
      });
    }
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `sales/${sale.id}`);
  }
}

export interface EditSaleInput {
  ownerId: string;
  sale: Sale;
  items: SaleItem[];
  discountAmount: number;
  paidCash: number;
  paidCard: number;
  paidOnline: number;
  paidTransfer: number;
  userComment: string;
  dueDate: string;
  products: Product[];
  stockLevels: StockLevel[];
  cashboxes: Cashbox[];
  customers: Customer[];
  transactions: Transaction[];
}

export async function editSaleAction(input: EditSaleInput): Promise<void> {
  const {
    ownerId,
    sale,
    items: nextItems,
    discountAmount,
    paidCash,
    paidCard,
    paidOnline,
    paidTransfer,
    userComment,
    dueDate,
    products,
    stockLevels,
    cashboxes,
    customers,
    transactions,
  } = input;

  if (sale.status === 'returned') {
    throw new Error('Qaytarilgan savdoni tahrirlab bo‘lmaydi.');
  }

  if (nextItems.length === 0) {
    await processSaleReturn(ownerId, sale, products, stockLevels, cashboxes, customers);
    return;
  }

  const now = tsNow();
  const batch = dataWriteBatch();

  // 1. Validate & adjust stock levels by exact product qty delta (next - old)
  const productIds = new Set<string>([
    ...sale.items.map((it) => it.productId),
    ...nextItems.map((it) => it.productId),
  ]);

  for (const productId of productIds) {
    const oldQty = sale.items
      .filter((it) => it.productId === productId)
      .reduce((s, it) => s + it.qty, 0);
    const nextQty = nextItems
      .filter((it) => it.productId === productId)
      .reduce((s, it) => s + it.qty, 0);
    const qtyDelta = Number((nextQty - oldQty).toFixed(3));
    if (Math.abs(qtyDelta) < 1e-6) continue;

    const prod = products.find((p) => p.id === productId);
    if (!prod) continue;

    const levelId = `${prod.id}_${sale.warehouseId}`;
    const existingLevel = stockLevels.find((l) => l.id === levelId);
    const currentWhQty = existingLevel ? existingLevel.quantity : prod.stockQty;
    const nextWhQty = Number((currentWhQty - qtyDelta).toFixed(3));
    if (nextWhQty < -1e-6) {
      throw new Error(
        `Omborda "${prod.name}" yetarli emas! Maksimum qo‘shish mumkin: ${currentWhQty}`
      );
    }
    const safeWhQty = Math.max(0, nextWhQty);
    const safeTotalQty = Math.max(0, Number((prod.stockQty - qtyDelta).toFixed(3)));

    batch.update('products', prod.id, {
      stockQty: safeTotalQty,
      updatedAt: now,
    });

    if (existingLevel) {
      batch.update('stockLevels', levelId, {
        quantity: safeWhQty,
        updatedAt: now,
      });
    } else {
      batch.set('stockLevels', levelId, {
        ownerId,
        productId: prod.id,
        warehouseId: sale.warehouseId,
        quantity: safeWhQty,
        createdAt: now,
        updatedAt: now,
      });
    }

    batch.set('stockMovements', createId('mov'), {
      ownerId,
      type: qtyDelta < 0 ? 'return' : 'out',
      productId: prod.id,
      productName: prod.name,
      fromWarehouseId: qtyDelta > 0 ? sale.warehouseId : '',
      toWarehouseId: qtyDelta < 0 ? sale.warehouseId : '',
      quantity: Math.abs(qtyDelta),
      systemQty: currentWhQty,
      actualQty: safeWhQty,
      unitCost: prod.costPrice,
      note: `Savdo tahrirlandi ${sale.receiptNumber}`,
      createdAt: now,
      updatedAt: now,
    });
  }

  // 2. Recompute sale totals & note while preserving original provider labels
  const nextSubtotal = Math.round(nextItems.reduce((sum, it) => sum + it.total, 0));
  const safeDiscount = Math.max(0, Math.min(nextSubtotal, Math.round(discountAmount)));
  const nextTotal = Math.max(0, nextSubtotal - safeDiscount);
  const safeCash = Math.max(0, Math.round(paidCash));
  const safeCard = Math.max(0, Math.round(paidCard));
  const safeOnline = Math.max(0, Math.round(paidOnline));
  const safeTransfer = Math.max(0, Math.round(paidTransfer));
  const nextPaidTotal = safeCash + safeCard + safeOnline + safeTransfer;
  const nextDebt = Math.max(0, nextTotal - nextPaidTotal);

  const oldMeta = parseSaleNoteMeta(sale.note);
  const providerTags: string[] = [];
  if (safeOnline > 0 && oldMeta.onlineLabel && oldMeta.onlineLabel !== 'Klik / Payme') {
    providerTags.push(`Onlayn: ${oldMeta.onlineLabel.slice(0, 50)}`);
  }
  if (safeTransfer > 0 && oldMeta.bankLabel && oldMeta.bankLabel !== 'Bank') {
    providerTags.push(`Bank: ${oldMeta.bankLabel.slice(0, 50)}`);
  }
  if (nextDebt > 0 && dueDate && /^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
    providerTags.push(`Muddat: ${dueDate}`);
  }
  const tagsSuffix = providerTags.length > 0 ? ` · ${providerTags.join(' · ')}` : '';
  const cleanComment = userComment.trim().replace(/\s+/g, ' ');
  const maxUserLen = Math.max(0, 300 - tagsSuffix.length);
  const nextNote =
    cleanComment && providerTags.length > 0
      ? `${cleanComment.slice(0, maxUserLen)}${tagsSuffix}`.slice(0, 300)
      : cleanComment
      ? cleanComment.slice(0, 300)
      : providerTags.join(' · ').slice(0, 300);

  batch.update('sales', sale.id, {
    items: nextItems,
    subtotal: nextSubtotal,
    discountAmount: safeDiscount,
    totalAmount: nextTotal,
    paidCash: safeCash,
    paidCard: safeCard,
    paidOnline: safeOnline,
    paidTransfer: safeTransfer,
    paidTotal: nextPaidTotal,
    debtAdded: nextDebt,
    note: nextNote,
    updatedAt: now,
  });

  // 3. Synchronize cashboxes & income transactions per payment bucket
  const saleIncomeTxs = transactions.filter(
    (t) => t.type === 'income' && t.referenceId === sale.id
  );
  const itemsDesc = `${sale.receiptNumber} · ${nextItems
    .map((it) => `${it.name} (${it.qty})`)
    .join(', ')}`.slice(0, 290);

  const buckets: Array<{
    type: Cashbox['type'];
    label: string;
    oldAmt: number;
    nextAmt: number;
  }> = [
    { type: 'naqd', label: 'Naqd savdo', oldAmt: sale.paidCash, nextAmt: safeCash },
    { type: 'terminal', label: 'Terminal savdo', oldAmt: sale.paidCard, nextAmt: safeCard },
    {
      type: 'online',
      label: oldMeta.onlineLabel || 'Click / Payme',
      oldAmt: sale.paidOnline,
      nextAmt: safeOnline,
    },
    {
      type: 'bank',
      label: oldMeta.bankLabel || 'Bank o‘tkazma',
      oldAmt: sale.paidTransfer,
      nextAmt: safeTransfer,
    },
  ];

  const cbDeltaMap = new Map<string, { cb: Cashbox; delta: number }>();
  const addCbDelta = (cb: Cashbox | undefined, delta: number) => {
    if (!cb || delta === 0) return;
    const prev = cbDeltaMap.get(cb.id);
    if (prev) prev.delta += delta;
    else cbDeltaMap.set(cb.id, { cb, delta });
  };

  for (const b of buckets) {
    const matchingTxs = saleIncomeTxs.filter((tx) => {
      const txCb = cashboxes.find((c) => c.id === tx.cashboxId);
      return txCb?.type === b.type;
    });
    const primaryTx = matchingTxs[0];
    const targetCb =
      (primaryTx && cashboxes.find((c) => c.id === primaryTx.cashboxId)) ||
      cashboxes.find((c) => c.type === b.type && c.currency === 'UZS') ||
      cashboxes.find((c) => c.type === 'naqd' && c.currency === 'UZS') ||
      cashboxes[0];

    const amtDelta = b.nextAmt - b.oldAmt;
    if (amtDelta !== 0) {
      addCbDelta(targetCb, amtDelta);
    }

    if (b.nextAmt > 0) {
      if (primaryTx) {
        if (primaryTx.amount !== b.nextAmt || primaryTx.description !== itemsDesc) {
          batch.update('transactions', primaryTx.id, {
            amount: b.nextAmt,
            description: itemsDesc,
            updatedAt: now,
          });
        }
        for (const dupTx of matchingTxs.slice(1)) {
          batch.delete('transactions', dupTx.id);
        }
      } else if (targetCb) {
        batch.set('transactions', createId('tx'), {
          ownerId,
          type: 'income',
          category: b.label,
          amount: b.nextAmt,
          cashboxId: targetCb.id,
          cashboxName: targetCb.name,
          toCashboxId: '',
          toCashboxName: '',
          referenceId: sale.id,
          description: itemsDesc,
          createdAt: now,
          updatedAt: now,
        });
      }
    } else {
      for (const oldTx of matchingTxs) {
        batch.delete('transactions', oldTx.id);
      }
    }
  }

  for (const [cbId, entry] of cbDeltaMap.entries()) {
    batch.update('cashboxes', cbId, {
      balance: entry.cb.balance + entry.delta,
      updatedAt: now,
    });
  }

  // 4. Synchronize customer debt & totalPurchases by exact delta
  if (sale.customerId) {
    const cust = customers.find((c) => c.id === sale.customerId);
    if (cust) {
      const debtDelta = nextDebt - sale.debtAdded;
      const totalDelta = nextTotal - sale.totalAmount;
      if (debtDelta !== 0 || totalDelta !== 0) {
        batch.update('customers', cust.id, {
          debtBalance: Math.max(0, cust.debtBalance + debtDelta),
          totalPurchases: Math.max(0, cust.totalPurchases + totalDelta),
          updatedAt: now,
        });
      }
    }
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `sales/${sale.id}`);
  }
}

export async function adjustWarehouseStock(params: {
  ownerId: string;
  type: 'in' | 'out' | 'inventory';
  product: Product;
  warehouseId: string;
  quantityInput: number;
  unitCost: number;
  note: string;
  stockLevels: StockLevel[];
}): Promise<void> {
  const { ownerId, type, product, warehouseId, quantityInput, unitCost, note, stockLevels } = params;
  const now = tsNow();
  const batch = dataWriteBatch();

  const levelId = `${product.id}_${warehouseId}`;
  const existingLevel = stockLevels.find((l) => l.id === levelId);
  const currentWhQty = existingLevel
    ? existingLevel.quantity
    : product.warehouseId === warehouseId
    ? product.stockQty
    : 0;

  let nextWhQty = currentWhQty;
  let delta = 0;
  if (type === 'in') {
    delta = quantityInput;
    nextWhQty = Number((currentWhQty + quantityInput).toFixed(3));
  } else if (type === 'out') {
    delta = -Math.min(currentWhQty, quantityInput);
    nextWhQty = Math.max(0, Number((currentWhQty - quantityInput).toFixed(3)));
  } else {
    nextWhQty = Math.max(0, Number(quantityInput.toFixed(3)));
    delta = Number((nextWhQty - currentWhQty).toFixed(3));
  }

  const nextTotal = Math.max(0, Number((product.stockQty + delta).toFixed(3)));

  batch.update('products', product.id, {
    stockQty: nextTotal,
    costPrice: type === 'in' && unitCost > 0 ? unitCost : product.costPrice,
    updatedAt: now,
  });

  if (existingLevel) {
    batch.update('stockLevels', levelId, {
      quantity: nextWhQty,
      updatedAt: now,
    });
  } else {
    batch.set('stockLevels', levelId, {
      ownerId,
      productId: product.id,
      warehouseId,
      quantity: nextWhQty,
      createdAt: now,
      updatedAt: now,
    });
  }

  batch.set('stockMovements', createId('mov'), {
    ownerId,
    type,
    productId: product.id,
    productName: product.name,
    fromWarehouseId: type === 'out' ? warehouseId : '',
    toWarehouseId: type === 'in' || type === 'inventory' ? warehouseId : '',
    quantity: Math.abs(delta),
    systemQty: currentWhQty,
    actualQty: nextWhQty,
    unitCost: unitCost || product.costPrice,
    note: note.slice(0, 300),
    createdAt: now,
    updatedAt: now,
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'stockMovements');
  }
}

export async function transferWarehouseStock(params: {
  ownerId: string;
  product: Product;
  fromWarehouseId: string;
  toWarehouseId: string;
  quantity: number;
  note: string;
  stockLevels: StockLevel[];
}): Promise<void> {
  const { ownerId, product, fromWarehouseId, toWarehouseId, quantity, note, stockLevels } = params;
  const now = tsNow();
  const batch = dataWriteBatch();

  const fromId = `${product.id}_${fromWarehouseId}`;
  const toId = `${product.id}_${toWarehouseId}`;
  const fromLevel = stockLevels.find((l) => l.id === fromId);
  const toLevel = stockLevels.find((l) => l.id === toId);

  const fromQty = fromLevel
    ? fromLevel.quantity
    : product.warehouseId === fromWarehouseId
    ? product.stockQty
    : 0;
  const toQty = toLevel ? toLevel.quantity : 0;
  const moveQty = Math.min(fromQty, quantity);
  const nextFrom = Math.max(0, Number((fromQty - moveQty).toFixed(3)));
  const nextTo = Number((toQty + moveQty).toFixed(3));

  if (fromLevel) {
    batch.update('stockLevels', fromId, { quantity: nextFrom, updatedAt: now });
  } else {
    batch.set('stockLevels', fromId, {
      ownerId,
      productId: product.id,
      warehouseId: fromWarehouseId,
      quantity: nextFrom,
      createdAt: now,
      updatedAt: now,
    });
  }
  if (toLevel) {
    batch.update('stockLevels', toId, { quantity: nextTo, updatedAt: now });
  } else {
    batch.set('stockLevels', toId, {
      ownerId,
      productId: product.id,
      warehouseId: toWarehouseId,
      quantity: nextTo,
      createdAt: now,
      updatedAt: now,
    });
  }

  batch.set('stockMovements', createId('mov'), {
    ownerId,
    type: 'transfer',
    productId: product.id,
    productName: product.name,
    fromWarehouseId,
    toWarehouseId,
    quantity: moveQty,
    systemQty: fromQty,
    actualQty: nextFrom,
    unitCost: product.costPrice,
    note: note.slice(0, 300),
    createdAt: now,
    updatedAt: now,
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'stockLevels');
  }
}

export async function recordFinanceTransaction(params: {
  ownerId: string;
  type: 'income' | 'expense' | 'transfer';
  category: string;
  amount: number;
  cashbox: Cashbox;
  toCashbox?: Cashbox | null;
  usdRate?: number;
  referenceId?: string;
  description: string;
}): Promise<void> {
  const {
    ownerId,
    type,
    category,
    amount,
    cashbox,
    toCashbox,
    usdRate = 12850,
    referenceId = '',
    description,
  } = params;
  const now = tsNow();
  const batch = dataWriteBatch();

  if (type === 'income') {
    batch.update('cashboxes', cashbox.id, {
      balance: cashbox.balance + amount,
      updatedAt: now,
    });
  } else if (type === 'expense') {
    batch.update('cashboxes', cashbox.id, {
      balance: cashbox.balance - amount,
      updatedAt: now,
    });
  } else if (type === 'transfer' && toCashbox) {
    let convertedAmount = amount;
    if (cashbox.currency === 'USD' && toCashbox.currency === 'UZS') {
      convertedAmount = Math.round(amount * usdRate);
    } else if (cashbox.currency === 'UZS' && toCashbox.currency === 'USD') {
      convertedAmount = Number((amount / usdRate).toFixed(2));
    }
    batch.update('cashboxes', cashbox.id, {
      balance: cashbox.balance - amount,
      updatedAt: now,
    });
    batch.update('cashboxes', toCashbox.id, {
      balance: toCashbox.balance + convertedAmount,
      updatedAt: now,
    });
  }

  batch.set('transactions', createId('tx'), {
    ownerId,
    type,
    category,
    amount: cashbox.currency === 'USD' ? Math.round(amount * usdRate) : amount,
    cashboxId: cashbox.id,
    cashboxName: cashbox.name,
    toCashboxId: toCashbox ? toCashbox.id : '',
    toCashboxName: toCashbox ? toCashbox.name : '',
    referenceId: referenceId.slice(0, 128),
    description: `${description}${cashbox.currency === 'USD' ? ` (${amount} USD)` : ''}`.slice(0, 300),
    createdAt: now,
    updatedAt: now,
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'transactions');
  }
}

export async function collectCustomerDebt(params: {
  ownerId: string;
  customer: Customer;
  amount: number;
  cashbox: Cashbox;
  note: string;
  installment?: Installment | null;
}): Promise<void> {
  const { ownerId, customer, amount, cashbox, note, installment } = params;
  const now = tsNow();
  const batch = dataWriteBatch();

  const towardDebt = Math.min(customer.debtBalance, amount);
  const extraAdvance = Math.max(0, amount - towardDebt);

  batch.update('customers', customer.id, {
    debtBalance: Math.max(0, customer.debtBalance - towardDebt),
    advanceBalance: customer.advanceBalance + extraAdvance,
    updatedAt: now,
  });

  if (installment && installment.status !== 'paid') {
    const nextPaid = installment.paidAmount + amount;
    batch.update('installments', installment.id, {
      paidAmount: Math.min(installment.amount, nextPaid),
      status: nextPaid >= installment.amount ? 'paid' : 'pending',
      updatedAt: now,
    });
  }

  batch.update('cashboxes', cashbox.id, {
    balance: cashbox.balance + amount,
    updatedAt: now,
  });

  batch.set('transactions', createId('tx'), {
    ownerId,
    type: 'income',
    category: 'Mijoz qarzi to‘lovi',
    amount,
    cashboxId: cashbox.id,
    cashboxName: cashbox.name,
    toCashboxId: '',
    toCashboxName: '',
    referenceId: customer.id,
    description: `${customer.name}: ${note || 'Nasiya to‘lovi'}`,
    createdAt: now,
    updatedAt: now,
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'customers');
  }
}

export async function completeProductionBatch(params: {
  ownerId: string;
  production: Production;
  products: Product[];
  stockLevels: StockLevel[];
}): Promise<void> {
  const { ownerId, production, products, stockLevels } = params;
  const now = tsNow();
  const batch = dataWriteBatch();

  batch.update('productions', production.id, {
    status: 'completed',
    updatedAt: now,
  });

  const rawProd = products.find((p) => p.id === production.rawProductId);
  const finProd = products.find((p) => p.id === production.finishedProductId);

  if (rawProd) {
    const nextRawTotal = Math.max(0, Number((rawProd.stockQty - production.rawQty).toFixed(3)));
    batch.update('products', rawProd.id, {
      stockQty: nextRawTotal,
      updatedAt: now,
    });

    const rawLvlId = `${rawProd.id}_${production.warehouseId}`;
    const rawLvl = stockLevels.find((l) => l.id === rawLvlId);
    const curRaw = rawLvl ? rawLvl.quantity : rawProd.stockQty;
    const nextRawWh = Math.max(0, Number((curRaw - production.rawQty).toFixed(3)));
    if (rawLvl) {
      batch.update('stockLevels', rawLvlId, { quantity: nextRawWh, updatedAt: now });
    }

    batch.set('stockMovements', createId('mov'), {
      ownerId,
      type: 'production',
      productId: rawProd.id,
      productName: rawProd.name,
      fromWarehouseId: production.warehouseId,
      toWarehouseId: '',
      quantity: production.rawQty,
      systemQty: curRaw,
      actualQty: nextRawWh,
      unitCost: rawProd.costPrice,
      note: `Ishlab chiqarish sarfi ${production.batchNumber}`,
      createdAt: now,
      updatedAt: now,
    });
  }

  if (finProd) {
    const nextFinTotal = Number((finProd.stockQty + production.finishedQty).toFixed(3));
    const unitCalcCost =
      rawProd && production.finishedQty > 0
        ? Math.round((rawProd.costPrice * production.rawQty + production.laborCost) / production.finishedQty)
        : finProd.costPrice;

    batch.update('products', finProd.id, {
      stockQty: nextFinTotal,
      costPrice: unitCalcCost,
      updatedAt: now,
    });

    const finLvlId = `${finProd.id}_${production.warehouseId}`;
    const finLvl = stockLevels.find((l) => l.id === finLvlId);
    const curFin = finLvl ? finLvl.quantity : 0;
    const nextFinWh = Number((curFin + production.finishedQty).toFixed(3));
    if (finLvl) {
      batch.update('stockLevels', finLvlId, { quantity: nextFinWh, updatedAt: now });
    } else {
      batch.set('stockLevels', finLvlId, {
        ownerId,
        productId: finProd.id,
        warehouseId: production.warehouseId,
        quantity: nextFinWh,
        createdAt: now,
        updatedAt: now,
      });
    }

    batch.set('stockMovements', createId('mov'), {
      ownerId,
      type: 'production',
      productId: finProd.id,
      productName: finProd.name,
      fromWarehouseId: '',
      toWarehouseId: production.warehouseId,
      quantity: production.finishedQty,
      systemQty: curFin,
      actualQty: nextFinWh,
      unitCost: unitCalcCost,
      note: `Ishlab chiqarish chiqishi ${production.batchNumber}`,
      createdAt: now,
      updatedAt: now,
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `productions/${production.id}`);
  }
}

export async function receiveSupplyOrder(params: {
  ownerId: string;
  order: SupplyOrder;
  products: Product[];
  stockLevels: StockLevel[];
  paymentMode?: 'none' | 'credit' | 'paid';
  supplier?: Supplier | null;
  cashbox?: Cashbox | null;
  usdRate?: number;
}): Promise<void> {
  const {
    ownerId,
    order,
    products,
    stockLevels,
    paymentMode = 'none',
    supplier,
    cashbox,
    usdRate = 12850,
  } = params;
  const now = tsNow();
  const batch = dataWriteBatch();

  batch.update('supplyOrders', order.id, {
    status: 'received',
    updatedAt: now,
  });

  const prod = products.find((p) => p.id === order.productId);
  if (prod) {
    const nextTotal = Number((prod.stockQty + order.quantity).toFixed(3));
    batch.update('products', prod.id, {
      stockQty: nextTotal,
      costPrice: order.unitCost > 0 ? order.unitCost : prod.costPrice,
      updatedAt: now,
    });

    const lvlId = `${prod.id}_${order.warehouseId}`;
    const lvl = stockLevels.find((l) => l.id === lvlId);
    const curWh = lvl ? lvl.quantity : 0;
    const nextWh = Number((curWh + order.quantity).toFixed(3));

    if (lvl) {
      batch.update('stockLevels', lvlId, { quantity: nextWh, updatedAt: now });
    } else {
      batch.set('stockLevels', lvlId, {
        ownerId,
        productId: prod.id,
        warehouseId: order.warehouseId,
        quantity: nextWh,
        createdAt: now,
        updatedAt: now,
      });
    }

    batch.set('stockMovements', createId('mov'), {
      ownerId,
      type: 'in',
      productId: prod.id,
      productName: prod.name,
      fromWarehouseId: '',
      toWarehouseId: order.warehouseId,
      quantity: order.quantity,
      systemQty: curWh,
      actualQty: nextWh,
      unitCost: order.unitCost,
      note: `Ta'minot qabuli ${order.orderNumber} (${order.supplierName})`,
      createdAt: now,
      updatedAt: now,
    });
  }

  const totalWithDelivery = order.totalCost + (order.deliveryFee || 0);
  if (paymentMode === 'credit' && supplier && totalWithDelivery > 0) {
    batch.update('suppliers', supplier.id, {
      balanceOwed: Math.max(0, supplier.balanceOwed + totalWithDelivery),
      updatedAt: now,
    });
  } else if (paymentMode === 'paid' && cashbox && totalWithDelivery > 0) {
    const deductAmount =
      cashbox.currency === 'USD'
        ? Number((totalWithDelivery / usdRate).toFixed(2))
        : totalWithDelivery;
    batch.update('cashboxes', cashbox.id, {
      balance: cashbox.balance - deductAmount,
      updatedAt: now,
    });
    batch.set('transactions', createId('tx'), {
      ownerId,
      type: 'expense',
      category: 'Yog‘och va xomashyo xaridi',
      amount: totalWithDelivery,
      cashboxId: cashbox.id,
      cashboxName: cashbox.name,
      toCashboxId: '',
      toCashboxName: '',
      referenceId: order.id,
      description: `Ta'minot to‘lovi ${order.orderNumber} (${order.supplierName})`,
      createdAt: now,
      updatedAt: now,
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `supplyOrders/${order.id}`);
  }
}

export async function paySupplierAction(params: {
  ownerId: string;
  supplier: Supplier;
  amount: number;
  cashbox: Cashbox;
  usdRate?: number;
  note: string;
}): Promise<void> {
  const { ownerId, supplier, amount, cashbox, usdRate = 12850, note } = params;
  const now = tsNow();
  const batch = dataWriteBatch();

  const uzsAmount = cashbox.currency === 'USD' ? Math.round(amount * usdRate) : amount;

  batch.update('suppliers', supplier.id, {
    balanceOwed: Math.max(0, supplier.balanceOwed - uzsAmount),
    updatedAt: now,
  });

  batch.update('cashboxes', cashbox.id, {
    balance: cashbox.balance - amount,
    updatedAt: now,
  });

  batch.set('transactions', createId('tx'), {
    ownerId,
    type: 'expense',
    category: 'Ta’minotchiga to‘lov',
    amount: uzsAmount,
    cashboxId: cashbox.id,
    cashboxName: cashbox.name,
    toCashboxId: '',
    toCashboxName: '',
    referenceId: supplier.id,
    description: `${supplier.name}: ${note || 'Qarz to‘lovi'}${
      cashbox.currency === 'USD' ? ` (${amount} USD)` : ''
    }`.slice(0, 300),
    createdAt: now,
    updatedAt: now,
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `suppliers/${supplier.id}`);
  }
}

export async function zeroCashboxesOnlyAction(cashboxes: Cashbox[]): Promise<void> {
  if (cashboxes.length === 0) return;
  const now = tsNow();
  const batch = dataWriteBatch();
  for (const cb of cashboxes) {
    batch.update('cashboxes', cb.id, {
      balance: 0,
      updatedAt: now,
    });
  }
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'cashboxes');
  }
}

export async function deleteTransactionAction(params: {
  tx: Transaction;
  cashboxes: Cashbox[];
  usdRate?: number;
}): Promise<void> {
  const { tx, cashboxes, usdRate = 12850 } = params;
  const now = tsNow();
  const batch = dataWriteBatch();

  const fromCb = cashboxes.find((c) => c.id === tx.cashboxId);
  const toCb = tx.toCashboxId ? cashboxes.find((c) => c.id === tx.toCashboxId) : undefined;

  const usdMatch = tx.description.match(/\((\d+(?:\.\d+)?)\s*USD\)/i);
  const parsedUsd = usdMatch ? Number(usdMatch[1]) : null;

  if (fromCb) {
    const rawFromAmt =
      fromCb.currency === 'USD'
        ? parsedUsd !== null && !isNaN(parsedUsd)
          ? parsedUsd
          : Number((tx.amount / usdRate).toFixed(2))
        : tx.amount;

    const delta =
      tx.type === 'income' ? -rawFromAmt : rawFromAmt; // income -> subtract, expense/transfer-out -> add back

    batch.update('cashboxes', fromCb.id, {
      balance: Number((fromCb.balance + delta).toFixed(2)),
      updatedAt: now,
    });
  }

  if (tx.type === 'transfer' && toCb) {
    const rawToAmt =
      toCb.currency === 'USD'
        ? parsedUsd !== null && !isNaN(parsedUsd) && fromCb?.currency === 'USD'
          ? parsedUsd
          : Number((tx.amount / usdRate).toFixed(2))
        : tx.amount;

    batch.update('cashboxes', toCb.id, {
      balance: Number((toCb.balance - rawToAmt).toFixed(2)),
      updatedAt: now,
    });
  }

  batch.delete('transactions', tx.id);

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `transactions/${tx.id}`);
  }
}

