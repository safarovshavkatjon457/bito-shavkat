import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { AlertTriangle, ArrowLeft, Lock, Menu, Plus, RefreshCw, Search, X } from 'lucide-react';
import { AddProductModal } from './components/AddProductModal';
import { AuthScreen, formatLoginForDisplay, RegisteredProfileDraft } from './components/AuthScreen';
import { BarcodeScannerModal } from './components/BarcodeScannerModal';
import { BitoCashboxView } from './components/BitoCashboxView';
import { BitoDrawer } from './components/BitoDrawer';
import { BitoExtraViews } from './components/BitoExtraViews';
import { BitoFinanceViews } from './components/BitoFinanceViews';
import { BitoPosView } from './components/BitoPosView';
import { BitoSalesView } from './components/BitoSalesView';
import {
  BitoCustomersView,
  BitoDashboardView,
  BitoHrView,
  BitoProductsView,
  BitoSettingsView,
  BitoSuppliersView,
} from './components/BitoSimpleLists';
import { BitoSubmenuList } from './components/BitoSubmenuList';
import { CrmModule } from './components/modules/CrmModule';
import { LogisticsModule } from './components/modules/LogisticsModule';
import { ProductionModule } from './components/modules/ProductionModule';
import { ReportsModule } from './components/modules/ReportsModule';
import { WarehouseModule } from './components/modules/WarehouseModule';
import { OfflineIndicator } from './components/PWAInstallButton';
import { ToastProvider, useToast } from './components/ToastContext';
import {
  ALL_BITO_SUBMENU_ITEMS,
  BITO_SUBMENU_ITEMS,
  BitoSubmenuItemDef,
  getBitoSectionTitle,
  getBitoSubmenuItem,
} from './data/bitoMenuConfig';
import { auth, checkServerConnection, db, extractFriendlyError } from './firebase';
import {
  LOCAL_UID,
  subscribeLocalCollection,
  subscribeLocalDoc,
} from './services/dataClient';
import { ensureUserAndSeed } from './services/seedService';
import {
  AccessRole,
  BitoSectionId,
  Cashbox,
  CashboxShift,
  Customer,
  Employee,
  formatUZS,
  Installment,
  OnlineOrder,
  Product,
  Production,
  PromoCode,
  Sale,
  StockLevel,
  StockMovement,
  Supplier,
  SupplyOrder,
  TaskItem,
  toDateObj,
  Transaction,
  UserProfile,
  Warehouse,
} from './types';

const FINANCE_CUSTOM_IDS = new Set([
  'fin_hisob_faktura',
  'fin_soliqlar',
  'fin_valyutalar',
  'fin_tranzaksiya_turlari',
  'fin_qoshimcha_xarajatlar',
  'fin_shartnomalar',
  'fin_3shaxs_balansi',
]);

const EXTRA_CUSTOM_IDS = new Set([
  'an_savdo_xulosasi',
  'an_kirim_chiqim',
  'an_debit_kredit',
  'an_mahsulotlar',
  'an_kategoriya_tannarx',
  'md_birliklar',
  'md_zaxira',
  'adm_roles',
  'adm_pin',
  'adm_status',
  'app_pwa',
  'app_scanner',
  'app_integrations',
  'hlp_guide',
  'hlp_faq',
  'hlp_contact',
]);

const SEARCHABLE_DIRECT_SECTIONS = new Set<BitoSectionId>(['crm', 'logistics']);

const SEARCHABLE_SUBITEM_IDS = new Set([
  'wh_qoldiq',
  'wh_xomashyo',
  'wh_yarim_tayyor',
  'md_mahsulotlar',
  'cr_mijozlar',
  'cr_qarzdorlar',
]);

const ADD_PRODUCT_SHORTCUT_IDS = new Set([
  'wh_qoldiq',
  'wh_xomashyo',
  'wh_yarim_tayyor',
  'md_mahsulotlar',
]);

// Majburiy kirish va ro'yxatdan o'tish (bitta akkaunt barcha telefonlarda sinxron ishlaydi)
const REQUIRE_LOGIN = true;

