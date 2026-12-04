import React, { useState } from 'react';
import { Menu, ShoppingBag, X } from 'lucide-react';
import { AppView } from '../types';

interface HeaderProps {
  activeView: AppView;
  onNavigate: (view: AppView, anchor?: string) => void;
  cartCount: number;
  onOpenCart: () => void;
  isAdmin: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  activeView,
  onNavigate,
  cartCount,
  onOpenCart,
  isAdmin,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleNav = (view: AppView, anchor?: string) => {
    setMobileMenuOpen(false);
    onNavigate(view, anchor);
  };

  return (
    <header className="sticky top-0 z-40 bg-[#FAFAFA]/95 backdrop-blur-sm border-b border-zinc-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-8">
        {/* Zone 1: Brand Logo & Wordmark */}
        <button
          type="button"
          onClick={() => handleNav('store')}
          className="inline-flex items-center gap-2.5 text-base sm:text-lg font-semibold tracking-[0.08em] text-[#111111] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111] rounded-md"
        >
          <span className="w-9 h-9 overflow-hidden rounded-md shrink-0 inline-flex items-center justify-center">
            <img
              src="/assets/aistudio/ASDAT_TRADE_c99424e4.png"
              alt="ASDAT TRADE"
              className="w-full h-full object-contain scale-[1.75]"
            />
          </span>
          <span>ASDAT TRADE</span>
        </button>

        {/* Zone 2: Desktop Navigation Links */}
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-zinc-600" aria-label="Основная навигация">
          <button
            type="button"
            onClick={() => handleNav('store', 'catalog')}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b ${
              activeView === 'store'
                ? 'text-[#111111] border-[#111111]'
                : 'border-transparent hover:text-[#111111]'
            }`}
          >
            Каталог
          </button>
          <button
            type="button"
            onClick={() => handleNav('store', 'community-reviews')}
            className="py-1 border-b border-transparent hover:text-[#111111] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Отзывы
          </button>
          <button
            type="button"
            onClick={() => handleNav('cabinet')}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b ${
              activeView === 'cabinet'
                ? 'text-[#111111] border-[#111111]'
                : 'border-transparent hover:text-[#111111]'
            }`}
          >
            Кабинет
          </button>
          <button
            type="button"
            onClick={() => handleNav('admin')}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b ${
              activeView === 'admin'
                ? 'text-[#111111] border-[#111111]'
                : 'border-transparent hover:text-[#111111]'
            }`}
          >
            {isAdmin ? 'Админ-панель' : 'Админ'}
          </button>
        </nav>

        {/* Zone 3: Primary Action (Cart) + Mobile Menu Toggle */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onOpenCart}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#111111] text-white text-xs sm:text-sm font-medium rounded-lg hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111] focus-visible:ring-offset-2"
          >
            <ShoppingBag className="w-4 h-4" />
            <span className="tabular-nums">Корзина ({cartCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="md:hidden p-2 text-zinc-700 hover:text-[#111111] rounded-lg cursor-pointer"
            aria-label={mobileMenuOpen ? 'Закрыть меню' : 'Открыть меню'}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-zinc-200 bg-white px-4 py-3 space-y-1">
          <button
            type="button"
            onClick={() => handleNav('store', 'catalog')}
            className="block w-full text-left px-3 py-2.5 text-sm font-medium text-zinc-800 hover:bg-zinc-50 rounded-lg cursor-pointer"
          >
            Каталог
          </button>
          <button
            type="button"
            onClick={() => handleNav('store', 'community-reviews')}
            className="block w-full text-left px-3 py-2.5 text-sm font-medium text-zinc-800 hover:bg-zinc-50 rounded-lg cursor-pointer"
          >
            Отзывы
          </button>
          <button
            type="button"
            onClick={() => handleNav('cabinet')}
            className="block w-full text-left px-3 py-2.5 text-sm font-medium text-zinc-800 hover:bg-zinc-50 rounded-lg cursor-pointer"
          >
            Личный кабинет
          </button>
          <button
            type="button"
            onClick={() => handleNav('admin')}
            className="block w-full text-left px-3 py-2.5 text-sm font-medium text-zinc-800 hover:bg-zinc-50 rounded-lg cursor-pointer"
          >
            Панель администратора
          </button>
        </div>
      )}
    </header>
  );
};
