import React, { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { ArrowRight, Check, Search, SlidersHorizontal, Star, X } from 'lucide-react';
import { AdminPanel } from './components/AdminPanel';
import { CartDrawer } from './components/CartDrawer';
import { CheckoutModal } from './components/CheckoutModal';
import { Header } from './components/Header';
import { ImageWithFallback } from './components/ImageWithFallback';
import { ProductCard } from './components/ProductCard';
import { ProductDetailModal } from './components/ProductDetailModal';
import { UserCabinet } from './components/UserCabinet';
import { SEED_PRODUCTS, SEED_REVIEWS } from './data/seedCatalog';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  PRIMARY_ADMIN_EMAIL,
} from './firebase';
import {
  AppView,
  CartItem,
  Order,
  Product,
  PRODUCT_CATEGORIES,
  ProductCategory,
  Review,
  UserPrivateInfo,
  UserProfile,
} from './types';
import { formatDate, formatPrice } from './utils/format';

type SortOption = 'featured' | 'rating' | 'price_asc' | 'price_desc';

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('store');
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  const [dbProducts, setDbProducts] = useState<Product[]>([]);
  const [productsLoaded, setProductsLoaded] = useState(false);
  const [dbReviews, setDbReviews] = useState<Review[]>([]);
  const [reviewsLoaded, setReviewsLoaded] = useState(false);
  const [orders, setOrders] = useState<Order[]>([]);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [userPrivateInfo, setUserPrivateInfo] = useState<UserPrivateInfo | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'Все' | ProductCategory>('Все');
  const [sortBy, setSortBy] = useState<SortOption>('featured');
  const [inStockOnly, setInStockOnly] = useState(false);

  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem('asdat_trade_cart');
      return saved ? (JSON.parse(saved) as CartItem[]) : [];
    } catch {
      return [];
    }
  });
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const autoSeedAttempted = useRef(false);

  useEffect(() => {
    try {
      localStorage.setItem('asdat_trade_cart', JSON.stringify(cart));
    } catch {
      // ignore storage quota errors
    }
  }, [cart]);

  useEffect(() => {
    if (!toastMsg) return;
    const timer = window.setTimeout(() => setToastMsg(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toastMsg]);

  // Auth listener & Admin resolution
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setCurrentUser(user);
      if (!user) {
        setIsAdmin(false);
        setUserProfile(null);
        setUserPrivateInfo(null);
        setOrders([]);
        setAuthReady(true);
        return;
      }

      let adminFlag =
        Boolean(user.emailVerified) && user.email === PRIMARY_ADMIN_EMAIL;

      if (!adminFlag && user.emailVerified) {
        try {
          const adminDoc = await getDoc(doc(db, 'admins', user.uid));
          if (adminDoc.exists()) {
            adminFlag = true;
          }
        } catch {
          // Non-admin read denial expected if doc doesn't exist
        }
      }
      setIsAdmin(adminFlag);

      // Ensure user profile doc exists
      if (user.emailVerified) {
        try {
          const userRef = doc(db, 'users', user.uid);
          const snap = await getDoc(userRef);
          if (!snap.exists()) {
            await setDoc(userRef, {
              uid: user.uid,
              displayName: (user.displayName || user.email?.split('@')[0] || 'Покупатель').slice(0, 100),
              photoUrl: (user.photoURL || '').slice(0, 500),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch {
          // ignore initial profile sync issue
        }
      }

      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  // Products real-time listener
  useEffect(() => {
    const q = isAdmin
      ? collection(db, 'products')
      : query(collection(db, 'products'), where('isActive', '==', true));

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: Product[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            sku: String(data.sku || ''),
            name: String(data.name || ''),
            brand: String(data.brand || ''),
            category: (data.category || 'Аудио') as ProductCategory,
            description: String(data.description || ''),
            specs: Array.isArray(data.specs) ? data.specs.map(String) : [],
            price: Number(data.price || 0),
            stock: Number(data.stock || 0),
            imageUrl: String(data.imageUrl || ''),
            ratingAvg: Number(data.ratingAvg || 0),
            reviewCount: Number(data.reviewCount || 0),
            featured: Boolean(data.featured),
            isActive: data.isActive !== false,
            createdAt: data.createdAt,
            updatedAt: data.updatedAt,
          };
        });
        setDbProducts(list);
        setProductsLoaded(true);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'products');
      }
    );
    return () => unsub();
  }, [isAdmin]);

  // Auto-seed starter catalog once when admin signs into an empty database
  useEffect(() => {
    if (!authReady || !isAdmin || !currentUser || !productsLoaded) return;
    if (dbProducts.length > 0 || autoSeedAttempted.current) return;

    autoSeedAttempted.current = true;
    (async () => {
      try {
        for (const prod of SEED_PRODUCTS) {
          await setDoc(doc(db, 'products', prod.id), {
            sku: prod.sku,
            name: prod.name,
            brand: prod.brand,
            category: prod.category,
            description: prod.description,
            specs: prod.specs,
            price: prod.price,
            stock: prod.stock,
            imageUrl: prod.imageUrl,
            ratingAvg: prod.ratingAvg,
            reviewCount: prod.reviewCount,
            featured: prod.featured,
            isActive: prod.isActive,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        for (const rev of SEED_REVIEWS) {
          const payload: Record<string, unknown> = {
            productId: rev.productId,
            userId: currentUser.uid,
            authorName: rev.authorName,
            rating: rev.rating,
            comment: rev.comment,
            verifiedPurchase: rev.verifiedPurchase,
            status: rev.status,
            createdAt: serverTimestamp(),
          };
          if (rev.photoUrl) {
            payload.photoUrl = rev.photoUrl;
          }
          await setDoc(doc(db, 'reviews', rev.id), payload);
        }
      } catch (err) {
        console.error('Auto-seed skipped:', err);
      }
    })();
  }, [authReady, isAdmin, currentUser, productsLoaded, dbProducts.length]);

  // Reviews real-time listener
  useEffect(() => {
    const q = query(collection(db, 'reviews'), where('status', '==', 'published'));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: Review[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            productId: String(data.productId || ''),
            userId: String(data.userId || ''),
            authorName: String(data.authorName || ''),
            rating: Number(data.rating || 5),
            comment: String(data.comment || ''),
            photoUrl: typeof data.photoUrl === 'string' ? data.photoUrl : undefined,
            verifiedPurchase: Boolean(data.verifiedPurchase),
            status: (data.status || 'published') as 'published' | 'hidden',
            createdAt: data.createdAt,
          };
        });
        setDbReviews(list);
        setReviewsLoaded(true);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'reviews');
      }
    );
    return () => unsub();
  }, []);

  // User profile & private info listeners
  useEffect(() => {
    if (!authReady || !currentUser) return;

    const unsubProfile = onSnapshot(
      doc(db, 'users', currentUser.uid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setUserProfile({
            uid: String(data.uid || currentUser.uid),
            displayName: String(data.displayName || ''),
            photoUrl: typeof data.photoUrl === 'string' ? data.photoUrl : undefined,
            createdAt: data.createdAt,
            updatedAt: data.updatedAt,
          });
        }
      },
      (error) => handleFirestoreError(error, OperationType.GET, `users/${currentUser.uid}`)
    );

    const unsubPrivate = onSnapshot(
      doc(db, 'users', currentUser.uid, 'private', 'info'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setUserPrivateInfo({
            email: String(data.email || currentUser.email || ''),
            phone: String(data.phone || ''),
            city: String(data.city || ''),
            shippingAddress: String(data.shippingAddress || ''),
            postalCode: String(data.postalCode || ''),
            updatedAt: data.updatedAt,
          });
        }
      },
      (error) =>
        handleFirestoreError(error, OperationType.GET, `users/${currentUser.uid}/private/info`)
    );

    return () => {
      unsubProfile();
      unsubPrivate();
    };
  }, [authReady, currentUser]);

  // Orders real-time listener (user's own orders, or all orders for admin)
  useEffect(() => {
    if (!authReady || !currentUser) return;

    const q = isAdmin
      ? collection(db, 'orders')
      : query(collection(db, 'orders'), where('userId', '==', currentUser.uid));

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: Order[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            orderNumber: String(data.orderNumber || ''),
            userId: String(data.userId || ''),
            customerName: String(data.customerName || ''),
            customerEmail: String(data.customerEmail || ''),
            customerPhone: String(data.customerPhone || ''),
            city: String(data.city || ''),
            shippingAddress: String(data.shippingAddress || ''),
            postalCode: String(data.postalCode || ''),
            items: Array.isArray(data.items) ? (data.items as CartItem[]) : [],
            subtotal: Number(data.subtotal || 0),
            shippingFee: Number(data.shippingFee || 0),
            totalAmount: Number(data.totalAmount || 0),
            paymentMethod: (data.paymentMethod || 'card') as Order['paymentMethod'],
            paymentStatus: (data.paymentStatus || 'pending') as Order['paymentStatus'],
            transactionId: String(data.transactionId || ''),
            cardLast4: typeof data.cardLast4 === 'string' ? data.cardLast4 : undefined,
            status: (data.status || 'processing') as Order['status'],
            createdAt: data.createdAt,
            updatedAt: data.updatedAt,
          };
        });

        list.sort((a, b) => {
          const getMs = (ts: unknown) => {
            if (ts && typeof ts === 'object' && 'toMillis' in ts && typeof (ts as { toMillis: () => number }).toMillis === 'function') {
              return (ts as { toMillis: () => number }).toMillis();
            }
            return 0;
          };
          return getMs(b.createdAt) - getMs(a.createdAt);
        });
        setOrders(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'orders');
      }
    );

    return () => unsub();
  }, [authReady, currentUser, isAdmin]);

  const isCatalogPersisted = dbProducts.length > 0;
  const products = isCatalogPersisted ? dbProducts : SEED_PRODUCTS;
  const reviews = reviewsLoaded && dbReviews.length > 0 ? dbReviews : SEED_REVIEWS;

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = products.filter((p) => {
      if (!p.isActive && !isAdmin) return false;
      const matchesCat = selectedCategory === 'Все' || p.category === selectedCategory;
      const matchesStock = !inStockOnly || p.stock > 0;
      const matchesQuery =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q);
      return matchesCat && matchesStock && matchesQuery;
    });

    const sorted = [...filtered];
    if (sortBy === 'rating') {
      sorted.sort((a, b) => b.ratingAvg - a.ratingAvg);
    } else if (sortBy === 'price_asc') {
      sorted.sort((a, b) => a.price - b.price);
    } else if (sortBy === 'price_desc') {
      sorted.sort((a, b) => b.price - a.price);
    } else {
      sorted.sort((a, b) => Number(b.featured) - Number(a.featured));
    }
    return sorted;
  }, [products, searchQuery, selectedCategory, sortBy, inStockOnly, isAdmin]);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) || null,
    [products, selectedProductId]
  );

  const handleSignIn = async () => {
    await signInWithPopup(auth, googleProvider);
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const handleNavigate = (view: AppView, anchor?: string) => {
    setActiveView(view);
    if (view === 'store' && anchor) {
      window.setTimeout(() => {
        document.getElementById(anchor)?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleAddToCart = (product: Product, quantity = 1) => {
    if (product.stock <= 0) return;
    setCart((prev) => {
      const existing = prev.find((i) => i.productId === product.id);
      if (existing) {
        const nextQty = Math.min(product.stock, existing.quantity + quantity);
        return prev.map((i) =>
          i.productId === product.id ? { ...i, quantity: nextQty } : i
        );
      }
      return [
        ...prev,
        {
          productId: product.id,
          sku: product.sku,
          name: product.name,
          price: product.price,
          quantity: Math.min(product.stock, quantity),
          imageUrl: product.imageUrl,
        },
      ];
    });
    setToastMsg(`Добавлено в корзину: ${product.name}`);
  };

  const handleUpdateCartQuantity = (productId: string, delta: number) => {
    const prod = products.find((p) => p.id === productId);
    const maxStock = prod ? prod.stock : 99;
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.productId !== productId) return item;
          const next = Math.min(maxStock, item.quantity + delta);
          return next > 0 ? { ...item, quantity: next } : null;
        })
        .filter((item): item is CartItem => item !== null)
    );
  };

  const handleRemoveCartItem = (productId: string) => {
    setCart((prev) => prev.filter((item) => item.productId !== productId));
  };

  const cartCount = cart.reduce((sum, i) => sum + i.quantity, 0);
  const featuredReviews = reviews.filter((r) => r.status === 'published').slice(0, 3);

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFA] text-[#111111]">
      <Header
        activeView={activeView}
        onNavigate={handleNavigate}
        cartCount={cartCount}
        onOpenCart={() => setCartOpen(true)}
        isAdmin={isAdmin}
      />

      <main className="flex-1">
        {activeView === 'store' && (
          <>
            {/* Section 1: Minimalist Split Hero */}
            <section className="border-b border-zinc-200 bg-white">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
                  <div className="lg:col-span-6 flex flex-col justify-between space-y-8 py-2">
                    <div className="space-y-5">
                      <p className="text-xs uppercase tracking-[0.18em] text-zinc-500">
                        Курируемая коллекция 2026
                      </p>
                      <h1
                        className="font-serif-display text-4xl sm:text-5xl lg:text-[3.5rem] font-medium text-[#111111] leading-[1.08]"
                        style={{ textWrap: 'balance' }}
                      >
                        Чистая форма для повседневной среды
                      </h1>
                      <p className="text-base text-zinc-600 max-w-lg leading-relaxed">
                        ASDAT TRADE объединяет акустику, освещение, керамику и аксессуары из честных материалов — анодированного алюминия, титана, камня и натуральной кожи.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-4">
                      <button
                        type="button"
                        onClick={() =>
                          document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' })
                        }
                        className="inline-flex items-center gap-2.5 px-6 py-3.5 bg-[#111111] text-white text-sm font-medium rounded-lg hover:bg-zinc-800 transition-colors cursor-pointer"
                      >
                        <span>Перейти в каталог</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleNavigate('cabinet')}
                        className="px-6 py-3.5 border border-zinc-200 text-sm font-medium text-[#111111] rounded-lg hover:bg-zinc-50 transition-colors cursor-pointer"
                      >
                        {currentUser ? 'Личный кабинет' : 'Войти в кабинет'}
                      </button>
                    </div>
                  </div>

                  <div className="lg:col-span-6">
                    <div className="aspect-[4/3] lg:aspect-auto lg:h-full min-h-[300px] bg-[#F4F4F5] rounded-2xl overflow-hidden border border-zinc-200">
                      <ImageWithFallback
                        src="/src/assets/images/product_acoustic_speaker_1796377895353.jpg"
                        alt="Флагманская акустика ASDAT TRADE"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  </div>
                </div>

                {/* Full-width 4-column Strip */}
                <div className="mt-12 pt-8 border-t border-zinc-200 grid grid-cols-2 lg:grid-cols-4 gap-6 text-sm">
                  <div>
                    <p className="font-semibold text-[#111111]">Отправка за 24 часа</p>
                    <p className="text-xs text-zinc-500 mt-1">Бесплатно от 50 000 ₸</p>
                  </div>
                  <div>
                    <p className="font-semibold text-[#111111]">Защищенная оплата</p>
                    <p className="text-xs text-zinc-500 mt-1">Карты, Apple Pay, наложенный платеж</p>
                  </div>
                  <div>
                    <p className="font-semibold text-[#111111]">Реальный склад</p>
                    <p className="text-xs text-zinc-500 mt-1">Актуальные остатки по каждой позиции</p>
                  </div>
                  <div>
                    <p className="font-semibold text-[#111111]">Гарантия 24 месяца</p>
                    <p className="text-xs text-zinc-500 mt-1">Официальный сервис и обмен</p>
                  </div>
                </div>
              </div>
            </section>

            {/* Section 2: Search, Category Filters & Product Grid */}
            <section id="catalog" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-8">
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div>
                  <h2 className="text-2xl sm:text-3xl font-semibold text-[#111111]">
                    Каталог товаров
                  </h2>
                  <p className="text-sm text-zinc-500 mt-1 tabular-nums">
                    Найдено позиций: {filteredProducts.length}
                  </p>
                </div>

                {/* Search Input */}
                <div className="relative w-full md:w-80">
                  <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Поиск по названию, бренду или SKU..."
                    aria-label="Поиск товаров"
                    className="w-full pl-10 pr-9 py-2.5 text-sm bg-white border border-zinc-200 rounded-lg focus:outline-none focus:border-[#111111]"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-[#111111] cursor-pointer"
                      aria-label="Очистить поиск"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Filter Toolbar */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-2 border-b border-zinc-200">
                <div className="flex items-center gap-1.5 overflow-x-auto pb-2 lg:pb-0">
                  {(['Все', ...PRODUCT_CATEGORIES] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        selectedCategory === cat
                          ? 'bg-[#111111] text-white'
                          : 'bg-white border border-zinc-200 text-zinc-700 hover:border-zinc-300'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setInStockOnly((v) => !v)}
                    className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      inStockOnly
                        ? 'border-[#111111] bg-zinc-900 text-white'
                        : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300'
                    }`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>Только в наличии</span>
                  </button>

                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortOption)}
                    aria-label="Сортировка товаров"
                    className="px-3.5 py-2 text-xs font-medium bg-white border border-zinc-200 rounded-lg focus:outline-none focus:border-[#111111]"
                  >
                    <option value="featured">Рекомендуемые</option>
                    <option value="rating">По высокому рейтингу</option>
                    <option value="price_asc">Сначала доступнее</option>
                    <option value="price_desc">Сначала дороже</option>
                  </select>
                </div>
              </div>

              {/* 3-Column Product Grid */}
              {filteredProducts.length === 0 ? (
                <div className="bg-white border border-zinc-200 rounded-xl p-12 text-center space-y-3">
                  <p className="text-base font-medium text-[#111111]">
                    По вашему запросу ничего не найдено
                  </p>
                  <p className="text-sm text-zinc-500">
                    Попробуйте изменить поисковый запрос или сбросить фильтры категорий.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSelectedCategory('Все');
                      setInStockOnly(false);
                    }}
                    className="px-4 py-2 bg-[#111111] text-white text-xs font-medium rounded-lg cursor-pointer"
                  >
                    Сбросить фильтры
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
                  {filteredProducts.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      onSelect={(p) => setSelectedProductId(p.id)}
                      onAddToCart={(p) => handleAddToCart(p, 1)}
                    />
                  ))}
                </div>
              )}
            </section>

            {/* Section 3: Verified Customer Reviews & Photos */}
            <section
              id="community-reviews"
              className="border-t border-zinc-200 bg-white py-14"
            >
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                  <div>
                    <h2 className="text-2xl font-semibold text-[#111111]">
                      Отзывы и фото покупателей
                    </h2>
                    <p className="text-sm text-zinc-500 mt-1">
                      Реальные оценки клиентов после получения заказов
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  {featuredReviews.map((rev) => {
                    const linkedProduct = products.find((p) => p.id === rev.productId);
                    return (
                      <article
                        key={rev.id}
                        className="bg-[#FAFAFA] border border-zinc-200 rounded-xl p-6 flex flex-col justify-between gap-5"
                      >
                        <div className="space-y-3">
                          <div className="flex items-center justify-between text-xs text-zinc-500">
                            <span className="font-semibold text-[#111111]">{rev.authorName}</span>
                            <span className="tabular-nums">{formatDate(rev.createdAt)}</span>
                          </div>

                          <div className="flex items-center gap-1">
                            {[1, 2, 3, 4, 5].map((star) => (
                              <Star
                                key={star}
                                className={`w-3.5 h-3.5 ${
                                  star <= rev.rating
                                    ? 'fill-[#9A7B4F] text-[#9A7B4F]'
                                    : 'text-zinc-300'
                                }`}
                              />
                            ))}
                          </div>

                          <p className="text-sm text-zinc-700 leading-relaxed">{rev.comment}</p>
                        </div>

                        <div className="space-y-3 pt-3 border-t border-zinc-200">
                          {rev.photoUrl && (
                            <div className="aspect-[16/10] w-full rounded-lg overflow-hidden border border-zinc-200 bg-white">
                              <ImageWithFallback
                                src={rev.photoUrl}
                                alt={`Фото от ${rev.authorName}`}
                                className="w-full h-full object-cover"
                              />
                            </div>
                          )}

                          {linkedProduct && (
                            <button
                              type="button"
                              onClick={() => setSelectedProductId(linkedProduct.id)}
                              className="w-full flex items-center justify-between text-xs text-zinc-600 hover:text-[#111111] cursor-pointer"
                            >
                              <span className="font-medium truncate">{linkedProduct.name}</span>
                              <span className="font-mono-tabular shrink-0 ml-2">
                                {formatPrice(linkedProduct.price)}
                              </span>
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
            </section>
          </>
        )}

        {activeView === 'cabinet' && (
          <UserCabinet
            currentUser={currentUser}
            userProfile={userProfile}
            userPrivateInfo={userPrivateInfo}
            orders={orders}
            onSignIn={handleSignIn}
            onSignOut={handleSignOut}
          />
        )}

        {activeView === 'admin' && (
          <AdminPanel
            currentUser={currentUser}
            isAdmin={isAdmin}
            products={products}
            orders={orders}
            isCatalogPersisted={isCatalogPersisted}
            onSignIn={handleSignIn}
          />
        )}
      </main>

      {/* Section 4: Minimalist Footer */}
      <footer className="border-t border-zinc-200 bg-white py-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 text-xs text-zinc-500">
          <div className="flex items-center gap-3">
            <span className="w-9 h-9 overflow-hidden rounded-md shrink-0 inline-flex items-center justify-center">
              <img
                src="/assets/aistudio/ASDAT_TRADE_c99424e4.png"
                alt="ASDAT TRADE"
                className="w-full h-full object-contain scale-[1.75]"
              />
            </span>
            <div className="space-y-0.5">
              <p className="text-sm font-semibold tracking-[0.08em] text-[#111111]">ASDAT TRADE</p>
              <p>© 2026 ASDAT TRADE. Все права защищены.</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6">
            <button
              type="button"
              onClick={() => handleNavigate('store', 'catalog')}
              className="hover:text-[#111111] cursor-pointer"
            >
              Каталог
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('cabinet')}
              className="hover:text-[#111111] cursor-pointer"
            >
              Личный кабинет
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('admin')}
              className="hover:text-[#111111] cursor-pointer"
            >
              Администрирование
            </button>
            <span className="text-zinc-400">Visa · Mastercard · Apple Pay</span>
          </div>
        </div>
      </footer>

      {/* Modals & Drawers */}
      {selectedProduct && (
        <ProductDetailModal
          product={selectedProduct}
          reviews={reviews}
          currentUser={currentUser}
          onSignIn={handleSignIn}
          onClose={() => setSelectedProductId(null)}
          onAddToCart={handleAddToCart}
          isCatalogPersisted={isCatalogPersisted}
        />
      )}

      <CartDrawer
        isOpen={cartOpen}
        onClose={() => setCartOpen(false)}
        items={cart}
        products={products}
        onUpdateQuantity={handleUpdateCartQuantity}
        onRemoveItem={handleRemoveCartItem}
        onCheckout={() => {
          setCartOpen(false);
          setCheckoutOpen(true);
        }}
      />

      <CheckoutModal
        isOpen={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        items={cart}
        products={products}
        currentUser={currentUser}
        userPrivateInfo={userPrivateInfo}
        onSignIn={handleSignIn}
        onOrderComplete={() => setCart([])}
        onOpenCabinet={() => handleNavigate('cabinet')}
        isCatalogPersisted={isCatalogPersisted}
      />

      {/* Cart Feedback Toast */}
      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 bg-[#111111] text-white text-xs font-medium px-4 py-3 rounded-xl shadow-lg flex items-center gap-2.5"
        >
          <Check className="w-4 h-4 text-emerald-400" />
          <span>{toastMsg}</span>
        </div>
      )}
    </div>
  );
}
