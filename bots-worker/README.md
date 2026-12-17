# KOMONDI — Social Bots Worker

خلفية مستقلة تماماً عن واجهة المتجر. واجهة الزبناء في `src/` تبقى موقعاً عادياً
بدون أي أزرار أو آثار للبوتات. هذا الـ Worker يعمل كعملية منفصلة، يقرأ المنتجات،
ويولّد الإعلانات، وينشرها على كل منصة بتوقيت عشوائي خاص بها.

```
npm run dev    # سيرفر المتجر على المنفذ 3001 (لا يتأثر)
npm run bots   # Worker البوتات (عملية مستقلة)
```

## المبدأ

- **1 Bot = 1 Platform**: يوجد بوت واحد لكل منصة: Facebook، Instagram، Telegram، WhatsApp، X، TikTok.
- كل بوت له مؤقت عشوائي خاص: `minMinutes` / `maxMinutes`.
- كل بوت له ساعات نشاط خاصة: `activeHours.start` / `activeHours.end`.
- كل بوت له سجل منتجات منشورة خاص (`recentProductIds`) لتفادي تكرار نفس المنتج مباشرة.
- فشل بوت واحد لا يوقف باقي البوتات: كل حلقة داخل `try/catch` مستقلة.
- كل الحالة تُحفظ في `bots-worker/state.json` كتابة ذرية (atomic write).

## التشغيل الآمن أولاً

```bash
# محاكاة كاملة: يحسب التوقيت، يحمّل المنتجات، ويطبع نص الإعلان دون أي نشر
npm run bots:dry

# دورة واحدة لكل بوت ثم الخروج (مناسب للاختبار)
npm run bots:test

# دورة واحدة لكل بوت مع النشر الحقيقي إذا كانت البيانات مضبوطة
npm run bots:once

# التشغيل المستمر
npm run bots

# نفس التشغيل المستمر لكن مع تجاهل DRY_RUN والنشر الحقيقي
npm run bots:live
```

`DRY_RUN=true` هو الافتراضي الآمن. للنشر الحقيقي:

```env
DRY_RUN=false
```

أو:

```bash
npm run bots -- --live
```

## ربط الحسابات (OAuth)

### X (Twitter) — OAuth 2.0 مع PKCE

1. شغّل خادم الاستقبال المحلي (يبقى مفتوحاً أثناء الربط):
   ```bash
   npm run bots:oauth
   ```
2. في طرفية ثانية اطبع رابط التفويض:
   ```bash
   npm run bots:auth:x
   ```
3. افتح الرابط في المتصفح وأنت مسجّل في حساب X الخاص بالمتجر. بعد الموافقة
   يعود المتصفح إلى `X_REDIRECT_URI` (`/x-callback.html`) الذي يحوّل الكود إلى
   `http://localhost:8300/x/callback`، فيُحفظ التوكن في `bots-worker/x-token.json`.
4. للتحقق: `http://localhost:8300/status` (لا يعرض أي توكن).

ملاحظة: نشر X يحتاج رصيداً في حساب مطور X (خطة Free محدودة جداً)؛ خطأ
`HTTP 402 credits depleted` يأتي من X وليس من الـ Worker.

### TikTok — Login Kit + Content Posting API

1. `npm run bots:oauth` ثم `npm run bots:auth:tiktok`.
2. افتح الرابط الناتج في المتصفح وسجّل الدخول بحساب TikTok، فيُحفظ التوكن في
   `bots-worker/tiktok-token.json` (يتضمن `refresh_token` و`open_id`).
3. الـ Worker يجدد الـ access token تلقائياً عند انتهاء صلاحيته.

- الصلاحيات الافتراضية: `user.info.basic,video.publish` (نشر مباشر).
- إذا كان تطبيقك معتمداً بـ `video.upload` فقط، عيّن
  `TIKTOK_SCOPES="user.info.basic,video.upload"` وسيرفع الـ Worker الفيديو إلى
  صندوق TikTok (مسودات) لتكمله من التطبيق (`TIKTOK_INBOX_FALLBACK=true`).
- قبل اعتماد تطبيق TikTok، تكون المنشورات المباشرة خاصة (`SELF_ONLY`) فقط.

### Facebook و Instagram — عبر تطبيق Meta

