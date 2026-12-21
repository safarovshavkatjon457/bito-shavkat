import { User } from 'firebase/auth';
import {
  collection,
  doc,
  DocumentReference,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';

const LEGACY_DEMO_PRODUCT_PREFIXES = [
  'prod_doska50_',
  'prod_doska25_',
  'prod_brus100_',
  'prod_brus150_',
  'prod_fanera12_',
  'prod_osb9_',
  'prod_reyka40_',
  'prod_gola_',
];

const LEGACY_DEMO_OTHER_PREFIXES = [
  'cust_1_',
  'cust_2_',
  'sup_1_',
  'sup_2_',
  'emp_1_',
  'emp_2_',
  'emp_3_',
  'promo_1_',
  'promo_2_',
  'prd_1_',
  'ord_1_',
  'onl_1_',
];

async function commitInChunks(
  ops: Array<(batch: ReturnType<typeof writeBatch>) => void>
): Promise<void> {
  const CHUNK_SIZE = 350;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db);
    const slice = ops.slice(i, i + CHUNK_SIZE);
    for (const apply of slice) {
      apply(batch);
    }
    await batch.commit();
  }
}

export async function ensureUserAndSeed(
  user: User,
  preferredProfile?: { displayName?: string; phone?: string }
): Promise<void> {
  const uid = user.uid;

  try {
    const now = serverTimestamp();
    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

    const [userSnap, whSnap, cbSnap] = await Promise.all([
      getDoc(doc(db, 'users', uid)),
      getDocs(query(collection(db, 'warehouses'), where('ownerId', '==', uid))),
      getDocs(query(collection(db, 'cashboxes'), where('ownerId', '==', uid))),
    ]);

    const userExists = userSnap.exists();
    const alreadyV4ZeroMigrated = userExists && Boolean((userSnap.data() as { v4ZeroMigrated?: boolean })?.v4ZeroMigrated);

    if (!userExists) {
      const loginFallback = user.email ? user.email.split('@')[0] : '';
      ops.push((b) =>
        b.set(doc(db, 'users', uid), {
          uid,
          displayName:
            preferredProfile?.displayName?.trim() ||
            user.displayName ||
            loginFallback ||
            user.phoneNumber ||
            'Foydalanuvchi',
          email: user.email || '',
          phone: preferredProfile?.phone?.trim() || user.phoneNumber || '',
          businessName: 'BITO SHAVKAT',
          role: 'owner',
          usdRate: 12850,
          taxRate: 0,
          receiptFooter: 'Xaridingiz uchun rahmat!',
          adminPin: '1234',
          v4ZeroMigrated: true,
          createdAt: now,
          updatedAt: now,
        })
      );
    }

    // Create 1 clean default warehouse ONLY if none exists
    if (whSnap.empty) {
      const wh1 = `wh_baza_${uid.slice(0, 6)}`;
      ops.push((b) =>
        b.set(doc(db, 'warehouses', wh1), {
          ownerId: uid,
          name: 'Asosiy Taxta Baza',
          location: 'Asosiy hudud',
          type: 'baza',
          isActive: true,
          createdAt: now,
          updatedAt: now,
        })
      );
    }

    // Create 5 standard cashboxes ALL starting at 0 ONLY if none exists
    if (cbSnap.empty) {
      const prefix = uid.slice(0, 6);
      const defaults = [
        { id: `cb_naqd_${prefix}`, name: 'Asosiy Naqd Kassa (UZS)', type: 'naqd', currency: 'UZS' },
        { id: `cb_term_${prefix}`, name: 'Terminal (Uzcard / Humo)', type: 'terminal', currency: 'UZS' },
        { id: `cb_click_${prefix}`, name: 'Click / Payme / Uzum', type: 'online', currency: 'UZS' },
        { id: `cb_bank_${prefix}`, name: 'Bank Hisob Raqami (MChJ)', type: 'bank', currency: 'UZS' },
        { id: `cb_usd_${prefix}`, name: 'Valyuta Kassa (USD $)', type: 'naqd', currency: 'USD' },
      ];
      for (const cb of defaults) {
        ops.push((b) =>
          b.set(doc(db, 'cashboxes', cb.id), {
            ownerId: uid,
            name: cb.name,
            type: cb.type,
            currency: cb.currency,
            balance: 0,
            createdAt: now,
            updatedAt: now,
          })
        );
      }
    }

    // Cross-device one-time v4 zero-migration for existing accounts so any Turn-1 ~134M cashbox
    // balances, pre-seeded transactions, sales, installments, and debts become strictly 0 so'm
    // across Laptop, MuMu Player, and Mobile without ever wiping user's future entries.
    if (userExists && !alreadyV4ZeroMigrated) {
      for (const d of cbSnap.docs) {
        ops.push((b) => b.update(d.ref, { balance: 0, updatedAt: now }));
      }

      const collectionsToClear = [
        'sales',
        'transactions',
        'installments',
        'stockMovements',
        'productions',
        'supplyOrders',
        'onlineOrders',
      ];

      const [
        colSnaps,
        prodSnap,
        lvlSnap,
        custSnap,
        supSnap,
        empSnap,
        promoSnap,
      ] = await Promise.all([
        Promise.all(
          collectionsToClear.map((c) =>
            getDocs(query(collection(db, c), where('ownerId', '==', uid)))
          )
        ),
        getDocs(query(collection(db, 'products'), where('ownerId', '==', uid))),
        getDocs(query(collection(db, 'stockLevels'), where('ownerId', '==', uid))),
        getDocs(query(collection(db, 'customers'), where('ownerId', '==', uid))),
        getDocs(query(collection(db, 'suppliers'), where('ownerId', '==', uid))),
        getDocs(query(collection(db, 'employees'), where('ownerId', '==', uid))),
        getDocs(query(collection(db, 'promoCodes'), where('ownerId', '==', uid))),
      ]);

      for (const snap of colSnaps) {
        for (const d of snap.docs) {
          ops.push((b) => b.delete(d.ref));
        }
      }

      const demoProdIds = new Set<string>();
      for (const d of prodSnap.docs) {
        if (LEGACY_DEMO_PRODUCT_PREFIXES.some((p) => d.id.startsWith(p))) {
          demoProdIds.add(d.id);
          ops.push((b) => b.delete(d.ref));
        }
      }
      for (const d of lvlSnap.docs) {
        const pid = (d.data() as { productId?: string }).productId || '';
        if (demoProdIds.has(pid) || LEGACY_DEMO_PRODUCT_PREFIXES.some((p) => d.id.startsWith(p))) {
          ops.push((b) => b.delete(d.ref));
        }
      }

      for (const d of custSnap.docs) {
        if (LEGACY_DEMO_OTHER_PREFIXES.some((p) => d.id.startsWith(p))) {
          ops.push((b) => b.delete(d.ref));
        } else {
          ops.push((b) =>
            b.update(d.ref, {
              debtBalance: 0,
              advanceBalance: 0,
              totalPurchases: 0,
              bonusPoints: 0,
              updatedAt: now,
            })
          );
        }
      }

      for (const d of supSnap.docs) {
        if (LEGACY_DEMO_OTHER_PREFIXES.some((p) => d.id.startsWith(p))) {
          ops.push((b) => b.delete(d.ref));
        } else {
          ops.push((b) => b.update(d.ref, { balanceOwed: 0, updatedAt: now }));
        }
      }

      for (const snap of [empSnap, promoSnap]) {
        for (const d of snap.docs) {
          if (LEGACY_DEMO_OTHER_PREFIXES.some((p) => d.id.startsWith(p))) {
            ops.push((b) => b.delete(d.ref));
          }
        }
      }

      ops.push((b) =>
        b.update(doc(db, 'users', uid), {
          v4ZeroMigrated: true,
          updatedAt: now,
        })
      );
    }

    if (ops.length > 0) {
      await commitInChunks(ops);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'seed_workspace');
  }
}

