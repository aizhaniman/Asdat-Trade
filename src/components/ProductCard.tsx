import React from 'react';
import { Star } from 'lucide-react';
import { Product } from '../types';
import { formatPrice } from '../utils/format';
import { ImageWithFallback } from './ImageWithFallback';

interface ProductCardProps {
  product: Product;
  onSelect: (product: Product) => void;
  onAddToCart: (product: Product) => void;
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  onSelect,
  onAddToCart,
}) => {
  const outOfStock = product.stock <= 0;

  return (
    <article className="group flex flex-col bg-white border border-zinc-200 rounded-xl overflow-hidden transition-transform duration-200 ease-out hover:-translate-y-0.5 hover:shadow-sm">
      <button
        type="button"
        onClick={() => onSelect(product)}
        className="relative aspect-[4/3] w-full bg-[#F4F4F5] overflow-hidden cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#111111]"
        aria-label={`Открыть товар ${product.name}`}
      >
        <ImageWithFallback
          src={product.imageUrl}
          alt={product.name}
          fallbackLabel={product.name}
          className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.02]"
        />
      </button>

      <div className="p-5 flex-1 flex flex-col justify-between gap-4">
        <div className="space-y-1.5">
          {/* Unboxed clean metadata (zero pills) */}
          <div className="flex items-center gap-2 text-xs text-zinc-500">
            <span className="uppercase tracking-wider">{product.category}</span>
            <span aria-hidden="true">·</span>
            <span className={outOfStock ? 'text-red-700 font-medium' : 'text-zinc-500 tabular-nums'}>
              {outOfStock ? 'Нет в наличии' : `В наличии: ${product.stock}`}
            </span>
          </div>

          <button
            type="button"
            onClick={() => onSelect(product)}
            className="text-left block w-full cursor-pointer"
          >
            <h3 className="text-base font-semibold text-[#111111] leading-snug group-hover:underline decoration-zinc-400 underline-offset-4">
              {product.name}
            </h3>
          </button>

          <div className="flex items-center gap-1.5 text-xs text-zinc-600 pt-0.5">
            <Star className="w-3.5 h-3.5 fill-[#9A7B4F] text-[#9A7B4F]" />
            <span className="font-medium text-[#111111] tabular-nums">
              {product.ratingAvg > 0 ? product.ratingAvg.toFixed(1) : '—'}
            </span>
            <span className="text-zinc-400" aria-hidden="true">·</span>
            <span className="tabular-nums text-zinc-500">
              {product.reviewCount} {product.reviewCount === 1 ? 'отзыв' : product.reviewCount >= 2 && product.reviewCount <= 4 ? 'отзыва' : 'отзывов'}
            </span>
          </div>
        </div>

        <div className="pt-3 border-t border-zinc-100 flex items-center justify-between gap-3">
          <span className="text-[15px] font-semibold text-[#111111] font-mono-tabular">
            {formatPrice(product.price)}
          </span>

          <button
            type="button"
            disabled={outOfStock}
            onClick={() => onAddToCart(product)}
            className={`px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              outOfStock
                ? 'bg-zinc-100 text-zinc-400 cursor-not-allowed'
                : 'bg-[#111111] text-white hover:bg-zinc-800 cursor-pointer'
            }`}
          >
            {outOfStock ? 'Раскуплено' : 'В корзину'}
          </button>
        </div>
      </div>
    </article>
  );
};