1. أضف في `.env`:
   ```env
   META_APP_ID="..."
   META_APP_SECRET="..."
   META_REDIRECT_URI="https://komondi.vercel.app/meta-callback.html"
   # اختياري لتحديد الصفحة:
   #META_PAGE_ID="..."
   ```
2. `npm run bots:oauth` ثم `npm run bots:auth:meta` وافتح الرابط ووافق على الصلاحيات.
3. يحفظ الخادم تلقائياً `meta-token.json` (معرّف الصفحة والتوكن، ومعرّف حساب Instagram Business المرتبط بها)، ويقرأه الـ Worker دون إعادة تشغيل.

يمكن أيضاً وضع `FB_PAGE_ID` / `FB_PAGE_ACCESS_TOKEN` و`IG_USER_ID` / `IG_ACCESS_TOKEN` يدوياً في `.env`.

### WhatsApp (قناة / واتساب أعمال)

لا توفّر Meta واجهة API رسمية للنشر في «قنوات واتساب»، لذلك يدعم الـ Worker وضعين:

- **قناة عبر جسر (Webhook)**: `WA_WEBHOOK_URL` (مع `WA_WEBHOOK_TOKEN` اختيارياً) — يرسل الـ Worker JSON جاهزاً (النص، الرابط، الصورة/الفيديو، بيانات المنتج) إلى جسرك الذي ينشر في القناة.
- **WhatsApp Cloud API**: `WA_ACCESS_TOKEN` + `WA_PHONE_NUMBER_ID` + `WA_TO` (أرقام E.164 مفصولة بفواصل). يرسل صورة/فيديو أو نصاً، أو قالباً معتمداً عند تعيين `WA_TEMPLATE_NAME` (يقبل 3 معاملات: الاسم، الثمن، الرابط).
- الصور من نوع WebP تُرسل تلقائياً كرسالة نصية برابط معاينة لأن Cloud API لا يقبلها كرابط صورة مباشر.

## التوقيت العشوائي (Random Cron / Jitter)

بعد كل عملية نشر، أو تأجيل بسبب الخروج من ساعات النشاط، يحسب البوت مدة انتظار
عشوائية جديدة بين `minMinutes` و `maxMinutes`، ويطبع في الطرفية وقت التنفيذ
القادم والمدة بالدقائق. عند بدء الـ Worker يُضاف تأخير ابتدائي عشوائي (حتى
`BOTS_INITIAL_JITTER_SECONDS`) لكل بوت حتى لا تنطلق كلها في نفس الثانية.

مثال من الطرفية:

```
[2026-12-13 14:05:09] ℹ️ [telegram] ⏳ توقيت عشوائي جديد: التشغيل القادم 2026-12-13 15:12:44 (بعد 67.6 دقيقة، النطاق 45-120 دقيقة)
```

للاختبار خارج ساعات النشاط مؤقتاً، اجعل النطاق 24 ساعة (start = end):

```env
BOTS_DEFAULT_ACTIVE_START=0
BOTS_DEFAULT_ACTIVE_END=0
```

## مصادر المنتجات

بالترتيب:

1. `GET {STORE_BASE_URL}/api/products` — نقطة قراءة فقط أُضيفت في `server.ts`،
   تقرأ نفس منتجات Firestore المستعملة في الواجهة.
2. ملف JSON محلي (`BOTS_PRODUCTS_FILE` أو `src/data/savedProducts.json`).
3. Firestore مباشرة عبر Firebase Web SDK باستعمال `firebase-applet-config.json`.

الحقل `productUrl` في الـ API يستعمل رابط صفحة الهبوط:
`{STORE_BASE_URL}/?product=<id>`، ويمكن تغييره عبر `PRODUCT_URL_TEMPLATE`.

إذا كانت قراءة Firestore محظورة في بيئتك (App Check/قواعد مخصصة)، صدّر
المنتجات من لوحة الأدمن إلى JSON وضع مساره في `BOTS_PRODUCTS_FILE`؛ سيعمل
الـ Worker محلياً دون الحاجة إلى السحابة.

## نص الإعلان

كل إعلان يتضمن:

- اسم المنتج.
- الثمن الحالي، والثمن القديم ونسبة الخصم إن وُجدت.
- فائدة سريعة أو وصفاً مختصراً من بيانات المنتج فقط (دون اختراع مواصفات).
- الدفع عند الاستلام (COD) والتوصيل لجميع مدن المغرب.
- رابط الطلب المباشر.

