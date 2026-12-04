export type ProductCategory = 'Аудио' | 'Освещение' | 'Дом и кухня' | 'Аксессуары' | 'Часы';

export const PRODUCT_CATEGORIES: ProductCategory[] = [
  'Аудио',
  'Освещение',
  'Дом и кухня',
  'Аксессуары',
  'Часы',
];

export interface Product {
  id: string;
  sku: string;
  name: string;
  brand: string;
  category: ProductCategory;
  description: string;
  specs: string[];
  price: number;
  stock: number;
  imageUrl: string;
  ratingAvg: number;
  reviewCount: number;
  featured: boolean;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Review {
  id: string;
  productId: string;
  userId: string;
  authorName: string;
  rating: number;
  comment: string;
  photoUrl?: string;
  verifiedPurchase: boolean;
  status: 'published' | 'hidden';
  createdAt?: unknown;
}

export interface CartItem {
  productId: string;
  sku: string;
  name: string;
  price: number;
  quantity: number;
  imageUrl: string;
}

export type PaymentMethod = 'card' | 'apple_pay' | 'cod';
export type PaymentStatus = 'paid' | 'pending' | 'refunded';
export type OrderStatus = 'processing' | 'confirmed' | 'shipped' | 'delivered' | 'cancelled';

export interface Order {
  id: string;
  orderNumber: string;
  userId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  city: string;
  shippingAddress: string;
  postalCode: string;
  items: CartItem[];
  subtotal: number;
  shippingFee: number;
  totalAmount: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  transactionId: string;
  cardLast4?: string;
  status: OrderStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  photoUrl?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserPrivateInfo {
  email: string;
  phone: string;
  city: string;
  shippingAddress: string;
  postalCode: string;
  updatedAt?: unknown;
}

export type AppView = 'store' | 'cabinet' | 'admin';
