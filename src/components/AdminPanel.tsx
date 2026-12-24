import { useCallback, useEffect, useState } from 'react';
import {
  type User,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  LogOut,
  MessageSquareWarning,
  Pencil,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  ADMIN_EMAIL,
  CATEGORY_LABELS,
  ORDER_STATUS_LABELS,
  type Order,
  type OrderStatus,
  type Product,
  SIZES,
} from '../types';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  parseFriendlyError,
} from '../lib/firebase';
import {
  formatDateTime,
  formatPhoneDisplay,
  formatPrice,
  generateDocId,
  getTotalStock,
} from '../lib/format';
import { SEED_PRODUCTS } from '../data/seedProducts';
import { AdminProductForm, type ProductFormValues } from './AdminProductForm';
import { ProductImage } from './ProductImage';

interface AdminPanelProps {
  user: User | null;
  authReady: boolean;
  onBackToStore: () => void;
  onProductsChanged: () => void;
}

interface SmsConfigStatus {
  configured: boolean;
  missingKeys: string[];
  fromName: string;
}

const ORDER_STATUSES: OrderStatus[] = [
  'yangi',
  'tasdiqlandi',
  'yetkazildi',
  'bekor qilindi',
];

const STATUS_STYLE: Record<OrderStatus, string> = {
  yangi: 'bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]',
  tasdiqlandi: 'bg-[#E0F2FE] text-[#075985] border-[#BAE6FD]',
  yetkazildi: 'bg-[#DCFCE7] text-[#166534] border-[#BBF7D0]',
  'bekor qilindi': 'bg-[#FEE2E2] text-[#991B1B] border-[#FECACA]',
};