لكل منصة تخصيص:

- **Facebook**: فيديو/صورة + النص، ورابط المنتج في **أول تعليق** تلقائياً.
- **Instagram**: Reels إن وُجد فيديو عام، وإلا صورة، مع هاشتاغات.
- **Telegram**: `sendVideo`/`sendPhoto` مع زر Inline URL مباشر.
- **WhatsApp**: جسر قناة عبر Webhook أو WhatsApp Cloud API (وسائط/نص/قالب).
- **X**: ملخص محصور في 280 حرفاً مع احتساب الرابط كـ 23 حرفاً.
- **TikTok**: يجهّز JSON كامل ويرسله إلى `TIKTOK_WEBHOOK_URL` أو `TIKTOK_API_URL`.

## لوحة التحكم من المتجر (Admin Panel)

من لوحة التحكم السريعة في المتجر → زر **«🤖 تحكم البوتات»** (يظهر فقط في وضع الأدمن):

- تفعيل/تعطيل كل بوت بشكل مستقل.
- تعديل أقل/أكثر مدة بين المنشورات وساعات النشاط لكل منصة.
- تبديل وضع المحاكاة `DRY_RUN` / النشر الحقيقي للعامل كله.
- تشغيل/إيقاف عامل الخلفية وعرض حالته وآخر الأحداث.
- زر **«تجربة محاكاة»** لكل بوت: دورة `DRY_RUN` معزولة لا تنشر ولا تمس سجل البوتات.

تُحفظ الإعدادات في `bots-worker/settings.json` (مستثنى من Git) ويقرأها العامل كل 3 ثوانٍ
دون إعادة تشغيل. نقاط الـ API:

```text
GET  /api/bots                 حالة البوتات + الإعدادات الفعالة + السجل
PUT  /api/bots                 حفظ الإعدادات (dryRun + bots)
POST /api/bots/worker/start    تشغيل العامل في الخلفية
POST /api/bots/worker/stop     إيقاف العامل
POST /api/bots/:key/test       دورة محاكاة معزولة لمنصة واحدة
```

بدون `BOTS_ADMIN_TOKEN` تُقبل أوامر التحكم من `localhost` فقط. عند فتح المتجر على
نطاق عام، عيّن رمزاً قوياً في الخادم وأدخله في اللوحة تحت «الوصول عن بعد».

## متغيرات البيئة المهمة

| المتغير | الوصف | الافتراضي |
|---|---|---|
| `DRY_RUN` | محاكاة فقط دون نشر | `true` |
| `STORE_BASE_URL` | رابط المتجر | `http://localhost:3001` |
| `BOTS_TIMEZONE` | منطقة التوقيت | `Africa/Casablanca` |
| `BOTS_INITIAL_JITTER_SECONDS` | أقصى تأخير ابتدائي عشوائي | `180` |
| `BOTS_STATE_FILE` | ملف الحالة | `bots-worker/state.json` |
| `BOTS_SETTINGS_FILE` | إعدادات لوحة التحكم | `bots-worker/settings.json` |
| `BOTS_PID_FILE` | تتبع عملية العامل | `bots-worker/worker.pid` |
| `BOTS_LOG_FILE` | سجل العامل عند التشغيل من اللوحة | `bots-worker/worker.log` |
| `BOTS_ADMIN_TOKEN` | حماية API اللوحة (فارغ = localhost فقط) | — |
| `BOTS_PRODUCTS_FILE` | ملف المنتجات الاحتياطي | `src/data/savedProducts.json` |
| `BOTS_PRODUCT_CACHE_SECONDS` | مدة كاش قائمة المنتجات | `60` |
| `BOTS_REQUEST_TIMEOUT_MS` | مهلة طلبات المنصات | `30000` |
| `BOTS_PLATFORMS` | تقييد التشغيل لمنصات محددة | الكل |
| `FB_*` | بيانات صفحة فيسبوك | — |
| `IG_*` | بيانات Instagram Graph | — |
| `TG_*` / `TELEGRAM_*` | قناة تيليغرام | — |
| `WA_*` / `WHATSAPP_*` | قناة واتساب (جسر) أو WhatsApp Cloud API | — |
| `META_APP_ID` / `META_APP_SECRET` | ربط Facebook + Instagram عبر OAuth | — |
| `X_*` | OAuth 2.0 (أو OAuth 1.0a) لـ X | — |
| `TIKTOK_CLIENT_KEY` / `TIKTOK_CLIENT_SECRET` | تطبيق Login Kit (OAuth) | — |
| `TIKTOK_*` | النشر المباشر لـ TikTok أو الجسر البديل | — |

