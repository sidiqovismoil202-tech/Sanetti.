import type { ProductCategory, SizeStock } from '../types';

export interface SeedProductInput {
  id: string;
  name: string;
  category: ProductCategory;
  price: number;
  description: string;
  imageUrl: string;
  stock: SizeStock;
  active: boolean;
}

export const HERO_IMAGE_PATH = '/src/assets/images/hero_menswear_editorial_1798091367144.jpg';

export const SEED_PRODUCTS: SeedProductInput[] = [
  {
    id: 'koylak-oxford-oq',
    name: 'Klassik Oksford ko‘ylak — Oq',
    category: 'koylaklar',
    price: 289000,
    description:
      "100% zich to'qilgan Oksford paxtasidan tikilgan kundalik va ofis ko'ylagi. Nafas oluvchi mato, shaklni saqlovchi yoqa va zamonaviy qomatga mos bichim.",
    imageUrl: '/src/assets/images/shirt_oxford_white_1798091366738.jpg',
    stock: { S: 4, M: 8, L: 10, XL: 6, XXL: 0 },
    active: true,
  },
  {
    id: 'koylak-zyon-tok-kok',
    name: "Zyg‘ir matoli ko‘ylak — To‘q ko‘k",
    category: 'koylaklar',
    price: 319000,
    description:
      "Yengil va yumshoq zig'ir-paxta aralashmasidan tayyorlangan ko'ylak. Issiq va mo'tadil kunlarda o'zini salqin va tartibli his qilish uchun ideal.",
    imageUrl: '/src/assets/images/shirt_linen_navy_1798091368041.jpg',
    stock: { S: 3, M: 6, L: 7, XL: 5, XXL: 2 },
    active: true,
  },
  {
    id: 'koylak-zaytun-paxta',
    name: 'Qalin paxta ko‘ylak — Zaytun',
    category: 'koylaklar',
    price: 345000,
    description:
      "Yumshoq taralgan paxta matosidan tikilgan ustki ko'ylak. Yakka o'zi yoki futbolka ustidan erkin kiyish uchun juda qulay.",
    imageUrl: '/src/assets/images/shirt_overshirt_olive_1798091366891.jpg',
    stock: { S: 0, M: 5, L: 6, XL: 4, XXL: 3 },
    active: true,
  },
  {
    id: 'kurtka-bomber-qora',
    name: 'Minimal bomber kurtka — Qora',
    category: 'kurtkalar',
    price: 590000,
    description:
      "Suv va shamolga chidamli mat qora matodan tayyorlangan shahar uslubidagi bomber kurtka. Qulay cho'ntaklar va sifatli metall zamok bilan jihozlangan.",
    imageUrl: '/src/assets/images/jacket_bomber_black_1798091366689.jpg',
    stock: { S: 2, M: 6, L: 5, XL: 3, XXL: 1 },
    active: true,
  },
  {
    id: 'kurtka-dala-qumrang',
    name: 'Dala uslubidagi kurtka — Qumrang',
    category: 'kurtkalar',
    price: 685000,
    description:
      "Qalin paxta tvil matosidan tikilgan klassik kuz-bahor kurtkasi. Yashirin tugmalar qatori va to'rtta amaliy cho'ntak zamonaviy va tartibli ko'rinish beradi.",
    imageUrl: '/src/assets/images/jacket_field_camel_1798091367795.jpg',
    stock: { S: 0, M: 4, L: 6, XL: 2, XXL: 0 },
    active: true,
  },
];
