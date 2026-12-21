# Security Specification — BITO SHAVKAT ERP & POS

## 1. Data Invariants
1. Every business document (`warehouses`, `products`, `stockLevels`, `cashboxes`, `customers`, `sales`, `transactions`, `stockMovements`, `productions`, `suppliers`, `supplyOrders`, `employees`, `tasks`, `webhooks`) MUST belong to an authenticated, email-verified user via `ownerId == request.auth.uid`.
2. `ownerId` and `createdAt` are strictly immutable after document creation.
3. `createdAt` on create and `updatedAt` on create/update MUST equal server `request.time`.
4. Every document ID on single-document operations (`get`, `create`, `update`, `delete`) MUST satisfy `isValidId(id)` (`^[a-zA-Z0-9_-]+$`, max 128 chars).
5. `allow list` queries MUST enforce `resource.data.ownerId == request.auth.uid || isAdmin()` without calling `get()` or `exists()`.
6. Terminal state locking: `sales` with `status == 'returned'`, `productions` with `status == 'completed'`, and `supplyOrders` with `status == 'received'` cannot be modified by non-admin clients.
7. Users cannot self-assign `'admin'` roles in `/users/{userId}` (`role` must remain `'owner'` or `'staff'`, and `isAdmin()` is derived solely from verified email `'safarovshavkatjon457@gmail.com'`).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Create**: Attempt creating a `product` with `request.auth == null` -> `PERMISSION_DENIED`.
2. **Unverified Email Create**: Attempt creating a `sale` with `request.auth.token.email_verified == false` -> `PERMISSION_DENIED`.
3. **Identity Spoofing**: User A tries to create a `customer` with `ownerId: "user_B_uid"` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection**: Create `warehouse` with extra ghost field `isVerified: true` -> `PERMISSION_DENIED`.
5. **ID Poisoning**: Attempt `setDoc` on `/products/${'a'.repeat(300)}` -> `PERMISSION_DENIED`.
6. **Immutability Bypass**: Update a `product` changing `ownerId` or `createdAt` -> `PERMISSION_DENIED`.
7. **Timestamp Forgery**: Create `transaction` with client-supplied `createdAt: Timestamp(2020-01-01)` instead of `request.time` -> `PERMISSION_DENIED`.
8. **Terminal State Mutation**: Update a `sale` where `existing().status == 'returned'` -> `PERMISSION_DENIED`.
9. **Type / Value Poisoning**: Update `sale` `status` to a 1MB string or boolean -> `PERMISSION_DENIED`.
10. **PII Cross-Tenant Read**: User A attempts `get` on User B's `/customers/{id}` or `/employees/{id}` -> `PERMISSION_DENIED`.
11. **Unfiltered List Scrape**: User A queries `/customers` without `where('ownerId', '==', uid)` -> `PERMISSION_DENIED`.
12. **Array Exhaustion**: Create `sale` with `items` array containing 55 items (> 50 max) -> `PERMISSION_DENIED`.
