import React from 'react';
import { Heart, ShoppingBag } from 'lucide-react';
import { ViewMode } from '../types';

interface FooterProps {
  onViewChange: (view: ViewMode) => void;
  onSecretAdminClick?: () => void;
}

export const Footer: React.FC<FooterProps> = ({ onViewChange, onSecretAdminClick }) => {
  return (
    <footer className="bg-slate-900 text-slate-300 pt-8 pb-6 sm:pt-16 sm:pb-12 border-t border-slate-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Main Footer Links */}
        <div className="grid grid-cols-3 md:grid-cols-2 lg:grid-cols-4 gap-x-3 sm:gap-x-5 gap-y-6 sm:gap-y-8 lg:gap-x-12 mb-6 sm:mb-12">
          <div className="col-span-3 md:col-span-2 lg:col-span-1 min-w-0 space-y-3 sm:space-y-4 text-right">
            <div className="flex items-center gap-3.5">
                <div className="relative w-10 h-10 sm:w-11 sm:h-11 bg-gradient-to-br from-gold-300 via-gold-500 to-gold-700 rounded-2xl flex items-center justify-center shadow-xl shadow-gold-900/40 border border-gold-500/40 text-gold-950">
                <div className="absolute inset-0 bg-gradient-to-tr from-gold-200/40 to-white/20 rounded-2xl"></div>
                <ShoppingBag className="w-5 h-5 text-gold-950 relative z-10" />
                <span className="absolute -top-1 -right-1 w-3 h-3 bg-gold-400 rounded-full border-2 border-slate-900 animate-pulse"></span>
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="text-xl sm:text-2xl font-black tracking-tight text-white">KOMONDI</span>
                  <span className="text-xs font-black uppercase tracking-widest bg-gradient-to-r from-gold-500 to-gold-600 text-gold-950 px-2 py-0.5 rounded-full">STORE</span>
                </div>
                <span className="text-xs font-bold text-gold-400 tracking-wider uppercase">المتجر المغربي</span>
              </div>
            </div>
            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
              وجهتك للمنتجات المختارة في المغرب، مع الدفع عند الاستلام والتوصيل إلى مختلف المدن.
            </p>
          </div>

          <div className="min-w-0 text-right">
            <h5 className="font-bold text-white text-sm sm:text-base mb-2 sm:mb-4">روابط سريعة</h5>
            <ul className="space-y-2 text-xs sm:text-sm">
              <li>
                <button onClick={() => onViewChange('home')} className="hover:text-gold-400 transition-colors">
                  الصفحة الرئيسية
                </button>
              </li>
              <li>
                <button onClick={() => onViewChange('store')} className="hover:text-gold-400 transition-colors">
                  المتجر الشامل
                </button>
              </li>
              <li>
                <button onClick={() => onViewChange('contact')} className="hover:text-gold-400 transition-colors">
                  اتصل بنا
                </button>
              </li>
            </ul>
          </div>

          <div className="min-w-0 text-right">
            <h5 className="font-bold text-white text-sm sm:text-base mb-2 sm:mb-4">فئات المنتجات</h5>
            <ul className="space-y-2 text-xs sm:text-sm text-slate-400">
              <li>إلكترونيات وإكسسوارات</li>
              <li>معدات منزلية وديكور</li>
              <li>صحة وعناية شخصية</li>
              <li>أجهزة ذكية متطورة</li>
            </ul>
          </div>

          <div className="min-w-0 text-right">
            <h5 className="font-bold text-white text-sm sm:text-base mb-2 sm:mb-4">تواصل معنا</h5>
            <ul className="space-y-2 text-xs sm:text-sm text-slate-400">
              <li>الهاتف: <a href="tel:+212688142233" className="hover:text-gold-400 font-mono" dir="ltr">+212 688 142 233</a></li>
              <li>الواتساب: <a href="https://wa.me/212688142233" target="_blank" rel="noopener noreferrer" className="hover:text-gold-400 font-mono" dir="ltr">+212 688 142 233</a></li>
              <li>المغرب</li>
            </ul>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="pt-5 sm:pt-8 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between text-xs text-slate-500">
          <p onClick={onSecretAdminClick} className="cursor-pointer select-none">
            © {new Date().getFullYear()} Komondi. جميع الحقوق محفوظة.
          </p>
          <p className="flex items-center gap-1 mt-2 sm:mt-0">
            صنع بكل <Heart className="w-3.5 h-3.5 text-gold-500 fill-gold-500 inline" /> للسوق المغربي
          </p>
        </div>

      </div>
    </footer>
  );
};