export function AdminPanel({
  user,
  authReady,
  onBackToStore,
  onProductsChanged,
}: AdminPanelProps) {
  const [adminCheckLoading, setAdminCheckLoading] = useState(false);
  const [isExtraAdmin, setIsExtraAdmin] = useState(false);
  const [authError, setAuthError] = useState('');
  const [signingIn, setSigningIn] = useState(false);

  const [tab, setTab] = useState<'mahsulotlar' | 'buyurtmalar'>('mahsulotlar');
  const [products, setProducts] = useState<Product[]>([]);
  const [productsLoading, setProductsLoading] = useState(false);
  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [orderFilter, setOrderFilter] = useState<'barchasi' | OrderStatus>('barchasi');

  const [showForm, setShowForm] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [savingProduct, setSavingProduct] = useState(false);

  const [quickPriceId, setQuickPriceId] = useState<string | null>(null);
  const [quickPriceVal, setQuickPriceVal] = useState('');
  const [deletingProductId, setDeletingProductId] = useState<string | null>(null);

  const [panelError, setPanelError] = useState('');
  const [panelNotice, setPanelNotice] = useState('');
  const [seeding, setSeeding] = useState(false);

  const [smsConfig, setSmsConfig] = useState<SmsConfigStatus | null>(null);
  const [testingSms, setTestingSms] = useState(false);
  const [retryingOrderId, setRetryingOrderId] = useState<string | null>(null);
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  const isPrimaryAdmin = Boolean(
    user && user.emailVerified && user.email?.toLowerCase() === ADMIN_EMAIL
  );
  const isAdmin = isPrimaryAdmin || isExtraAdmin;

  const showNotice = useCallback((msg: string) => {
    setPanelNotice(msg);
    setPanelError('');
    setTimeout(() => setPanelNotice(''), 3500);
  }, []);

  // Verify whether a non-primary Google account is explicitly listed in /admins/{uid}
  useEffect(() => {
    let active = true;
    if (!authReady || !user) {
      setIsExtraAdmin(false);
      setAdminCheckLoading(false);
      return;
    }
    if (isPrimaryAdmin) {
      setIsExtraAdmin(false);
      setAdminCheckLoading(false);
      return;
    }
    if (!user.emailVerified) {
      setIsExtraAdmin(false);
      setAdminCheckLoading(false);
      return;
    }
    setAdminCheckLoading(true);
    getDoc(doc(db, 'admins', user.uid))
      .then((snap) => {
        if (active) setIsExtraAdmin(snap.exists());
      })
      .catch(() => {
        if (active) setIsExtraAdmin(false);
      })
      .finally(() => {
        if (active) setAdminCheckLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authReady, user, isPrimaryAdmin]);

  const loadAdminProducts = useCallback(async () => {
    if (!isAdmin) return;
    setProductsLoading(true);
    try {
      const q = query(
        collection(db, 'products'),
        orderBy('createdAt', 'desc'),
        limit(100)
      );
      const snap = await getDocs(q);
      const rows: Product[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Product, 'id'>),
      }));
      setProducts(rows);
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.LIST, 'products');
      } catch (wrapped) {
        setPanelError(parseFriendlyError(wrapped));
      }
    } finally {
      setProductsLoading(false);
    }
  }, [isAdmin]);

  const loadSmsStatus = useCallback(async () => {
    if (!user || !isAdmin) return;
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/admin/sms-status', {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (res.ok) {
        const data = (await res.json()) as SmsConfigStatus;
        setSmsConfig(data);
      }
    } catch {
      // ignore transient network failure
    }
  }, [user, isAdmin]);

  useEffect(() => {
    if (!isAdmin) return;
    void loadAdminProducts();
    void loadSmsStatus();
  }, [isAdmin, loadAdminProducts, loadSmsStatus]);

  // Live orders listener strictly gated on verified admin
  useEffect(() => {
    if (!authReady || !isAdmin) {
      setOrders([]);
      return;
    }
    setOrdersLoading(true);
    const q = query(
      collection(db, 'orders'),
      orderBy('createdAt', 'desc'),
      limit(100)
    );
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: Order[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Order, 'id'>),
        }));
        setOrders(list);
        setOrdersLoading(false);
      },
      (error) => {
        setOrdersLoading(false);
        try {
          handleFirestoreError(error, OperationType.LIST, 'orders');
        } catch (wrapped) {
          setPanelError(parseFriendlyError(wrapped));
        }
      }
    );
    return unsubscribe;
  }, [authReady, isAdmin]);

  const handleGoogleLogin = async () => {
    setAuthError('');
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      setAuthError(parseFriendlyError(error));
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setOrders([]);
    setProducts([]);
    setSmsConfig(null);
    setPanelError('');
    setPanelNotice('');
  };

  const handleSeedDemoProducts = async () => {
    if (!isAdmin) return;
    setPanelError('');
    setSeeding(true);
    try {
      const settingsRef = doc(db, 'settings', 'store');
      const settingsSnap = await getDoc(settingsRef);
      if (settingsSnap.exists() && settingsSnap.data()?.seeded === true && products.length > 0) {
        showNotice("Namuna mahsulotlar avval yuklangan.");
        setSeeding(false);
        return;
      }

      const batch = writeBatch(db);
      for (const item of SEED_PRODUCTS) {
        batch.set(doc(db, 'products', item.id), {
          name: item.name,
          category: item.category,
          price: item.price,
          description: item.description,
          imageUrl: item.imageUrl,
          stock: item.stock,
          active: item.active,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      batch.set(settingsRef, {
        seeded: true,
        storeName: 'QOMAT',
        deliveryNote: "O'zbekiston bo'ylab yetkazib berish. To'lov qabul qilinganda.",
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      await loadAdminProducts();
      onProductsChanged();
      showNotice("5 ta namuna mahsulot muvaffaqiyatli yuklandi.");
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.WRITE, 'products');
      } catch (wrapped) {
        setPanelError(parseFriendlyError(wrapped));
      }
    } finally {
      setSeeding(false);
    }
  };

  const handleSaveProduct = async (values: ProductFormValues) => {
    setSavingProduct(true);
    setPanelError('');
    try {
      if (editingProduct) {
        const ref = doc(db, 'products', editingProduct.id);
        await updateDoc(ref, {
          name: values.name,
          category: values.category,
          price: values.price,
          description: values.description,
          imageUrl: values.imageUrl,
          stock: values.stock,
          active: values.active,
          updatedAt: serverTimestamp(),
        });
        showNotice("Mahsulot yangilandi.");
      } else {
        const id = generateDocId('prd');
        await setDoc(doc(db, 'products', id), {
          name: values.name,
          category: values.category,
          price: values.price,
          description: values.description,
          imageUrl: values.imageUrl,
          stock: values.stock,
          active: values.active,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        showNotice("Yangi mahsulot qo'shildi.");
      }
      setShowForm(false);
      setEditingProduct(null);
      await loadAdminProducts();
      onProductsChanged();
    } catch (error) {
      try {
        handleFirestoreError(
          error,
          editingProduct ? OperationType.UPDATE : OperationType.CREATE,
          editingProduct ? `products/${editingProduct.id}` : 'products'
        );
      } catch (wrapped) {
        throw new Error(parseFriendlyError(wrapped));
      }
    } finally {
      setSavingProduct(false);
    }
  };

  const handleQuickPriceSave = async (product: Product) => {
    const newPrice = Math.round(Number(quickPriceVal.replace(/\s+/g, '')));
    if (!Number.isFinite(newPrice) || newPrice <= 0 || newPrice > 100_000_000) {
      setPanelError("Narxni to'g'ri kiriting (so'mda).");
      return;
    }
    setPanelError('');
    try {
      await updateDoc(doc(db, 'products', product.id), {
        price: newPrice,
        updatedAt: serverTimestamp(),
      });
      setQuickPriceId(null);
      await loadAdminProducts();
      onProductsChanged();
      showNotice(`"${product.name}" narxi yangilandi.`);
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.UPDATE, `products/${product.id}`);
      } catch (wrapped) {
        setPanelError(parseFriendlyError(wrapped));
      }
    }
  };

  const handleToggleActive = async (product: Product) => {
    setPanelError('');
    try {
      await updateDoc(doc(db, 'products', product.id), {
        active: !product.active,
        updatedAt: serverTimestamp(),
      });
      await loadAdminProducts();
      onProductsChanged();
      showNotice(product.active ? "Mahsulot yashirildi." : "Mahsulot sotuvga chiqarildi.");
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.UPDATE, `products/${product.id}`);
      } catch (wrapped) {
        setPanelError(parseFriendlyError(wrapped));
      }
    }
  };

  const handleDeleteProduct = async (productId: string) => {
    setPanelError('');
    try {
      await deleteDoc(doc(db, 'products', productId));
      setDeletingProductId(null);
      await loadAdminProducts();
      onProductsChanged();
      showNotice("Mahsulot o'chirildi.");
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.DELETE, `products/${productId}`);
      } catch (wrapped) {
        setPanelError(parseFriendlyError(wrapped));
      }
    }
  };

  // Atomic stock adjustment when confirming or canceling an order
  const handleOrderStatusChange = async (order: Order, nextStatus: OrderStatus) => {
    if (order.status === nextStatus) return;
    setUpdatingOrderId(order.id);
    setPanelError('');

    const shouldDeduct =
      !order.stockDeducted && (nextStatus === 'tasdiqlandi' || nextStatus === 'yetkazildi');
    const shouldRestore = order.stockDeducted && nextStatus === 'bekor qilindi';

    try {
      await runTransaction(db, async (tx) => {
        const orderRef = doc(db, 'orders', order.id);
        let nextDeducted = order.stockDeducted;

        if (shouldDeduct || shouldRestore) {
          const uniqueIds = Array.from(new Set(order.items.map((i) => i.productId)));
          const productSnaps = await Promise.all(
            uniqueIds.map((pid) => tx.get(doc(db, 'products', pid)))
          );
          const stockById = new Map<string, Product['stock']>();
          productSnaps.forEach((snap, idx) => {
            if (snap.exists()) {
              const data = snap.data() as Product;
              stockById.set(uniqueIds[idx], { ...data.stock });
            }
          });

          for (const item of order.items) {
            const currentStock = stockById.get(item.productId);
            if (!currentStock) continue;
            if (shouldDeduct) {
              currentStock[item.size] = Math.max(0, (currentStock[item.size] || 0) - item.quantity);
            } else if (shouldRestore) {
              currentStock[item.size] = Math.min(9999, (currentStock[item.size] || 0) + item.quantity);
            }
          }

          stockById.forEach((updatedStock, pid) => {
            tx.update(doc(db, 'products', pid), {
              stock: updatedStock,
              updatedAt: serverTimestamp(),
            });
          });
          nextDeducted = shouldDeduct ? true : false;
        }

        tx.update(orderRef, {
          status: nextStatus,
          stockDeducted: nextDeducted,
          updatedAt: serverTimestamp(),
        });
      });

      if (shouldDeduct || shouldRestore) {
        await loadAdminProducts();
        onProductsChanged();
      }
      showNotice(`Buyurtma #${order.orderNumber} holati: ${ORDER_STATUS_LABELS[nextStatus]}.`);
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
      } catch (wrapped) {
        setPanelError(parseFriendlyError(wrapped));
      }
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const handleSaveOrderNote = async (order: Order) => {
    const note = (noteDrafts[order.id] ?? order.adminNote).trim().slice(0, 300);
    setPanelError('');
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        adminNote: note,
        updatedAt: serverTimestamp(),
      });
      showNotice("Izoh saqlandi.");
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
      } catch (wrapped) {
        setPanelError(parseFriendlyError(wrapped));
      }
    }
  };

  const handleTestSms = async () => {
    if (!user) return;
    setTestingSms(true);
    setPanelError('');
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/admin/test-sms', {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      const data = (await res.json()) as { ok?: boolean; smsError?: string };
      if (data.ok) {
        showNotice("Test SMS do'kon raqamiga muvaffaqiyatli yuborildi.");
      } else {
        setPanelError(data.smsError || "Test SMS yuborilmadi.");
      }
    } catch {
      setPanelError("Server bilan bog'lanishda xatolik yuz berdi.");
    } finally {
      setTestingSms(false);
    }
  };

  const handleRetryOrderSms = async (order: Order) => {
    if (!user) return;
    setRetryingOrderId(order.id);
    setPanelError('');
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/admin/retry-order-sms', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          orderNumber: order.orderNumber,
          customerName: order.customerName,
          customerPhone: order.customerPhone,
          customerAddress: order.customerAddress,
          items: order.items,
          totalAmount: order.totalAmount,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        smsStatus?: 'yuborildi' | 'xato';
        smsError?: string;
      };
      await updateDoc(doc(db, 'orders', order.id), {
        smsStatus: data.ok ? 'yuborildi' : 'xato',
        smsError: data.ok ? '' : (data.smsError || "SMS yuborilmadi.").slice(0, 480),
        updatedAt: serverTimestamp(),
      });
      if (data.ok) {
        showNotice(`Buyurtma #${order.orderNumber} uchun SMS yuborildi.`);
      } else {
        setPanelError(data.smsError || "SMS yuborilmadi.");
      }
    } catch (error) {
      setPanelError(parseFriendlyError(error));
    } finally {
      setRetryingOrderId(null);
    }
  };

  // Loading auth gate
  if (!authReady || adminCheckLoading) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center p-6 text-[#52525B] gap-3">
        <Loader2 className="w-6 h-6 animate-spin" />
        <p className="text-sm">Kirish holati tekshirilmoqda...</p>
      </div>
    );
  }

  // Not signed in
  if (!user) {
    return (
      <div className="max-w-md mx-auto px-5 py-16 sm:py-24">
        <button
          type="button"
          onClick={onBackToStore}
          className="inline-flex items-center gap-2 text-sm text-[#52525B] hover:text-[#18181B] mb-8 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Do'konga qaytish
        </button>
        <div className="bg-white border border-[#E4E2DD] rounded-xl p-8">
          <div className="w-11 h-11 rounded-lg bg-[#F2F1EE] text-[#18181B] flex items-center justify-center mb-5">
            <ShieldCheck className="w-6 h-6 stroke-[1.75]" />
          </div>
          <h1 className="text-2xl font-semibold text-[#18181B]">Admin panel</h1>
          <p className="mt-2 text-sm text-[#52525B] leading-relaxed">
            Bu bo'lim faqat do'kon boshqaruvchisi uchun. Mahsulotlar va buyurtmalarni boshqarish uchun Google hisobingiz orqali kiring.
          </p>

          {authError && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2 p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{authError}</span>
            </div>
          )}

          <button
            type="button"
            disabled={signingIn}
            onClick={handleGoogleLogin}
            className="mt-6 w-full min-h-[48px] px-5 rounded-lg bg-[#18181B] text-white text-sm font-semibold hover:bg-[#27272A] disabled:bg-[#71717A] transition-colors flex items-center justify-center gap-2.5"
          >
            {signingIn && <Loader2 className="w-4 h-4 animate-spin" />}
            Google orqali kirish
          </button>
        </div>
      </div>
    );
  }

  // Signed in as non-admin
  if (!isAdmin) {
    return (
      <div className="max-w-md mx-auto px-5 py-16 sm:py-24">
        <div className="bg-white border border-[#E4E2DD] rounded-xl p-8 text-center">
          <div className="w-12 h-12 mx-auto rounded-full bg-[#FEF2F2] text-[#991B1B] flex items-center justify-center mb-4">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-semibold text-[#18181B]">Kirish rad etildi</h1>
          <p className="mt-2 text-sm text-[#52525B] leading-relaxed">
            Siz <strong className="text-[#18181B] break-all">{user.email}</strong> hisobi bilan kirdingiz.
            Admin paneliga faqat do'kon boshqaruvchisi ruxsatga ega.
          </p>
          <div className="mt-6 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={handleSignOut}
              className="w-full min-h-[44px] rounded-lg bg-[#18181B] text-white text-sm font-semibold hover:bg-[#27272A] transition-colors"
            >
              Boshqa hisob bilan kirish
            </button>
            <button
              type="button"
              onClick={onBackToStore}
              className="w-full min-h-[44px] rounded-lg border border-[#D4D1CA] bg-white text-sm font-medium text-[#18181B] hover:bg-[#F2F1EE] transition-colors"
            >
              Do'konga qaytish
            </button>
          </div>
        </div>
      </div>
    );
  }

  const shirtCount = products.filter((p) => p.category === 'koylaklar').length;
  const jacketCount = products.filter((p) => p.category === 'kurtkalar').length;
  const newOrderCount = orders.filter((o) => o.status === 'yangi').length;
  const smsErrorCount = orders.filter((o) => o.smsStatus === 'xato').length;

  const filteredOrders =
    orderFilter === 'barchasi'
      ? orders
      : orders.filter((o) => o.status === orderFilter);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
      {/* Top admin header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#E4E2DD]">
        <div>
          <button
            type="button"
            onClick={onBackToStore}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#52525B] hover:text-[#18181B] mb-2 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Do'kon sahifasi
          </button>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#18181B]">
            Boshqaruv paneli
          </h1>
          <p className="mt-1 text-xs text-[#52525B] break-all">{user.email}</p>
        </div>

        <button
          type="button"
          onClick={handleSignOut}
          className="self-start sm:self-auto inline-flex items-center gap-2 min-h-[40px] px-4 rounded-lg border border-[#D4D1CA] bg-white text-xs font-semibold text-[#18181B] hover:bg-[#F2F1EE] transition-colors whitespace-nowrap shrink-0"
        >
          <LogOut className="w-4 h-4" />
          Chiqish
        </button>
      </div>

      {/* Feedback banners */}
      {panelError && (
        <div
          role="alert"
          className="mt-5 flex items-start gap-2.5 p-3.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#991B1B]"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{panelError}</span>
        </div>
      )}
      {panelNotice && (
        <div
          role="status"
          className="mt-5 flex items-center gap-2.5 p-3.5 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] text-sm text-[#14532D]"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{panelNotice}</span>
        </div>
      )}

      {/* Compact KPI row */}
      <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-[#E4E2DD] rounded-xl p-4">
          <p className="text-xs text-[#52525B]">Jami mahsulot</p>
          <p className="mt-1 text-2xl font-semibold text-[#18181B] tabular-nums">
            {products.length}
          </p>
          <p className="mt-0.5 text-xs text-[#71717A] tabular-nums">
            {shirtCount} ko'ylak · {jacketCount} kurtka
          </p>
        </div>
        <div className="bg-white border border-[#E4E2DD] rounded-xl p-4">
          <p className="text-xs text-[#52525B]">Jami buyurtma</p>
          <p className="mt-1 text-2xl font-semibold text-[#18181B] tabular-nums">
            {orders.length}
          </p>
          <p className="mt-0.5 text-xs text-[#71717A]">Firebase bazasida</p>
        </div>
        <div className="bg-white border border-[#E4E2DD] rounded-xl p-4">
          <p className="text-xs text-[#52525B]">Yangi buyurtmalar</p>
          <p className="mt-1 text-2xl font-semibold text-[#18181B] tabular-nums">
            {newOrderCount}
          </p>
          <p className="mt-0.5 text-xs text-[#71717A]">Tasdiqlash kutilmoqda</p>
        </div>
        <div className="bg-white border border-[#E4E2DD] rounded-xl p-4">
          <p className="text-xs text-[#52525B]">SMS xatolari</p>
          <p
            className={[
              'mt-1 text-2xl font-semibold tabular-nums',
              smsErrorCount > 0 ? 'text-[#991B1B]' : 'text-[#18181B]',
            ].join(' ')}
          >
            {smsErrorCount}
          </p>
          <p className="mt-0.5 text-xs text-[#71717A]">
            {smsConfig?.configured ? 'Eskiz.uz ulangan' : 'Sozlanmagan'}
          </p>
        </div>
      </div>

      {/* Main section tabs */}
      <div className="mt-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="inline-flex p-1 rounded-lg bg-[#E9E7E2] self-start">
          <button
            type="button"
            onClick={() => setTab('mahsulotlar')}
            className={[
              'min-h-[40px] px-4 rounded-md text-sm font-semibold transition-colors whitespace-nowrap shrink-0',
              tab === 'mahsulotlar'
                ? 'bg-white text-[#18181B] shadow-sm'
                : 'text-[#52525B] hover:text-[#18181B]',
            ].join(' ')}
          >
            Mahsulotlar ({products.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('buyurtmalar')}
            className={[
              'min-h-[40px] px-4 rounded-md text-sm font-semibold transition-colors whitespace-nowrap shrink-0',
              tab === 'buyurtmalar'
                ? 'bg-white text-[#18181B] shadow-sm'
                : 'text-[#52525B] hover:text-[#18181B]',
            ].join(' ')}
          >
            Buyurtmalar ({orders.length})
          </button>
        </div>

        {tab === 'mahsulotlar' && (
          <div className="flex flex-wrap items-center gap-2.5">
            {products.length === 0 && (
              <button
                type="button"
                disabled={seeding}
                onClick={handleSeedDemoProducts}
                className="min-h-[42px] px-4 rounded-lg border border-[#18181B] bg-white text-xs font-semibold text-[#18181B] hover:bg-[#F2F1EE] transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                {seeding && <Loader2 className="w-4 h-4 animate-spin" />}
                Namuna mahsulotlarni yuklash
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setEditingProduct(null);
                setShowForm(true);
              }}
              className="min-h-[42px] px-5 rounded-lg bg-[#18181B] text-white text-sm font-semibold hover:bg-[#27272A] transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Mahsulot qo'shish
            </button>
          </div>
        )}
      </div>

      {/* TAB: Products */}
      {tab === 'mahsulotlar' && (
        <div className="mt-6">
          {productsLoading ? (
            <div className="py-16 flex flex-col items-center justify-center text-[#52525B] gap-2">
              <Loader2 className="w-5 h-5 animate-spin" />
              <span className="text-sm">Mahsulotlar yuklanmoqda...</span>
            </div>
          ) : products.length === 0 ? (
            <div className="bg-white border border-[#E4E2DD] rounded-xl p-10 text-center">
              <h2 className="text-lg font-semibold text-[#18181B]">
                Hozircha mahsulot qo'shilmagan
              </h2>
              <p className="mt-1.5 text-sm text-[#52525B] max-w-md mx-auto">
                O'zingizning birinchi ko'ylak yoki kurtkangizni yuklang yoki tayyor 5 ta namuna mahsulotni bir bosishda qo'shing.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {products.map((product) => {
                const totalStock = getTotalStock(product.stock);
                const isEditingPrice = quickPriceId === product.id;
                const isConfirmDelete = deletingProductId === product.id;
                return (
                  <div
                    key={product.id}
                    className="bg-white border border-[#E4E2DD] rounded-xl p-4 flex flex-col sm:flex-row gap-4 sm:items-center"
                  >
                    <ProductImage
                      src={product.imageUrl}
                      alt={product.name}
                      containerClassName="w-20 h-24 rounded-lg bg-[#F2F1EE] overflow-hidden shrink-0 border border-[#E4E2DD]"
                    />

                    <div className="flex-1 min-w-0 space-y-1.5">
                      <div className="text-xs text-[#52525B]">
                        <span>{CATEGORY_LABELS[product.category]}</span>
                        <span className="mx-1.5 text-[#A1A1AA]" aria-hidden="true">·</span>
                        <span>{product.active ? 'Sotuvda' : 'Yashirilgan'}</span>
                        <span className="mx-1.5 text-[#A1A1AA]" aria-hidden="true">·</span>
                        <span className="tabular-nums">Jami: {totalStock} dona</span>
                      </div>

                      <h3 className="text-base font-semibold text-[#18181B] leading-snug">
                        {product.name}
                      </h3>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#52525B] tabular-nums">
                        {SIZES.map((s) => (
                          <span
                            key={s}
                            className={(product.stock[s] || 0) === 0 ? 'text-[#991B1B] line-through' : ''}
                          >
                            {s}: {product.stock[s] || 0}
                          </span>
                        ))}
                      </div>

                      {/* Inline quick price edit */}
                      <div className="pt-1 flex flex-wrap items-center gap-2">
                        {isEditingPrice ? (
                          <>
                            <input
                              type="number"
                              min={1000}
                              step={1000}
                              value={quickPriceVal}
                              onChange={(e) => setQuickPriceVal(e.target.value)}
                              aria-label="Yangi narx"
                              className="w-36 min-h-[36px] px-2.5 rounded-md border border-[#18181B] text-sm font-semibold tabular-nums"
                            />
                            <button
                              type="button"
                              onClick={() => handleQuickPriceSave(product)}
                              className="min-h-[36px] px-3 rounded-md bg-[#18181B] text-white text-xs font-semibold inline-flex items-center gap-1"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Saqlash
                            </button>
                            <button
                              type="button"
                              onClick={() => setQuickPriceId(null)}
                              className="min-h-[36px] px-2.5 rounded-md text-xs text-[#52525B] hover:bg-[#F2F1EE]"
                            >
                              Bekor
                            </button>
                          </>
                        ) : (
                          <>
                            <span className="text-sm font-semibold text-[#18181B] tabular-nums">
                              {formatPrice(product.price)}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setQuickPriceId(product.id);
                                setQuickPriceVal(String(product.price));
                              }}
                              className="text-xs font-medium text-[#9A6B3A] hover:underline"
                            >
                              Narxni o'zgartirish
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap sm:flex-col items-center sm:items-end gap-2 shrink-0">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleToggleActive(product)}
                          title={product.active ? 'Yashirish' : "Ko'rsatish"}
                          className="min-h-[38px] px-3 rounded-lg border border-[#D4D1CA] bg-white text-xs font-medium text-[#18181B] hover:bg-[#F2F1EE] inline-flex items-center gap-1.5"
                        >
                          {product.active ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          {product.active ? 'Yashirish' : "Ko'rsatish"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingProduct(product);
                            setShowForm(true);
                          }}
                          className="min-h-[38px] px-3 rounded-lg border border-[#D4D1CA] bg-white text-xs font-medium text-[#18181B] hover:bg-[#F2F1EE] inline-flex items-center gap-1.5"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          Tahrirlash
                        </button>
                      </div>

                      {isConfirmDelete ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleDeleteProduct(product.id)}
                            className="min-h-[34px] px-3 rounded-md bg-[#991B1B] text-white text-xs font-semibold"
                          >
                            Ha, o'chirish
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingProductId(null)}
                            className="min-h-[34px] px-2.5 rounded-md border border-[#D4D1CA] text-xs"
                          >
                            Yo'q
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setDeletingProductId(product.id)}
                          className="min-h-[34px] px-2.5 rounded-lg text-xs font-medium text-[#991B1B] hover:bg-[#FEF2F2] inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          O'chirish
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB: Orders */}
      {tab === 'buyurtmalar' && (
        <div className="mt-6 space-y-5">
          {/* Eskiz.uz status card */}
          <div className="bg-white border border-[#E4E2DD] rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-[#18181B]">
                Eskiz.uz SMS xabarnoma holati
              </h3>
              {smsConfig === null ? (
                <p className="text-xs text-[#52525B]">Tekshirilmoqda...</p>
              ) : smsConfig.configured ? (
                <p className="text-xs text-[#166534]">
                  Sozlangan (yuboruvchi: {smsConfig.fromName}). Yangi buyurtmalarda do'kon raqamiga SMS yuboriladi.
                </p>
              ) : (
                <p className="text-xs text-[#92400E] leading-relaxed">
                  Hozircha ulanmagan. Serverdagi <strong>Secrets</strong> qismiga qo'shing:{' '}
                  <span className="font-mono">{smsConfig.missingKeys.join(', ')}</span>. SMS ketmasa ham buyurtmalar saqlanadi.
                </p>
              )}
            </div>
            <button
              type="button"
              disabled={testingSms}
              onClick={handleTestSms}
              className="self-start sm:self-auto min-h-[40px] px-4 rounded-lg border border-[#18181B] bg-white text-xs font-semibold text-[#18181B] hover:bg-[#F2F1EE] inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              {testingSms ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              Test SMS yuborish
            </button>
          </div>

          {/* Filter orders by status */}
          <div className="flex flex-wrap gap-1.5">
            {(['barchasi', ...ORDER_STATUSES] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setOrderFilter(st)}
                className={[
                  'min-h-[38px] px-3.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0',
                  orderFilter === st
                    ? 'bg-[#18181B] text-white border-[#18181B]'
                    : 'bg-white text-[#52525B] border-[#D4D1CA] hover:text-[#18181B]',
                ].join(' ')}
              >
                {st === 'barchasi' ? `Barchasi (${orders.length})` : ORDER_STATUS_LABELS[st]}
              </button>
            ))}
          </div>

          {ordersLoading ? (
            <div className="py-16 flex flex-col items-center justify-center text-[#52525B] gap-2">
              <Loader2 className="w-5 h-5 animate-spin" />
              <span className="text-sm">Buyurtmalar yuklanmoqda...</span>
            </div>
          ) : filteredOrders.length === 0 ? (
            <div className="bg-white border border-[#E4E2DD] rounded-xl p-10 text-center">
              <p className="text-sm text-[#52525B]">Bu bo'limda hozircha buyurtmalar yo'q.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredOrders.map((order) => (
                <div
                  key={order.id}
                  className="bg-white border border-[#E4E2DD] rounded-xl p-5 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#52525B]">
                        <span className="text-sm font-semibold text-[#18181B] tabular-nums">
                          {order.orderNumber}
                        </span>
                        <span className="text-[#A1A1AA]" aria-hidden="true">·</span>
                        <span className="tabular-nums">{formatDateTime(order.createdAt)}</span>
                      </div>
                      <p className="mt-1.5 text-base font-semibold text-[#18181B]">
                        {order.customerName}
                      </p>
                      <div className="mt-1 text-sm text-[#52525B] space-y-0.5">
                        <p>
                          Tel:{' '}
                          <a
                            href={`tel:${order.customerPhone}`}
                            className="font-medium text-[#18181B] underline tabular-nums"
                          >
                            {formatPhoneDisplay(order.customerPhone)}
                          </a>
                        </p>
                        <p>Manzil: {order.customerAddress}</p>
                      </div>
                    </div>

                    <div className="sm:text-right shrink-0 space-y-1.5">
                      <span
                        className={`inline-block px-2.5 py-1 rounded-md border text-xs font-semibold ${STATUS_STYLE[order.status]}`}
                      >
                        {ORDER_STATUS_LABELS[order.status]}
                      </span>
                      <p className="text-lg font-semibold text-[#18181B] tabular-nums">
                        {formatPrice(order.totalAmount)}
                      </p>
                    </div>
                  </div>

                  {/* Ordered items */}
                  <div className="border-t border-b border-[#E4E2DD] py-3 space-y-2">
                    {order.items.map((item, idx) => (
                      <div
                        key={`${order.id}-${idx}`}
                        className="flex items-center justify-between gap-4 text-sm"
                      >
                        <div className="min-w-0">
                          <span className="font-medium text-[#18181B]">{item.productName}</span>
                          <span className="text-[#52525B] ml-2">
                            Razmer: <strong className="text-[#18181B]">{item.size}</strong> · {item.quantity} dona
                          </span>
                        </div>
                        <span className="text-[#18181B] font-medium tabular-nums shrink-0">
                          {formatPrice(item.price * item.quantity)}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* SMS status / error visibility */}
                  {order.smsStatus === 'xato' ? (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]">
                      <div className="flex items-start gap-2">
                        <MessageSquareWarning className="w-4 h-4 shrink-0 mt-0.5" />
                        <div>
                          <p className="font-semibold">SMS yuborilmadi</p>
                          <p className="mt-0.5 break-words">{order.smsError || "Noma'lum xatolik."}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={retryingOrderId === order.id}
                        onClick={() => handleRetryOrderSms(order)}
                        className="self-start sm:self-auto min-h-[36px] px-3 rounded-md bg-white border border-[#FCA5A5] text-[#991B1B] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        {retryingOrderId === order.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="w-3.5 h-3.5" />
                        )}
                        SMS qayta yuborish
                      </button>
                    </div>
                  ) : order.smsStatus === 'yuborildi' ? (
                    <p className="text-xs font-medium text-[#166534]">
                      SMS do'kon raqamiga yuborilgan.
                    </p>
                  ) : (
                    <p className="text-xs text-[#52525B]">SMS holati: kutilmoqda.</p>
                  )}

                  {/* Status controls */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs text-[#52525B] mr-1">Holat:</span>
                    {ORDER_STATUSES.map((st) => (
                      <button
                        key={st}
                        type="button"
                        disabled={updatingOrderId === order.id}
                        onClick={() => handleOrderStatusChange(order, st)}
                        className={[
                          'min-h-[36px] px-3 rounded-md text-xs font-semibold border transition-colors whitespace-nowrap shrink-0',
                          order.status === st
                            ? 'bg-[#18181B] text-white border-[#18181B]'
                            : 'bg-white text-[#52525B] border-[#D4D1CA] hover:border-[#18181B] hover:text-[#18181B]',
                        ].join(' ')}
                      >
                        {ORDER_STATUS_LABELS[st]}
                      </button>
                    ))}
                    {order.stockDeducted && (
                      <span className="text-xs text-[#52525B] ml-2">
                        · Ombordan ayirilgan
                      </span>
                    )}
                  </div>

                  {/* Admin internal note */}
                  <div className="flex flex-col sm:flex-row gap-2 pt-1">
                    <input
                      type="text"
                      maxLength={300}
                      value={noteDrafts[order.id] ?? order.adminNote}
                      onChange={(e) =>
                        setNoteDrafts((prev) => ({ ...prev, [order.id]: e.target.value }))
                      }
                      placeholder="Ichki izoh (masalan: kuryer 15:00 da yetkazadi)"
                      className="flex-1 min-h-[38px] px-3 rounded-lg border border-[#D4D1CA] text-xs text-[#18181B] focus:outline-none focus:border-[#18181B]"
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveOrderNote(order)}
                      className="min-h-[38px] px-4 rounded-lg border border-[#D4D1CA] bg-[#FAF9F7] text-xs font-semibold text-[#18181B] hover:bg-[#F2F1EE] shrink-0"
                    >
                      Izoh saqlash
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {showForm && (
        <AdminProductForm
          initial={editingProduct}
          saving={savingProduct}
          onCancel={() => {
            setShowForm(false);
            setEditingProduct(null);
          }}
          onSubmit={handleSaveProduct}
        />
      )}
    </div>
  );
}
