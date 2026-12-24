import { useEffect, useState } from 'react';
import { Check, Minus, Plus, ShoppingBag, X } from 'lucide-react';
import {
  CATEGORY_LABELS,
  type ClothingSize,
  type Product,
  SIZES,
} from '../types';
import { formatPrice, getAvailableSizes } from '../lib/format';
import { ProductImage } from './ProductImage';

interface ProductModalProps {
  product: Product | null;
  onClose: () => void;
  onAddToCart: (product: Product, size: ClothingSize, quantity: number) => void;
  cartQuantityForSize: (productId: string, size: ClothingSize) => number;
}

export function ProductModal({
  product,
  onClose,
  onAddToCart,
  cartQuantityForSize,
}: ProductModalProps) {
  const [selectedSize, setSelectedSize] = useState<ClothingSize | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [addedFeedback, setAddedFeedback] = useState(false);

  useEffect(() => {
    if (!product) return;
    const available = getAvailableSizes(product.stock);
    setSelectedSize(available[0] ?? null);
    setQuantity(1);
    setAddedFeedback(false);
  }, [product]);

  useEffect(() => {
    if (!product) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [product, onClose]);

  if (!product) return null;

  const availableSizes = getAvailableSizes(product.stock);
  const allOutOfStock = availableSizes.length === 0;
  const maxForSelected = selectedSize
    ? Math.max(0, (product.stock[selectedSize] || 0) - cartQuantityForSize(product.id, selectedSize))
    : 0;
  const selectedRawStock = selectedSize ? product.stock[selectedSize] || 0 : 0;

  const handleSizeClick = (size: ClothingSize) => {
    if ((product.stock[size] || 0) <= 0) return;
    setSelectedSize(size);
    setQuantity(1);
    setAddedFeedback(false);
  };

  const handleAdd = () => {
    if (!selectedSize || maxForSelected <= 0) return;
    const safeQty = Math.min(Math.max(1, quantity), maxForSelected);
    onAddToCart(product, selectedSize, safeQty);
    setAddedFeedback(true);
    setTimeout(() => setAddedFeedback(false), 1600);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 p-0 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl bg-[#FAF9F7] sm:rounded-xl rounded-t-2xl overflow-hidden max-h-[92vh] flex flex-col sm:flex-row animate-modal-in border border-[#E4E2DD]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:w-[48%] shrink-0 relative bg-[#F2F1EE]">
          <ProductImage
            src={product.imageUrl}
            alt={product.name}
            priority
            containerClassName="relative aspect-[4/3] sm:aspect-auto sm:h-full w-full bg-[#F2F1EE]"
            className="w-full h-full object-cover object-center"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Yopish"
            className="sm:hidden absolute top-3 right-3 w-10 h-10 rounded-full bg-white/95 text-[#18181B] flex items-center justify-center border border-[#E4E2DD]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 flex flex-col overflow-y-auto p-6 sm:p-8">
          <div className="flex items-start justify-between gap-4">
            <div className="text-xs font-medium text-[#52525B]">
              <span>{CATEGORY_LABELS[product.category]}</span>
              <span className="mx-2 text-[#A1A1AA]" aria-hidden="true">·</span>
              <span>{allOutOfStock ? 'Vaqtincha tugagan' : 'Mavjud'}</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Yopish"
              className="hidden sm:flex w-9 h-9 rounded-lg text-[#52525B] hover:text-[#18181B] hover:bg-[#F2F1EE] items-center justify-center transition-colors shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <h2
            id="product-modal-title"
            className="mt-2 text-2xl sm:text-[26px] font-semibold tracking-tight text-[#18181B] leading-tight"
          >
            {product.name}
          </h2>

          <p className="mt-3 text-xl font-semibold text-[#18181B] tabular-nums">
            {formatPrice(product.price)}
          </p>

          <p className="mt-4 text-sm text-[#52525B] leading-relaxed">
            {product.description || "Sifatli mato va zamonaviy bichimdagi erkaklar kiyimi."}
          </p>

          <div className="mt-6 pt-6 border-t border-[#E4E2DD]">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm font-medium text-[#18181B]">Razmerni tanlang</span>
              {selectedSize ? (
                <span className="text-xs text-[#52525B] tabular-nums">
                  {selectedRawStock > 0
                    ? `Omborda: ${selectedRawStock} dona`
                    : 'Tugagan'}
                </span>
              ) : (
                <span className="text-xs text-[#991B1B]">Razmerlar tugagan</span>
              )}
            </div>

            <div className="grid grid-cols-5 gap-2">
              {SIZES.map((size) => {
                const count = product.stock[size] || 0;
                const isDisabled = count <= 0;
                const isSelected = selectedSize === size && !isDisabled;
                return (
                  <button
                    key={size}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => handleSizeClick(size)}
                    aria-label={
                      isDisabled
                        ? `${size} razmer tugagan`
                        : `${size} razmer, ${count} dona mavjud`
                    }
                    className={[
                      'min-h-[46px] rounded-lg border text-sm font-semibold transition-colors relative',
                      isDisabled
                        ? 'border-[#E4E2DD] bg-[#F2F1EE]/70 text-[#A1A1AA] line-through cursor-not-allowed'
                        : isSelected
                          ? 'border-[#18181B] bg-[#18181B] text-white'
                          : 'border-[#D4D1CA] bg-white text-[#18181B] hover:border-[#18181B]',
                    ].join(' ')}
                  >
                    {size}
                  </button>
                );
              })}
            </div>
            <p className="mt-2.5 text-xs text-[#71717A]">
              Chizilgan razmerlar omborda tugagan va tanlab bo'lmaydi.
            </p>
          </div>

          {!allOutOfStock && selectedSize && maxForSelected > 0 && (
            <div className="mt-5 flex items-center justify-between gap-4">
              <span className="text-sm font-medium text-[#18181B]">Soni</span>
              <div className="inline-flex items-center border border-[#D4D1CA] bg-white rounded-lg">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  disabled={quantity <= 1}
                  aria-label="Kamaytirish"
                  className="w-10 h-10 flex items-center justify-center text-[#18181B] disabled:text-[#A1A1AA]"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="w-10 text-center text-sm font-semibold tabular-nums">
                  {quantity}
                </span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.min(maxForSelected, q + 1))}
                  disabled={quantity >= maxForSelected}
                  aria-label="Oshirish"
                  className="w-10 h-10 flex items-center justify-center text-[#18181B] disabled:text-[#A1A1AA]"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          <div className="mt-auto pt-6">
            <button
              type="button"
              disabled={allOutOfStock || !selectedSize || maxForSelected <= 0}
              onClick={handleAdd}
              className={[
                'w-full min-h-[48px] px-6 py-3 rounded-lg text-sm font-semibold flex items-center justify-center gap-2 transition-colors',
                allOutOfStock || maxForSelected <= 0
                  ? 'bg-[#E4E2DD] text-[#71717A] cursor-not-allowed'
                  : addedFeedback
                    ? 'bg-[#14532D] text-white'
                    : 'bg-[#18181B] text-white hover:bg-[#27272A]',
              ].join(' ')}
            >
              {allOutOfStock ? (
                'Hozircha sotuvda tugagan'
              ) : maxForSelected <= 0 ? (
                "Ushbu razmerdan maksimal miqdor savatchada"
              ) : addedFeedback ? (
                <>
                  <Check className="w-4 h-4" />
                  Savatchaga qo'shildi
                </>
              ) : (
                <>
                  <ShoppingBag className="w-4 h-4" />
                  Savatchaga qo'shish · {formatPrice(product.price * quantity)}
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
