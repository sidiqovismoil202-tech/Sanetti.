import { type FormEvent, useEffect, useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import { type CartItem, type OrderItemPayload } from '../types';
import {
  formatPrice,
  formatUzPhoneInput,
  generateDocId,
  generateOrderNumber,
  toCanonicalUzPhone,
} from '../lib/format';
import { db, handleFirestoreError, OperationType, parseFriendlyError } from '../lib/firebase';
import { ProductImage } from './ProductImage';

interface CartDrawerProps {
  open: boolean;
  items: CartItem[];
  onClose: () => void;
  onUpdateQty: (productId: string, size: CartItem['size'], delta: number) => void;
  onRemoveItem: (productId: string, size: CartItem['size']) => void;
  onOrderSuccess: () => void;
}

interface OrderConfirmation {
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  totalAmount: number;
  smsSent: boolean;
}

export function CartDrawer({
  open,
  items,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onOrderSuccess,
}: CartDrawerProps) {
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('+998 ');
  const [customerAddress, setCustomerAddress] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [confirmation, setConfirmation] = useState<OrderConfirmation | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const totalAmount = items.reduce((sum, item) => sum + item.price * item.quantity, 0);

  const handleClose = () => {
    setFormError('');
    if (confirmation) {
      setConfirmation(null);
    }
    onClose();
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (items.length === 0) {
      setFormError("Savatcha bo'sh.");
      return;
    }

    const cleanName = customerName.trim();
    const canonicalPhone = toCanonicalUzPhone(customerPhone);
    const cleanAddress = customerAddress.trim();

    if (cleanName.length < 2 || cleanName.length > 100) {
      setFormError("Iltimos, ismingizni to'liq kiriting (kamida 2 ta harf).");
      return;
    }
    if (!canonicalPhone) {
      setFormError("Telefon raqamini +998 XX XXX XX XX ko'rinishida to'liq kiriting.");
      return;
    }
    if (cleanAddress.length < 5 || cleanAddress.length > 300) {
      setFormError("Yetkazib berish manzilini aniqroq kiriting (tuman, ko'cha, uy).");
      return;
    }

    setSubmitting(true);

    const orderNumber = generateOrderNumber();
    const orderId = generateDocId('ord');
    const orderItems: OrderItemPayload[] = items.map((item) => ({
      productId: item.productId,
      productName: item.productName.slice(0, 120),
      category: item.category,
      size: item.size,
      quantity: Math.min(50, Math.max(1, Math.round(item.quantity))),
      price: item.price,
    }));

    // 1. Attempt server-side Eskiz.uz SMS notification first so exact status is persisted on the order.
    // Even if SMS fails or times out, the order MUST still be saved to Firestore.
    let smsStatus: 'yuborildi' | 'xato' = 'xato';
    let smsError = "SMS yuborish xizmati bilan bog'lanib bo'lmadi.";

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      const res = await fetch('/api/orders/notify-sms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          orderNumber,
          customerName: cleanName,
          customerPhone: canonicalPhone,
          customerAddress: cleanAddress,
          items: orderItems,
          totalAmount,
        }),
      });
      clearTimeout(timeout);
      const data = (await res.json()) as {
        ok?: boolean;
        smsStatus?: 'yuborildi' | 'xato';
        smsError?: string;
      };
      if (data.ok && data.smsStatus === 'yuborildi') {
        smsStatus = 'yuborildi';
        smsError = '';
      } else {
        smsStatus = 'xato';
        smsError = (data.smsError || "SMS yuborilmadi.").slice(0, 480);
      }
    } catch (smsErr) {
      smsStatus = 'xato';
      smsError =
        smsErr instanceof Error && smsErr.name === 'AbortError'
          ? 'SMS serveri vaqtida javob bermadi.'
          : "SMS yuborishda tarmoq xatoligi yuz berdi.";
    }

    // 2. Persist order strictly to Firestore regardless of SMS outcome
    try {
      await setDoc(doc(db, 'orders', orderId), {
        orderNumber,
        customerName: cleanName,
        customerPhone: canonicalPhone,
        customerAddress: cleanAddress,
        items: orderItems,
        totalAmount,
        status: 'yangi',
        stockDeducted: false,
        smsStatus,
        smsError,
        adminNote: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      setSubmitting(false);
      try {
        handleFirestoreError(error, OperationType.CREATE, `orders/${orderId}`);
      } catch (wrapped) {
        setFormError(parseFriendlyError(wrapped));
        return;
      }
    }

    setSubmitting(false);
    setConfirmation({
      orderNumber,
      customerName: cleanName,
      customerPhone: customerPhone.trim(),
      customerAddress: cleanAddress,
      totalAmount,
      smsSent: smsStatus === 'yuborildi',
    });
    setCustomerName('');
    setCustomerPhone('+998 ');
    setCustomerAddress('');
    onOrderSuccess();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/40"
      role="dialog"
      aria-modal="true"
      aria-label="Savatcha"
      onClick={handleClose}
    >
      <div
        className="w-full max-w-md bg-[#FAF9F7] h-full flex flex-col border-l border-[#E4E2DD] animate-drawer-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E4E2DD] bg-white shrink-0">
          <div className="flex items-center gap-2.5">
            <h2 className="text-lg font-semibold text-[#18181B]">Savatcha</h2>
            {!confirmation && items.length > 0 && (
              <span className="text-xs text-[#52525B] tabular-nums">
                · {items.reduce((s, i) => s + i.quantity, 0)} dona
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Savatchani yopish"
            className="w-10 h-10 -mr-2 rounded-lg flex items-center justify-center text-[#52525B] hover:text-[#18181B] hover:bg-[#F2F1EE] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {confirmation ? (
          <div className="flex-1 overflow-y-auto p-6 flex flex-col items-center justify-center text-center">
            <div className="w-14 h-14 rounded-full bg-[#ECFDF5] text-[#14532D] flex items-center justify-center mb-5">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h3 className="text-xl font-semibold text-[#18181B]">
              Buyurtmangiz qabul qilindi
            </h3>
            <p className="mt-2 text-sm text-[#52525B] max-w-xs leading-relaxed">
              Buyurtma raqami <strong className="text-[#18181B] tabular-nums">{confirmation.orderNumber}</strong>.
              Tez orada operatorimiz siz bilan bog'lanadi.
            </p>

            <div className="mt-6 w-full bg-white border border-[#E4E2DD] rounded-xl p-5 text-left space-y-2.5 text-sm">
              <div className="flex justify-between gap-4">
                <span className="text-[#52525B]">Xaridor</span>
                <span className="font-medium text-[#18181B] text-right">{confirmation.customerName}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-[#52525B]">Telefon</span>
                <span className="font-medium text-[#18181B] tabular-nums">{confirmation.customerPhone}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-[#52525B]">Manzil</span>
                <span className="font-medium text-[#18181B] text-right break-words max-w-[60%]">
                  {confirmation.customerAddress}
                </span>
              </div>
              <div className="pt-2.5 mt-2.5 border-t border-[#E4E2DD] flex justify-between gap-4">
                <span className="font-medium text-[#18181B]">Jami summa</span>
                <span className="font-semibold text-[#18181B] tabular-nums">
                  {formatPrice(confirmation.totalAmount)}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleClose}
              className="mt-6 w-full min-h-[46px] rounded-lg bg-[#18181B] text-white text-sm font-semibold hover:bg-[#27272A] transition-colors"
            >
              Xaridni davom ettirish
            </button>
          </div>
        ) : items.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <ShoppingBag className="w-10 h-10 text-[#A1A1AA] stroke-[1.5] mb-4" />
            <h3 className="text-base font-semibold text-[#18181B]">Savatcha hozircha bo'sh</h3>
            <p className="mt-1.5 text-sm text-[#52525B] max-w-xs">
              O'zingizga yoqqan ko'ylak yoki kurtkani tanlab, razmerini belgilang.
            </p>
            <button
              type="button"
              onClick={handleClose}
              className="mt-6 px-6 py-2.5 rounded-lg bg-[#18181B] text-white text-sm font-medium hover:bg-[#27272A] transition-colors"
            >
              Katalogga qaytish
            </button>
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
              <div className="divide-y divide-[#E4E2DD]">
                {items.map((item) => (
                  <div
                    key={`${item.productId}-${item.size}`}
                    className="py-4 first:pt-0 last:pb-0 flex gap-4"
                  >
                    <ProductImage
                      src={item.imageUrl}
                      alt={item.productName}
                      containerClassName="w-20 h-24 rounded-lg shrink-0 bg-[#F2F1EE] overflow-hidden border border-[#E4E2DD]"
                    />
                    <div className="flex-1 min-w-0 flex flex-col">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-semibold text-[#18181B] leading-snug line-clamp-2">
                          {item.productName}
                        </h3>
                        <button
                          type="button"
                          onClick={() => onRemoveItem(item.productId, item.size)}
                          aria-label={`${item.productName} ni o'chirish`}
                          className="p-1 text-[#71717A] hover:text-[#991B1B] transition-colors shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <p className="mt-0.5 text-xs text-[#52525B]">
                        Razmer: <span className="font-semibold text-[#18181B]">{item.size}</span>
                      </p>
                      <div className="mt-auto pt-2.5 flex items-center justify-between gap-2">
                        <div className="inline-flex items-center border border-[#D4D1CA] bg-white rounded-md">
                          <button
                            type="button"
                            onClick={() => onUpdateQty(item.productId, item.size, -1)}
                            aria-label="Kamaytirish"
                            className="w-8 h-8 flex items-center justify-center text-[#18181B]"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="w-7 text-center text-xs font-semibold tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => onUpdateQty(item.productId, item.size, 1)}
                            disabled={item.quantity >= item.maxStock}
                            aria-label="Oshirish"
                            className="w-8 h-8 flex items-center justify-center text-[#18181B] disabled:text-[#A1A1AA]"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <span className="text-sm font-semibold text-[#18181B] tabular-nums">
                          {formatPrice(item.price * item.quantity)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <form
                id="checkout-form"
                onSubmit={handleSubmit}
                className="pt-5 border-t border-[#E4E2DD] space-y-4"
              >
                <h3 className="text-sm font-semibold text-[#18181B]">
                  Buyurtma ma'lumotlari
                </h3>

                <div>
                  <label htmlFor="order-name" className="block text-xs font-medium text-[#52525B] mb-1.5">
                    Ismingiz
                  </label>
                  <input
                    id="order-name"
                    type="text"
                    required
                    maxLength={100}
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Masalan: Jasur Karimov"
                    className="w-full min-h-[44px] px-3.5 rounded-lg border border-[#D4D1CA] bg-white text-sm text-[#18181B] placeholder:text-[#A1A1AA] focus:outline-none focus:border-[#18181B]"
                  />
                </div>

                <div>
                  <label htmlFor="order-phone" className="block text-xs font-medium text-[#52525B] mb-1.5">
                    Telefon raqami
                  </label>
                  <input
                    id="order-phone"
                    type="tel"
                    required
                    inputMode="numeric"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(formatUzPhoneInput(e.target.value))}
                    placeholder="+998 90 123 45 67"
                    className="w-full min-h-[44px] px-3.5 rounded-lg border border-[#D4D1CA] bg-white text-sm text-[#18181B] tabular-nums placeholder:text-[#A1A1AA] focus:outline-none focus:border-[#18181B]"
                  />
                </div>

                <div>
                  <label htmlFor="order-address" className="block text-xs font-medium text-[#52525B] mb-1.5">
                    Yetkazib berish manzili
                  </label>
                  <textarea
                    id="order-address"
                    required
                    rows={2}
                    maxLength={300}
                    value={customerAddress}
                    onChange={(e) => setCustomerAddress(e.target.value)}
                    placeholder="Shahar/tuman, ko'cha, uy va xonadon raqami"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#D4D1CA] bg-white text-sm text-[#18181B] placeholder:text-[#A1A1AA] focus:outline-none focus:border-[#18181B] resize-none"
                  />
                </div>

                {formError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{formError}</span>
                  </div>
                )}
              </form>
            </div>

            <div className="px-6 py-4 border-t border-[#E4E2DD] bg-white shrink-0 space-y-3">
              <div className="flex items-center justify-between text-sm">
                <span className="text-[#52525B]">Jami summa</span>
                <span className="text-lg font-semibold text-[#18181B] tabular-nums">
                  {formatPrice(totalAmount)}
                </span>
              </div>
              <p className="text-xs text-[#71717A]">
                To'lov mahsulotni qabul qilib olganda (naqd yoki karta orqali).
              </p>
              <button
                type="submit"
                form="checkout-form"
                disabled={submitting}
                className="w-full min-h-[48px] rounded-lg bg-[#18181B] text-white text-sm font-semibold hover:bg-[#27272A] disabled:bg-[#71717A] transition-colors flex items-center justify-center gap-2"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Buyurtma yuborilmoqda...
                  </>
                ) : (
                  'Buyurtma berish'
                )}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
