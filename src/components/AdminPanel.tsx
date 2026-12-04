import React, { useState } from 'react';
import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { Edit3, Plus, Search, Shield, Trash2, X } from 'lucide-react';
import { SEED_PRODUCTS, SEED_REVIEWS, STUDIO_ASSET_OPTIONS } from '../data/seedCatalog';
import { db, handleFirestoreError, OperationType, PRIMARY_ADMIN_EMAIL } from '../firebase';
import { Order, OrderStatus, PaymentStatus, Product, PRODUCT_CATEGORIES, ProductCategory } from '../types';
import {
  formatDate,
  formatPrice,
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
} from '../utils/format';
import { ImageWithFallback } from './ImageWithFallback';

interface AdminPanelProps {
  currentUser: User | null;
  isAdmin: boolean;
  products: Product[];
  orders: Order[];
  isCatalogPersisted: boolean;
  onSignIn: () => Promise<void>;
}

export const AdminPanel: React.FC<AdminPanelProps> = ({
  currentUser,
  isAdmin,
  products,
  orders,
  isCatalogPersisted,
  onSignIn,
}) => {
  const [adminTab, setAdminTab] = useState<'orders' | 'inventory'>('orders');
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('all');
  const [inventorySearch, setInventorySearch] = useState('');

  const [seeding, setSeeding] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Partial<Product> | null>(null);
  const [specsInput, setSpecsInput] = useState('');
  const [savingProduct, setSavingProduct] = useState(false);
  const [productError, setProductError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  if (!currentUser || !isAdmin) {
    return (
      <section className="max-w-xl mx-auto px-4 py-20 text-center space-y-6">
        <div className="w-12 h-12 rounded-full bg-zinc-100 flex items-center justify-center mx-auto text-zinc-700">
          <Shield className="w-6 h-6" />
        </div>
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold text-[#111111]">Панель администратора</h1>
          <p className="text-sm text-zinc-600">
            Управление заказами и складскими остатками доступно авторизованному администратору ({PRIMARY_ADMIN_EMAIL}).
          </p>
          {currentUser && (
            <p className="text-xs text-zinc-500">
              Текущий аккаунт: {currentUser.email}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onSignIn}
          className="px-6 py-3 bg-[#111111] text-white text-sm font-medium rounded-lg hover:bg-zinc-800 transition-colors cursor-pointer"
        >
          {currentUser ? 'Войти под аккаунтом администратора' : 'Войти через Google'}
        </button>
      </section>
    );
  }

  const handleSeedCatalog = async () => {
    setSeeding(true);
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
        }).catch((err) => handleFirestoreError(err, OperationType.WRITE, `products/${prod.id}`));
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
        await setDoc(doc(db, 'reviews', rev.id), payload).catch((err) =>
          handleFirestoreError(err, OperationType.WRITE, `reviews/${rev.id}`)
        );
      }
    } finally {
      setSeeding(false);
    }
  };

  const handleUpdateOrderStatus = async (orderId: string, status: OrderStatus) => {
    await updateDoc(doc(db, 'orders', orderId), {
      status,
      updatedAt: serverTimestamp(),
    }).catch((err) => handleFirestoreError(err, OperationType.UPDATE, `orders/${orderId}`));
  };

  const handleUpdatePaymentStatus = async (orderId: string, paymentStatus: PaymentStatus) => {
    await updateDoc(doc(db, 'orders', orderId), {
      paymentStatus,
      updatedAt: serverTimestamp(),
    }).catch((err) => handleFirestoreError(err, OperationType.UPDATE, `orders/${orderId}`));
  };

  const handleQuickStockChange = async (product: Product, delta: number) => {
    if (!isCatalogPersisted) return;
    const nextStock = Math.max(0, product.stock + delta);
    await updateDoc(doc(db, 'products', product.id), {
      stock: nextStock,
      updatedAt: serverTimestamp(),
    }).catch((err) => handleFirestoreError(err, OperationType.UPDATE, `products/${product.id}`));
  };

  const openNewProductModal = () => {
    setProductError('');
    setEditingProduct({
      sku: `ASD-NEW-${Math.floor(10 + Math.random() * 89)}`,
      name: '',
      brand: 'ASDAT Studio',
      category: 'Аудио',
      description: '',
      price: 45000,
      stock: 10,
      imageUrl: STUDIO_ASSET_OPTIONS[0].path,
      featured: false,
      isActive: true,
    });
    setSpecsInput('Материал: анодированный алюминий\nГарантия: 24 месяца');
  };

  const openEditProductModal = (product: Product) => {
    setProductError('');
    setEditingProduct({ ...product });
    setSpecsInput(product.specs.join('\n'));
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct) return;
    setProductError('');

    const sku = (editingProduct.sku || '').trim();
    const name = (editingProduct.name || '').trim();
    const brand = (editingProduct.brand || '').trim();
    const description = (editingProduct.description || '').trim();
    const imageUrl = (editingProduct.imageUrl || '').trim();
    const price = Number(editingProduct.price);
    const stock = Math.max(0, Math.round(Number(editingProduct.stock)));

    if (!/^[A-Za-z0-9_-]{2,40}$/.test(sku)) {
      setProductError('Артикул (SKU) должен содержать 2–40 латинских символов, цифр или дефисов.');
      return;
    }
    if (name.length < 2 || brand.length < 2 || description.length < 10) {
      setProductError('Заполните название, бренд и подробное описание (от 10 символов).');
      return;
    }
    if (!Number.isFinite(price) || price < 0) {
      setProductError('Укажите корректную цену.');
      return;
    }

    const specs = specsInput
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 10);

    setSavingProduct(true);
    try {
      const targetId = editingProduct.id || `prod-${Date.now()}`;
      const productRef = doc(db, 'products', targetId);

      if (editingProduct.id && isCatalogPersisted) {
        await updateDoc(productRef, {
          sku,
          name: name.slice(0, 140),
          brand: brand.slice(0, 80),
          category: (editingProduct.category || 'Аудио') as ProductCategory,
          description: description.slice(0, 2000),
          specs,
          price,
          stock,
          imageUrl: imageUrl.slice(0, 500),
          featured: Boolean(editingProduct.featured),
          isActive: editingProduct.isActive !== false,
          updatedAt: serverTimestamp(),
        }).catch((err) => handleFirestoreError(err, OperationType.UPDATE, `products/${targetId}`));
      } else {
        await setDoc(productRef, {
          sku,
          name: name.slice(0, 140),
          brand: brand.slice(0, 80),
          category: (editingProduct.category || 'Аудио') as ProductCategory,
          description: description.slice(0, 2000),
          specs,
          price,
          stock,
          imageUrl: imageUrl.slice(0, 500),
          ratingAvg: editingProduct.ratingAvg || 5.0,
          reviewCount: editingProduct.reviewCount || 0,
          featured: Boolean(editingProduct.featured),
          isActive: editingProduct.isActive !== false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }).catch((err) => handleFirestoreError(err, OperationType.CREATE, `products/${targetId}`));
      }

      setEditingProduct(null);
    } catch (err) {
      setProductError(err instanceof Error ? err.message : 'Ошибка сохранения товара.');
    } finally {
      setSavingProduct(false);
    }
  };

  const handleDeleteProduct = async (productId: string) => {
    await deleteDoc(doc(db, 'products', productId)).catch((err) =>
      handleFirestoreError(err, OperationType.DELETE, `products/${productId}`)
    );
    setConfirmDeleteId(null);
  };

  const totalRevenue = orders
    .filter((o) => o.status !== 'cancelled')
    .reduce((sum, o) => sum + o.totalAmount, 0);
  const activeOrdersCount = orders.filter((o) =>
    ['processing', 'confirmed', 'shipped'].includes(o.status)
  ).length;
  const totalUnitsInStock = products.reduce((sum, p) => sum + p.stock, 0);
  const lowStockCount = products.filter((p) => p.stock <= 5).length;

  const filteredOrders = orders.filter((o) => {
    const matchesStatus = orderStatusFilter === 'all' || o.status === orderStatusFilter;
    const q = orderSearch.trim().toLowerCase();
    const matchesQuery =
      !q ||
      o.orderNumber.toLowerCase().includes(q) ||
      o.customerName.toLowerCase().includes(q) ||
      o.customerPhone.toLowerCase().includes(q);
    return matchesStatus && matchesQuery;
  });

  const filteredProducts = products.filter((p) => {
    const q = inventorySearch.trim().toLowerCase();
    return (
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q)
    );
  });

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[#111111]">Панель администратора</h1>
          <p className="text-xs text-zinc-500 mt-1">
            Управление заказами клиентов, каталогом и остатками на складе ASDAT TRADE
          </p>
        </div>

        <div className="flex items-center gap-3">
          {!isCatalogPersisted && (
            <button
              type="button"
              disabled={seeding}
              onClick={handleSeedCatalog}
              className="px-4 py-2 bg-zinc-900 text-white text-xs font-medium rounded-lg hover:bg-zinc-800 cursor-pointer"
            >
              {seeding ? 'Инициализация...' : 'Сохранить стартовый каталог в БД'}
            </button>
          )}
          <button
            type="button"
            onClick={openNewProductModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#111111] text-white text-xs font-medium rounded-lg hover:bg-zinc-800 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Добавить товар</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-zinc-200 rounded-xl p-5">
          <p className="text-xs text-zinc-500">Выручка по заказам</p>
          <p className="text-xl font-semibold font-mono-tabular text-[#111111] mt-1">
            {formatPrice(totalRevenue)}
          </p>
        </div>
        <div className="bg-white border border-zinc-200 rounded-xl p-5">
          <p className="text-xs text-zinc-500">Заказы в работе</p>
          <p className="text-xl font-semibold font-mono-tabular text-[#111111] mt-1">
            {activeOrdersCount}
          </p>
        </div>
        <div className="bg-white border border-zinc-200 rounded-xl p-5">
          <p className="text-xs text-zinc-500">Единиц на складе</p>
          <p className="text-xl font-semibold font-mono-tabular text-[#111111] mt-1">
            {totalUnitsInStock} шт.
          </p>
        </div>
        <div className="bg-white border border-zinc-200 rounded-xl p-5">
          <p className="text-xs text-zinc-500">Критический остаток (&le; 5)</p>
          <p className={`text-xl font-semibold font-mono-tabular mt-1 ${lowStockCount > 0 ? 'text-amber-700' : 'text-[#111111]'}`}>
            {lowStockCount} поз.
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="inline-flex items-center gap-1 p-1 bg-zinc-100 rounded-lg">
        <button
          type="button"
          onClick={() => setAdminTab('orders')}
          className={`px-4 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
            adminTab === 'orders' ? 'bg-white text-[#111111] shadow-sm' : 'text-zinc-600 hover:text-[#111111]'
          }`}
        >
          Заказы ({orders.length})
        </button>
        <button
          type="button"
          onClick={() => setAdminTab('inventory')}
          className={`px-4 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
            adminTab === 'inventory' ? 'bg-white text-[#111111] shadow-sm' : 'text-zinc-600 hover:text-[#111111]'
          }`}
        >
          Склад и товары ({products.length})
        </button>
      </div>

      {adminTab === 'orders' ? (
        <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-zinc-200 flex flex-col sm:flex-row gap-3 justify-between">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder="Поиск по номеру, клиенту или телефону..."
                className="w-full pl-9 pr-3.5 py-2 text-xs border border-zinc-200 rounded-lg focus:outline-none focus:border-[#111111]"
              />
            </div>

            <select
              value={orderStatusFilter}
              onChange={(e) => setOrderStatusFilter(e.target.value)}
              className="px-3 py-2 text-xs border border-zinc-200 rounded-lg bg-white focus:outline-none focus:border-[#111111]"
            >
              <option value="all">Все статусы</option>
              {Object.entries(ORDER_STATUS_LABELS).map(([val, label]) => (
                <option key={val} value={val}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-200 bg-[#FAFAFA] text-[11px] uppercase tracking-wider text-zinc-500">
                  <th className="py-3 px-4 font-medium">Заказ</th>
                  <th className="py-3 px-4 font-medium">Покупатель и доставка</th>
                  <th className="py-3 px-4 font-medium">Состав</th>
                  <th className="py-3 px-4 font-medium">Сумма</th>
                  <th className="py-3 px-4 font-medium">Оплата</th>
                  <th className="py-3 px-4 font-medium">Статус заказа</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 text-sm">
                {filteredOrders.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-xs text-zinc-500">
                      Заказы не найдены.
                    </td>
                  </tr>
                ) : (
                  filteredOrders.map((order) => (
                    <tr key={order.id} className="hover:bg-zinc-50/70 align-top">
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <p className="font-mono-tabular font-semibold text-[#111111] text-xs">
                          {order.orderNumber}
                        </p>
                        <p className="text-[11px] text-zinc-500 tabular-nums mt-0.5">
                          {formatDate(order.createdAt)}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 max-w-xs">
                        <p className="font-medium text-[#111111] text-xs">{order.customerName}</p>
                        <p className="text-[11px] text-zinc-500">{order.customerPhone}</p>
                        <p className="text-[11px] text-zinc-500 truncate">
                          {order.city}, {order.shippingAddress}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-zinc-700">
                        {order.items.map((item, idx) => (
                          <div key={idx} className="whitespace-nowrap">
                            {item.name} × <span className="font-mono-tabular">{item.quantity}</span>
                          </div>
                        ))}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap font-mono-tabular font-semibold text-xs text-[#111111]">
                        {formatPrice(order.totalAmount)}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <select
                          value={order.paymentStatus}
                          onChange={(e) =>
                            handleUpdatePaymentStatus(order.id, e.target.value as PaymentStatus)
                          }
                          className="px-2.5 py-1.5 text-xs border border-zinc-200 rounded-md bg-white focus:outline-none focus:border-[#111111]"
                        >
                          {Object.entries(PAYMENT_STATUS_LABELS).map(([val, label]) => (
                            <option key={val} value={val}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <select
                          value={order.status}
                          onChange={(e) =>
                            handleUpdateOrderStatus(order.id, e.target.value as OrderStatus)
                          }
                          className="px-2.5 py-1.5 text-xs border border-zinc-200 rounded-md bg-white focus:outline-none focus:border-[#111111]"
                        >
                          {Object.entries(ORDER_STATUS_LABELS).map(([val, label]) => (
                            <option key={val} value={val}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-zinc-200 flex items-center justify-between gap-4">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={inventorySearch}
                onChange={(e) => setInventorySearch(e.target.value)}
                placeholder="Поиск по артикулу или названию..."
                className="w-full pl-9 pr-3.5 py-2 text-xs border border-zinc-200 rounded-lg focus:outline-none focus:border-[#111111]"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-200 bg-[#FAFAFA] text-[11px] uppercase tracking-wider text-zinc-500">
                  <th className="py-3 px-4 font-medium">Товар</th>
                  <th className="py-3 px-4 font-medium">SKU</th>
                  <th className="py-3 px-4 font-medium">Категория</th>
                  <th className="py-3 px-4 font-medium">Цена</th>
                  <th className="py-3 px-4 font-medium">Остаток на складе</th>
                  <th className="py-3 px-4 font-medium text-right">Действия</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 text-sm">
                {filteredProducts.map((product) => (
                  <tr key={product.id} className="hover:bg-zinc-50/70">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <div className="w-12 h-9 bg-[#F4F4F5] rounded overflow-hidden border border-zinc-200 shrink-0">
                          <ImageWithFallback
                            src={product.imageUrl}
                            alt={product.name}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <span className="font-medium text-xs text-[#111111]">{product.name}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-xs text-zinc-500 whitespace-nowrap">
                      {product.sku}
                    </td>
                    <td className="py-3 px-4 text-xs text-zinc-600 whitespace-nowrap">
                      {product.category}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-xs font-semibold text-[#111111] whitespace-nowrap">
                      {formatPrice(product.price)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={!isCatalogPersisted || product.stock <= 0}
                          onClick={() => handleQuickStockChange(product, -1)}
                          className="px-2 py-1 border border-zinc-200 rounded text-xs hover:bg-zinc-100 disabled:opacity-40 cursor-pointer"
                        >
                          -1
                        </button>
                        <span
                          className={`w-10 text-center font-mono-tabular text-xs font-semibold ${
                            product.stock <= 5 ? 'text-amber-700' : 'text-[#111111]'
                          }`}
                        >
                          {product.stock}
                        </span>
                        <button
                          type="button"
                          disabled={!isCatalogPersisted}
                          onClick={() => handleQuickStockChange(product, 1)}
                          className="px-2 py-1 border border-zinc-200 rounded text-xs hover:bg-zinc-100 disabled:opacity-40 cursor-pointer"
                        >
                          +1
                        </button>
                        <button
                          type="button"
                          disabled={!isCatalogPersisted}
                          onClick={() => handleQuickStockChange(product, 10)}
                          className="px-2 py-1 border border-zinc-200 rounded text-xs hover:bg-zinc-100 disabled:opacity-40 cursor-pointer"
                        >
                          +10
                        </button>
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditProductModal(product)}
                          className="p-1.5 text-zinc-600 hover:text-[#111111] rounded hover:bg-zinc-100 cursor-pointer"
                          aria-label={`Редактировать ${product.name}`}
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        {confirmDeleteId === product.id ? (
                          <button
                            type="button"
                            onClick={() => handleDeleteProduct(product.id)}
                            className="px-2 py-1 bg-red-700 text-white text-[11px] rounded cursor-pointer"
                          >
                            Удалить?
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={!isCatalogPersisted}
                            onClick={() => setConfirmDeleteId(product.id)}
                            className="p-1.5 text-zinc-400 hover:text-red-700 rounded hover:bg-red-50 disabled:opacity-30 cursor-pointer"
                            aria-label={`Удалить ${product.name}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Product Add/Edit Modal */}
      {editingProduct && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-zinc-200 rounded-2xl w-full max-w-2xl p-6 sm:p-8 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-[#111111]">
                {editingProduct.id ? 'Редактировать товар' : 'Новый товар'}
              </h3>
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="p-1.5 text-zinc-500 hover:text-[#111111] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Название</label>
                  <input
                    type="text"
                    required
                    value={editingProduct.name || ''}
                    onChange={(e) => setEditingProduct({ ...editingProduct, name: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-zinc-200 rounded-lg focus:outline-none focus:border-[#111111]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Артикул (SKU)</label>
                  <input
                    type="text"
                    required
                    value={editingProduct.sku || ''}
                    onChange={(e) => setEditingProduct({ ...editingProduct, sku: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono-tabular border border-zinc-200 rounded-lg focus:outline-none focus:border-[#111111]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Бренд</label>
                  <input
                    type="text"
                    required
                    value={editingProduct.brand || ''}
                    onChange={(e) => setEditingProduct({ ...editingProduct, brand: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-zinc-200 rounded-lg focus:outline-none focus:border-[#111111]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Категория</label>
                  <select
                    value={editingProduct.category || 'Аудио'}
                    onChange={(e) =>
                      setEditingProduct({
                        ...editingProduct,
                        category: e.target.value as ProductCategory,
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-zinc-200 rounded-lg bg-white focus:outline-none focus:border-[#111111]"
                  >
                    {PRODUCT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Цена (₸)</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={editingProduct.price ?? 0}
                    onChange={(e) =>
                      setEditingProduct({ ...editingProduct, price: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 text-sm font-mono-tabular border border-zinc-200 rounded-lg focus:outline-none focus:border-[#111111]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Остаток на складе</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={editingProduct.stock ?? 0}
                    onChange={(e) =>
                      setEditingProduct({ ...editingProduct, stock: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 text-sm font-mono-tabular border border-zinc-200 rounded-lg focus:outline-none focus:border-[#111111]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-zinc-700 mb-1">
                    Фотография (выбор из студии или HTTPS URL)
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <select
                      value={
                        STUDIO_ASSET_OPTIONS.some((o) => o.path === editingProduct.imageUrl)
                          ? editingProduct.imageUrl
                          : ''
                      }
                      onChange={(e) => {
                        if (e.target.value) {
                          setEditingProduct({ ...editingProduct, imageUrl: e.target.value });
                        }
                      }}
                      className="px-3 py-2 text-xs border border-zinc-200 rounded-lg bg-white"
                    >
                      <option value="">Выбрать студийное фото...</option>
                      {STUDIO_ASSET_OPTIONS.map((opt) => (
                        <option key={opt.path} value={opt.path}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      required
                      value={editingProduct.imageUrl || ''}
                      onChange={(e) =>
                        setEditingProduct({ ...editingProduct, imageUrl: e.target.value })
                      }
                      placeholder="https://... или /src/assets/..."
                      className="flex-1 px-3 py-2 text-xs border border-zinc-200 rounded-lg focus:outline-none focus:border-[#111111]"
                    />
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Описание</label>
                  <textarea
                    rows={3}
                    required
                    value={editingProduct.description || ''}
                    onChange={(e) =>
                      setEditingProduct({ ...editingProduct, description: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-zinc-200 rounded-lg focus:outline-none focus:border-[#111111]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-zinc-700 mb-1">
                    Характеристики (по одной на строку)
                  </label>
                  <textarea
                    rows={3}
                    value={specsInput}
                    onChange={(e) => setSpecsInput(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-zinc-200 rounded-lg focus:outline-none focus:border-[#111111]"
                  />
                </div>
              </div>

              {productError && (
                <p className="text-xs text-red-700">{productError}</p>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingProduct(null)}
                  className="px-4 py-2 border border-zinc-200 text-xs font-medium rounded-lg hover:bg-zinc-50 cursor-pointer"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  disabled={savingProduct}
                  className="px-5 py-2 bg-[#111111] text-white text-xs font-medium rounded-lg hover:bg-zinc-800 cursor-pointer"
                >
                  {savingProduct ? 'Сохранение...' : 'Сохранить товар'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
