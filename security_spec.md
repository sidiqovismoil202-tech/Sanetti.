# Security Specification & Threat Model (`QOMAT`)

## 1. Data Invariants
1. Only a verified Google account matching the store admin (`sidiqovismoil202@gmail.com` with `email_verified == true`, or listed in `/admins/{uid}`) may create, edit, or delete products, read/list/update/delete orders, or modify store settings.
2. Regular buyers (unauthenticated or non-admin Google accounts) may only read active products and create valid new orders with `status == "yangi"`, `stockDeducted == false`, and `adminNote == ""`.
3. Regular buyers can never read, list, modify, or delete any document inside `/orders`.
4. All product IDs and order IDs must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
5. Product categories are restricted to `["koylaklar", "kurtkalar"]` and sizes strictly to `["S", "M", "L", "XL", "XXL"]`.
6. Compressed image data URLs are strictly bounded (`<= 220000` chars) and restricted to `https://`, `/src/assets/`, or `data:image/(jpeg|jpg|png|webp);base64,`.
7. Order phone numbers must match `^\+998[0-9]{9}$`.
8. All `createdAt` and `updatedAt` fields must equal `request.time`; `createdAt` is immutable on update.
9. Eskiz.uz credentials (`ESKIZ_EMAIL`, `ESKIZ_PASSWORD`, `SHOP_PHONE`) live strictly in server-side `process.env` and are never exposed to the browser bundle or Firestore.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Product Creation**: Anonymous client calls `setDoc('/products/hack1', validProduct)`.
2. **Non-Admin Product Price Tampering**: Signed-in non-admin calls `updateDoc('/products/p1', { price: 100 })`.
3. **Email Spoofing Attack**: Token has `email: "sidiqovismoil202@gmail.com"` with `email_verified: false` reading `/orders`.
4. **PII Leak via Order Get**: Regular buyer calls `getDoc('/orders/o1')` to read another buyer's name/phone/address.
5. **PII Leak via Order List**: Regular buyer calls `getDocs('/orders')` to scrape all orders.
6. **Order Status Shortcutting on Create**: Buyer submits new order with `status: "yetkazildi"` or `stockDeducted: true`.
7. **Order Shadow Field Injection**: Buyer creates order with extra field `isAdmin: true`.
8. **Product Shadow Field Injection**: Admin creates product with extra field `secret: "x"`.
9. **ID Poisoning Attack**: Client creates `/orders/${'a'.repeat(500)}`.
10. **Phone Format / Poisoning Attack**: Buyer submits order with `customerPhone: "123"` or 1000-char string.
11. **Timestamp Forgery**: Buyer creates order with `createdAt: new Date('2020-01-01')` instead of `serverTimestamp()`.
12. **Self-Assigned Admin Escalation**: Non-admin creates `/admins/${uid}` with their own email.
