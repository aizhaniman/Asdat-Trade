import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import { collection, doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { CheckCircle2, CreditCard, Lock, ShieldCheck, Smartphone, Truck, X } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { CartItem, PaymentMethod, Product, UserPrivateInfo } from '../types';
import { formatPrice } from '../utils/format';
import { FREE_SHIPPING_THRESHOLD, STANDARD_SHIPPING_FEE } from './CartDrawer';

interface CheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  items: CartItem[];
  products: Product[];
  currentUser: User | null;
  userPrivateInfo: UserPrivateInfo | null;
  onSignIn: () => Promise<void>;
  onOrderComplete: () => void;
  onOpenCabinet: () => void;
  isCatalogPersisted: boolean;
}

export const CheckoutModal: React.FC<CheckoutModalProps> = ({
  isOpen,
  onClose,
  items,
  products,
  currentUser,
  userPrivateInfo,
  onSignIn,
  onOrderComplete,
  onOpenCabinet,
  isCatalogPersisted,
}) => {
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [city, setCity] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [postalCode, setPostalCode] = useState('');

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('card');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvc, setCardCvc] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [completedOrder, setCompletedOrder] = useState<{
    orderNumber: string;
    transactionId: string;
    totalAmount: number;
    paymentMethod: PaymentMethod;
    cardLast4?: string;
  } | null>(null);

  useEffect(() => {
    if (currentUser) {
      setCustomerName((prev) => prev || currentUser.displayName || '');
      setCustomerEmail((prev) => prev || currentUser.email || '');
    }
    if (userPrivateInfo) {
      setCustomerPhone((prev) => prev || userPrivateInfo.phone || '');
      setCity((prev) => prev || userPrivateInfo.city || '');
      setShippingAddress((prev) => prev || userPrivateInfo.shippingAddress || '');
      setPostalCode((prev) => prev || userPrivateInfo.postalCode || '');
    }
  }, [currentUser, userPrivateInfo]);

  if (!isOpen) return null;

  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const shippingFee = subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : STANDARD_SHIPPING_FEE;
  const totalAmount = subtotal + shippingFee;

  const formatCardInput = (value: string) => {
    const digits = value.replace(/\D/g, '').slice(0, 16);
    return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
  };

  const formatExpiryInput = (value: string) => {
    const digits = value.replace(/\D/g, '').slice(0, 4);
    if (digits.length >= 3) {
      return `${digits.slice(0, 2)}/${digits.slice(2)}`;
    }
    return digits;
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!currentUser) {
      await onSignIn();
      return;
    }

    if (!isCatalogPersisted) {
      setError('База товаров еще не инициализирована администратором. Попробуйте позже.');
      return;
    }

    if (items.length === 0) {
      setError('Корзина пуста.');
      return;
    }

    if (
      customerName.trim().length < 2 ||
      customerPhone.trim().length < 5 ||
      city.trim().length < 2 ||
      shippingAddress.trim().length < 5 ||
      postalCode.trim().length < 2
    ) {
      setError('Пожалуйста, заполните все данные для доставки.');
      return;
    }

    // Verify stock locally before hitting payment gateway
    for (const item of items) {
      const prod = products.find((p) => p.id === item.productId);
      if (!prod || prod.stock < item.quantity) {
        setError(`Недостаточно товара «${item.name}» на складе.`);
        return;
      }
    }

    setSubmitting(true);
    const orderNumber = `AT-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

    try {
      const idToken = await currentUser.getIdToken();
      const payResp = await fetch('/api/payments/process', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          amount: totalAmount,
          paymentMethod,
          cardNumber: paymentMethod === 'card' ? cardNumber : undefined,
          cardExpiry: paymentMethod === 'card' ? cardExpiry : undefined,
          cardCvc: paymentMethod === 'card' ? cardCvc : undefined,
          orderNumber,
        }),
      });

      const payData = (await payResp.json()) as {
        paymentStatus?: 'paid' | 'pending';
        transactionId?: string;
        cardLast4?: string;
        error?: string;
      };

      if (!payResp.ok || !payData.transactionId || !payData.paymentStatus) {
        throw new Error(payData.error || 'Платеж не прошел авторизацию.');
      }

      const batch = writeBatch(db);
      const orderRef = doc(collection(db, 'orders'));

      const orderDoc: Record<string, unknown> = {
        orderNumber,
        userId: currentUser.uid,
        customerName: customerName.trim().slice(0, 120),
        customerEmail: (customerEmail.trim() || currentUser.email || '').slice(0, 160),
        customerPhone: customerPhone.trim().slice(0, 40),
        city: city.trim().slice(0, 100),
        shippingAddress: shippingAddress.trim().slice(0, 300),
        postalCode: postalCode.trim().slice(0, 20),
        items: items.map((i) => ({
          productId: i.productId,
          sku: i.sku,
          name: i.name,
          price: i.price,
          quantity: i.quantity,
          imageUrl: i.imageUrl,
        })),
        subtotal,
        shippingFee,
        totalAmount,
        paymentMethod,
        paymentStatus: payData.paymentStatus,
        transactionId: payData.transactionId,
        status: 'processing',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      if (payData.cardLast4) {
        orderDoc.cardLast4 = payData.cardLast4;
      }

      batch.set(orderRef, orderDoc);

      for (const item of items) {
        const prod = products.find((p) => p.id === item.productId);
        if (prod) {
          const prodRef = doc(db, 'products', prod.id);
          batch.update(prodRef, {
            stock: Math.max(0, prod.stock - item.quantity),
            updatedAt: serverTimestamp(),
          });
        }
      }

      const privateInfoRef = doc(db, 'users', currentUser.uid, 'private', 'info');
      batch.set(
        privateInfoRef,
        {
          email: (customerEmail.trim() || currentUser.email || '').slice(0, 160),
          phone: customerPhone.trim().slice(0, 40),
          city: city.trim().slice(0, 100),
          shippingAddress: shippingAddress.trim().slice(0, 300),
          postalCode: postalCode.trim().slice(0, 20),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      await batch.commit().catch((err) => {
        if (err instanceof Error && err.message.includes('Missing or insufficient permissions')) {
          handleFirestoreError(err, OperationType.WRITE, 'orders');
        }
        throw err;
      });

      setCompletedOrder({
        orderNumber,
        transactionId: payData.transactionId,
        totalAmount,
        paymentMethod,
        cardLast4: payData.cardLast4,
      });
      onOrderComplete();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка оформления заказа.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-0 sm:p-6 overflow-y-auto">
      <div
        className="relative w-full max-w-3xl bg-white sm:rounded-2xl shadow-xl border border-zinc-200 max-h-screen sm:max-h-[92vh] overflow-y-auto"
        role="dialog"
        aria-modal="true"
        aria-label="Оформление заказа и оплата"
      >
        <div className="px-6 py-5 border-b border-zinc-200 flex items-center justify-between sticky top-0 bg-white z-10">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-zinc-700" />
            <h2 className="text-base font-semibold text-[#111111]">
              {completedOrder ? 'Заказ подтвержден' : 'Оформление и оплата'}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              setCompletedOrder(null);
              onClose();
            }}
            className="p-2 text-zinc-500 hover:text-[#111111] rounded-lg cursor-pointer"
            aria-label="Закрыть окно оплаты"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {completedOrder ? (
          <div className="p-8 sm:p-10 text-center space-y-6">
            <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-7 h-7" />
            </div>

            <div className="space-y-2">
              <p className="text-xs uppercase tracking-wider text-zinc-500 font-mono-tabular">
                {completedOrder.orderNumber}
              </p>
              <h3 className="text-2xl font-semibold text-[#111111]">
                Спасибо за покупку в ASDAT TRADE
              </h3>
              <p className="text-sm text-zinc-600 max-w-md mx-auto">
                Заказ принят в обработку и передан на склад для сборки. Квитанция сохранена в вашем личном кабинете.
              </p>
            </div>

            <div className="max-w-md mx-auto bg-[#FAFAFA] border border-zinc-200 rounded-xl p-5 text-left text-sm space-y-2.5">
              <div className="flex justify-between">
                <span className="text-zinc-500">Сумма</span>
                <span className="font-semibold font-mono-tabular">{formatPrice(completedOrder.totalAmount)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">Способ оплаты</span>
                <span>
                  {completedOrder.paymentMethod === 'cod'
                    ? 'При получении'
                    : completedOrder.paymentMethod === 'apple_pay'
                    ? 'Apple Pay'
                    : `Карта •••• ${completedOrder.cardLast4 || ''}`}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">ID транзакции</span>
                <span className="font-mono-tabular text-xs">{completedOrder.transactionId}</span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setCompletedOrder(null);
                  onClose();
                  onOpenCabinet();
                }}
                className="px-6 py-3 bg-[#111111] text-white text-sm font-medium rounded-lg hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                Перейти в личный кабинет
              </button>
              <button
                type="button"
                onClick={() => {
                  setCompletedOrder(null);
                  onClose();
                }}
                className="px-6 py-3 border border-zinc-200 text-zinc-700 text-sm font-medium rounded-lg hover:bg-zinc-50 transition-colors cursor-pointer"
              >
                Вернуться в каталог
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmitOrder} className="p-6 sm:p-8 space-y-8">
            {!currentUser && (
              <div className="p-4 bg-[#FAFAFA] border border-zinc-200 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-[#111111]">
                    Войдите для сохранения заказа в личном кабинете
                  </p>
                  <p className="text-xs text-zinc-500">
                    После входа вы сможете отслеживать доставку и историю платежей.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onSignIn}
                  className="px-4 py-2 bg-[#111111] text-white text-xs font-medium rounded-lg hover:bg-zinc-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Войти через Google
                </button>
              </div>
            )}

            {/* Shipping Details */}
            <div className="space-y-4">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-zinc-500">
                01. Получатель и доставка
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">ФИО получателя</label>
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Айжан Иманова"
                    className="w-full px-3.5 py-2.5 text-sm border border-zinc-200 rounded-lg focus:outline-none focus:border-[#111111]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Телефон</label>
                  <input
                    type="tel"
                    required
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="+7 (700) 000-00-00"
                    className="w-full px-3.5 py-2.5 text-sm border border-zinc-200 rounded-lg focus:outline-none focus:border-[#111111]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Город</label>
                  <input
                    type="text"
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Алматы"
                    className="w-full px-3.5 py-2.5 text-sm border border-zinc-200 rounded-lg focus:outline-none focus:border-[#111111]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Почтовый индекс</label>
                  <input
                    type="text"
                    required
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
                    required
                    value={shippingAddress}
                    onChange={(e) => setShippingAddress(e.target.value)}
                    placeholder="ул. Достык, д. 42, кв. 15"
                    className="w-full px-3.5 py-2.5 text-sm border border-zinc-200 rounded-lg focus:outline-none focus:border-[#111111]"
                  />
                </div>
              </div>
            </div>

            {/* Payment Method */}
            <div className="space-y-4 pt-4 border-t border-zinc-200">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-zinc-500">
                02. Платежная система
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={() => setPaymentMethod('card')}
                  className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                    paymentMethod === 'card'
                      ? 'border-[#111111] bg-[#FAFAFA]'
                      : 'border-zinc-200 hover:border-zinc-300'
                  }`}
                >
                  <CreditCard className="w-4 h-4 mb-2 text-[#111111]" />
                  <p className="text-sm font-medium text-[#111111]">Банковская карта</p>
                  <p className="text-xs text-zinc-500">Visa, Mastercard, Mir</p>
                </button>

                <button
                  type="button"
                  onClick={() => setPaymentMethod('apple_pay')}
                  className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                    paymentMethod === 'apple_pay'
                      ? 'border-[#111111] bg-[#FAFAFA]'
                      : 'border-zinc-200 hover:border-zinc-300'
                  }`}
                >
                  <Smartphone className="w-4 h-4 mb-2 text-[#111111]" />
                  <p className="text-sm font-medium text-[#111111]">Apple Pay</p>
                  <p className="text-xs text-zinc-500">Моментальная оплата</p>
                </button>

                <button
                  type="button"
                  onClick={() => setPaymentMethod('cod')}
                  className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                    paymentMethod === 'cod'
                      ? 'border-[#111111] bg-[#FAFAFA]'
                      : 'border-zinc-200 hover:border-zinc-300'
                  }`}
                >
                  <Truck className="w-4 h-4 mb-2 text-[#111111]" />
                  <p className="text-sm font-medium text-[#111111]">При получении</p>
                  <p className="text-xs text-zinc-500">Картой или наличными</p>
                </button>
              </div>

              {paymentMethod === 'card' && (
                <div className="p-4 bg-[#FAFAFA] border border-zinc-200 rounded-xl grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-zinc-700 mb-1">
                      Номер карты
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      required
                      value={cardNumber}
                      onChange={(e) => setCardNumber(formatCardInput(e.target.value))}
                      placeholder="4444 4444 4444 4444"
                      className="w-full px-3.5 py-2.5 text-sm font-mono-tabular bg-white border border-zinc-200 rounded-lg focus:outline-none focus:border-[#111111]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 mb-1">
                      Срок действия (MM/YY)
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      required
                      value={cardExpiry}
                      onChange={(e) => setCardExpiry(formatExpiryInput(e.target.value))}
                      placeholder="12/28"
                      className="w-full px-3.5 py-2.5 text-sm font-mono-tabular bg-white border border-zinc-200 rounded-lg focus:outline-none focus:border-[#111111]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 mb-1">
                      CVC / CVV
                    </label>
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      required
                      value={cardCvc}
                      onChange={(e) => setCardCvc(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="•••"
                      className="w-full px-3.5 py-2.5 text-sm font-mono-tabular bg-white border border-zinc-200 rounded-lg focus:outline-none focus:border-[#111111]"
                    />
                  </div>
                </div>
              )}

              {paymentMethod === 'apple_pay' && (
                <div className="p-4 bg-[#FAFAFA] border border-zinc-200 rounded-xl text-xs text-zinc-600 flex items-center gap-3">
                  <ShieldCheck className="w-5 h-5 text-[#111111] shrink-0" />
                  <span>
                    Оплата будет подтверждена токенизированной сессией Apple Pay без передачи реквизитов карты.
                  </span>
                </div>
              )}

              {paymentMethod === 'cod' && (
                <div className="p-4 bg-[#FAFAFA] border border-zinc-200 rounded-xl text-xs text-zinc-600">
                  К оплате курьеру при получении: <strong className="font-mono-tabular text-[#111111]">{formatPrice(totalAmount)}</strong>.
                  {shippingFee === 0 ? ' Доставка бесплатная.' : ` Включая доставку ${formatPrice(shippingFee)}.`}
                </div>
              )}
            </div>

            {error && (
              <div className="p-3.5 bg-red-50 border border-red-200 text-red-800 text-xs rounded-lg">
                {error}
              </div>
            )}

            <div className="pt-4 border-t border-zinc-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-xs text-zinc-500">Итого к оплате</p>
                <p className="text-xl font-semibold text-[#111111] font-mono-tabular">
                  {formatPrice(totalAmount)}
                </p>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="px-8 py-3.5 bg-[#111111] text-white text-sm font-medium rounded-lg hover:bg-zinc-800 transition-colors disabled:opacity-50 cursor-pointer"
              >
                {!currentUser
                  ? 'Войти и оплатить'
                  : submitting
                  ? 'Обработка платежа...'
                  : paymentMethod === 'cod'
                  ? 'Подтвердить заказ'
                  : `Оплатить ${formatPrice(totalAmount)}`}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