كل منصة تقبل أيضاً:

```env
FB_ENABLED=true
FB_MIN_MINUTES=60
FB_MAX_MINUTES=180
FB_ACTIVE_START=9
FB_ACTIVE_END=23
FB_RECENT_LIMIT=5
```

نفس النمط لـ `IG_*` و`TG_*` و`WA_*` و`X_*` و`TIKTOK_*`.

يكون البوت مفعّلاً تلقائياً في `DRY_RUN`، أو عند وجود بيانات اعتماد صحيحة.
يمكن تعطيله صراحة بـ `FB_ENABLED=false`.

## ملف الحالة

`bots-worker/state.json` يحتوي:

- حالة كل بوت: `lastRunAt`، `nextRunAt`، آخر نتيجة، عدد المنشورات، الأخطاء...
- `recentProductIds` لكل بوت (سجل مستقل).
- آخر 200 عملية في `history`.

المستثنى من Git عبر `.gitignore`. لحذف السجل والبدء من جديد: احذف الملف.

`bots-worker/settings.json` (إنشاء من لوحة التحكم) يحتفظ بقيم كل بوت ووضع
`dryRun`. حذفه يعيد القيم الافتراضية من `.env`.

## ملاحظات المنصات

- **Facebook**: تحتاج Page Access Token وصلاحيات النشر. الـ Reels اختيارية عبر
  `FB_PUBLISH_REELS=true`، مع رجوع تلقائي إلى فيديو عادي إذا فشل مسار Reels.
- **Instagram**: يتطلب حساب Business/Creator مرتبطاً بصفحة Facebook. الفيديو
  يجب أن يكون رابطاً عاماً HTTP(S)، وليس `blob:` أو `data:`.
- **Telegram**: أضف البوت كـ Admin في القناة، واستعمل `@channelusername` أو
  `-100...` في `TELEGRAM_CHAT_ID`.
- **X**: يستعمل OAuth 2.0 (User context) مع تجديد تلقائي للتوكن، ويبقى دعم
  OAuth 1.0a متاحاً للتطبيقات القديمة.
- **TikTok**: يستعمل Content Posting API مباشرة عند وجود توكن Login Kit
  (`tiktok-token.json`): استعلام معلومات المنشئ، ثم النشر المباشر عبر
  `PULL_FROM_URL` (مع رجوع تلقائي إلى `FILE_UPLOAD` بالرفع المجزّأ)، ثم متابعة
  حالة النشر. إن لم تتوفر صلاحية النشر المباشر يُرفع الفيديو إلى صندوق TikTok.
  ما زال بإمكانك استخدام `TIKTOK_WEBHOOK_URL` أو `TIKTOK_API_URL` كجسر بديل.
  المنتجات بدون فيديو عام HTTPS تُستبعد تلقائياً.

## إضافة منصة جديدة

1. أنشئ `bots-worker/platforms/<platform>.ts` يصدّر `Publisher`.
2. أضف المفتاح إلى `PlatformKey` في `types.ts`.
3. أضف إعداداته وبيانات اعتماده في `config.ts`.
4. سجّله في `platforms/index.ts` و`PLATFORM_KEYS`.

## الأمان

- لا تضع أي Token داخل `src/` أو في كود الواجهة.
- `.env` و`.env.*` مستثناة من Git (عدا `.env.example`).
- `/api/products` للقراءة فقط، ولا يعرض الطلبات أو بيانات الأدمن أو المفاتيح.
- `/api/bots` لا يعرض أي Token؛ الوصول إليه محلي فقط افتراضياً، ويحتاج
  `BOTS_ADMIN_TOKEN` عند فتح المتجر على نطاق عام.
- ابدأ دائماً بـ `DRY_RUN=true` ثم تحقق من النصوص والتوقيت قبل النشر الحقيقي.
