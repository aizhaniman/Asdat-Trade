/**
 * Security Rules Specification Verification Tests (Dirty Dozen)
 * Run against Firebase Emulator Suite when testing locally.
 */
export const DIRTY_DOZEN_CASES = [
  { id: 1, name: 'Unauthenticated product write', collection: 'products', op: 'create', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Non-admin price tampering', collection: 'products', op: 'update', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Negative warehouse stock write', collection: 'products', op: 'update', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Shadow field isAdmin on user profile', collection: 'users', op: 'create', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Cross-user PII read on private/info', collection: 'users/private', op: 'get', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Order identity spoofing (foreign userId)', collection: 'orders', op: 'create', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Order status shortcutting to delivered', collection: 'orders', op: 'create', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Post-order totalAmount tampering', collection: 'orders', op: 'update', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Unfiltered orders list query', collection: 'orders', op: 'list', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'Orphaned review for non-existent product', collection: 'reviews', op: 'create', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Unverified email order creation', collection: 'orders', op: 'create', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Self-granting admin role in /admins', collection: 'admins', op: 'create', expected: 'PERMISSION_DENIED' }
] as const;
