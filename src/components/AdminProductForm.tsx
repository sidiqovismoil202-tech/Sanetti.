import { type ChangeEvent, type FormEvent, useState } from 'react';
import { AlertCircle, Camera, Loader2, X } from 'lucide-react';
import {
  CATEGORY_LABELS,
  type Product,
  type ProductCategory,
  SIZES,
  type SizeStock,
} from '../types';
import { compressProductImage } from '../lib/imageCompression';
import { ProductImage } from './ProductImage';

export interface ProductFormValues {
  name: string;
  category: ProductCategory;
  price: number;
  description: string;
  imageUrl: string;
  stock: SizeStock;
  active: boolean;
}

interface AdminProductFormProps {
  initial?: Product | null;
  saving: boolean;
  onCancel: () => void;
  onSubmit: (values: ProductFormValues) => Promise<void>;
}

const DEFAULT_STOCK: SizeStock = { S: 0, M: 0, L: 0, XL: 0, XXL: 0 };

export function AdminProductForm({ initial, saving, onCancel, onSubmit }: AdminProductFormProps) {
  const [name, setName] = useState(initial?.name || '');
  const [category, setCategory] = useState<ProductCategory>(initial?.category || 'koylaklar');
  const [priceStr, setPriceStr] = useState(initial ? String(initial.price) : '');
  const [description, setDescription] = useState(initial?.description || '');
  const [imageUrl, setImageUrl] = useState(initial?.imageUrl || '');
  const [stock, setStock] = useState<SizeStock>(initial?.stock ? { ...initial.stock } : { ...DEFAULT_STOCK });
  const [active, setActive] = useState(initial ? initial.active : true);
  const [compressing, setCompressing] = useState(false);
  const [compressionInfo, setCompressionInfo] = useState('');
  const [error, setError] = useState('');

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setCompressionInfo('');
    setCompressing(true);
    try {
      const result = await compressProductImage(file);
      setImageUrl(result.dataUrl);
      setCompressionInfo(
        `Rasm siqildi: ${result.originalKB} KB → ${result.compressedKB} KB (${result.width}×${result.height})`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Rasmni yuklab bo'lmadi.");
    } finally {
      setCompressing(false);
      e.target.value = '';
    }
  };

  const handleStockChange = (size: keyof SizeStock, raw: string) => {
    const parsed = Math.max(0, Math.min(9999, parseInt(raw || '0', 10) || 0));
    setStock((prev) => ({ ...prev, [size]: parsed }));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    const cleanName = name.trim();
    const numericPrice = Number(priceStr.replace(/\s+/g, ''));

    if (cleanName.length < 2 || cleanName.length > 120) {
      setError("Mahsulot nomi kamida 2 ta belgi bo'lishi kerak.");
      return;
    }
    if (!Number.isFinite(numericPrice) || numericPrice <= 0 || numericPrice > 100_000_000) {
      setError("Narxni to'g'ri kiriting (so'mda, 0 dan katta).");
      return;
    }

    try {
      await onSubmit({
        name: cleanName,
        category,
        price: Math.round(numericPrice),
        description: description.trim().slice(0, 1500),
        imageUrl,
        stock,
        active,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Saqlashda xatolik yuz berdi.");
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 p-0 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={initial ? 'Mahsulotni tahrirlash' : "Yangi mahsulot qo'shish"}
      onClick={onCancel}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl bg-[#FAF9F7] sm:rounded-xl rounded-t-2xl border border-[#E4E2DD] max-h-[92vh] flex flex-col overflow-hidden animate-modal-in"
      >
        <div className="flex items-center justify-between px-6 py-4 bg-white border-b border-[#E4E2DD] shrink-0">
          <h3 className="text-lg font-semibold text-[#18181B]">
            {initial ? 'Mahsulotni tahrirlash' : "Yangi mahsulot qo'shish"}
          </h3>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Yopish"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-[#52525B] hover:bg-[#F2F1EE]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Image upload with automatic compression */}
          <div className="flex flex-col sm:flex-row gap-4 items-start">
            <ProductImage
              src={imageUrl}
              alt={name || 'Mahsulot rasmi'}
              containerClassName="w-28 h-36 rounded-lg bg-[#F2F1EE] border border-[#E4E2DD] overflow-hidden shrink-0"
            />
            <div className="flex-1 space-y-2.5">
              <p className="text-sm font-medium text-[#18181B]">Mahsulot rasmi</p>
              <p className="text-xs text-[#52525B] leading-relaxed">
                Telefondan rasm tanlang. Yuklashdan oldin avtomatik siqiladi va bepul Firestore bazasida saqlanadi.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#18181B] bg-white text-xs font-semibold text-[#18181B] hover:bg-[#F2F1EE] transition-colors cursor-pointer min-h-[40px]">
                  {compressing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Siqilmoqda...
                    </>
                  ) : (
                    <>
                      <Camera className="w-4 h-4" />
                      Rasm yuklash
                    </>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    disabled={compressing}
                    onChange={handleFileChange}
                    className="sr-only"
                  />
                </label>
                {imageUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setImageUrl('');
                      setCompressionInfo('');
                    }}
                    className="px-3 py-2 text-xs font-medium text-[#991B1B] hover:bg-[#FEF2F2] rounded-lg transition-colors min-h-[40px]"
                  >
                    Rasmni olib tashlash
                  </button>
                )}
              </div>
              {compressionInfo && (
                <p className="text-xs font-medium text-[#14532D] tabular-nums">{compressionInfo}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="prod-name" className="block text-xs font-medium text-[#52525B] mb-1.5">
                Mahsulot nomi
              </label>
              <input
                id="prod-name"
                type="text"
                required
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Masalan: Klassik paxta ko'ylak — Oq"
                className="w-full min-h-[44px] px-3.5 rounded-lg border border-[#D4D1CA] bg-white text-sm text-[#18181B] focus:outline-none focus:border-[#18181B]"
              />
            </div>

            <div>
              <span className="block text-xs font-medium text-[#52525B] mb-1.5">Turi</span>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#E9E7E2]">
                {(['koylaklar', 'kurtkalar'] as ProductCategory[]).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={[
                      'min-h-[38px] text-xs font-semibold rounded-md transition-colors whitespace-nowrap',
                      category === cat
                        ? 'bg-white text-[#18181B] shadow-sm'
                        : 'text-[#52525B] hover:text-[#18181B]',
                    ].join(' ')}
                  >
                    {CATEGORY_LABELS[cat]}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="prod-price" className="block text-xs font-medium text-[#52525B] mb-1.5">
                Narxi (so'mda)
              </label>
              <input
                id="prod-price"
                type="number"
                required
                min={1000}
                step={1000}
                inputMode="numeric"
                value={priceStr}
                onChange={(e) => setPriceStr(e.target.value)}
                placeholder="290000"
                className="w-full min-h-[44px] px-3.5 rounded-lg border border-[#D4D1CA] bg-white text-sm text-[#18181B] tabular-nums focus:outline-none focus:border-[#18181B]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="prod-desc" className="block text-xs font-medium text-[#52525B] mb-1.5">
              Tavsif
            </label>
            <textarea
              id="prod-desc"
              rows={3}
              maxLength={1500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Mato turi, bichimi, faslga mosligi haqida qisqacha ma'lumot..."
              className="w-full px-3.5 py-2.5 rounded-lg border border-[#D4D1CA] bg-white text-sm text-[#18181B] focus:outline-none focus:border-[#18181B] resize-none"
            />
          </div>

          <div>
            <span className="block text-xs font-medium text-[#52525B] mb-2">
              Har bir razmer soni (0 bo'lsa — tugagan hisoblanadi)
            </span>
            <div className="grid grid-cols-5 gap-2">
              {SIZES.map((size) => (
                <div key={size} className="space-y-1">
                  <label
                    htmlFor={`stock-${size}`}
                    className="block text-center text-xs font-semibold text-[#18181B]"
                  >
                    {size}
                  </label>
                  <input
                    id={`stock-${size}`}
                    type="number"
                    min={0}
                    max={9999}
                    inputMode="numeric"
                    value={stock[size]}
                    onChange={(e) => handleStockChange(size, e.target.value)}
                    className="w-full min-h-[44px] px-1 text-center rounded-lg border border-[#D4D1CA] bg-white text-sm font-medium text-[#18181B] tabular-nums focus:outline-none focus:border-[#18181B]"
                  />
                </div>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-3 cursor-pointer select-none pt-1">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
              className="w-4 h-4 accent-[#18181B]"
            />
            <span className="text-sm text-[#18181B]">
              Mahsulot do'kon bosh sahifasida ko'rinsin
            </span>
          </label>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
        </div>

        <div className="px-6 py-4 bg-white border-t border-[#E4E2DD] flex items-center justify-end gap-3 shrink-0">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[44px] px-5 rounded-lg border border-[#D4D1CA] bg-white text-sm font-medium text-[#18181B] hover:bg-[#F2F1EE] transition-colors"
          >
            Bekor qilish
          </button>
          <button
            type="submit"
            disabled={saving || compressing}
            className="min-h-[44px] px-6 rounded-lg bg-[#18181B] text-white text-sm font-semibold hover:bg-[#27272A] disabled:bg-[#71717A] transition-colors flex items-center gap-2"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            {initial ? 'Yangilash' : 'Saqlash'}
          </button>
        </div>
      </form>
    </div>
  );
}
