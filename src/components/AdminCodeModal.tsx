import React, { useEffect, useRef, useState } from 'react';
import { Lock, X } from 'lucide-react';

interface AdminCodeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (code: string) => boolean;
}

export const AdminCodeModal: React.FC<AdminCodeModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
}) => {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setCode('');
    setError('');
    const timer = window.setTimeout(() => inputRef.current?.focus(), 50);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (onSubmit(code.trim())) {
      onClose();
      return;
    }
    setError('الكود غالط، عاود المحاولة.');
    setCode('');
    inputRef.current?.focus();
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-code-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 text-right shadow-2xl"
        dir="rtl"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-gold-400">
              <Lock className="h-5 w-5" />
            </span>
            <div>
              <h2 id="admin-code-title" className="text-base font-black text-slate-900">
                دخول الإدارة
              </h2>
              <p className="text-xs text-slate-500">أدخل الكود باش يتفعّل بانر الأدمين.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <label htmlFor="admin-code-input" className="mb-1.5 block text-xs font-bold text-slate-700">
          الكود
        </label>
        <input
          id="admin-code-input"
          ref={inputRef}
          type="password"
          value={code}
          onChange={(event) => {
            setCode(event.target.value);
            if (error) setError('');
          }}
          autoComplete="off"
          spellCheck={false}
          dir="ltr"
          placeholder="••••••••••••"
          className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-left text-sm font-semibold text-slate-900 outline-none transition focus:border-slate-900 focus:bg-white focus:ring-2 focus:ring-slate-900/10"
        />
        {error && (
          <p role="alert" className="mt-2 text-xs font-bold text-red-600">
            {error}
          </p>
        )}

        <div className="mt-5 flex gap-2">
          <button
            type="submit"
            className="flex-1 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-slate-800"
          >
            تأكيد
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-bold text-slate-600 transition hover:bg-slate-100"
          >
            إلغاء
          </button>
        </div>
      </form>
    </div>
  );
};
