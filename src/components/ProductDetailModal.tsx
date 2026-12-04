import React, { useState } from 'react';
import { User } from 'firebase/auth';
import { collection, doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { Camera, Check, Minus, Plus, Star, X } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { Product, Review } from '../types';
import { compressImageToDataUrl, formatDate, formatPrice, isSafeImageUrl } from '../utils/format';
import { ImageWithFallback } from './ImageWithFallback';

interface ProductDetailModalProps {
  product: Product;
  reviews: Review[];
  currentUser: User | null;
  onSignIn: () => Promise<void>;
  onClose: () => void;
  onAddToCart: (product: Product, quantity: number) => void;
  isCatalogPersisted: boolean;
}

export const ProductDetailModal: React.FC<ProductDetailModalProps> = ({
  product,
  reviews,
  currentUser,
  onSignIn,
  onClose,
  onAddToCart,
  isCatalogPersisted,
}) => {
  const [quantity, setQuantity] = useState(1);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [photoPreview, setPhotoPreview] = useState<string>('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewError, setReviewError] = useState('');
  const [reviewSuccess, setReviewSuccess] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const productReviews = reviews.filter((r) => r.productId === product.id && r.status === 'published');
  const outOfStock = product.stock <= 0;

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setReviewError('');
    setUploadingPhoto(true);
    try {
      const compressed = await compressImageToDataUrl(file);
      if (!currentUser) {
        setPhotoPreview(compressed);
        return;
      }
      const token = await currentUser.getIdToken();
      const resp = await fetch('/api/reviews/upload-photo', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ dataUrl: compressed }),
      });
      const data = (await resp.json()) as { photoUrl?: string; error?: string };
      if (!resp.ok || !data.photoUrl) {
        throw new Error(data.error || 'Не удалось загрузить фотографию.');
      }
      setPhotoPreview(data.photoUrl);
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'Ошибка загрузки фото.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setReviewError('');
    setReviewSuccess(false);

    if (!currentUser) {
      await onSignIn();
      return;
    }

    if (!isCatalogPersisted) {
      setReviewError('Отзывы активируются после инициализации каталога администратором.');
      return;
    }

    const trimmedComment = comment.trim();
    if (trimmedComment.length < 3) {
      setReviewError('Напишите комментарий длиной не менее 3 символов.');
      return;
    }

    setSubmittingReview(true);
    try {
      let finalPhotoUrl = photoPreview;
      if (finalPhotoUrl.startsWith('data:image/')) {
        const token = await currentUser.getIdToken();
        const resp = await fetch('/api/reviews/upload-photo', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ dataUrl: finalPhotoUrl }),
        });
        const data = (await resp.json()) as { photoUrl?: string; error?: string };
        if (!resp.ok || !data.photoUrl) {
          throw new Error(data.error || 'Ошибка загрузки фото.');
        }
        finalPhotoUrl = data.photoUrl;
      }

      const productRef = doc(db, 'products', product.id);
      const reviewRef = doc(collection(db, 'reviews'));

      await runTransaction(db, async (tx) => {
        const prodSnap = await tx.get(productRef);
        if (!prodSnap.exists()) {
          throw new Error('Товар не найден в базе данных.');
        }
        const prodData = prodSnap.data();
        const oldCount = typeof prodData.reviewCount === 'number' ? prodData.reviewCount : 0;
        const oldAvg = typeof prodData.ratingAvg === 'number' ? prodData.ratingAvg : 0;
        const newCount = oldCount + 1;
        const newAvg = Number(((oldAvg * oldCount + rating) / newCount).toFixed(2));

        const reviewPayload: Record<string, unknown> = {
          productId: product.id,
          userId: currentUser.uid,
          authorName: (currentUser.displayName || currentUser.email?.split('@')[0] || 'Покупатель').slice(0, 80),
          rating,
          comment: trimmedComment.slice(0, 1500),
          verifiedPurchase: true,
          status: 'published',
          createdAt: serverTimestamp(),
        };
        if (finalPhotoUrl && isSafeImageUrl(finalPhotoUrl)) {
          reviewPayload.photoUrl = finalPhotoUrl.slice(0, 500);
        }

        tx.set(reviewRef, reviewPayload);
        tx.update(productRef, {
          ratingAvg: newAvg,
          reviewCount: newCount,
          updatedAt: serverTimestamp(),
        });
      }).catch((error) => {
        if (error instanceof Error && error.message.includes('Missing or insufficient permissions')) {
          handleFirestoreError(error, OperationType.WRITE, `reviews/${product.id}`);
        }
        throw error;
      });

      setComment('');
      setPhotoPreview('');
      setRating(5);
      setReviewSuccess(true);
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'Не удалось сохранить отзыв.');
    } finally {
      setSubmittingReview(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-0 sm:p-6 overflow-y-auto">
      <div
        className="relative w-full max-w-5xl bg-white sm:rounded-2xl shadow-xl border border-zinc-200 max-h-screen sm:max-h-[90vh] overflow-y-auto"
        role="dialog"
        aria-modal="true"
        aria-label={product.name}
      >
        <button
          type="button"
          onClick={onClose}
          className="sticky top-4 float-right mr-4 mt-4 z-10 p-2 bg-white/90 border border-zinc-200 rounded-lg text-zinc-700 hover:text-[#111111] cursor-pointer"
          aria-label="Закрыть карточку товара"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Top Purchase Module */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 p-6 sm:p-10">
          <div className="lg:col-span-7 space-y-4">
            <div className="aspect-[4/3] w-full bg-[#F4F4F5] rounded-xl overflow-hidden border border-zinc-200">
              <ImageWithFallback
                src={product.imageUrl}
                alt={product.name}
                className="w-full h-full object-cover"
              />
            </div>

            {product.specs.length > 0 && (
              <div className="pt-4 border-t border-zinc-200">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 mb-3">
                  Характеристики
                </h4>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-sm text-zinc-700">
                  {product.specs.map((spec, idx) => (
                    <li key={idx} className="py-1.5 border-b border-zinc-100">
                      {spec}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="lg:col-span-5 flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-xs text-zinc-500">
                <span className="uppercase tracking-wider">{product.brand}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">{product.sku}</span>
              </div>

              <h2 className="text-2xl sm:text-3xl font-semibold text-[#111111] leading-tight">
                {product.name}
              </h2>

              <div className="flex items-center gap-2 text-sm">
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <Star
                      key={star}
                      className={`w-4 h-4 ${
                        star <= Math.round(product.ratingAvg)
                          ? 'fill-[#9A7B4F] text-[#9A7B4F]'
                          : 'text-zinc-300'
                      }`}
                    />
                  ))}
                </div>
                <span className="font-semibold tabular-nums">
                  {product.ratingAvg > 0 ? product.ratingAvg.toFixed(1) : '0.0'}
                </span>
                <span className="text-zinc-400" aria-hidden="true">·</span>
                <span className="text-zinc-500 tabular-nums">{productReviews.length} отзывов</span>
              </div>

              <div className="pt-2">
                <span className="text-2xl font-semibold text-[#111111] font-mono-tabular">
                  {formatPrice(product.price)}
                </span>
                <p className={`text-xs mt-1 tabular-nums ${outOfStock ? 'text-red-700 font-medium' : 'text-zinc-500'}`}>
                  {outOfStock ? 'Временно нет на складе' : `На складе: ${product.stock} шт.`}
                </p>
              </div>

              <p className="text-sm text-zinc-600 leading-relaxed pt-2">
                {product.description}
              </p>
            </div>

            <div className="pt-6 border-t border-zinc-200 space-y-4">
              <div className="flex items-center gap-4">
                <div className="inline-flex items-center border border-zinc-200 rounded-lg">
                  <button
                    type="button"
                    disabled={quantity <= 1 || outOfStock}
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    className="p-2.5 text-zinc-700 hover:bg-zinc-50 disabled:opacity-40 cursor-pointer"
                    aria-label="Уменьшить количество"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="px-4 text-sm font-medium tabular-nums">{quantity}</span>
                  <button
                    type="button"
                    disabled={quantity >= product.stock || outOfStock}
                    onClick={() => setQuantity((q) => Math.min(product.stock, q + 1))}
                    className="p-2.5 text-zinc-700 hover:bg-zinc-50 disabled:opacity-40 cursor-pointer"
                    aria-label="Увеличить количество"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                <button
                  type="button"
                  disabled={outOfStock}
                  onClick={() => {
                    onAddToCart(product, quantity);
                    onClose();
                  }}
                  className="flex-1 py-3 px-6 bg-[#111111] text-white text-sm font-medium rounded-lg hover:bg-zinc-800 transition-colors disabled:bg-zinc-200 disabled:text-zinc-400 cursor-pointer"
                >
                  {outOfStock ? 'Нет в наличии' : `Добавить в корзину · ${formatPrice(product.price * quantity)}`}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Reviews & Photo Section */}
        <div className="border-t border-zinc-200 bg-[#FAFAFA] p-6 sm:p-10 space-y-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            {/* Write a Review Form */}
            <div className="lg:col-span-5">
              <div className="bg-white border border-zinc-200 rounded-xl p-6 space-y-4">
                <h3 className="text-lg font-semibold text-[#111111]">Оставить отзыв</h3>
                <p className="text-xs text-zinc-500">
                  Поделитесь впечатлениями и прикрепите фотографию товара.
                </p>

                <form onSubmit={handleSubmitReview} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 mb-1.5">
                      Ваша оценка
                    </label>
                    <div className="flex items-center gap-1.5">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setRating(star)}
                          className="p-1 cursor-pointer"
                          aria-label={`Оценка ${star} из 5`}
                        >
                          <Star
                            className={`w-6 h-6 transition-colors ${
                              star <= rating
                                ? 'fill-[#9A7B4F] text-[#9A7B4F]'
                                : 'text-zinc-300 hover:text-zinc-400'
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label htmlFor="review-comment" className="block text-xs font-medium text-zinc-700 mb-1.5">
                      Комментарий
                    </label>
                    <textarea
                      id="review-comment"
                      rows={3}
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      placeholder="Качество материалов, сборка, опыт использования..."
                      className="w-full px-3.5 py-2.5 text-sm border border-zinc-200 rounded-lg focus:outline-none focus:border-[#111111] bg-white"
                    />
                  </div>

                  <div>
                    <label className="inline-flex items-center gap-2 px-3.5 py-2 border border-zinc-200 rounded-lg text-xs font-medium text-zinc-700 hover:bg-zinc-50 cursor-pointer">
                      <Camera className="w-4 h-4" />
                      <span>{uploadingPhoto ? 'Загрузка фото...' : 'Прикрепить фото'}</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handlePhotoSelect}
                        className="sr-only"
                      />
                    </label>

                    {photoPreview && (
                      <div className="mt-3 relative w-24 h-20 rounded-lg overflow-hidden border border-zinc-200">
                        <img
                          src={photoPreview}
                          alt="Предпросмотр фото"
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => setPhotoPreview('')}
                          className="absolute top-1 right-1 p-0.5 bg-black/70 text-white rounded cursor-pointer"
                          aria-label="Удалить фото"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>

                  {reviewError && (
                    <p className="text-xs text-red-700">{reviewError}</p>
                  )}
                  {reviewSuccess && (
                    <p className="text-xs text-emerald-700 inline-flex items-center gap-1">
                      <Check className="w-3.5 h-3.5" />
                      Отзыв опубликован.
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={submittingReview || uploadingPhoto}
                    className="w-full py-2.5 px-4 bg-[#111111] text-white text-sm font-medium rounded-lg hover:bg-zinc-800 transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    {!currentUser
                      ? 'Войти через Google и отправить'
                      : submittingReview
                      ? 'Публикация...'
                      : 'Опубликовать отзыв'}
                  </button>
                </form>
              </div>
            </div>

            {/* Existing Reviews List */}
            <div className="lg:col-span-7 space-y-4">
              <h3 className="text-lg font-semibold text-[#111111]">
                Отзывы покупателей ({productReviews.length})
              </h3>

              {productReviews.length === 0 ? (
                <div className="bg-white border border-zinc-200 rounded-xl p-8 text-center text-sm text-zinc-500">
                  Пока нет отзывов на этот товар. Ваш отзыв может стать первым.
                </div>
              ) : (
                <div className="space-y-4">
                  {productReviews.map((rev) => (
                    <div key={rev.id} className="bg-white border border-zinc-200 rounded-xl p-5 space-y-3">
                      <div className="flex items-center justify-between gap-4">
                        <div className="flex items-center gap-2 text-sm">
                          <span className="font-semibold text-[#111111]">{rev.authorName}</span>
                          {rev.verifiedPurchase && (
                            <>
                              <span className="text-zinc-300" aria-hidden="true">·</span>
                              <span className="text-xs text-zinc-500">Подтвержденная покупка</span>
                            </>
                          )}
                        </div>
                        <span className="text-xs text-zinc-400 tabular-nums">
                          {formatDate(rev.createdAt)}
                        </span>
                      </div>

                      <div className="flex items-center gap-1">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <Star
                            key={star}
                            className={`w-3.5 h-3.5 ${
                              star <= rev.rating
                                ? 'fill-[#9A7B4F] text-[#9A7B4F]'
                                : 'text-zinc-200'
                            }`}
                          />
                        ))}
                      </div>

                      <p className="text-sm text-zinc-700 leading-relaxed">{rev.comment}</p>

                      {rev.photoUrl && (
                        <button
                          type="button"
                          onClick={() => setLightboxUrl(rev.photoUrl || null)}
                          className="block w-28 h-20 rounded-lg overflow-hidden border border-zinc-200 hover:opacity-90 transition-opacity cursor-pointer"
                        >
                          <ImageWithFallback
                            src={rev.photoUrl}
                            alt={`Фото к отзыву от ${rev.authorName}`}
                            className="w-full h-full object-cover"
                          />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Review Photo Lightbox */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-[60] bg-black/85 flex items-center justify-center p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            className="absolute top-6 right-6 p-2 bg-white/10 text-white rounded-lg hover:bg-white/20 cursor-pointer"
            aria-label="Закрыть просмотр фото"
          >
            <X className="w-6 h-6" />
          </button>
          <img
            src={lightboxUrl}
            alt="Фото покупателя"
            referrerPolicy="no-referrer"
            className="max-w-full max-h-[85vh] rounded-xl object-contain"
          />
        </div>
      )}
    </div>
  );
};
