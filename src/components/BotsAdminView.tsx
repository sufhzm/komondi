import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  CheckCircle2,
  Clock,
  Facebook,
  Instagram,
  KeyRound,
  Loader2,
  MessageCircle,
  Music2,
  Play,
  Power,
  RefreshCw,
  Save,
  Send,
  Server,
  ShieldCheck,
  Square,
  Terminal,
  Twitter,
  X,
} from 'lucide-react';
import { ViewMode } from '../types';

interface BotStatus {
  lastRunAt?: string | null;
  nextRunAt?: string | null;
  lastStatus?: string;
  lastResult?: string | null;
  lastError?: string | null;
  lastProductId?: string | null;
  publishedCount?: number;
  deferredCount?: number;
  skippedCount?: number;
  errorCount?: number;
}

interface PanelBot {
  key: string;
  label: string;
  enabled: boolean;
  minMinutes: number;
  maxMinutes: number;
  activeHours: { start: number; end: number };
  recentProductLimit: number;
  credentials: boolean;
  allowed: boolean;
  status: BotStatus | null;
}

interface WorkerInfo {
  running: boolean;
  pid: number | null;
  lastStateUpdate: string | null;
  logFile: string;
}

interface HistoryEntry {
  at: string;
  platform: string;
  productTitle?: string;
  status: 'published' | 'deferred' | 'skipped' | 'error';
  message: string;
}

interface Snapshot {
  ok: boolean;
  mode: 'dry' | 'live';
  dryRun: boolean;
  timeZone: string;
  settingsUpdatedAt: string | null;
  bots: PanelBot[];
  worker: WorkerInfo;
  history: HistoryEntry[];
}

interface DraftBot {
  enabled: boolean;
  minMinutes: string;
  maxMinutes: string;
  start: number;
  end: number;
  recentProductLimit: string;
}

interface TestResult {
  key: string;
  ok: boolean;
  code: number | null;
  timedOut: boolean;
  output: string;
  durationMs: number;
}

interface BotsAdminViewProps {
  onNavigate?: (view: ViewMode) => void;
}

const TOKEN_KEY = 'komondi_bots_admin_token';

const PLATFORM_META: Record<
  string,
  { icon: React.ComponentType<{ className?: string }>; tone: string; hint: string }
> = {
  facebook: { icon: Facebook, tone: 'bg-blue-50 text-blue-600', hint: 'صفحة + ريلز' },
  instagram: { icon: Instagram, tone: 'bg-pink-50 text-pink-600', hint: 'ريلز + منشورات' },
  telegram: { icon: Send, tone: 'bg-sky-50 text-sky-600', hint: 'قناة تيليجرام' },
  whatsapp: { icon: MessageCircle, tone: 'bg-emerald-50 text-emerald-600', hint: 'قناة / واتساب أعمال' },
  x: { icon: Twitter, tone: 'bg-slate-100 text-slate-800', hint: 'X / تويتر' },
  tiktok: { icon: Music2, tone: 'bg-slate-900 text-white', hint: 'فيديو فقط' },
};

