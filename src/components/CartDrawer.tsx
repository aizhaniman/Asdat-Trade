import React from 'react';
import { Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import { CartItem, Product } from '../types';
import { formatPrice } from '../utils/format';
import { ImageWithFallback } from './ImageWithFallback';

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  items: CartItem[];
  products: Product[];
  onUpdateQuantity: (productId: string, delta: number) => void;
  onRemoveItem: (productId: string) => void;
  onCheckout: () => void;
}

export const FREE_SHIPPING_THRESHOLD = 50000;
export const STANDARD_SHIPPING_FEE = 2500;

export const CartDrawer: React.FC<CartDrawerProps> = ({
  isOpen,
  onClose,
  items,
  products,
  onUpdateQuantity,
  onRemoveItem,
  onCheckout,
}) => {
  if (!isOpen) return null;

  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const shippingFee = subtotal === 0 || subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : STANDARD_SHIPPING_FEE;
  const total = subtotal + shippingFee;
  const remainingForFree = Math.max(0, FREE_SHIPPING_THRESHOLD - subtotal);

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-black/45 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        className="relative z-10 w-full max-w-md bg-white h-full flex flex-col border-l border-zinc-200 shadow-2xl"
        aria-label="Корзина покупок"
      >
        <div className="px-6 py-5 border-b border-zinc-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="w-5 h-5 text-[#111111]" />
            <h2 className="text-base font-semibold text-[#111111]">
              Корзина ({items.reduce((s, i) => s + i.quantity, 0)})
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-zinc-500 hover:text-[#111111] rounded-lg cursor-pointer"
            aria-label="Закрыть корзину"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {items.length > 0 && (
          <div className="px-6 py-3 bg-[#FAFAFA] border-b border-zinc-200 text-xs text-zinc-600">
            {remainingForFree === 0 ? (
              <span>Бесплатная курьерская доставка применена.</span>
            ) : (
              <span className="tabular-nums">
                До бесплатной доставки осталось {formatPrice(remainingForFree)}.
              </span>
            )}
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-6 py-4 divide-y divide-zinc-100">
          {items.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-16 space-y-3">
              <ShoppingBag className="w-10 h-10 text-zinc-300 stroke-[1.5]" />
              <p className="text-sm font-medium text-zinc-900">Ваша корзина пуста</p>
              <p className="text-xs text-zinc-500 max-w-xs">
                Добавьте понравившиеся товары из каталога ASDAT TRADE для оформления заказа.
              </p>
            </div>
          ) : (
            items.map((item) => {
              const product = products.find((p) => p.id === item.productId);
              const maxStock = product ? product.stock : item.quantity;

              return (
                <div key={item.productId} className="py-4 flex gap-4">
                  <div className="w-20 h-16 bg-[#F4F4F5] rounded-lg overflow-hidden border border-zinc-200 shrink-0">
                    <ImageWithFallback
                      src={item.imageUrl}
                      alt={item.name}
                      className="w-full h-full object-cover"
                    />
                  </div>

                  <div className="flex-1 min-w-0 flex flex-col justify-between">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-sm font-medium text-[#111111] truncate">
                          {item.name}
                        </h3>
                        <p className="text-xs text-zinc-500 font-mono-tabular mt-0.5">
                          {formatPrice(item.price)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemoveItem(item.productId)}
                        className="p-1 text-zinc-400 hover:text-red-700 cursor-pointer"
                        aria-label={`Удалить ${item.name}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="flex items-center justify-between mt-3">
                      <div className="inline-flex items-center border border-zinc-200 rounded-md">
                        <button
                          type="button"
                          onClick={() => onUpdateQuantity(item.productId, -1)}
                          className="p-1.5 text-zinc-700 hover:bg-zinc-50 cursor-pointer"
                          aria-label="Уменьшить"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="px-3 text-xs font-medium tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          disabled={item.quantity >= maxStock}
                          onClick={() => onUpdateQuantity(item.productId, 1)}
                          className="p-1.5 text-zinc-700 hover:bg-zinc-50 disabled:opacity-40 cursor-pointer"
                          aria-label="Увеличить"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <span className="text-sm font-semibold text-[#111111] font-mono-tabular">
                        {formatPrice(item.price * item.quantity)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {items.length > 0 && (
          <div className="p-6 border-t border-zinc-200 bg-[#FAFAFA] space-y-4">
            <div className="space-y-2 text-sm">
              <div className="flex justify-between text-zinc-600">
                <span>Товары</span>
                <span className="font-mono-tabular">{formatPrice(subtotal)}</span>
              </div>
              <div className="flex justify-between text-zinc-600">
                <span>Доставка</span>
                <span className="font-mono-tabular">
                  {shippingFee === 0 ? 'Бесплатно' : formatPrice(shippingFee)}
                </span>
              </div>
              <div className="pt-2 border-t border-zinc-200 flex justify-between text-base font-semibold text-[#111111]">
                <span>Итого</span>
                <span className="font-mono-tabular">{formatPrice(total)}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={onCheckout}
              className="w-full py-3.5 px-6 bg-[#111111] text-white text-sm font-medium rounded-lg hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              Перейти к оплате
            </button>
          </div>
        )}
      </aside>
    </div>
  );
};
