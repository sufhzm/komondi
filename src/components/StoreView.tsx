import React from 'react';
import { Product } from '../types';
import { ProductCard } from './ProductCard';

interface StoreViewProps {
  products: Product[];
  onOrderClick: (product: Product) => void;
}

export const StoreView: React.FC<StoreViewProps> = ({
  products,
  onOrderClick,
}) => {
  return (
    <div className="animate-fadeIn pb-4 sm:pb-6 lg:pb-5">
      {/* Title Banner */}
      <section className="relative mb-5 overflow-hidden bg-[#fdf9ee] text-slate-900 py-8 sm:mb-7 sm:py-10">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse at 50% -15%, rgba(255,255,255,0.98), transparent 58%), radial-gradient(ellipse at 100% 100%, rgba(201,155,46,0.12), transparent 38%), radial-gradient(ellipse at 0% 18%, rgba(220,181,77,0.16), transparent 32%), linear-gradient(135deg, #fdf9ee 0%, #ffffff 48%, #fbf4e2 100%)',
          }}
        />
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,#855f1812_1px,transparent_1px),linear-gradient(to_bottom,#855f1812_1px,transparent_1px)] bg-[size:4rem_4rem] [mask-image:radial-gradient(ellipse_75%_90%_at_50%_45%,#000_35%,transparent_100%)]" />
        <div aria-hidden="true" className="pointer-events-none absolute -right-40 -top-72 h-[34rem] w-[34rem] rounded-full border-[3.5rem] border-white/45 shadow-[0_0_0_1px_rgba(201,155,46,0.08)] sm:-right-28" />
        <div aria-hidden="true" className="pointer-events-none absolute -left-56 -bottom-[26rem] h-[38rem] w-[38rem] rounded-full border-[4rem] border-gold-700/[0.045]" />
        <div aria-hidden="true" className="pointer-events-none absolute right-[12%] top-10 hidden h-2 w-2 rounded-full bg-gold-500/50 shadow-[0_0_0_8px_rgba(201,155,46,0.08)] lg:block" />

        <div className="relative z-10 mx-auto max-w-7xl px-4 text-center sm:px-6 lg:px-8">
          <h1 className="text-2xl font-black tracking-tight text-slate-950 sm:text-3xl">جميع المنتجات</h1>
          <p className="mt-1.5 text-xs font-semibold text-slate-600 sm:text-sm">منتجات مختارة بعناية مع التوصيل والدفع عند الاستلام</p>
          <div aria-hidden="true" className="mx-auto mt-3 h-1 w-16 rounded-full bg-gold-500" />
        </div>
      </section>

      <div className="mx-auto max-w-[1600px] px-4 sm:px-6 lg:px-8">
        {products.length === 0 ? (
          <div className="text-center py-24 space-y-3 bg-white rounded-3xl border border-slate-200">
            <h3 className="font-bold text-slate-800 text-lg">ما كايناش منتجات متاحة حاليا</h3>
            <p className="text-xs text-slate-500">المنتجات غادي يبانوا هنا منين يتضافوا للمتجر.</p>
          </div>
        ) : (
          <div className="mx-auto w-[95%] max-w-[1400px] rounded-2xl border border-slate-200 bg-white p-2 shadow-sm sm:p-4">
            <div className="storefront-product-grid grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-5 lg:gap-4">
              {products.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  onOrderClick={onOrderClick}
                  showHomeMedia
                />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
