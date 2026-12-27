import { Timestamp } from 'firebase/firestore';

export type ModuleId =
  | 'analitika'
  | 'dashboard'
  | 'pos'
  | 'sotuvlar'
  | 'distributsiya'
  | 'crm'
  | 'logistics'
  | 'warehouse'
  | 'finance'
  | 'hr'
  | 'malumotlar'
  | 'settings'
  | 'asosiy_ekran'
  | 'admin_panel'
  | 'ilovalar'
  | 'yordam'
  | 'production'
  | 'reports'
  | 'menu';

export type BitoSectionId =
  | 'analitika'
  | 'pos'
  | 'sotuvlar'
  | 'distributsiya'
  | 'crm'
  | 'logistics'
  | 'warehouse'
  | 'finance'
  | 'hr'
  | 'malumotlar'
  | 'settings'
  | 'asosiy_ekran'
  | 'admin_panel'
  | 'ilovalar'
  | 'yordam';

export type AccessRole = 'admin' | 'manager' | 'kassir' | 'omborchi';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  phone?: string;
  businessName: string;
  role: 'owner' | 'staff';
  usdRate?: number;
  taxRate?: number;
  receiptFooter?: string;
  adminPin?: string;
  v4ZeroMigrated?: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Warehouse {
  id: string;
  ownerId: string;
  name: string;
  location: string;
  type: 'baza' | 'ombor' | 'sex';
  isActive: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type ProductUnit = 'm3' | 'dona' | 'metr' | 'm2' | 'komplekt';

export interface Product {
  id: string;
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
  imageUrl: string;
  requiresMarking?: boolean;
  markingCode?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StockLevel {
  id: string;
  ownerId: string;
  productId: string;
  warehouseId: string;
  quantity: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Cashbox {
  id: string;
  ownerId: string;
  name: string;
  type: 'naqd' | 'terminal' | 'online' | 'bank';
  currency: 'UZS' | 'USD';
  balance: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CashboxShift {
  id: string;
  ownerId: string;
  dateKey: string;
  shiftLabel: string;
  status: 'open' | 'closed';
  openedBy: string;
  closedBy: string;
  openedAtIso: string;
  closedAtIso: string;
  salesCount: number;
  totalSales: number;
  totalIncome: number;
  totalExpense: number;
  paidCash: number;
  paidCard: number;
  paidOnline: number;
  paidTransfer: number;
  debtAdded: number;
  openingBalance: number;
  closingBalance: number;
  note: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Customer {
  id: string;
  ownerId: string;
  name: string;
  phone: string;
  address: string;
  discountPercent: number;
  cashbackPercent?: number;
  bonusPoints?: number;
  creditLimit: number;
  debtBalance: number;
  advanceBalance: number;
  totalPurchases: number;
  notes: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SaleItem {
  productId: string;
  name: string;
  unit: ProductUnit;
  qty: number;
  unitPrice: number;
  costPrice: number;
  total: number;
}

export interface Sale {
  id: string;
  ownerId: string;
  receiptNumber: string;
  customerId: string;
  customerName: string;
  warehouseId: string;
  items: SaleItem[];
  subtotal: number;
  discountAmount: number;
  totalAmount: number;
  paidCash: number;
  paidCard: number;
  paidOnline: number;
  paidTransfer: number;
  paidTotal: number;
  debtAdded: number;
  overpaymentAllocated: number;
  status: 'completed' | 'returned';
  cashierName: string;
  note: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Transaction {
  id: string;
  ownerId: string;
  type: 'income' | 'expense' | 'transfer';
  category: string;
  amount: number;
  cashboxId: string;
  cashboxName: string;
  toCashboxId: string;
  toCashboxName: string;
  referenceId: string;
  description: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StockMovement {
  id: string;
  ownerId: string;
  type: 'in' | 'out' | 'transfer' | 'inventory' | 'production' | 'return';
  productId: string;
  productName: string;
  fromWarehouseId: string;
  toWarehouseId: string;
  quantity: number;
  systemQty: number;
  actualQty: number;
  unitCost: number;
  note: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Production {
  id: string;
  ownerId: string;
  batchNumber: string;
  rawProductId: string;
  rawProductName: string;
  rawQty: number;
  finishedProductId: string;
  finishedProductName: string;
  finishedQty: number;
  wasteQty: number;
  laborCost: number;
  warehouseId: string;
  status: 'planned' | 'in_progress' | 'completed';
  note: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Supplier {
  id: string;
  ownerId: string;
  name: string;
  company: string;
  phone: string;
  category: string;
  balanceOwed: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SupplyOrder {
  id: string;
  ownerId: string;
  orderNumber: string;
  supplierId: string;
  supplierName: string;
  warehouseId: string;
  productId: string;
  productName: string;
  quantity: number;
  unitCost: number;
  totalCost: number;
  deliveryFee: number;
  driverInfo: string;
  status: 'ordered' | 'in_transit' | 'received';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Employee {
  id: string;
  ownerId: string;
  name: string;
  phone: string;
  role: 'admin' | 'kassir' | 'omborchi' | 'usta' | 'haydovchi';
  salary: number;
  rating: number;
  status: 'active' | 'inactive';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface TaskItem {
  id: string;
  ownerId: string;
  title: string;
  employeeId: string;
  employeeName: string;
  priority: 'low' | 'medium' | 'high';
  dueDate: string;
  status: 'pending' | 'in_progress' | 'done';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface WebhookConfig {
  id: string;
  ownerId: string;
  name: string;
  url: string;
  events: string[];
  secretToken: string;
  isActive: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Installment {
  id: string;
  ownerId: string;
  saleId: string;
  receiptNumber: string;
  customerId: string;
  customerName: string;
  amount: number;
  paidAmount: number;
  dueDate: string;
  status: 'pending' | 'paid';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PromoCode {
  id: string;
  ownerId: string;
  code: string;
  discountPercent: number;
  usageCount: number;
  isActive: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface OnlineOrder {
  id: string;
  ownerId: string;
  orderNumber: string;
  source: 'telegram' | 'website' | 'uzum' | 'preseller';
  customerName: string;
  customerPhone: string;
  address: string;
  courierName: string;
  itemsSummary: string;
  totalAmount: number;
  status: 'new' | 'delivering' | 'delivered' | 'cancelled';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export function formatUZS(amount: number): string {
  const rounded = Math.round(amount);
  return new Intl.NumberFormat('uz-UZ').format(rounded).replace(/,/g, ' ') + " so'm";
}

export function formatUSD(amount: number): string {
  return '$' + new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(amount);
}

export function formatCurrency(amount: number, currency: 'UZS' | 'USD'): string {
  return currency === 'USD' ? formatUSD(amount) : formatUZS(amount);
}

export function formatQty(qty: number, unit?: ProductUnit): string {
  const formatted = Number.isInteger(qty) ? qty.toString() : qty.toFixed(2);
  if (!unit) return formatted;
  const labels: Record<ProductUnit, string> = {
    m3: 'm³',
    dona: 'dona',
    metr: 'm',
    m2: 'm²',
    komplekt: 'komplekt',
  };
  return `${formatted} ${labels[unit]}`;
}

export function toDateObj(ts?: Timestamp | string | Date | number | null): Date {
  if (!ts) return new Date();
  if (ts instanceof Date) return ts;
  if (typeof ts === 'string' || typeof ts === 'number') {
    const parsed = new Date(ts);
    return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  }
  if (typeof ts.toDate === 'function') return ts.toDate();
  return new Date();
}

export function formatDateTime(ts?: Timestamp | null): string {
  const d = toDateObj(ts);
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function createId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`;
}

export function generateBarcode(): string {
  const base = Math.floor(100000000000 + Math.random() * 899999999999);
  return String(base);
}

export function parseSaleNoteMeta(note?: string): {
  comment: string;
  onlineLabel: string;
  bankLabel: string;
  dueDateLabel: string;
} {
  const raw = (note || '').trim();
  if (!raw) {
    return {
      comment: '',
      onlineLabel: 'Klik / Payme',
      bankLabel: 'Bank',
      dueDateLabel: '',
    };
  }
  const parts = raw
    .split('·')
    .map((p) => p.trim())
    .filter(Boolean);
  let onlineLabel = 'Klik / Payme';
  let bankLabel = 'Bank';
  let dueDateLabel = '';
  const commentParts: string[] = [];

  for (const part of parts) {
    const onlineMatch = part.match(/^Onlayn:\s*(.+)$/i);
    if (onlineMatch) {
      onlineLabel = onlineMatch[1].trim() || onlineLabel;
      continue;
    }
    const bankMatch = part.match(/^Bank:\s*(.+)$/i);
    if (bankMatch) {
      bankLabel = bankMatch[1].trim() || bankLabel;
      continue;
    }
    const dueMatch = part.match(/^Muddat:\s*(\d{4}-\d{2}-\d{2})$/i);
    if (dueMatch) {
      const [y, m, d] = dueMatch[1].split('-');
      dueDateLabel = `${d}.${m}.${y}`;
      continue;
    }
    commentParts.push(part);
  }

  return {
    comment: commentParts.join(' · '),
    onlineLabel,
    bankLabel,
    dueDateLabel,
  };
}
