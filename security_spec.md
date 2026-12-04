# Security Specification — ASDAT TRADE Firestore Rules

## 1. Data Invariants
1. **Product Integrity**: Only verified admins may create, delete, or edit product prices, names, or descriptions. Authenticated verified users may only decrement `stock` during order creation (`stock < existing().stock && stock >= 0`) or increment `reviewCount` by 1 alongside `ratingAvg` when submitting a review.
2. **Review Authenticity**: Every review must reference an existing product via `exists(/databases/$(database)/documents/products/$(incoming().productId))`, bind `userId == request.auth.uid`, enforce `rating` integer 1..5, and require `email_verified == true`.
3. **PII Isolation**: User contact phone, email, and shipping address live exclusively in `/users/{userId}/private/info` and are readable/writable only by `userId == request.auth.uid` or `isAdmin()`.
4. **Order Immutability & Ownership**: Orders can only be created by verified authenticated users with `userId == request.auth.uid` and initial `status == 'processing'`. Users can only read/list their own orders (`resource.data.userId == request.auth.uid`) and may only cancel while `status == 'processing'`. Admins may update order `status` and `paymentStatus`.
5. **Privilege Escalation Prevention**: Users cannot write to `/admins/{uid}` or set admin fields on `/users/{uid}`.
6. **Temporal Integrity**: All `createdAt` and `updatedAt` timestamps must match `request.time`.

## 2. Dirty Dozen Payloads (Must All Fail with PERMISSION_DENIED)
1. Unauthenticated write to `/products/p1`
2. Non-admin customer attempts to lower `price` on `/products/p1`
3. Non-admin customer attempts to set negative `stock: -5` on `/products/p1`
4. Customer sends extra shadow field `isAdmin: true` in `/users/{uid}`
5. User A attempts to read `/users/{userB}/private/info`
6. User A creates `/orders/o1` with `userId: userB` (identity spoofing)
7. User A creates `/orders/o1` with `status: 'delivered'` (state shortcutting)
8. User A updates `/orders/o1` to change `totalAmount: 1` after creation
9. User A queries `/orders` without `userId == uid` filter (query scraping)
10. User A creates `/reviews/r1` with non-existent `productId: 'fake_product'`
11. Unverified email user (`email_verified: false`) attempts to create a review or order
12. Non-admin attempts to grant themselves admin in `/admins/{uid}`
