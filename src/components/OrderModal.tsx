import React, { useState } from 'react';
import { X, CheckCircle2, ShieldCheck, Truck, Phone, User, MapPin, ShoppingCart } from 'lucide-react';
import { Product } from '../types';
import { createProductSnapshot, saveOrder } from '../utils/orderStorage';
import { isMoroccanPhone } from '../utils/phoneValidation';

interface OrderModalProps {
  product: Product | null;
  isOpen: boolean;
  onClose: () => void;
  onOrderSuccess: () => void;
  onOrderComplete: () => void;
  cartItems?: { product: Product; quantity: number }[];
}

export const OrderModal: React.FC<OrderModalProps> = ({
  product,
  isOpen,
  onClose,
  onOrderSuccess,
  onOrderComplete,
  cartItems = []
}) => {
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [location, setLocation] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [notes, setNotes] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [createdOrderCode, setCreatedOrderCode] = useState('');

  if (!isOpen) return null;

  const isCartCheckout = !product && cartItems.length > 0;
  const totalPrice = isCartCheckout
    ? cartItems.reduce((acc, item) => acc + item.product.price * item.quantity, 0)
    : (product ? product.price * quantity : 0);
  const cleanPhone = phone.replace(/\D/g, '');
  const locationParts = location.split(/[,،\n]/).map(part => part.trim()).filter(Boolean);
  const city = locationParts.length > 1 ? locationParts[0] : location.trim();
  const address = locationParts.length > 1 ? locationParts.slice(1).join(', ') : location.trim();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !phone || !location.trim()) {
      alert('الرجاء إدخال الاسم، رقم الهاتف والعنوان بالتفصيل');
      return;
    }
    if (locationParts.length < 2) {
      alert('أدخل المدينة ثم العنوان الكامل، وافصل بينهما بفاصلة.');
      return;
    }
    if (!isMoroccanPhone(cleanPhone)) {
      alert('أدخل رقم هاتف مغربيًا صحيحًا يبدأ بـ 05 أو 06 أو 07 ويتكون من 10 أرقام.');
      return;
    }

    if (isCartCheckout) {
      const orderCodes = cartItems.map(item => {
        const saved = saveOrder({
          productId: item.product.id,
          productTitle: item.product.title,
          productUrl: item.product.productUrl,
          productSnapshot: createProductSnapshot(item.product),
          price: item.product.price,
          quantity: item.quantity,
          fullName,
          phone: cleanPhone,
          city,
          address,
          notes
        });
        return saved.id;
      });
      setCreatedOrderCode(orderCodes.join(', '));
    } else if (product) {
      const saved = saveOrder({
        productId: product.id,
        productTitle: product.title,
        productUrl: product.productUrl,
        productSnapshot: createProductSnapshot(product),
        price: product.price,
        quantity,
        fullName,
        phone: cleanPhone,
        city,
        address,
        notes
      });
      setCreatedOrderCode(saved.id);
    }

    setSubmitted(true);
    onOrderSuccess();
  };

  const handleClose = () => {
    if (submitted) onOrderComplete();
    setSubmitted(false);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm animate-fadeIn">
      <div className="bg-white rounded-3xl max-w-lg w-full overflow-hidden shadow-2xl border border-slate-200">
        
        {/* Header */}
        <div className="lux-panel border-b-2 px-6 py-5 text-gold-950 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-gold-500/20 flex items-center justify-center font-bold text-gold-800">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-lg">تأكيد الطلب (الدفع عند الاستلام)</h3>
              <p className="text-sm text-gold-800">التوصيل إلى مختلف مدن المغرب والدفع عند استلام طلبك</p>
            </div>
          </div>
          <button
            onClick={handleClose}
            className="w-8 h-8 rounded-full bg-gold-900/10 hover:bg-gold-900/20 text-gold-950 flex items-center justify-center transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {submitted ? (
          <div className="p-8 text-center space-y-6">
            <div className="w-20 h-20 bg-gold-100 text-gold-700 rounded-full flex items-center justify-center mx-auto shadow-inner">
              <CheckCircle2 className="w-12 h-12" />
            </div>
            <div className="space-y-2">
              <h4 className="text-2xl font-black text-slate-900">تم تسجيل طلبك بنجاح!</h4>
              <p className="text-sm text-slate-600">
                شكراً لثقتك بمتجر كوموندي. {isCartCheckout ? 'أرقام طلباتك هي:' : 'رقم الطلب الخاص بك هو:'} <span className="font-bold text-gold-700">{createdOrderCode}</span>
              </p>
              <p className="text-xs text-slate-500">
                سيتصل بك فريق خدمة العملاء قريباً لتأكيد موعد التوصيل إلى عنوانك في المغرب.
              </p>
            </div>
            <button
              onClick={handleClose}
              className="lux-cta w-full py-3.5 font-bold rounded-xl"
            >
              العودة للمتجر
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
            
            {/* Product Summary */}
            {product && (
              <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-2xl border border-slate-200">
                <img
                  src={product.image}
                  alt={product.title}
                  className="w-16 h-16 rounded-xl object-cover shrink-0"
                  referrerPolicy="no-referrer"
                />
                <div className="flex-1 min-w-0">
                  <h4 className="font-bold text-slate-900 text-sm truncate">{product.title}</h4>
                  <p className="text-gold-700 font-bold text-sm mt-0.5">
                    {product.price * quantity} <span className="text-xs">د.م.</span>
                  </p>
                </div>
                <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg p-1">
                  <button
                    type="button"
                    onClick={() => setQuantity(Math.max(1, quantity - 1))}
                    className="w-6 h-6 flex items-center justify-center bg-slate-100 rounded text-slate-700 font-bold hover:bg-slate-200"
                  >
                    -
                  </button>
                  <span className="w-6 text-center text-xs font-bold">{quantity}</span>
                  <button
                    type="button"
                    onClick={() => setQuantity(quantity + 1)}
                    className="w-6 h-6 flex items-center justify-center bg-slate-100 rounded text-slate-700 font-bold hover:bg-slate-200"
                  >
                    +
                  </button>
                </div>
              </div>
            )}

            {isCartCheckout && (
              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                  <span className="flex items-center gap-1"><ShoppingCart className="w-4 h-4 text-gold-600" /> سلة المشتريات ({cartItems.length} منتجات)</span>
                  <span className="text-gold-700 font-black text-sm">{totalPrice} د.م.</span>
                </div>
                <div className="max-h-24 overflow-y-auto space-y-1 text-xs text-slate-600">
                  {cartItems.map((ci, idx) => (
                    <div key={idx} className="flex justify-between">
                      <span className="truncate max-w-[200px]">{ci.product.title} (x{ci.quantity})</span>
                      <span className="font-semibold">{ci.product.price * ci.quantity} د.م.</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Form Fields */}
            <div className="space-y-3">
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">الاسم الكامل *</label>
                <div className="relative">
                  <User className="absolute right-3.5 top-3 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    required
                    placeholder="مثال: سلطان القحطاني"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full pr-10 pl-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-base focus:outline-none focus:border-gold-500 focus:bg-white transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">رقم الهاتف (واتساب) *</label>
                <div className="relative">
                  <Phone className="absolute right-3.5 top-3 w-4 h-4 text-slate-400" />
                  <input
                  type="tel"
                    required
                    placeholder="06XXXXXXXX أو 07XXXXXXXX"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full pr-10 pl-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-base focus:outline-none focus:border-gold-500 focus:bg-white transition-all text-left"
                    dir="ltr"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">العنوان الكامل والمدينة *</label>
                <div className="relative">
                  <MapPin className="absolute right-3.5 top-3 w-4 h-4 text-slate-400" />
                  <textarea
                    required
                    rows={3}
                    placeholder="مثال: الدار البيضاء، حي المعاريف، الشارع ورقم المنزل..."
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    className="w-full pr-10 pl-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-base focus:outline-none focus:border-gold-500 focus:bg-white transition-all"
                  />
                </div>
              </div>
            </div>

            {/* Total and Submit */}
            <div className="pt-4 border-t border-slate-100 flex items-center justify-between mb-2">
              <div>
                <span className="text-xs text-slate-500 block">المجموع الإجمالي:</span>
                <span className="text-2xl font-black text-gold-700">{totalPrice} د.م.</span>
              </div>
              <div className="flex items-center gap-1 text-xs text-gold-800 bg-gold-50 px-3 py-1.5 rounded-lg font-bold">
                <ShieldCheck className="w-4 h-4" /> الدفع عند الاستلام
              </div>
            </div>

            <button
              type="submit"
              className="lux-cta w-full py-3.5 font-bold rounded-xl hover:scale-[1.01]"
            >
              تأكيد الطلب الآن 🚀
            </button>
          </form>
        )}

      </div>
    </div>
  );
};
