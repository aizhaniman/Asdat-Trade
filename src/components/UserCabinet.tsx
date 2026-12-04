import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Check, LogOut, Package, User as UserIcon } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { Order, UserPrivateInfo, UserProfile } from '../types';
import {
  formatDate,
  formatPrice,
  ORDER_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
} from '../utils/format';
import { ImageWithFallback } from './ImageWithFallback';

interface UserCabinetProps {
  currentUser: User | null;
  userProfile: UserProfile | null;
  userPrivateInfo: UserPrivateInfo | null;
  orders: Order[];
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export const UserCabinet: React.FC<UserCabinetProps> = ({
  currentUser,
  userProfile,
  userPrivateInfo,
  orders,
  onSignIn,
  onSignOut,
}) => {
  const [tab, setTab] = useState<'orders' | 'profile'>('orders');
  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  useEffect(() => {
    setDisplayName(userProfile?.displayName || currentUser?.displayName || '');
    setPhone(userPrivateInfo?.phone || '');
    setCity(userPrivateInfo?.city || '');
    setShippingAddress(userPrivateInfo?.shippingAddress || '');
    setPostalCode(userPrivateInfo?.postalCode || '');
  }, [currentUser, userProfile, userPrivateInfo]);

  if (!currentUser) {
    return (
      <section className="max-w-xl mx-auto px-4 py-20 text-center space-y-6">
        <div className="w-12 h-12 rounded-full bg-zinc-100 flex items-center justify-center mx-auto text-zinc-700">
          <UserIcon className="w-6 h-6" />
        </div>
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold text-[#111111]">Личный кабинет ASDAT TRADE</h1>
          <p className="text-sm text-zinc-600">
            Войдите через Google, чтобы просматривать историю заказов, статусы доставки и управлять адресом.
          </p>
        </div>
        <button
          type="button"
          onClick={onSignIn}
          className="px-6 py-3 bg-[#111111] text-white text-sm font-medium rounded-lg hover:bg-zinc-800 transition-colors cursor-pointer"
        >
          Войти через Google
        </button>
      </section>
    );
  }

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice(false);
    try {
      const userRef = doc(db, 'users', currentUser.uid);
      const privateRef = doc(db, 'users', currentUser.uid, 'private', 'info');

      await setDoc(
        userRef,
        {
          uid: currentUser.uid,
          displayName: (displayName.trim() || currentUser.displayName || 'Покупатель').slice(0, 100),
          photoUrl: (currentUser.photoURL || '').slice(0, 500),
          createdAt: userProfile?.createdAt || serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      ).catch((err) => handleFirestoreError(err, OperationType.WRITE, `users/${currentUser.uid}`));

      await setDoc(
        privateRef,
        {
          email: (currentUser.email || '').slice(0, 160),
          phone: phone.trim().slice(0, 40),
          city: city.trim().slice(0, 100),
          shippingAddress: shippingAddress.trim().slice(0, 300),
          postalCode: postalCode.trim().slice(0, 20),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      ).catch((err) => handleFirestoreError(err, OperationType.WRITE, `users/${currentUser.uid}/private/info`));

      setSavedNotice(true);
    } finally {
      setSaving(false);
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    setCancellingId(orderId);
    try {
      await updateDoc(doc(db, 'orders', orderId), {
        status: 'cancelled',
        updatedAt: serverTimestamp(),
      }).catch((err) => handleFirestoreError(err, OperationType.UPDATE, `orders/${orderId}`));
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {/* Profile Header */}
      <div className="bg-white border border-zinc-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          {currentUser.photoURL ? (
            <img
              src={currentUser.photoURL}
              alt={displayName || 'Профиль'}
              referrerPolicy="no-referrer"
              className="w-12 h-12 rounded-full object-cover border border-zinc-200"
            />
          ) : (
            <div className="w-12 h-12 rounded-full bg-zinc-100 flex items-center justify-center text-zinc-700">
              <UserIcon className="w-5 h-5" />
            </div>
          )}
          <div>
            <h1 className="text-lg font-semibold text-[#111111]">
              {displayName || currentUser.displayName || 'Покупатель'}
            </h1>
            <p className="text-xs text-zinc-500">{currentUser.email}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={onSignOut}
          className="inline-flex items-center gap-2 px-4 py-2 border border-zinc-200 rounded-lg text-xs font-medium text-zinc-700 hover:bg-zinc-50 cursor-pointer self-start sm:self-auto"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Выйти</span>
        </button>
      </div>

      {/* Segmented Navigation */}
      <div className="inline-flex items-center gap-1 p-1 bg-zinc-100 rounded-lg">
        <button
          type="button"
          onClick={() => setTab('orders')}
          className={`px-4 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
            tab === 'orders' ? 'bg-white text-[#111111] shadow-sm' : 'text-zinc-600 hover:text-[#111111]'
          }`}
        >
          Мои заказы ({orders.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('profile')}
          className={`px-4 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
            tab === 'profile' ? 'bg-white text-[#111111] shadow-sm' : 'text-zinc-600 hover:text-[#111111]'
          }`}
        >
          Профиль и адрес доставки
        </button>
      </div>

      {tab === 'orders' ? (
        <div className="space-y-4">
          {orders.length === 0 ? (
            <div className="bg-white border border-zinc-200 rounded-xl p-12 text-center space-y-3">
              <Package className="w-9 h-9 text-zinc-300 mx-auto stroke-[1.5]" />
              <p className="text-sm font-medium text-[#111111]">У вас пока нет заказов</p>
              <p className="text-xs text-zinc-500">
                После оформления заказа здесь появится статус доставки и платежная квитанция.
              </p>
            </div>
          ) : (
            orders.map((order) => (
              <div key={order.id} className="bg-white border border-zinc-200 rounded-xl p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-zinc-100">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-sm">
                      <span className="font-semibold font-mono-tabular text-[#111111]">
                        {order.orderNumber}
                      </span>
                      <span className="text-zinc-300" aria-hidden="true">·</span>
                      <span className="text-zinc-500 text-xs tabular-nums">
                        {formatDate(order.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-500">
                      Статус: <strong className="text-[#111111]">{ORDER_STATUS_LABELS[order.status] || order.status}</strong>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      Оплата: {PAYMENT_METHOD_LABELS[order.paymentMethod] || order.paymentMethod}
                      {order.cardLast4 ? ` •••• ${order.cardLast4}` : ''} ({PAYMENT_STATUS_LABELS[order.paymentStatus] || order.paymentStatus})
                    </p>
                  </div>

                  <div className="flex items-center gap-4">
                    <span className="text-base font-semibold font-mono-tabular text-[#111111]">
                      {formatPrice(order.totalAmount)}
                    </span>
                    {order.status === 'processing' && (
                      <button
                        type="button"
                        disabled={cancellingId === order.id}
                        onClick={() => handleCancelOrder(order.id)}
                        className="px-3 py-1.5 border border-zinc-200 rounded-lg text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer"
                      >
                        {cancellingId === order.id ? 'Отмена...' : 'Отменить'}
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {order.items.map((item, idx) => (
                    <div key={idx} className="flex items-center gap-3">
                      <div className="w-14 h-12 bg-[#F4F4F5] rounded-lg overflow-hidden border border-zinc-200 shrink-0">
                        <ImageWithFallback
                          src={item.imageUrl}
                          alt={item.name}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#111111] truncate">{item.name}</p>
                        <p className="text-xs text-zinc-500 font-mono-tabular">
                          {item.quantity} шт. × {formatPrice(item.price)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="pt-3 border-t border-zinc-100 text-xs text-zinc-500 flex flex-wrap gap-x-6 gap-y-1">
                  <span>Адрес: {order.city}, {order.shippingAddress}, {order.postalCode}</span>
                  <span className="font-mono-tabular">Транзакция: {order.transactionId}</span>
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <form onSubmit={handleSaveProfile} className="bg-white border border-zinc-200 rounded-xl p-6 sm:p-8 space-y-5">
          <h2 className="text-base font-semibold text-[#111111]">Контактные данные и доставка</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">Имя</label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-zinc-200 rounded-lg focus:outline-none focus:border-[#111111]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">Телефон</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+7 (700) 000-00-00"
                className="w-full px-3.5 py-2.5 text-sm border border-zinc-200 rounded-lg focus:outline-none focus:border-[#111111]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">Город</label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Алматы"
                className="w-full px-3.5 py-2.5 text-sm border border-zinc-200 rounded-lg focus:outline-none focus:border-[#111111]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">Индекс</label>
              <input
                type="text"
                value={postalCode}
                onChange={(e) => setPostalCode(e.target.value)}
                placeholder="050000"
                className="w-full px-3.5 py-2.5 text-sm border border-zinc-200 rounded-lg focus:outline-none focus:border-[#111111]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-zinc-700 mb-1">Адрес доставки</label>
              <input
                type="text"
                value={shippingAddress}
                onChange={(e) => setShippingAddress(e.target.value)}
                placeholder="Улица, дом, квартира"
                className="w-full px-3.5 py-2.5 text-sm border border-zinc-200 rounded-lg focus:outline-none focus:border-[#111111]"
              />
            </div>
          </div>

          <div className="flex items-center gap-4 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 bg-[#111111] text-white text-sm font-medium rounded-lg hover:bg-zinc-800 transition-colors disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Сохранение...' : 'Сохранить данные'}
            </button>
            {savedNotice && (
              <span className="text-xs text-emerald-700 inline-flex items-center gap-1">
                <Check className="w-4 h-4" />
                Профиль обновлен
              </span>
            )}
          </div>
        </form>
      )}
    </section>
  );
};
