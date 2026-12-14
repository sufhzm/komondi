import React, { useState } from 'react';
import { PhoneCall, MapPin, Send, CheckCircle2, MessageSquare } from 'lucide-react';

export const ContactView: React.FC = () => {
  const [sent, setSent] = useState(false);
  const [formData, setFormData] = useState({ name: '', phone: '', message: '' });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    const message = encodeURIComponent(`رسالة جديدة إلى Komondi\nالاسم الكامل: ${formData.name}\nرقم الهاتف: ${formData.phone}\n\nالرسالة:\n${formData.message}`);
    window.open(`https://wa.me/212688142233?text=${message}`, '_blank', 'noopener,noreferrer');

    setSent(true);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-16 animate-fadeIn lg:py-8 lg:space-y-8">
      
      {/* Title Header */}
      <div className="text-center max-w-2xl mx-auto space-y-4 lg:space-y-3">
        <div className="inline-flex items-center gap-2 bg-gold-50 text-gold-800 px-4 py-2 rounded-full text-xs font-bold border border-gold-200 lg:px-3 lg:py-1.5">
          <PhoneCall className="w-4 h-4 text-gold-700" /> تواصل معنا
        </div>
        <h1 className="text-4xl font-black text-slate-900 lg:text-3xl">نحن هنا للإجابة على استفساراتكم</h1>
        <p className="text-slate-600 text-base">
          فريق Komondi رهن إشارتكم للمساعدة وتتبع الطلبيات في مختلف مدن المغرب.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-3 lg:gap-6">
        
        {/* Contact Info Cards */}
        <div className="space-y-6 lg:space-y-4">
          <a
            href="https://wa.me/212688142233"
            target="_blank"
            rel="noopener noreferrer"
            className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm flex items-start gap-4 hover:border-gold-400 transition-all group lg:p-4 lg:rounded-2xl"
          >
            <div className="w-12 h-12 bg-gold-50 text-gold-700 rounded-2xl flex items-center justify-center shrink-0 group-hover:bg-gold-500 group-hover:text-gold-950 transition-colors">
              <MessageSquare className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-base mb-1">الواتساب والهاتف</h3>
              <p className="text-sm text-slate-600 font-mono" dir="ltr">+212 688 142 233</p>
              <span className="text-xs text-gold-700 font-semibold mt-1 inline-block">انقر للتواصل المباشر عبر واتساب</span>
            </div>
          </a>

          <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm flex items-start gap-4 lg:p-4 lg:rounded-2xl">
            <div className="w-12 h-12 bg-gold-50 text-gold-700 rounded-2xl flex items-center justify-center shrink-0">
              <MapPin className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-base mb-1">التوصيل</h3>
              <p className="text-sm text-slate-600">نوصل إلى مختلف مدن المغرب</p>
            </div>
          </div>

          <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm flex items-start gap-4 lg:p-4 lg:rounded-2xl">
            <div className="w-12 h-12 bg-gold-50 text-gold-700 rounded-2xl flex items-center justify-center shrink-0">
              <MapPin className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-base mb-1">السوق</h3>
              <p className="text-sm text-slate-600">نخدم مختلف مدن المغرب</p>
            </div>
          </div>
        </div>

        {/* Contact Form */}
        <div className="lg:col-span-2 bg-white p-8 sm:p-10 lg:p-7 rounded-3xl lg:rounded-2xl border border-slate-200 shadow-sm">
          {sent ? (
            <div className="text-center py-16 space-y-4">
              <div className="w-16 h-16 bg-gold-100 text-gold-700 rounded-full flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-10 h-10" />
              </div>
              <h3 className="text-2xl font-black text-slate-900">تم إرسال رسالتك بنجاح!</h3>
              <p className="text-sm text-slate-600">
                تم فتح محادثة واتساب مع فريق Komondi لإرسال رسالتك.
              </p>
              <button
                onClick={() => setSent(false)}
                className="lux-cta px-6 py-3 font-bold text-xs rounded-xl"
              >
                إرسال رسالة أخرى
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-6 lg:space-y-4">
              <h3 className="text-xl font-black text-slate-900 mb-2">أرسل لنا رسالة مباشرة</h3>

              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-2">الاسم الكامل *</label>
                  <input
                    type="text"
                    required
                    placeholder="الاسم الكامل"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-gold-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-2">رقم الهاتف *</label>
                  <input
                    type="tel"
                    required
                    placeholder="06XXXXXXXX أو 07XXXXXXXX"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-gold-500 text-left"
                    dir="ltr"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-2">رسالتك أو استفسارك *</label>
                <textarea
                  required
                  rows={4}
                  placeholder="اكتب استفسارك هنا..."
                  value={formData.message}
                  onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-gold-500"
                />
              </div>

              <button
                type="submit"
                className="lux-cta w-full py-4 lg:py-3 font-bold rounded-xl flex items-center justify-center gap-2 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>إرسال الرسالة عبر واتساب</span>
              </button>
            </form>
          )}
        </div>

      </div>

    </div>
  );
};