const STATUS_META: Record<string, { label: string; cls: string }> = {
  published: { label: 'منشور', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  deferred: { label: 'مؤجل', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  skipped: { label: 'متخطى', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
  error: { label: 'خطأ', cls: 'bg-red-50 text-red-700 border-red-200' },
  idle: { label: 'لم يشتغل بعد', cls: 'bg-slate-100 text-slate-500 border-slate-200' },
};

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

function hourLabel(hour: number): string {
  return `${String(hour).padStart(2, '0')}:00`;
}

function draftFromBots(bots: PanelBot[]): Record<string, DraftBot> {
  return Object.fromEntries(
    bots.map((bot) => [
      bot.key,
      {
        enabled: bot.enabled,
        minMinutes: String(bot.minMinutes),
        maxMinutes: String(bot.maxMinutes),
        start: bot.activeHours.start,
        end: bot.activeHours.end,
        recentProductLimit: String(bot.recentProductLimit),
      },
    ])
  );
}

export const BotsAdminView: React.FC<BotsAdminViewProps> = ({ onNavigate }) => {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [bots, setBots] = useState<PanelBot[]>([]);
  const [draft, setDraft] = useState<Record<string, DraftBot>>({});
  const [dryRun, setDryRun] = useState(true);
  const [dirty, setDirty] = useState(false);
  const dirtyRef = useRef(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [workerBusy, setWorkerBusy] = useState(false);
  const [message, setMessage] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [testKey, setTestKey] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<TestResult | null>(null);

  const [token, setToken] = useState<string>(() => {
    try {
      return localStorage.getItem(TOKEN_KEY) || '';
    } catch {
      return '';
    }
  });
  const [tokenDraft, setTokenDraft] = useState(token);

  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), 7000);
    return () => clearTimeout(timer);
  }, [message]);

  const adminFetch = useCallback(
    async (url: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      headers.set('Content-Type', 'application/json');
      if (token) headers.set('x-bots-admin-token', token);

      const response = await fetch(url, { ...init, headers });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error((data as any)?.error || `فشل الطلب (HTTP ${response.status})`);
      }
      return data;
    },
    [token]
  );

  const applySnapshot = useCallback((data: Snapshot, forceDraft: boolean) => {
    setSnapshot(data);
    setBots(data.bots);
    if (forceDraft || !dirtyRef.current) {
      setDryRun(data.dryRun);
      setDraft(draftFromBots(data.bots));
      setDirty(false);
    }
  }, []);

  const load = useCallback(
    async (initial: boolean) => {
      try {
        const data = (await adminFetch('/api/bots')) as Snapshot;
        applySnapshot(data, initial || !dirtyRef.current);
      } catch (error: any) {
        setMessage({ type: 'error', text: error?.message || 'تعذر الاتصال بالخادم.' });
      } finally {
        setLoading(false);
      }
    },
    [adminFetch, applySnapshot]
  );

  useEffect(() => {
    void load(true);
    const timer = setInterval(() => {
      void load(false);
    }, 15000);
    return () => clearInterval(timer);
  }, [load]);

  const updateDraft = (key: string, patch: Partial<DraftBot>) => {
    setDirty(true);
    setDraft((previous) => ({
      ...previous,
      [key]: { ...previous[key], ...patch },
    }));
  };

  const handleModeChange = (live: boolean) => {
    if (live) {
      const confirmed = window.confirm(
        'تحذير: النشر الحقيقي سينشر إعلانات فعلية على المنصات التي لديها بيانات اعتماد صالحة.\n\nهل تريد بالتأكيد تفعيل وضع LIVE؟'
      );
      if (!confirmed) return;
    }
    setDirty(true);
    setDryRun(!live);
  };

  const handleSave = async () => {
    const payloadBots = Object.fromEntries(
      bots.map((bot) => {
        const current = draft[bot.key];
        const minMinutes = Math.max(1, Math.round(Number(current?.minMinutes) || 1));
        const maxMinutes = Math.max(minMinutes, Math.round(Number(current?.maxMinutes) || minMinutes));
        return [
          bot.key,
          {
            enabled: Boolean(current?.enabled),
            minMinutes,
            maxMinutes,
            activeHours: {
              start: Number(current?.start ?? 0),
              end: Number(current?.end ?? 0),
            },
            recentProductLimit: Math.max(
              1,
              Math.min(50, Math.round(Number(current?.recentProductLimit) || 5))
            ),
          },
        ];
      })
    );

    setSaving(true);
    try {
      const data = (await adminFetch('/api/bots', {
        method: 'PUT',
        body: JSON.stringify({ dryRun, bots: payloadBots }),
      })) as Snapshot;
      applySnapshot(data, true);
      setMessage({
        type: 'ok',
        text: 'تم حفظ الإعدادات. العامل المباشر سيطبقها خلال ثوانٍ دون إعادة تشغيل.',
      });
    } catch (error: any) {
      setMessage({ type: 'error', text: error?.message || 'تعذر حفظ الإعدادات.' });
    } finally {
      setSaving(false);
    }
  };

  const handleWorker = async (action: 'start' | 'stop') => {
    if (action === 'stop') {
      const confirmed = window.confirm('إيقاف عامل البوتات الآن؟ لن تُنشر إعلانات جديدة حتى تشغيله من جديد.');
      if (!confirmed) return;
    }
    setWorkerBusy(true);
    try {
      await adminFetch(`/api/bots/worker/${action}`, { method: 'POST' });
      setMessage({
        type: 'ok',
        text:
          action === 'start'
            ? 'تم تشغيل عامل البوتات في الخلفية. راقب السجل للتأكد من أول دورة.'
            : 'تم إيقاف عامل البوتات.',
      });
      await load(false);
    } catch (error: any) {
      setMessage({
        type: 'error',
        text: error?.message || (action === 'start' ? 'تعذر تشغيل العامل.' : 'تعذر إيقاف العامل.'),
      });
      await load(false);
    } finally {
      setWorkerBusy(false);
    }
  };

  const handleTest = async (key: string) => {
    setTestKey(key);
    setTestResult(null);
    try {
      const data = (await adminFetch(`/api/bots/${key}/test`, { method: 'POST' })) as Omit<
        TestResult,
        'key'
      >;
      setTestResult({ key, ...data });
    } catch (error: any) {
      setTestResult({
        key,
        ok: false,
        code: null,
        timedOut: false,
        durationMs: 0,
        output: error?.message || 'تعذر تشغيل التجربة.',
      });
    } finally {
      setTestKey(null);
    }
  };

  const saveToken = () => {
    const next = tokenDraft.trim();
    try {
      if (next) localStorage.setItem(TOKEN_KEY, next);
      else localStorage.removeItem(TOKEN_KEY);
    } catch {
      // Ignore storage errors.
    }
    setToken(next);
    setMessage({
      type: 'ok',
      text: next ? 'تم تحديث رمز التحكم.' : 'تم حذف رمز التحكم (الوصول المحلي فقط).',
    });
    setLoading(true);
    void load(true);
  };

  const formatDate = (value?: string | null): string => {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    try {
      return new Intl.DateTimeFormat('ar-MA', {
        dateStyle: 'short',
        timeStyle: 'short',
        timeZone: snapshot?.timeZone || 'Africa/Casablanca',
      }).format(date);
    } catch {
      return date.toLocaleString();
    }
  };

  const enabledCount = bots.filter((bot) => draft[bot.key]?.enabled).length;

  if (loading && bots.length === 0) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-24 flex flex-col items-center gap-3 text-slate-500" dir="rtl">
        <Loader2 className="w-7 h-7 animate-spin text-gold-500" />
        <p className="text-sm font-bold">جاري تحميل لوحة تحكم البوتات...</p>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 animate-fadeIn" dir="rtl">
      {/* Header */}
      <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="w-14 h-14 rounded-2xl bg-gold-100 text-gold-700 flex items-center justify-center shrink-0">
            <Bot className="w-7 h-7" />
          </div>
          <div>
            <h1 className="text-2xl font-black text-slate-900">لوحة تحكم البوتات الإعلانية</h1>
            <p className="text-sm text-slate-500 mt-1">
              إعداد مستقل لكل منصة: التفعيل، المدة العشوائية بين المنشورات، وساعات النشاط.
            </p>
            <div className="flex flex-wrap items-center gap-2 mt-3">
              <span
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                  dryRun
                    ? 'bg-amber-50 text-amber-700 border-amber-200'
                    : 'bg-red-50 text-red-700 border-red-200'
                }`}
              >
                {dryRun ? 'وضع المحاكاة DRY_RUN' : 'وضع النشر الحقيقي LIVE'}
              </span>
              <span
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border flex items-center gap-1 ${
                  snapshot?.worker.running
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-slate-100 text-slate-600 border-slate-200'
                }`}
              >
                <Server className="w-3 h-3" />
                {snapshot?.worker.running
                  ? `العامل يعمل (PID ${snapshot.worker.pid})`
                  : 'العامل متوقف'}
              </span>
              <span className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
                {enabledCount} / {bots.length} بوت مفعّل
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void load(true)}
            className="px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 font-bold rounded-xl border border-slate-200 text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> تحديث
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving || !dirty}
            className="px-4 py-2 bg-gold-500 hover:bg-gold-400 disabled:opacity-50 text-gold-950 font-black rounded-xl text-xs flex items-center gap-1.5 cursor-pointer shadow-sm"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            حفظ الإعدادات
          </button>
          <button
            type="button"
            onClick={() => onNavigate?.('admin-products')}
            className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowRight className="w-3.5 h-3.5" /> المنتجات
          </button>
        </div>
      </div>

      {message && (
        <div
          className={`px-4 py-3 rounded-2xl border text-sm font-bold flex items-start gap-2 ${
            message.type === 'ok'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-red-50 text-red-800 border-red-200'
          }`}
        >
          {message.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          )}
          <span className="whitespace-pre-wrap">{message.text}</span>
        </div>
      )}

      {/* Control strip */}
      <div className="bg-gradient-to-r from-slate-950 via-gold-950 to-slate-950 text-white rounded-3xl p-5 border border-gold-500/30 shadow-lg grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div>
          <p className="text-[11px] font-bold text-gold-300 mb-2 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5" /> وضع النشر
          </p>
          <div className="flex bg-black/30 rounded-xl p-1 border border-white/10">
            <button
              type="button"
              onClick={() => handleModeChange(false)}
              className={`flex-1 px-3 py-2 rounded-lg text-xs font-bold transition ${
                dryRun ? 'bg-gold-500 text-gold-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              محاكاة آمنة
            </button>
            <button
              type="button"
              onClick={() => handleModeChange(true)}
              className={`flex-1 px-3 py-2 rounded-lg text-xs font-bold transition ${
                !dryRun ? 'bg-red-500 text-white' : 'text-slate-300 hover:text-white'
              }`}
            >
              نشر حقيقي
            </button>
          </div>
          <p className="text-[10px] text-slate-400 mt-2 leading-relaxed">
            {dryRun
              ? 'لن يُنشر أي محتوى فعلي. مناسب للتجربة وضبط التوقيت.'
              : 'تحذير: المنصات المهيّأة ستنشر إعلانات فعلية.'}
          </p>
        </div>

        <div>
          <p className="text-[11px] font-bold text-gold-300 mb-2 flex items-center gap-1.5">
            <Server className="w-3.5 h-3.5" /> عامل الخلفية
          </p>
          <div className="flex items-center gap-2">
            {snapshot?.worker.running ? (
              <button
                type="button"
                onClick={() => void handleWorker('stop')}
                disabled={workerBusy}
                className="flex-1 px-3 py-2 bg-red-500/90 hover:bg-red-500 disabled:opacity-60 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5"
              >
                {workerBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Square className="w-3.5 h-3.5" />}
                إيقاف العامل
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleWorker('start')}
                disabled={workerBusy}
                className="flex-1 px-3 py-2 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5"
              >
                {workerBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Power className="w-3.5 h-3.5" />}
                تشغيل العامل
              </button>
            )}
          </div>
          <p className="text-[10px] text-slate-400 mt-2">
            آخر تحديث للحالة: {formatDate(snapshot?.worker.lastStateUpdate)}
          </p>
        </div>

        <div>
          <p className="text-[11px] font-bold text-gold-300 mb-2 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" /> ملخص سريع
          </p>
          <div className="grid grid-cols-2 gap-2 text-center">
            <div className="bg-white/5 rounded-xl px-2 py-2 border border-white/10">
              <p className="text-lg font-black text-gold-300">{enabledCount}</p>
              <p className="text-[10px] text-slate-400">بوت مفعّل</p>
            </div>
            <div className="bg-white/5 rounded-xl px-2 py-2 border border-white/10">
              <p className="text-lg font-black text-white">{snapshot?.history.length ?? 0}</p>
              <p className="text-[10px] text-slate-400">حدث في السجل</p>
            </div>
          </div>
          <p className="text-[10px] text-slate-400 mt-2">
            تُحفظ الإعدادات في الخادم ويقرأها العامل تلقائياً كل 3 ثوانٍ.
          </p>
        </div>
      </div>

      {/* Bots grid */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {bots.map((bot) => {
          const current = draft[bot.key];
          if (!current) return null;
          const meta = PLATFORM_META[bot.key] || PLATFORM_META.x;
          const Icon = meta.icon;
          const status = bot.status;
          const statusMeta = STATUS_META[status?.lastStatus || 'idle'] || STATUS_META.idle;
          const isTesting = testKey === bot.key;

          return (
            <div
              key={bot.key}
              className={`bg-white rounded-3xl border shadow-sm p-5 space-y-4 transition ${
                current.enabled ? 'border-gold-200' : 'border-slate-200 opacity-90'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className={`w-11 h-11 rounded-2xl flex items-center justify-center ${meta.tone}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-black text-slate-900 text-base">{bot.label}</h3>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-[10px] font-mono bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded">
                        {bot.key}
                      </span>
                      <span className="text-[10px] text-slate-400">{meta.hint}</span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={current.enabled}
                  onClick={() => updateDraft(bot.key, { enabled: !current.enabled })}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black border transition ${
                    current.enabled
                      ? 'bg-emerald-500 text-white border-emerald-500 hover:bg-emerald-600'
                      : 'bg-slate-100 text-slate-500 border-slate-200 hover:bg-slate-200'
                  }`}
                >
                  {current.enabled ? 'مفعّل' : 'معطّل'}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold">
                <span className={`px-2 py-1 rounded-lg border ${statusMeta.cls}`}>{statusMeta.label}</span>
                <span
                  className={`px-2 py-1 rounded-lg border ${
                    bot.credentials
                      ? 'bg-blue-50 text-blue-700 border-blue-200'
                      : 'bg-red-50 text-red-700 border-red-200'
                  }`}
                >
                  {bot.credentials ? 'بيانات المنصة جاهزة' : 'بيانات المنصة ناقصة'}
                </span>
                {!bot.allowed && (
                  <span className="px-2 py-1 rounded-lg border bg-amber-50 text-amber-700 border-amber-200">
                    مستثنى عبر BOTS_PLATFORMS
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <label className="space-y-1">
                  <span className="text-[10px] font-bold text-slate-500">أقل مدة (دقيقة)</span>
                  <input
                    type="number"
                    min={1}
                    max={10080}
                    value={current.minMinutes}
                    onChange={(event) => updateDraft(bot.key, { minMinutes: event.target.value })}
                    dir="ltr"
                    className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-center focus:outline-none focus:border-gold-500"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] font-bold text-slate-500">أكثر مدة (دقيقة)</span>
                  <input
                    type="number"
                    min={1}
                    max={10080}
                    value={current.maxMinutes}
                    onChange={(event) => updateDraft(bot.key, { maxMinutes: event.target.value })}
                    dir="ltr"
                    className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-center focus:outline-none focus:border-gold-500"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] font-bold text-slate-500">بداية النشاط</span>
                  <select
                    value={current.start}
                    onChange={(event) => updateDraft(bot.key, { start: Number(event.target.value) })}
                    className="w-full px-2 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold focus:outline-none focus:border-gold-500"
                  >
                    {HOURS.map((hour) => (
                      <option key={hour} value={hour}>
                        {hourLabel(hour)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] font-bold text-slate-500">نهاية النشاط</span>
                  <select
                    value={current.end}
                    onChange={(event) => updateDraft(bot.key, { end: Number(event.target.value) })}
                    className="w-full px-2 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold focus:outline-none focus:border-gold-500"
                  >
                    {HOURS.map((hour) => (
                      <option key={hour} value={hour}>
                        {hourLabel(hour)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500 bg-slate-50 rounded-xl px-3 py-2">
                <span>
                  الفاصل التقريبي: كل{' '}
                  <strong className="text-slate-700">
                    {current.minMinutes || '?'}–{current.maxMinutes || '?'}
                  </strong>{' '}
                  دقيقة
                </span>
                <span>
                  آخر تشغيل: <strong className="text-slate-700">{formatDate(status?.lastRunAt)}</strong>
                </span>
                <span>
                  القادم: <strong className="text-slate-700">{formatDate(status?.nextRunAt)}</strong>
                </span>
              </div>

              {status?.lastResult && (
                <p className="text-[11px] text-slate-500 bg-white border border-dashed border-slate-200 rounded-xl px-3 py-2 line-clamp-2">
                  آخر نتيجة: <span className="text-slate-700 font-semibold">{status.lastResult}</span>
                </p>
              )}

              {!bot.credentials && (
                <p className="text-[10px] text-red-600 bg-red-50 border border-red-100 rounded-xl px-3 py-2 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  أضف مفاتيح هذه المنصة في .env قبل تفعيل النشر الحقيقي.
                </p>
              )}

              <div className="flex items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-3 text-[10px] text-slate-400">
                  <span>نشر: {status?.publishedCount ?? 0}</span>
                  <span>مؤجل: {status?.deferredCount ?? 0}</span>
                  <span>أخطاء: {status?.errorCount ?? 0}</span>
                  <label className="flex items-center gap-1">
                    حد التكرار:
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={current.recentProductLimit}
                      onChange={(event) =>
                        updateDraft(bot.key, { recentProductLimit: event.target.value })
                      }
                      dir="ltr"
                      className="w-12 px-1 py-0.5 bg-white border border-slate-200 rounded-lg text-center text-[10px] font-bold focus:outline-none focus:border-gold-500"
                    />
                  </label>
                </div>
                <button
                  type="button"
                  onClick={() => void handleTest(bot.key)}
                  disabled={isTesting}
                  className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white font-bold rounded-xl text-[11px] flex items-center gap-1.5 cursor-pointer"
                >
                  {isTesting ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Play className="w-3 h-3" />
                  )}
                  {isTesting ? 'جاري التجربة...' : 'تجربة محاكاة'}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Remote token */}
      <details className="bg-white rounded-2xl border border-slate-200 p-4">
        <summary className="cursor-pointer text-xs font-bold text-slate-700 flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-gold-600" />
          الوصول عن بعد (BOTS_ADMIN_TOKEN)
        </summary>
        <div className="mt-3 flex flex-col sm:flex-row gap-2">
          <input
            type="password"
            value={tokenDraft}
            onChange={(event) => setTokenDraft(event.target.value)}
            placeholder="اتركه فارغاً إذا كنت تفتح اللوحة من نفس الجهاز"
            className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-gold-500"
          />
          <button
            type="button"
            onClick={saveToken}
            className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl text-xs"
          >
            تطبيق الرمز
          </button>
        </div>
        <p className="text-[10px] text-slate-500 mt-2 leading-relaxed">
          بدون رمز، تُقبل أوامر التحكم من localhost فقط. عند النشر على نطاق عام، عيّن
          <code className="mx-1 bg-slate-100 px-1 rounded" dir="ltr">
            BOTS_ADMIN_TOKEN
          </code>
          في الخادم ثم أدخل نفس القيمة هنا.
        </p>
      </details>

      {/* History */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h3 className="font-black text-slate-900 text-sm flex items-center gap-2">
            <Terminal className="w-4 h-4 text-gold-600" /> آخر الأحداث
          </h3>
          <span className="text-[10px] text-slate-400">
            {snapshot?.settingsUpdatedAt
              ? `آخر حفظ للإعدادات: ${formatDate(snapshot.settingsUpdatedAt)}`
              : 'لم تُحفظ إعدادات من اللوحة بعد'}
          </span>
        </div>

        {!snapshot?.history.length ? (
          <div className="p-8 text-center text-xs text-slate-500">
            لا توجد أحداث بعد. شغّل العامل أو جرّب بوتاً لمشاهدة النتائج هنا.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-500">
                  <th className="py-3 px-5">الوقت</th>
                  <th className="py-3 px-5">المنصة</th>
                  <th className="py-3 px-5">الحالة</th>
                  <th className="py-3 px-5">التفاصيل</th>
                </tr>
              </thead>
              <tbody>
                {snapshot.history.map((entry, index) => {
                  const meta = STATUS_META[entry.status] || STATUS_META.idle;
                  return (
                    <tr key={`${entry.at}-${index}`} className="border-b border-slate-100 last:border-0">
                      <td className="py-2.5 px-5 text-[11px] text-slate-500 whitespace-nowrap">
                        {formatDate(entry.at)}
                      </td>
                      <td className="py-2.5 px-5 text-[11px] font-bold text-slate-700">
                        {entry.platform}
                      </td>
                      <td className="py-2.5 px-5">
                        <span className={`px-2 py-1 rounded-lg border text-[10px] font-bold ${meta.cls}`}>
                          {meta.label}
                        </span>
                      </td>
                      <td className="py-2.5 px-5 text-[11px] text-slate-600">
                        {entry.productTitle ? `${entry.productTitle} — ` : ''}
                        {entry.message}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <p className="text-[10px] text-slate-400 text-center leading-relaxed">
        هذه اللوحة لا تغيّر واجهة المتجر ولا تُظهر أي شيء للزوار. الإعدادات تُحفظ في
        <code className="mx-1 bg-slate-100 px-1 rounded" dir="ltr">
          bots-worker/settings.json
        </code>
        ويقرأها العامل في الخلفية.
      </p>

      {/* Test output modal */}
      {testResult && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
          dir="rtl"
          onClick={() => setTestResult(null)}
        >
          <div
            className="bg-slate-900 border border-slate-700 rounded-3xl w-full max-w-3xl shadow-2xl overflow-hidden"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                <Terminal className="w-4 h-4 text-gold-400" />
                نتيجة تجربة {testResult.key}
                <span
                  className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                    testResult.ok
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-red-500/20 text-red-300'
                  }`}
                >
                  {testResult.timedOut ? 'انتهت المهلة' : testResult.ok ? 'نجحت' : 'فشلت'}
                </span>
              </h3>
              <button
                type="button"
                onClick={() => setTestResult(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="px-5 py-3 text-[10px] text-slate-400 border-b border-slate-800">
              محاكاة معزولة — لا تنشر ولا تؤثر على سجل البوتات. المدة:{' '}
              {(testResult.durationMs / 1000).toFixed(1)} ثانية.
            </div>
            <pre
              dir="ltr"
              className="text-[11px] leading-relaxed text-slate-200 bg-black/40 p-5 max-h-[55vh] overflow-auto whitespace-pre-wrap font-mono text-left"
            >
              {testResult.output || 'لا يوجد خرج من العملية.'}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
};