function MainAppShell() {
  const { showSuccess } = useToast();
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const pendingProfileRef = React.useRef<RegisteredProfileDraft | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  // Exact Bito navigation state
  const [activeSection, setActiveSection] = useState<BitoSectionId>('analitika');
  const [activeSubItemId, setActiveSubItemId] = useState<string | null>(null);
  const [showWarehouseStockOps, setShowWarehouseStockOps] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    setShowWarehouseStockOps(false);
  }, [activeSubItemId, activeSection]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [headerSearchQuery, setHeaderSearchQuery] = useState('');
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [globalSearchText, setGlobalSearchText] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [globalAddProductOpen, setGlobalAddProductOpen] = useState(false);
  const [triggerAddNonce, setTriggerAddNonce] = useState(0);

  // Favorites (starred items shown in "Asosiy ekran")
  const [favorites, setFavorites] = useState<string[]>([]);

  // Global Branch & Role Access Control
  const [selectedBranchId, setSelectedBranchId] = useState<string>('all');
  const [accessRole, setAccessRole] = useState<AccessRole>('admin');
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [pinMode, setPinMode] = useState<'role' | 'lock'>('role');
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState(false);
  const [pendingRole, setPendingRole] = useState<AccessRole>('admin');

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [stockLevels, setStockLevels] = useState<StockLevel[]>([]);
  const [cashboxes, setCashboxes] = useState<Cashbox[]>([]);
  const [cashboxShifts, setCashboxShifts] = useState<CashboxShift[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [productions, setProductions] = useState<Production[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [supplyOrders, setSupplyOrders] = useState<SupplyOrder[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [promoCodes, setPromoCodes] = useState<PromoCode[]>([]);
  const [installments, setInstallments] = useState<Installment[]>([]);
  const [onlineOrders, setOnlineOrders] = useState<OnlineOrder[]>([]);

  useEffect(() => {
    const fid = user ? user.uid : LOCAL_UID;
    try {
      const saved = localStorage.getItem(`bito_favorites_${fid}`);
      setFavorites(saved ? (JSON.parse(saved) as string[]) : []);
    } catch {
      setFavorites([]);
    }
  }, [user]);

  const toggleFavorite = useCallback(
    (itemId: string) => {
      const fid = user ? user.uid : LOCAL_UID;
      setFavorites((prev) => {
        const next = prev.includes(itemId) ? prev.filter((id) => id !== itemId) : [...prev, itemId];
        try {
          localStorage.setItem(`bito_favorites_${fid}`, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
    },
    [user]
  );

  const initUserWorkspace = useCallback(async (u: User) => {
    setSeeding(true);
    setSyncError(null);
    try {
      const conn = await checkServerConnection();
      if (!conn.ok) {
        setSyncError(conn.reason || "Server bilan aloqa o'rnatilmadi.");
      }
      const preferredProfile = pendingProfileRef.current || undefined;
      pendingProfileRef.current = null;
      await ensureUserAndSeed(u, preferredProfile);
    } catch (err) {
      setSyncError(extractFriendlyError(err));
    } finally {
      setSeeding(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      setAuthReady(true);
      if (u) {
        setAuthModalOpen(false);
        await initUserWorkspace(u);
      } else {
        setSyncError(null);
        setProfile(null);
        setWarehouses([]);
        setProducts([]);
        setStockLevels([]);
        setCashboxes([]);
        setCashboxShifts([]);
        setCustomers([]);
        setSales([]);
        setTransactions([]);
        setMovements([]);
        setProductions([]);
        setSuppliers([]);
        setSupplyOrders([]);
        setEmployees([]);
        setTasks([]);
        setPromoCodes([]);
        setInstallments([]);
        setOnlineOrders([]);
      }
    });
    return () => unsub();
  }, [initUserWorkspace]);

  const effectiveUid = user ? user.uid : LOCAL_UID;
  const isGuestMode = !user;

  useEffect(() => {
    if (!authReady) return;
    if (!user && REQUIRE_LOGIN) return;

    const sortByCreatedDesc = <T extends { createdAt?: Sale['createdAt'] }>(arr: T[]) =>
      [...arr].sort((a, b) => toDateObj(b.createdAt).getTime() - toDateObj(a.createdAt).getTime());

    const unsubs: Array<() => void> = [];

    if (!user) {
      // Guest / Local mode — opens immediately with zero login screen and zero permission errors
      unsubs.push(
        subscribeLocalDoc<UserProfile>('users', LOCAL_UID, (data) => {
          if (data) setProfile(data);
        })
      );
      const watchLocal = <T extends { id: string; createdAt?: Sale['createdAt'] }>(
        name: string,
        setter: React.Dispatch<React.SetStateAction<T[]>>
      ) => {
        unsubs.push(
          subscribeLocalCollection<T>(name, (list) => {
            setter(sortByCreatedDesc(list));
          })
        );
      };

      watchLocal<Warehouse>('warehouses', setWarehouses);
      watchLocal<Product>('products', setProducts);
      watchLocal<StockLevel>('stockLevels', setStockLevels);
      watchLocal<Cashbox>('cashboxes', setCashboxes);
      watchLocal<CashboxShift>('cashboxShifts', setCashboxShifts);
      watchLocal<Customer>('customers', setCustomers);
      watchLocal<Sale>('sales', setSales);
      watchLocal<Transaction>('transactions', setTransactions);
      watchLocal<StockMovement>('stockMovements', setMovements);
      watchLocal<Production>('productions', setProductions);
      watchLocal<Supplier>('suppliers', setSuppliers);
      watchLocal<SupplyOrder>('supplyOrders', setSupplyOrders);
      watchLocal<Employee>('employees', setEmployees);
      watchLocal<TaskItem>('tasks', setTasks);
      watchLocal<PromoCode>('promoCodes', setPromoCodes);
      watchLocal<Installment>('installments', setInstallments);
      watchLocal<OnlineOrder>('onlineOrders', setOnlineOrders);

      return () => {
        unsubs.forEach((u) => u());
      };
    }

    const uid = user.uid;
    const onSnapshotErr = (err: unknown, pathName: string) => {
      console.error(`Snapshot error (${pathName}):`, err);
      setSyncError(extractFriendlyError(err));
    };

    unsubs.push(
      onSnapshot(
        doc(db, 'users', uid),
        (snap) => {
          if (snap.exists()) setProfile(snap.data() as UserProfile);
        },
        (err) => onSnapshotErr(err, `users/${uid}`)
      )
    );

    const watchCollection = <T extends { id: string; createdAt?: Sale['createdAt'] }>(
      name: string,
      setter: React.Dispatch<React.SetStateAction<T[]>>
    ) => {
      const q = query(collection(db, name), where('ownerId', '==', uid));
      unsubs.push(
        onSnapshot(
          q,
          (snap) => {
            const list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as T));
            setter(sortByCreatedDesc(list));
          },
          (err) => onSnapshotErr(err, name)
        )
      );
    };

    watchCollection<Warehouse>('warehouses', setWarehouses);
    watchCollection<Product>('products', setProducts);
    watchCollection<StockLevel>('stockLevels', setStockLevels);
    watchCollection<Cashbox>('cashboxes', setCashboxes);
    watchCollection<CashboxShift>('cashboxShifts', setCashboxShifts);
    watchCollection<Customer>('customers', setCustomers);
    watchCollection<Sale>('sales', setSales);
    watchCollection<Transaction>('transactions', setTransactions);
    watchCollection<StockMovement>('stockMovements', setMovements);
    watchCollection<Production>('productions', setProductions);
    watchCollection<Supplier>('suppliers', setSuppliers);
    watchCollection<SupplyOrder>('supplyOrders', setSupplyOrders);
    watchCollection<Employee>('employees', setEmployees);
    watchCollection<TaskItem>('tasks', setTasks);
    watchCollection<PromoCode>('promoCodes', setPromoCodes);
    watchCollection<Installment>('installments', setInstallments);
    watchCollection<OnlineOrder>('onlineOrders', setOnlineOrders);

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, user]);

  useEffect(() => {
    if (accessRole === 'kassir' && (activeSection === 'finance' || activeSection === 'hr')) {
      setActiveSection('pos');
      setActiveSubItemId(null);
    }
  }, [accessRole, activeSection]);

  const globalSearchMatches = useMemo(() => {
    const q = globalSearchText.trim().toLowerCase();
    if (!q) return { items: ALL_BITO_SUBMENU_ITEMS.slice(0, 8), prods: [] as Product[] };
    const items = ALL_BITO_SUBMENU_ITEMS.filter(
      (i) => i.label.toLowerCase().includes(q) || (i.keywords || '').toLowerCase().includes(q)
    );
    const prods = products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.barcode.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          (p.dimensions || '').toLowerCase().includes(q)
      )
      .slice(0, 6);
    return { items, prods };
  }, [globalSearchText, products]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F2F3F5] flex items-center justify-center">
        <div className="text-sm text-[#0A3EFF] font-semibold">Yuklanmoqda...</div>
      </div>
    );
  }

  if (!user && REQUIRE_LOGIN) {
    return (
      <>
        <AuthScreen
          onRegisteredProfile={(draft) => {
            pendingProfileRef.current = draft;
          }}
        />
        <OfflineIndicator />
      </>
    );
  }

  const businessName = profile?.businessName || 'BITO SHAVKAT';
  const usdRate = profile?.usdRate || 12850;
  const adminPin = profile?.adminPin || '1234';
  const displayName =
    profile?.displayName ||
    user?.displayName ||
    formatLoginForDisplay(user?.email) ||
    user?.phoneNumber ||
    'Foydalanuvchi';
  const userContact =
    profile?.phone || user?.phoneNumber || formatLoginForDisplay(user?.email) || '';

  const handleSelectSection = (id: BitoSectionId) => {
    setActiveSection(id);
    setActiveSubItemId(null);
    setSearchOpen(false);
    setHeaderSearchQuery('');
  };

  const handleSelectSubItem = (item: BitoSubmenuItemDef) => {
    setActiveSection(item.sectionId);
    setActiveSubItemId(item.id);
    setSearchOpen(false);
    setHeaderSearchQuery('');
  };

  const handleQuickAdd = (item: BitoSubmenuItemDef) => {
    if (ADD_PRODUCT_SHORTCUT_IDS.has(item.id)) {
      setGlobalAddProductOpen(true);
      return;
    }
    setActiveSection(item.sectionId);
    setActiveSubItemId(item.id);
    setSearchOpen(false);
    setHeaderSearchQuery('');
    setTriggerAddNonce((n) => n + 1);
  };

  const handleRoleChange = (nextRole: AccessRole) => {
    if (
      (accessRole === 'kassir' || accessRole === 'omborchi') &&
      (nextRole === 'admin' || nextRole === 'manager')
    ) {
      setPinMode('role');
      setPendingRole(nextRole);
      setPinInput('');
      setPinError(false);
      setPinModalOpen(true);
      return;
    }
    setAccessRole(nextRole);
  };

  const handleOpenPinLock = () => {
    setPinMode('lock');
    setPinInput('');
    setPinError(false);
    setPinModalOpen(true);
  };

  const handleVerifyPin = (e: React.FormEvent) => {
    e.preventDefault();
    if (pinInput.trim() === adminPin) {
      if (pinMode === 'role') setAccessRole(pendingRole);
      setPinModalOpen(false);
      setPinError(false);
    } else {
      setPinError(true);
    }
  };

  const handleExportBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      businessName,
      usdRate,
      warehouses,
      cashboxes,
      products,
      customers,
      suppliers,
      sales,
      transactions,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bito-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showSuccess('Zaxira nusxa yuklab olindi');
  };

  // Views that render their own full-bleed electric blue header (zero double headers!)
  const usesCustomHeader = Boolean(
    (activeSection === 'pos' && !activeSubItemId) ||
      (activeSection === 'sotuvlar' && !activeSubItemId) ||
      activeSubItemId === 'st_list' ||
      activeSubItemId === 'st_qaytarish' ||
      activeSubItemId === 'st_chek' ||
      activeSubItemId === 'fin_kassa' ||
      activeSubItemId === 'md_kassalar' ||
      (activeSubItemId === 'wh_kirim_chiqim' && !showWarehouseStockOps)
  );

  const activeSubItem = activeSubItemId ? getBitoSubmenuItem(activeSubItemId) : undefined;
  const headerTitle = activeSubItem ? activeSubItem.label : getBitoSectionTitle(activeSection);
  const showBackArrow = Boolean(activeSubItem);
  const showHeaderSearch = Boolean(
    (!activeSubItem && SEARCHABLE_DIRECT_SECTIONS.has(activeSection)) ||
      (activeSubItem &&
        (FINANCE_CUSTOM_IDS.has(activeSubItem.id) ||
          EXTRA_CUSTOM_IDS.has(activeSubItem.id) ||
          SEARCHABLE_SUBITEM_IDS.has(activeSubItem.id)))
  );
  const showHeaderAddProduct = Boolean(
    (!activeSubItem && (activeSection === 'analitika' || activeSection === 'warehouse')) ||
      (activeSubItem && ADD_PRODUCT_SHORTCUT_IDS.has(activeSubItem.id))
  );

  const favoriteItems = favorites
    .map((id) => getBitoSubmenuItem(id))
    .filter((i): i is BitoSubmenuItemDef => Boolean(i));

  const renderMainContent = () => {
    if (seeding) {
      return (
        <div className="bg-white border-b border-slate-200 p-12 text-center">
          <p className="text-sm font-medium text-[#0A3EFF]">Yuklanmoqda...</p>
        </div>
      );
    }

    // === DIRECT 1-TO-1 BITO SCREENS (Exact Screenshots!) ===

    // 1. POS ("Chek 0(0)" — Screenshot 8 + Compact Thermal Receipt!)
    if (activeSection === 'pos' && !activeSubItemId) {
      return (
        <BitoPosView
          ownerId={effectiveUid}
          userName={displayName}
          businessName={businessName}
          receiptFooter={profile?.receiptFooter}
          selectedBranchId={selectedBranchId}
          products={products}
          warehouses={warehouses}
          stockLevels={stockLevels}
          customers={customers}
          cashboxes={cashboxes}
          cashboxShifts={cashboxShifts}
          sales={sales}
          promoCodes={promoCodes}
          onOpenMenu={() => setDrawerOpen(true)}
          onOpenAddProduct={() => setGlobalAddProductOpen(true)}
          onOpenSales={() => handleSelectSection('sotuvlar')}
        />
      );
    }

    // 2. Sotuvlar (EXACT Screenshot 9: Hammasi | Qoralama | Yangi | Jarayonda + Date cards!)
    if (activeSection === 'sotuvlar' && !activeSubItemId) {
      return (
        <BitoSalesView
          ownerId={effectiveUid}
          businessName={businessName}
          receiptFooter={profile?.receiptFooter}
          sales={sales}
          products={products}
          stockLevels={stockLevels}
          customers={customers}
          cashboxes={cashboxes}
          onOpenMenu={() => setDrawerOpen(true)}
          onOpenPos={() => handleSelectSection('pos')}
        />
      );
    }

    // 3. Direct Simple Mijozlar
    if (activeSection === 'crm' && !activeSubItemId) {
      return (
        <BitoCustomersView
          ownerId={effectiveUid}
          searchQuery={headerSearchQuery}
          customers={customers}
          cashboxes={cashboxes}
        />
      );
    }

    // 4. Direct Simple Ta'minot
    if (activeSection === 'logistics' && !activeSubItemId) {
      return (
        <BitoSuppliersView
          ownerId={effectiveUid}
          searchQuery={headerSearchQuery}
          suppliers={suppliers}
          orders={supplyOrders}
          products={products}
          warehouses={warehouses}
          stockLevels={stockLevels}
          cashboxes={cashboxes}
        />
      );
    }

    // 5. Direct Simple HR
    if (activeSection === 'hr' && !activeSubItemId) {
      return <BitoHrView ownerId={effectiveUid} employees={employees} tasks={tasks} />;
    }

    // 6. Direct Simple Sozlamalar
    if (activeSection === 'settings' && !activeSubItemId) {
      return (
        <BitoSettingsView
          ownerId={effectiveUid}
          profile={profile}
          isGuest={isGuestMode}
          onOpenAuth={() => setAuthModalOpen(true)}
          onSignOut={() => signOut(auth)}
        />
      );
    }

    // 7. "Asosiy ekran" — starred shortcuts
    if (activeSection === 'asosiy_ekran' && !activeSubItemId) {
      return (
        <BitoSubmenuList
          sectionTitle="Asosiy ekran (Saralanganlar)"
          items={favoriteItems}
          favorites={favorites}
          onToggleFavorite={toggleFavorite}
          onSelect={handleSelectSubItem}
          onQuickAdd={handleQuickAdd}
          emptyText="Hozircha saralangan bo'limlar yo'q. Istalgan bo'lim yonidagi yulduzcha (★) ni bosing."
        />
      );
    }

    // 8. Submenu Lists (Analitika Screenshot 1, Moliya Screenshot 4, Ombor Screenshot 7, etc.)
    if (!activeSubItemId) {
      return (
        <BitoSubmenuList
          sectionTitle={getBitoSectionTitle(activeSection)}
          items={BITO_SUBMENU_ITEMS[activeSection] || []}
          favorites={favorites}
          onToggleFavorite={toggleFavorite}
          onSelect={handleSelectSubItem}
          onQuickAdd={handleQuickAdd}
        />
      );
    }

    // === INNER SUB-SCREENS ===

    // Cashbox & Ombor -> Kirimlar (simple 1-day cashbox, open/close shift, uniform sold items list, Tarix)
    if (
      activeSubItemId === 'fin_kassa' ||
      activeSubItemId === 'md_kassalar' ||
      (activeSubItemId === 'wh_kirim_chiqim' && !showWarehouseStockOps)
    ) {
      const fromWarehouseKirim = activeSubItemId === 'wh_kirim_chiqim';
      return (
        <BitoCashboxView
          key={activeSubItemId}
          ownerId={effectiveUid}
          userName={displayName}
          businessName={businessName}
          usdRate={usdRate}
          cashboxes={cashboxes}
          cashboxShifts={cashboxShifts}
          transactions={transactions}
          sales={sales}
          products={products}
          stockLevels={stockLevels}
          customers={customers}
          initialTab={fromWarehouseKirim ? 'income' : 'all'}
          headerTitlePrefix={fromWarehouseKirim ? 'Kirimlar' : 'Kassa'}
          onOpenWarehouseInOut={
            fromWarehouseKirim ? () => setShowWarehouseStockOps(true) : undefined
          }
          onBack={() => {
            setShowWarehouseStockOps(false);
            setActiveSubItemId(null);
          }}
        />
      );
    }

    // Simple Dashboard
    if (activeSubItemId === 'an_dashbord') {
      return (
        <BitoDashboardView
          usdRate={usdRate}
          sales={sales}
          cashboxes={cashboxes}
          products={products}
          customers={customers}
          onOpenPos={() => handleSelectSection('pos')}
          onOpenCashbox={() => {
            setActiveSection('finance');
            setActiveSubItemId('fin_kassa');
          }}
          onOpenSales={() => handleSelectSection('sotuvlar')}
          onOpenAddProduct={() => setGlobalAddProductOpen(true)}
        />
      );
    }

    // Simple Products list
    if (
      activeSubItemId === 'wh_qoldiq' ||
      activeSubItemId === 'wh_xomashyo' ||
      activeSubItemId === 'wh_yarim_tayyor' ||
      activeSubItemId === 'md_mahsulotlar'
    ) {
      return (
        <BitoProductsView
          ownerId={effectiveUid}
          searchQuery={headerSearchQuery}
          products={products}
          warehouses={warehouses}
          stockLevels={stockLevels}
          onOpenAddProduct={() => setGlobalAddProductOpen(true)}
        />
      );
    }

    // Custom Bito Finance views (Valyutalar Screenshot 5, Soliqlar, etc.)
    if (FINANCE_CUSTOM_IDS.has(activeSubItemId)) {
      return (
        <BitoFinanceViews
          subItemId={activeSubItemId}
          searchQuery={headerSearchQuery}
          ownerId={effectiveUid}
          profile={profile}
          usdRate={usdRate}
          cashboxes={cashboxes}
          transactions={transactions}
          sales={sales}
          customers={customers}
          suppliers={suppliers}
          triggerAddNonce={triggerAddNonce}
        />
      );
    }

    // Custom Bito Extra views
    if (EXTRA_CUSTOM_IDS.has(activeSubItemId)) {
      return (
        <BitoExtraViews
          subItemId={activeSubItemId}
          searchQuery={headerSearchQuery}
          sales={sales}
          transactions={transactions}
          products={products}
          customers={customers}
          suppliers={suppliers}
          warehouses={warehouses}
          cashboxes={cashboxes}
          usdRate={usdRate}
          adminPin={adminPin}
          onOpenScanner={() => setScannerOpen(true)}
          onOpenPinLock={handleOpenPinLock}
          onOpenAddProduct={() => setGlobalAddProductOpen(true)}
          onExportBackup={handleExportBackup}
        />
      );
    }

    // Sotuvlar submenus (list, returns, receipts)
    if (
      activeSubItemId === 'st_list' ||
      activeSubItemId === 'st_qaytarish' ||
      activeSubItemId === 'st_chek'
    ) {
      return (
        <BitoSalesView
          key={activeSubItemId}
          ownerId={effectiveUid}
          businessName={businessName}
          receiptFooter={profile?.receiptFooter}
          sales={sales}
          products={products}
          stockLevels={stockLevels}
          customers={customers}
          cashboxes={cashboxes}
          onlyReturned={activeSubItemId === 'st_qaytarish'}
          onOpenMenu={() => setDrawerOpen(true)}
          onOpenPos={() => handleSelectSection('pos')}
        />
      );
    }

    // Mijozlar / Qarzdorlar submenus
    if (activeSubItemId === 'cr_mijozlar' || activeSubItemId === 'cr_qarzdorlar') {
      return (
        <BitoCustomersView
          key={activeSubItemId}
          ownerId={effectiveUid}
          searchQuery={headerSearchQuery}
          customers={customers}
          cashboxes={cashboxes}
          initialTab={activeSubItemId === 'cr_qarzdorlar' ? 'debt' : 'all'}
        />
      );
    }

    // HR submenus (employees, tasks, permissions)
    if (activeSubItemId === 'hr_xodimlar' || activeSubItemId === 'hr_vazifalar') {
      return (
        <BitoHrView
          key={activeSubItemId}
          ownerId={effectiveUid}
          employees={employees}
          tasks={tasks}
          initialTab={activeSubItemId === 'hr_vazifalar' ? 'task' : 'emp'}
        />
      );
    }

    if (activeSubItemId === 'hr_ruxsatlar') {
      return (
        <BitoExtraViews
          subItemId="adm_roles"
          searchQuery={headerSearchQuery}
          sales={sales}
          transactions={transactions}
          products={products}
          customers={customers}
          suppliers={suppliers}
          warehouses={warehouses}
          cashboxes={cashboxes}
          usdRate={usdRate}
          adminPin={adminPin}
          onOpenScanner={() => setScannerOpen(true)}
          onOpenPinLock={handleOpenPinLock}
          onOpenAddProduct={() => setGlobalAddProductOpen(true)}
          onExportBackup={handleExportBackup}
        />
      );
    }

    // Sozlamalar submenus
    if (
      activeSubItemId === 'set_profile' ||
      activeSubItemId === 'set_security' ||
      activeSubItemId === 'set_integrations' ||
      activeSubItemId === 'set_api' ||
      activeSubItemId === 'set_data'
    ) {
      return (
        <BitoSettingsView
          ownerId={effectiveUid}
          profile={profile}
          isGuest={isGuestMode}
          onOpenAuth={() => setAuthModalOpen(true)}
          onSignOut={() => signOut(auth)}
        />
      );
    }

    // Remaining operational actions wrapped cleanly
    const warehouseTab: 'stock' | 'inout' | 'transfer' | 'inventory' | 'warehouses' =
      activeSubItemId === 'md_filiallar' || activeSubItemId === 'set_branches'
        ? 'warehouses'
        : activeSubItemId === 'wh_kirim_chiqim' || activeSubItemId === 'wh_chiqarish'
          ? 'inout'
          : activeSubItemId === 'wh_inventar'
            ? 'inventory'
            : activeSubItemId === 'wh_ichki_sorov' ||
                activeSubItemId === 'wh_otkazma' ||
                activeSubItemId === 'wh_tashkilot_sorov' ||
                activeSubItemId === 'wh_tashkilot_kochirish'
              ? 'transfer'
              : 'stock';

    const logisticsTab: 'orders' | 'distribution' | 'suppliers' | 'transfers' =
      activeSubItemId === 'ds_otkazma' || activeSubItemId === 'lg_otkazma'
        ? 'transfers'
        : activeSubItemId.startsWith('ds_')
          ? 'distribution'
          : activeSubItemId === 'lg_taminotchi'
            ? 'suppliers'
            : 'orders';

    const crmTab: 'customers' | 'installments' | 'loyalty' =
      activeSubItemId === 'st_promo' || activeSubItemId === 'cr_sodiqlik'
        ? 'loyalty'
        : 'installments';

    return (
      <div className="p-3 sm:p-5 max-w-6xl mx-auto">
        {activeSubItemId === 'an_boshqalar' && (
          <ReportsModule
            accessRole={accessRole}
            sales={sales}
            transactions={transactions}
            products={products}
            productions={productions}
            supplyOrders={supplyOrders}
          />
        )}

        {(activeSubItemId === 'st_nasiya' ||
          activeSubItemId === 'st_promo' ||
          activeSubItemId === 'cr_muddatli' ||
          activeSubItemId === 'cr_sodiqlik') && (
          <CrmModule
            ownerId={effectiveUid}
            customers={customers}
            sales={sales}
            cashboxes={cashboxes}
            installments={installments}
            promoCodes={promoCodes}
            initialTab={crmTab}
          />
        )}

        {(activeSubItemId.startsWith('ds_') ||
          activeSubItemId === 'lg_xarid' ||
          activeSubItemId === 'lg_taminotchi' ||
          activeSubItemId === 'lg_otkazma') && (
          <LogisticsModule
            ownerId={effectiveUid}
            suppliers={suppliers}
            orders={supplyOrders}
            products={products}
            warehouses={warehouses}
            stockLevels={stockLevels}
            movements={movements}
            onlineOrders={onlineOrders}
            cashboxes={cashboxes}
            usdRate={usdRate}
            initialTab={logisticsTab}
          />
        )}

        {activeSubItemId === 'lg_ishlab_chiqarish' && (
          <ProductionModule
            ownerId={effectiveUid}
            accessRole={accessRole}
            productions={productions}
            products={products}
            warehouses={warehouses}
            stockLevels={stockLevels}
          />
        )}

        {(activeSubItemId.startsWith('wh_') ||
          activeSubItemId === 'md_filiallar' ||
          activeSubItemId === 'set_branches') && (
          <WarehouseModule
            ownerId={effectiveUid}
            accessRole={accessRole}
            selectedBranchId={selectedBranchId}
            products={products}
            warehouses={warehouses}
            stockLevels={stockLevels}
            movements={movements}
            onOpenAddProduct={() => setGlobalAddProductOpen(true)}
            initialTab={warehouseTab}
            initialIoType={activeSubItemId === 'wh_chiqarish' ? 'out' : 'in'}
          />
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#F2F3F5] text-slate-900 flex">
      {/* Exact Bito Drawer */}
      <BitoDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        activeSection={activeSection}
        onSelectSection={handleSelectSection}
        userName={displayName}
        userContact={userContact}
        businessName={businessName}
        accessRole={accessRole}
        selectedBranchId={selectedBranchId}
        warehouses={warehouses}
        isSyncing={seeding}
        onBranchChange={setSelectedBranchId}
        onRoleChange={handleRoleChange}
        onOpenSearch={() => {
          setGlobalSearchText('');
          setGlobalSearchOpen(true);
        }}
        onOpenScanner={() => setScannerOpen(true)}
        onOpenPinLock={handleOpenPinLock}
        onSyncNow={() => {
          if (user) initUserWorkspace(user);
          else showSuccess("Ma'lumotlar yangilandi");
        }}
        onOpenProfile={() => handleSelectSection('settings')}
        onSignOut={() => {
          if (user) signOut(auth);
          else setAuthModalOpen(true);
        }}
      />

      {/* Main Content */}
      <div className="flex-1 lg:pl-[290px] flex flex-col min-w-0 min-h-screen">
        {!usesCustomHeader && (
          <header className="sticky top-0 z-20 h-14 bg-[#0A3EFF] text-white px-2 sm:px-4 flex items-center justify-between gap-2 no-print shadow-xs">
            {searchOpen && showHeaderSearch ? (
              <div className="flex items-center gap-2 w-full">
                <button
                  type="button"
                  onClick={() => {
                    setSearchOpen(false);
                    setHeaderSearchQuery('');
                  }}
                  aria-label="Qidiruvni yopish"
                  className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-white/15 cursor-pointer shrink-0"
                >
                  <ArrowLeft className="w-6 h-6" />
                </button>
                <input
                  type="text"
                  autoFocus
                  value={headerSearchQuery}
                  onChange={(e) => setHeaderSearchQuery(e.target.value)}
                  placeholder="Qidirish..."
                  className="flex-1 bg-white/15 placeholder:text-white/75 text-white text-sm px-3.5 py-2 rounded-lg focus:outline-none"
                />
                {headerSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setHeaderSearchQuery('')}
                    className="w-9 h-9 flex items-center justify-center rounded-full hover:bg-white/15 cursor-pointer shrink-0"
                  >
                    <X className="w-5 h-5" />
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="flex items-center gap-1 min-w-0">
                  {showBackArrow ? (
                    <button
                      type="button"
                      onClick={() => {
                        if (activeSubItemId === 'wh_kirim_chiqim' && showWarehouseStockOps) {
                          setShowWarehouseStockOps(false);
                        } else {
                          setActiveSubItemId(null);
                        }
                        setSearchOpen(false);
                        setHeaderSearchQuery('');
                      }}
                      aria-label="Orqaga"
                      className="w-11 h-11 flex items-center justify-center rounded-full hover:bg-white/15 cursor-pointer shrink-0"
                    >
                      <ArrowLeft className="w-6 h-6" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setDrawerOpen(true)}
                      aria-label="Menyuni ochish"
                      className="lg:hidden w-11 h-11 flex items-center justify-center rounded-full hover:bg-white/15 cursor-pointer shrink-0"
                    >
                      <Menu className="w-6 h-6" />
                    </button>
                  )}
                  <h1 className="text-[19px] font-semibold tracking-tight truncate pl-1">
                    {headerTitle}
                  </h1>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {showHeaderAddProduct && (
                    <button
                      type="button"
                      onClick={() => setGlobalAddProductOpen(true)}
                      className="h-9 px-3 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Tovar</span>
                    </button>
                  )}
                  {showHeaderSearch && (
                    <button
                      type="button"
                      onClick={() => setSearchOpen(true)}
                      aria-label="Qidirish"
                      className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-white/15 cursor-pointer"
                    >
                      <Search className="w-5 h-5" />
                    </button>
                  )}
                </div>
              </>
            )}
          </header>
        )}

        {syncError && (
          <div className="m-3 p-3.5 rounded-xl bg-rose-50 border border-rose-200 flex flex-wrap items-center justify-between gap-3 no-print">
            <div className="flex items-center gap-2 text-xs text-rose-800 font-medium">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{syncError}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                if (user) initUserWorkspace(user);
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Qayta ulanish</span>
            </button>
          </div>
        )}

        <main className="flex-1">{renderMainContent()}</main>
      </div>

      {/* Global Search Modal */}
      {globalSearchOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/45 p-4 pt-12">
          <div className="bg-white rounded-2xl max-w-lg w-full overflow-hidden border border-slate-200 shadow-xl">
            <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-200">
              <Search className="w-5 h-5 text-[#0A3EFF] shrink-0" />
              <input
                type="text"
                autoFocus
                value={globalSearchText}
                onChange={(e) => setGlobalSearchText(e.target.value)}
                placeholder="Bo'lim yoki mahsulot qidiring..."
                className="flex-1 text-sm focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setGlobalSearchOpen(false)}
                className="p-1 text-slate-400 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="max-h-[65vh] overflow-y-auto divide-y divide-slate-100">
              {globalSearchMatches.items.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      handleSelectSubItem(item);
                      setGlobalSearchOpen(false);
                    }}
                    className="w-full px-4 py-3 flex items-center gap-3 hover:bg-slate-50 text-left cursor-pointer"
                  >
                    <Icon className="w-5 h-5 text-[#1442E6] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{item.label}</p>
                      <p className="text-xs text-slate-400">
                        {getBitoSectionTitle(item.sectionId)}
                      </p>
                    </div>
                  </button>
                );
              })}
              {globalSearchMatches.prods.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setActiveSection('warehouse');
                    setActiveSubItemId('wh_qoldiq');
                    setHeaderSearchQuery(p.name);
                    setSearchOpen(true);
                    setGlobalSearchOpen(false);
                  }}
                  className="w-full px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50 text-left cursor-pointer"
                >
                  <p className="text-sm font-medium text-slate-900 truncate">{p.name}</p>
                  <span className="text-xs font-mono font-semibold text-[#1442E6] shrink-0">
                    {formatUZS(p.salePrice)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {scannerOpen && (
        <BarcodeScannerModal
          onScan={(code) => {
            setScannerOpen(false);
            setActiveSection('warehouse');
            setActiveSubItemId('wh_qoldiq');
            setHeaderSearchQuery(code);
            setSearchOpen(true);
            showSuccess(`Shtrix-kod: ${code}`);
          }}
          onClose={() => setScannerOpen(false)}
        />
      )}

      {globalAddProductOpen && (
        <AddProductModal
          ownerId={effectiveUid}
          warehouses={warehouses}
          stockLevels={stockLevels}
          defaultWarehouseId={selectedBranchId !== 'all' ? selectedBranchId : warehouses[0]?.id}
          onClose={() => setGlobalAddProductOpen(false)}
        />
      )}

      {pinModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4">
          <form
            onSubmit={handleVerifyPin}
            className="bg-white border border-slate-200 rounded-2xl max-w-xs w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-[#0A3EFF]" />
                <h3 className="text-sm font-bold text-slate-900">
                  {pinMode === 'lock' ? 'Ekran qulflangan' : 'Admin PIN kodini kiriting'}
                </h3>
              </div>
              {pinMode === 'role' && (
                <button
                  type="button"
                  onClick={() => setPinModalOpen(false)}
                  className="p-1 text-slate-400 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <input
              type="password"
              autoFocus
              value={pinInput}
              onChange={(e) => {
                setPinInput(e.target.value);
                setPinError(false);
              }}
              placeholder="PIN kod (standart: 1234)"
              className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm font-mono text-center tracking-widest"
            />
            {pinError && (
              <p className="text-xs text-rose-600 text-center font-medium">PIN kod noto‘g‘ri!</p>
            )}
            <button
              type="submit"
              className="w-full py-2.5 bg-[#0A3EFF] hover:bg-[#0832D6] text-white text-xs font-semibold rounded-xl cursor-pointer"
            >
              Tasdiqlash
            </button>
          </form>
        </div>
      )}

      {authModalOpen && (
        <div className="fixed inset-0 z-50 bg-white overflow-y-auto">
          <button
            type="button"
            onClick={() => setAuthModalOpen(false)}
            className="fixed top-4 right-4 z-[60] w-10 h-10 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center cursor-pointer"
            aria-label="Yopish"
          >
            <X className="w-5 h-5 text-slate-700" />
          </button>
          <AuthScreen />
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <MainAppShell />
    </ToastProvider>
  );
}
