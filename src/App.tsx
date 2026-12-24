import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  getDocs,
  limit,
  query,
  where,
} from 'firebase/firestore';
import {
  ArrowRight,
  Loader2,
  ShoppingBag,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  type CartItem,
  type ClothingSize,
  type Product,
  type ProductCategory,
} from './types';
import { auth, db, handleFirestoreError, OperationType, parseFriendlyError } from './lib/firebase';
import { formatPrice, getAvailableSizes } from './lib/format';
import { HERO_IMAGE_PATH } from './data/seedProducts';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ProductImage } from './components/ProductImage';
import { ProductModal } from './components/ProductModal';
import { CartDrawer } from './components/CartDrawer';
import { AdminPanel } from './components/AdminPanel';

const CART_STORAGE_KEY = 'qomat_cart_v1';

type CategoryFilter = 'barchasi' | ProductCategory;
type SortOption = 'yangi' | 'arzon' | 'qimmat';

function loadInitialCart(): CartItem[] {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function Storefront() {
  const [view, setView] = useState<'store' | 'admin'>('store');
  const [category, setCategory] = useState<CategoryFilter>('barchasi');
  const [sortBy, setSortBy] = useState<SortOption>('yangi');

  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [cart, setCart] = useState<CartItem[]>(loadInitialCart);
  const [cartOpen, setCartOpen] = useState(false);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // ignore storage quota errors
    }
  }, [cart]);

  const fetchProducts = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const q = query(
        collection(db, 'products'),
        where('active', '==', true),
        limit(100)
      );
      const snap = await getDocs(q);
      const list: Product[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Product, 'id'>),
      }));
      setProducts(list);
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.LIST, 'products');
      } catch (wrapped) {
        setLoadError(parseFriendlyError(wrapped));
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchProducts();
  }, [fetchProducts]);

  const filteredProducts = useMemo(() => {
    const subset =
      category === 'barchasi'
        ? products
        : products.filter((p) => p.category === category);
    const copy = [...subset];
    if (sortBy === 'arzon') {
      copy.sort((a, b) => a.price - b.price);
    } else if (sortBy === 'qimmat') {
      copy.sort((a, b) => b.price - a.price);
    } else {
      copy.sort((a, b) => {
        const ta = a.createdAt?.toMillis?.() ?? 0;
        const tb = b.createdAt?.toMillis?.() ?? 0;
        return tb - ta;
      });
    }
    return copy;
  }, [products, category, sortBy]);

  const cartCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart]
  );

  const cartQuantityForSize = useCallback(
    (productId: string, size: ClothingSize) => {
      const found = cart.find((i) => i.productId === productId && i.size === size);
      return found ? found.quantity : 0;
    },
    [cart]
  );

  const handleAddToCart = useCallback(
    (product: Product, size: ClothingSize, quantity: number) => {
      const available = product.stock[size] || 0;
      if (available <= 0) return;
      setCart((prev) => {
        const idx = prev.findIndex((i) => i.productId === product.id && i.size === size);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = {
            ...next[idx],
            price: product.price,
            imageUrl: product.imageUrl,
            maxStock: available,
            quantity: Math.min(available, next[idx].quantity + quantity),
          };
          return next;
        }
        return [
          ...prev,
          {
            productId: product.id,
            productName: product.name,
            category: product.category,
            size,
            quantity: Math.min(available, quantity),
            price: product.price,
            imageUrl: product.imageUrl,
            maxStock: available,
          },
        ];
      });
    },
    []
  );

  const handleUpdateQty = useCallback((productId: string, size: ClothingSize, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.productId !== productId || item.size !== size) return item;
          const nextQty = item.quantity + delta;
          if (nextQty <= 0) return null;
          return { ...item, quantity: Math.min(item.maxStock, nextQty) };
        })
        .filter((item): item is CartItem => item !== null)
    );
  }, []);

  const handleRemoveItem = useCallback((productId: string, size: ClothingSize) => {
    setCart((prev) =>
      prev.filter((item) => !(item.productId === productId && item.size === size))
    );
  }, []);

  const handleCategoryNav = (next: CategoryFilter) => {
    setCategory(next);
    setView('store');
    requestAnimationFrame(() => {
      const el = document.getElementById('katalog');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF9F7] text-[#18181B]">
      {/* Strict 3-zone top bar contract */}
      <header className="sticky top-0 z-40 bg-[#FAF9F7]/95 backdrop-blur-sm border-b border-[#E4E2DD]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single wordmark */}
          <button
            type="button"
            onClick={() => {
              setView('store');
              setCategory('barchasi');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="text-lg font-bold tracking-[0.12em] text-[#18181B] whitespace-nowrap shrink-0"
          >
            QOMAT
          </button>

          {/* Zone 2: Clean single-line navigation links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#52525B]">
            <button
              type="button"
              onClick={() => handleCategoryNav('barchasi')}
              className={`whitespace-nowrap shrink-0 py-1 transition-colors hover:text-[#18181B] ${
                view === 'store' && category === 'barchasi'
                  ? 'text-[#18181B] border-b border-[#18181B]'
                  : ''
              }`}
            >
              Barchasi
            </button>
            <button
              type="button"
              onClick={() => handleCategoryNav('koylaklar')}
              className={`whitespace-nowrap shrink-0 py-1 transition-colors hover:text-[#18181B] ${
                view === 'store' && category === 'koylaklar'
                  ? 'text-[#18181B] border-b border-[#18181B]'
                  : ''
              }`}
            >
              Ko'ylaklar
            </button>
            <button
              type="button"
              onClick={() => handleCategoryNav('kurtkalar')}
              className={`whitespace-nowrap shrink-0 py-1 transition-colors hover:text-[#18181B] ${
                view === 'store' && category === 'kurtkalar'
                  ? 'text-[#18181B] border-b border-[#18181B]'
                  : ''
              }`}
            >
              Kurtkalar
            </button>
            <button
              type="button"
              onClick={() => {
                setView('admin');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`whitespace-nowrap shrink-0 py-1 transition-colors hover:text-[#18181B] ${
                view === 'admin' ? 'text-[#18181B] border-b border-[#18181B]' : ''
              }`}
            >
              Admin
            </button>
          </nav>

          {/* Zone 3: Single primary action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="min-h-[40px] px-4 rounded-lg bg-[#18181B] text-white text-xs font-semibold hover:bg-[#27272A] transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>Savatcha</span>
              {cartCount > 0 && (
                <span className="tabular-nums opacity-90">({cartCount})</span>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {view === 'admin' ? (
          <AdminPanel
            user={user}
            authReady={authReady}
            onBackToStore={() => setView('store')}
            onProductsChanged={() => void fetchProducts()}
          />
        ) : (
          <>
            {/* Section 1: Editorial Hero */}
            <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-10 pb-10 sm:pb-14">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-stretch">
                <div className="lg:col-span-5 flex flex-col justify-center py-2 lg:py-8">
                  <p className="text-xs font-medium text-[#52525B]">
                    Erkaklar kolleksiyasi · Ko'ylak va kurtkalar
                  </p>
                  <h1 className="mt-3 text-[clamp(2.15rem,4vw,3.4rem)] font-semibold tracking-tight text-[#18181B] leading-[1.08] [text-wrap:balance]">
                    Erkaklar uchun soddalik va sifat.
                  </h1>
                  <p className="mt-4 text-[15px] text-[#52525B] leading-relaxed max-w-md">
                    Kundalik va klassik ko'ylaklar hamda mavsumiy kurtkalar. S dan XXL gacha aniq razmerlar va tezkor buyurtma.
                  </p>
                  <div className="mt-7 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => handleCategoryNav('barchasi')}
                      className="min-h-[46px] px-6 rounded-lg bg-[#18181B] text-white text-sm font-semibold hover:bg-[#27272A] transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                    >
                      Katalogni ko'rish
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCategoryNav('kurtkalar')}
                      className="min-h-[46px] px-5 rounded-lg border border-[#D4D1CA] bg-white text-sm font-medium text-[#18181B] hover:border-[#18181B] transition-colors whitespace-nowrap shrink-0"
                    >
                      Kurtkalar
                    </button>
                  </div>
                </div>

                <div className="lg:col-span-7">
                  <ProductImage
                    src={HERO_IMAGE_PATH}
                    alt="QOMAT erkaklar kurtka va ko'ylak kolleksiyasi"
                    priority
                    containerClassName="aspect-[16/10] lg:aspect-auto lg:h-full lg:min-h-[390px] w-full rounded-xl bg-[#F2F1EE] overflow-hidden border border-[#E4E2DD]"
                    className="w-full h-full object-cover object-top"
                  />
                </div>
              </div>
            </section>

            {/* Section 2: Catalog Grid */}
            <section
              id="katalog"
              className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 border-t border-[#E4E2DD]"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
                <div>
                  <h2 className="text-2xl font-semibold tracking-tight text-[#18181B]">
                    {category === 'barchasi'
                      ? 'Barcha mahsulotlar'
                      : CATEGORY_LABELS[category]}
                  </h2>
                  <p className="mt-1 text-xs text-[#52525B] tabular-nums">
                    {filteredProducts.length} ta mahsulot
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {/* Functional interactive category tabs */}
                  <div className="inline-flex p-1 rounded-lg bg-[#E9E7E2]">
                    {(
                      [
                        { id: 'barchasi', label: 'Barchasi' },
                        { id: 'koylaklar', label: "Ko'ylaklar" },
                        { id: 'kurtkalar', label: 'Kurtkalar' },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setCategory(item.id)}
                        className={[
                          'min-h-[38px] px-3.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0',
                          category === item.id
                            ? 'bg-white text-[#18181B] shadow-sm'
                            : 'text-[#52525B] hover:text-[#18181B]',
                        ].join(' ')}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>

                  <select
                    aria-label="Saralash"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortOption)}
                    className="min-h-[42px] px-3 rounded-lg border border-[#D4D1CA] bg-white text-xs font-medium text-[#18181B] focus:outline-none focus:border-[#18181B]"
                  >
                    <option value="yangi">Saralash: Yangi</option>
                    <option value="arzon">Avval arzonroq</option>
                    <option value="qimmat">Avval qimmatroq</option>
                  </select>
                </div>
              </div>

              {loading ? (
                <div className="py-20 flex flex-col items-center justify-center gap-3 text-[#52525B]">
                  <Loader2 className="w-6 h-6 animate-spin" />
                  <p className="text-sm">Mahsulotlar yuklanmoqda...</p>
                </div>
              ) : loadError ? (
                <div className="bg-white border border-[#E4E2DD] rounded-xl p-10 text-center">
                  <p className="text-sm text-[#991B1B] mb-4">{loadError}</p>
                  <button
                    type="button"
                    onClick={() => void fetchProducts()}
                    className="min-h-[42px] px-5 rounded-lg bg-[#18181B] text-white text-sm font-semibold"
                  >
                    Qayta urinish
                  </button>
                </div>
              ) : filteredProducts.length === 0 ? (
                <div className="bg-white border border-[#E4E2DD] rounded-xl p-10 sm:p-14 text-center">
                  <h3 className="text-lg font-semibold text-[#18181B]">
                    Bu bo'limda hozircha mahsulotlar yo'q
                  </h3>
                  <p className="mt-2 text-sm text-[#52525B] max-w-md mx-auto leading-relaxed">
                    {products.length === 0
                      ? "Do'kon egasi admin paneliga kirib mahsulotlarni yoki tayyor namunalarni qo'shishi mumkin."
                      : "Boshqa bo'limni tanlab ko'ring."}
                  </p>
                  <div className="mt-6 flex flex-wrap justify-center gap-3">
                    {products.length === 0 ? (
                      <button
                        type="button"
                        onClick={() => setView('admin')}
                        className="min-h-[44px] px-6 rounded-lg bg-[#18181B] text-white text-sm font-semibold hover:bg-[#27272A] transition-colors"
                      >
                        Admin paneliga o'tish
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setCategory('barchasi')}
                        className="min-h-[44px] px-6 rounded-lg bg-[#18181B] text-white text-sm font-semibold hover:bg-[#27272A] transition-colors"
                      >
                        Barchasini ko'rish
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 md:grid-cols-3 gap-x-4 gap-y-8 sm:gap-x-7 sm:gap-y-10">
                  {filteredProducts.map((product) => {
                    const availableSizes = getAvailableSizes(product.stock);
                    const soldOut = availableSizes.length === 0;
                    return (
                      <button
                        key={product.id}
                        type="button"
                        onClick={() => setSelectedProduct(product)}
                        className="group text-left flex flex-col focus:outline-none focus-visible:ring-2 focus-visible:ring-[#18181B] rounded-xl"
                      >
                        <ProductImage
                          src={product.imageUrl}
                          alt={product.name}
                          containerClassName="w-full aspect-[3/4] rounded-xl bg-[#F2F1EE] overflow-hidden border border-[#E4E2DD] transition-transform duration-200 group-hover:-translate-y-0.5"
                          className="w-full h-full object-cover object-center transition-transform duration-300 group-hover:scale-[1.02]"
                        />
                        <div className="pt-3.5 flex flex-col gap-1 flex-1 w-full">
                          <div className="text-xs text-[#71717A] flex items-center gap-1.5">
                            <span>{CATEGORY_LABELS[product.category]}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {soldOut
                                ? 'Tugagan'
                                : availableSizes.join(', ')}
                            </span>
                          </div>
                          <h3 className="text-[15px] font-semibold text-[#18181B] leading-snug line-clamp-2 group-hover:underline underline-offset-4">
                            {product.name}
                          </h3>
                          <p className="mt-auto pt-0.5 text-[15px] font-medium text-[#18181B] tabular-nums">
                            {formatPrice(product.price)}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Section 3: Quiet Value Proposition */}
            <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 border-t border-[#E4E2DD]">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                <div>
                  <h3 className="text-base font-semibold text-[#18181B]">
                    Faqat ko'ylak va kurtkalar
                  </h3>
                  <p className="mt-2 text-sm text-[#52525B] leading-relaxed">
                    E'tiborimiz faqat ikkita asosiy turga qaratilgan — har bir model matosi va bichimi sinchiklab tanlanadi.
                  </p>
                </div>
                <div>
                  <h3 className="text-base font-semibold text-[#18181B]">
                    Aniq razmer nazorati
                  </h3>
                  <p className="mt-2 text-sm text-[#52525B] leading-relaxed">
                    Omborda tugagan razmerlar sahifada darhol yopiladi, shuning uchun faqat mavjud kiyimlarga buyurtma berasiz.
                  </p>
                </div>
                <div>
                  <h3 className="text-base font-semibold text-[#18181B]">
                    Qulay to'lov va yetkazish
                  </h3>
                  <p className="mt-2 text-sm text-[#52525B] leading-relaxed">
                    Ism, telefon va manzil qoldiring — operator tasdiqlagach buyurtma yetkaziladi. To'lov qabul qilganda.
                  </p>
                </div>
              </div>
            </section>
          </>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-[#E4E2DD] bg-[#F2F1EE]/60">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#52525B]">
          <div className="flex items-center gap-3">
            <span className="font-bold tracking-[0.12em] text-[#18181B]">QOMAT</span>
            <span aria-hidden="true">·</span>
            <span>© 2026 Erkaklar kiyim do'koni</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={() => handleCategoryNav('koylaklar')}
              className="hover:text-[#18181B] transition-colors"
            >
              Ko'ylaklar
            </button>
            <button
              type="button"
              onClick={() => handleCategoryNav('kurtkalar')}
              className="hover:text-[#18181B] transition-colors"
            >
              Kurtkalar
            </button>
            <button
              type="button"
              onClick={() => {
                setView('admin');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="hover:text-[#18181B] transition-colors"
            >
              Admin panel
            </button>
          </div>
        </div>
      </footer>

      <ProductModal
        product={selectedProduct}
        onClose={() => setSelectedProduct(null)}
        onAddToCart={handleAddToCart}
        cartQuantityForSize={cartQuantityForSize}
      />

      <CartDrawer
        open={cartOpen}
        items={cart}
        onClose={() => setCartOpen(false)}
        onUpdateQty={handleUpdateQty}
        onRemoveItem={handleRemoveItem}
        onOrderSuccess={() => setCart([])}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <Storefront />
    </ErrorBoundary>
  );
}
