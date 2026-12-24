import type { Timestamp } from 'firebase/firestore';

export type ProductCategory = 'koylaklar' | 'kurtkalar';

export type ClothingSize = 'S' | 'M' | 'L' | 'XL' | 'XXL';

export const SIZES: ClothingSize[] = ['S', 'M', 'L', 'XL', 'XXL'];

export const CATEGORY_LABELS: Record<ProductCategory, string> = {
  koylaklar: "Ko'ylaklar",
  kurtkalar: 'Kurtkalar',
};

export type SizeStock = Record<ClothingSize, number>;

export interface Product {
  id: string;
  name: string;
  category: ProductCategory;
  price: number;
  description: string;
  imageUrl: string;
  stock: SizeStock;
  active: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface CartItem {
  productId: string;
  productName: string;
  category: ProductCategory;
  size: ClothingSize;
  quantity: number;
  price: number;
  imageUrl: string;
  maxStock: number;
}

export type OrderStatus = 'yangi' | 'tasdiqlandi' | 'yetkazildi' | 'bekor qilindi';

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  yangi: 'Yangi',
  tasdiqlandi: 'Tasdiqlandi',
  yetkazildi: 'Yetkazildi',
  'bekor qilindi': 'Bekor qilindi',
};

export type SmsStatus = 'yuborildi' | 'xato' | 'kutilmoqda';

export interface OrderItemPayload {
  productId: string;
  productName: string;
  category: ProductCategory;
  size: ClothingSize;
  quantity: number;
  price: number;
}

export interface Order {
  id: string;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  items: OrderItemPayload[];
  totalAmount: number;
  status: OrderStatus;
  stockDeducted: boolean;
  smsStatus: SmsStatus;
  smsError: string;
  adminNote: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface StoreSettings {
  seeded: boolean;
  storeName: string;
  deliveryNote: string;
  updatedAt?: Timestamp | null;
}

export const ADMIN_EMAIL = 'sidiqovismoil202@gmail.com';