export async function resetAllReportsAndFinancesToZero(ownerId: string): Promise<void> {
  try {
    const now = serverTimestamp();
    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

    const collectionsToDelete = ['sales', 'transactions', 'installments', 'stockMovements'];
    for (const colName of collectionsToDelete) {
      const snap = await getDocs(query(collection(db, colName), where('ownerId', '==', ownerId)));
      snap.docs.forEach((d) => {
        ops.push((b) => b.delete(d.ref));
      });
    }

    const cbSnap = await getDocs(query(collection(db, 'cashboxes'), where('ownerId', '==', ownerId)));
    cbSnap.docs.forEach((d) => {
      ops.push((b) => b.update(d.ref, { balance: 0, updatedAt: now }));
    });

    const custSnap = await getDocs(
      query(collection(db, 'customers'), where('ownerId', '==', ownerId))
    );
    custSnap.docs.forEach((d) => {
      ops.push((b) =>
        b.update(d.ref, {
          debtBalance: 0,
          advanceBalance: 0,
          totalPurchases: 0,
          bonusPoints: 0,
          updatedAt: now,
        })
      );
    });

    const supSnap = await getDocs(
      query(collection(db, 'suppliers'), where('ownerId', '==', ownerId))
    );
    supSnap.docs.forEach((d) => {
      ops.push((b) => b.update(d.ref, { balanceOwed: 0, updatedAt: now }));
    });

    if (ops.length > 0) {
      await commitInChunks(ops);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'reset_finances_zero');
  }
}

export async function wipeWorkspaceCompletely(ownerId: string): Promise<void> {
  try {
    const now = serverTimestamp();
    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

    const collectionsToWipe = [
      'products',
      'stockLevels',
      'stockMovements',
      'sales',
      'transactions',
      'installments',
      'productions',
      'supplyOrders',
      'onlineOrders',
      'customers',
      'suppliers',
      'promoCodes',
    ];

    for (const colName of collectionsToWipe) {
      const snap = await getDocs(query(collection(db, colName), where('ownerId', '==', ownerId)));
      snap.docs.forEach((d: { ref: DocumentReference }) => {
        ops.push((b) => b.delete(d.ref));
      });
    }

    const cbSnap = await getDocs(query(collection(db, 'cashboxes'), where('ownerId', '==', ownerId)));
    cbSnap.docs.forEach((d) => {
      ops.push((b) => b.update(d.ref, { balance: 0, updatedAt: now }));
    });

    if (ops.length > 0) {
      await commitInChunks(ops);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'wipe_workspace');
  }
}
