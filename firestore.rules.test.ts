// Security Rule Verification Spec for BITO SHAVKAT Firestore Rules
export const DIRTY_DOZEN_CASES = [
  { name: 'Unauthenticated Create', path: '/products/prod_1', expect: 'PERMISSION_DENIED' },
  { name: 'Unverified Email Create', path: '/sales/sale_1', expect: 'PERMISSION_DENIED' },
  { name: 'Identity Spoofing', path: '/customers/cust_1', payload: { ownerId: 'other_uid' }, expect: 'PERMISSION_DENIED' },
  { name: 'Shadow Field Injection', path: '/warehouses/wh_1', payload: { isVerified: true }, expect: 'PERMISSION_DENIED' },
  { name: 'ID Poisoning', path: `/products/${'x'.repeat(200)}`, expect: 'PERMISSION_DENIED' },
  { name: 'Immutability Bypass', path: '/products/prod_1', payload: { ownerId: 'new_owner' }, expect: 'PERMISSION_DENIED' },
  { name: 'Timestamp Forgery', path: '/transactions/tx_1', payload: { createdAt: '2020-01-01' }, expect: 'PERMISSION_DENIED' },
  { name: 'Terminal State Mutation', path: '/sales/sale_returned', payload: { status: 'completed' }, expect: 'PERMISSION_DENIED' },
  { name: 'Value Poisoning', path: '/sales/sale_1', payload: { status: 'invalid_state' }, expect: 'PERMISSION_DENIED' },
  { name: 'PII Cross-Tenant Read', path: '/customers/other_user_cust', expect: 'PERMISSION_DENIED' },
  { name: 'Unfiltered List Scrape', path: '/customers', query: 'none', expect: 'PERMISSION_DENIED' },
  { name: 'Array Exhaustion', path: '/sales/sale_1', payload: { itemsLength: 55 }, expect: 'PERMISSION_DENIED' },
] as const;
