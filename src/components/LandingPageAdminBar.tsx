import React, { useState } from 'react';
import { Plus, Package, Sparkles, X, CheckCircle, Trash2, ShieldAlert, RefreshCcw, Image as ImageIcon, ImageOff, Edit3, Download, Upload, GripVertical, ArrowUp, ArrowDown, Save, Bot } from 'lucide-react';
import { Product, ViewMode } from '../types';
import { getSavedProducts, deleteProduct, deleteProducts, resetProducts, saveCustomProduct, updateProduct, exportProductsJson, importProductsJson, saveProductToFirestore, deleteProductAsync, deleteProductsAsync } from '../utils/productStorage';

type ProductCopyField = 'title' | 'badge' | 'headline' | 'description';
type CopyProvider = 'gemini' | 'openrouter';
const DEFAULT_STORE_FEATURES = ['جودة أصلية مضمونة', 'توصيل إلى مختلف مدن المغرب', 'الدفع عند الاستلام'];

// The form now has ONE unified details field (description + features together,
// exactly as shown on the product page). These helpers convert to/from the
// stored Product shape ({ description, features[] }) for backward compatibility.
const buildUnifiedDescription = (description: string, features: string[]): string => {
  const desc = (description || '').trim();
  const extras = (features || [])
    .map(feature => feature.trim())
    .filter(feature => feature && !DEFAULT_STORE_FEATURES.includes(feature) && !desc.includes(feature));
  if (extras.length === 0) return desc;
  const featuresBlock = `✨ المميزات:\n${extras.map(feature => `✅ ${feature}`).join('\n')}`;
  return desc ? `${desc}\n\n${featuresBlock}` : featuresBlock;
};

const extractFeaturesFromUnified = (text: string): string[] => {
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const checkLines = lines
    .filter(line => line.startsWith('✅'))
    .map(line => line.replace(/^✅\s*/, '').trim())
    .filter(Boolean);
  if (checkLines.length > 0) return [...new Set(checkLines)];
  const specLines = lines
    .filter(line => /^\d+[.)]\s/.test(line) || /^[•\-*]\s/.test(line))
    .map(line => line.replace(/^\d+[.)]\s*/, '').replace(/^[•\-*]\s*/, '').trim())
    .filter(Boolean);
  return [...new Set(specLines)];
};

interface LandingPageAdminBarProps {
  onNavigate: (view: ViewMode, productId?: string) => void;
  onProductsChange?: () => void;
  onOpenSheetsConfig: () => void;
}

export const LandingPageAdminBar: React.FC<LandingPageAdminBarProps> = ({ onNavigate, onProductsChange, onOpenSheetsConfig }) => {
  const [storeProducts, setStoreProducts] = useState<Product[]>(getSavedProducts());
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isManageModalOpen, setIsManageModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [successMsg, setSuccessMsg] = useState('');
  const [productToDeleteId, setProductToDeleteId] = useState<string | null>(null);
  const [isBulkDeleteConfirmOpen, setIsBulkDeleteConfirmOpen] = useState(false);

  // Add / Edit product form state
  const [prodTitle, setProdTitle] = useState('');
  const [prodPrice, setProdPrice] = useState('199');
  const [prodOldPrice, setProdOldPrice] = useState('399');
  const [prodSku, setProdSku] = useState('');
  const [prodWholesalePrice, setProdWholesalePrice] = useState('');
  const [profitMargin, setProfitMargin] = useState('50');
  const [prodImage, setProdImage] = useState('');
  const [brokenAdminImageUrls, setBrokenAdminImageUrls] = useState<string[]>([]);
  const markAdminImageBroken = (url: string, broken: boolean) => {
    setBrokenAdminImageUrls(current => {
      if (broken) return current.includes(url) ? current : [...current, url];
      return current.includes(url) ? current.filter(item => item !== url) : current;
    });
  };
  const [prodUrl, setProdUrl] = useState('');
  const [secondaryImages, setSecondaryImages] = useState<string[]>(['']);
  const [prodDesc, setProdDesc] = useState('');
  const [prodBadge, setProdBadge] = useState('🔥 عرض محدود - توصيل مجاني');
  const [heroHeadline, setHeroHeadline] = useState('');
  const [customHtml, setCustomHtml] = useState('');
  const [prodVideoUrl, setProdVideoUrl] = useState('');
  const [prodVideoUrls, setProdVideoUrls] = useState<string[]>([]);
  const [homeMediaType, setHomeMediaType] = useState<'image' | 'video'>('image');
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [isJsonImportOpen, setIsJsonImportOpen] = useState(false);
  const [productJson, setProductJson] = useState('');
  const [jsonImportError, setJsonImportError] = useState('');
  const [copyProvider, setCopyProvider] = useState<CopyProvider>('gemini');
  const [generatingCopyField, setGeneratingCopyField] = useState<ProductCopyField | null>(null);
  const [copyGenerationError, setCopyGenerationError] = useState('');

  // Bundles State
  const [bundles, setBundles] = useState<{ quantity: number; label: string; totalPrice: number }[]>([]);

  const handleAddBundle = () => {
    setBundles([...bundles, { quantity: bundles.length + 1, label: '', totalPrice: 0 }]);
  };

  const handleUpdateBundle = (index: number, key: 'quantity' | 'label' | 'totalPrice', val: any) => {
    const updated = [...bundles];
    updated[index] = {
      ...updated[index],
      [key]: key === 'label' ? val : Number(val) || 0
    };
    setBundles(updated);
  };

  const handleRemoveBundle = (index: number) => {
    setBundles(bundles.filter((_, i) => i !== index));
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        const content = event.target?.result as string;
        if (content) {
          setCustomHtml(content);
          if (!prodTitle) {
            setProdTitle(file.name.replace(/\.[^/.]+$/, ""));
          }
          if (!heroHeadline) {
            setHeroHeadline(file.name.replace(/\.[^/.]+$/, ""));
          }
          const imgMatch = content.match(/<img[^>]+src=["']([^"']+)["']/i);
          if (imgMatch && imgMatch[1]) {
            setProdImage(imgMatch[1]);
          }
        }
      };
      reader.readAsText(file);
    }
  };

  const handleAddSecondaryImage = () => {
    setSecondaryImages([...secondaryImages, '']);
  };

  const handleUpdateSecondaryImage = (index: number, val: string) => {
    const updated = [...secondaryImages];
    updated[index] = val;
    setSecondaryImages(updated);
  };

  const handleRemoveSecondaryImage = (index: number) => {
    const remaining = secondaryImages.filter((_, i) => i !== index);
    setSecondaryImages(remaining.length > 0 ? remaining : ['']);
  };

  const handleMoveSecondaryImage = (index: number, direction: 'up' | 'down') => {
    if (direction === 'up' && index === 0) return;
    if (direction === 'down' && index === secondaryImages.length - 1) return;
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    const listCopy = [...secondaryImages];
    const temp = listCopy[index];
    listCopy[index] = listCopy[targetIndex];
    listCopy[targetIndex] = temp;
    setSecondaryImages(listCopy);
  };

  const handleProductJsonChange = (value: string) => {
    setProductJson(value);
    setJsonImportError('');
    if (!value.trim()) return;

    let imported: unknown;
    try {
      imported = JSON.parse(value);
    } catch {
      return;
    }

    if (!imported || typeof imported !== 'object' || Array.isArray(imported)) {
      setJsonImportError('يجب أن يكون JSON كائناً يحتوي على بيانات منتج.');
      return;
    }

    const data = imported as Record<string, unknown>;
    const title = typeof data.title === 'string' ? data.title.trim() : '';
    const sku = typeof data.sku === 'string' ? data.sku.trim() : '';
    const wholesalePrice = Number(data.price);
    const description = typeof data.description === 'string' ? data.description : '';
    const image = typeof data.image === 'string' ? data.image.trim() : '';
    const video = typeof data.video === 'string' ? data.video.trim() : '';
    const rawFeatures = data.features;
    const featuresAreValid = rawFeatures === undefined ||
      typeof rawFeatures === 'string' ||
      (Array.isArray(rawFeatures) && rawFeatures.every((feature): feature is string => typeof feature === 'string'));
    const features = Array.isArray(rawFeatures)
      ? rawFeatures.map(feature => feature.trim()).filter(Boolean)
      : typeof rawFeatures === 'string'
        ? rawFeatures.split(/\r?\n/).map(feature => feature.trim()).filter(Boolean)
        : [];
    const rawVideos = data.videos;
    const videosAreValid = rawVideos === undefined ||
      (Array.isArray(rawVideos) && rawVideos.every((url): url is string => typeof url === 'string'));
    const videos = videosAreValid && Array.isArray(rawVideos)
      ? rawVideos.map(url => url.trim()).filter(Boolean)
      : [];
    const rawImages = data.images;
    const imagesAreValid = Array.isArray(rawImages) && rawImages.every((url): url is string => typeof url === 'string');
    const images = imagesAreValid ? rawImages.map(url => url.trim()).filter(Boolean) : [];

    if (
      !title ||
      typeof data.sku !== 'string' ||
      !Number.isFinite(wholesalePrice) ||
      wholesalePrice <= 0 ||
      !image ||
      !imagesAreValid ||
      !videosAreValid ||
      !featuresAreValid ||
      typeof data.description !== 'string' ||
      typeof data.video !== 'string'
    ) {
      setJsonImportError('تحقق من الحقول المطلوبة، وأن images وvideos مصفوفتا روابط، وأن features نص أو مصفوفة نصوص.');
      return;
    }

    const margin = Number(profitMargin) || 0;
    setProdTitle(title);
    setProdSku(sku);
    setProdWholesalePrice(String(wholesalePrice));
    setProdPrice(String(Math.ceil(wholesalePrice * (1 + margin / 100))));
    setProdOldPrice('');
    setProdDesc(buildUnifiedDescription(description, features));
    setProdImage(image);
    setSecondaryImages(images);
    const allVideos = [...new Set([video, ...videos].filter(Boolean))];
    setProdVideoUrl(allVideos[0] || '');
    setProdVideoUrls(allVideos.slice(1));
    setHomeMediaType(allVideos.length > 0 ? 'video' : 'image');
    setHeroHeadline(title);
    setCustomHtml('');
  };

  const handleGenerateProductCopy = async (field: ProductCopyField) => {
    const currentByField: Record<ProductCopyField, string> = {
      title: prodTitle,
      badge: prodBadge,
      headline: heroHeadline,
      description: prodDesc
    };

    setGeneratingCopyField(field);
    setCopyGenerationError('');
    try {
      const confirmedFeatures = extractFeaturesFromUnified(prodDesc).join('\n');
      const response = await fetch('/api/ai/product-copy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: copyProvider,
          field,
          title: prodTitle,
          description: prodDesc,
          sku: prodSku,
          price: prodPrice,
          current: currentByField[field],
          features: confirmedFeatures || prodDesc
        })
      });
      if (!response.headers.get('content-type')?.includes('application/json')) {
        throw new Error('خادم الـAPI غير متاح أو لم يتم تحديثه. أعد تشغيل التطبيق بالأمر npm run dev ثم جرّب مجدداً.');
      }

      const result = await response.json() as { error?: unknown; text?: unknown };

      if (!response.ok) {
        throw new Error(typeof result.error === 'string' ? result.error : 'تعذر توليد النص.');
      }
      if (typeof result.text !== 'string' || !result.text.trim()) {
        throw new Error('لم يتم إرجاع نص صالح من خدمة الذكاء الاصطناعي.');
      }

      const generatedText = result.text.trim();
      if (field === 'description' && generatedText.length < 40) {
        throw new Error('النص المولّد غير مكتمل. أعد الضغط على توليد التفاصيل، وإذا استمر المشكل جرّب تغيير مزوّد التوليد من الأعلى.');
      }
      if (field === 'title') setProdTitle(generatedText);
      if (field === 'badge') setProdBadge(generatedText);
      if (field === 'headline') setHeroHeadline(generatedText);
      if (field === 'description') setProdDesc(generatedText);
    } catch (error) {
      setCopyGenerationError(error instanceof Error ? error.message : 'تعذر الاتصال بخدمة الذكاء الاصطناعي.');
    } finally {
      setGeneratingCopyField(null);
    }
  };

  // Price analyzer: derive the selling price from the cost + profit margin and
  // fill the strikethrough (old) price in one click.
  const handleApplyPriceAnalysis = () => {
    const cost = Number(prodWholesalePrice);
    if (!prodWholesalePrice.trim() || !Number.isFinite(cost) || cost <= 0) return;
    const margin = Number(profitMargin) || 0;
    const sellingPrice = Math.ceil(cost * (1 + margin / 100));
    setProdPrice(String(sellingPrice));
    setProdOldPrice(String(sellingPrice * 2));
  };

  const handleOpenEdit = (product: Product) => {
    setEditingProduct(product);
    setProdTitle(product.title);
    setProdPrice(String(product.price));
    setProdOldPrice(product.oldPrice ? String(product.oldPrice) : '');
    setProdSku(product.sku || product.cjProductSku || product.specs?.['كود SKU'] || '');
    setProdWholesalePrice(product.wholesalePrice ? String(product.wholesalePrice) : '');
    setProfitMargin(product.wholesalePrice
      ? String(Math.round(((product.price - product.wholesalePrice) / product.wholesalePrice) * 100))
      : '50');
    setProdImage(product.image);
    setProdUrl(product.productUrl || '');
    setSecondaryImages(product.images && product.images.length > 0 ? [...product.images] : ['']);
    setProdDesc(buildUnifiedDescription(product.description || '', product.features || []));
    setProdBadge(product.badge || '🔥 عرض محدود - توصيل مجاني');
    setHeroHeadline(product.heroHeadline || product.title);
    setCustomHtml(product.customHtml || '');
    const productVideos = [...new Set([product.videoUrl, ...(product.videoUrls || [])].filter((url): url is string => Boolean(url)))];
    setProdVideoUrl(productVideos[0] || '');
    setProdVideoUrls(productVideos.slice(1));
    setHomeMediaType(product.homeMediaTypeSelected
      ? product.homeMediaType || 'image'
      : productVideos.length > 0 ? 'video' : 'image');
    setProductJson('');
    setJsonImportError('');
    setIsJsonImportOpen(false);
    setBundles(product.bundles && product.bundles.length > 0 ? [...product.bundles] : []);
    setIsAddModalOpen(true);
  };

  const handleSaveProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!prodTitle || !prodPrice) return;

    const validImages = secondaryImages.filter(url => url.trim() !== '');
    const validVideoUrls = [...new Set([prodVideoUrl.trim(), ...prodVideoUrls.map(url => url.trim())].filter(Boolean))];
    const validBundles = bundles.filter(b => b.quantity > 0 && b.totalPrice > 0);
    const productFeatures = extractFeaturesFromUnified(prodDesc);

    if (editingProduct) {
      const updated: Product = {
        ...editingProduct,
        title: prodTitle,
        price: Number(prodPrice) || 199,
        oldPrice: prodOldPrice ? Number(prodOldPrice) : undefined,
        sku: prodSku.trim() || undefined,
        wholesalePrice: prodWholesalePrice ? Number(prodWholesalePrice) : undefined,
        profitMargin: Number(profitMargin) || 0,
        image: prodImage,
        productUrl: prodUrl.trim() || undefined,
        images: validImages,
        description: prodDesc,
        features: productFeatures.length > 0
          ? productFeatures
          : (editingProduct.features?.length ? editingProduct.features : DEFAULT_STORE_FEATURES),
        badge: prodBadge,
        heroHeadline: heroHeadline || prodTitle,
        heroSubtext: prodDesc,
        customHtml: customHtml || undefined,
        videoUrl: validVideoUrls[0],
        videoUrls: validVideoUrls,
        homeMediaType,
        homeMediaTypeSelected: true,
        bundles: validBundles.length > 0 ? validBundles : undefined
      };
      updateProduct(updated);
      setSuccessMsg('تم تعديل المنتج بنجاح!');
    } else {
      saveCustomProduct({
        title: prodTitle,
        price: Number(prodPrice) || 199,
        oldPrice: prodOldPrice ? Number(prodOldPrice) : undefined,
        sku: prodSku.trim() || undefined,
        wholesalePrice: prodWholesalePrice ? Number(prodWholesalePrice) : undefined,
        profitMargin: Number(profitMargin) || 0,
        image: prodImage,
        productUrl: prodUrl.trim() || undefined,
        images: validImages,
        category: 'electronics',
        rating: 4.9,
        reviewsCount: 140,
        description: prodDesc || 'منتج حصري عالي الجودة متوفر عبر متجر Komondi مع التوصيل والدفع عند الاستلام في المغرب.',
        features: productFeatures.length > 0 ? productFeatures : DEFAULT_STORE_FEATURES,
        inStock: true,
        isBestSeller: true,
        badge: prodBadge,
        heroHeadline: heroHeadline || prodTitle,
        heroSubtext: prodDesc || 'اطلب الآن والدفع عند الاستلام مع التوصيل إلى مختلف مدن المغرب.',
        customHtml: customHtml || undefined,
        videoUrl: validVideoUrls[0],
        videoUrls: validVideoUrls,
        homeMediaType,
        homeMediaTypeSelected: true,
        bundles: validBundles.length > 0 ? validBundles : undefined
      });
      setSuccessMsg('تمت إضافة المنتج وصفحة الهبوط بنجاح!');
    }

    setStoreProducts(getSavedProducts());
    onProductsChange?.();
    setIsAddModalOpen(false);
    setEditingProduct(null);
    setProdTitle('');
    setProdDesc('');
    setProdSku('');
    setProdWholesalePrice('');
    setProfitMargin('50');
    setHeroHeadline('');
    setProdImage('');
    setProdUrl('');
    setSecondaryImages(['']);
    setProdVideoUrl('');
    setProdVideoUrls([]);
    setHomeMediaType('image');
    setProductJson('');
    setJsonImportError('');
    setIsJsonImportOpen(false);
    setCustomHtml('');
    setBundles([]);
    setTimeout(() => setSuccessMsg(''), 4000);
  };

  const handleSaveAllToCloud = async () => {
    try {
      for (const prod of storeProducts) {
        await saveProductToFirestore(prod);
      }
      onProductsChange?.();
      setSuccessMsg(`💾 تم حفظ جميع المنتجات (${storeProducts.length}) في السحابة بنجاح تام!`);
      setTimeout(() => setSuccessMsg(''), 5000);
    } catch (e) {
      console.error('Error saving all products to cloud:', e);
      setSuccessMsg('حدث خطأ أثناء الحفظ في السحابة.');
      setTimeout(() => setSuccessMsg(''), 4000);
    }
  };

  const handleToggleSelectProduct = (id: string) => {
    setSelectedProductIds(prev =>
      prev.includes(id) ? prev.filter(itemId => itemId !== id) : [...prev, id]
    );
  };

  const handleSelectAll = () => {
    if (selectedProductIds.length === storeProducts.length) {
      setSelectedProductIds([]);
    } else {
      setSelectedProductIds(storeProducts.map(p => p.id));
    }
  };

  const handleDeleteSelected = () => {
    if (selectedProductIds.length === 0) return;
    setIsBulkDeleteConfirmOpen(true);
  };

  const confirmBulkDelete = async () => {
    await deleteProductsAsync(selectedProductIds);
    setStoreProducts(getSavedProducts());
    onProductsChange?.();
    setSelectedProductIds([]);
    setIsBulkDeleteConfirmOpen(false);
    setSuccessMsg('تم حذف المنتجات المحددة بنجاح.');
    setTimeout(() => {
      setSuccessMsg('');
      window.location.reload();
    }, 1500);
  };

  const handleDeleteProduct = (id: string) => {
    setProductToDeleteId(id);
  };

  const confirmSingleDelete = async () => {
    if (!productToDeleteId) return;
    const updated = await deleteProductAsync(productToDeleteId);
    setStoreProducts(updated);
    onProductsChange?.();
    setProductToDeleteId(null);
    setSuccessMsg('تم حذف المنتج بنجاح.');
    setTimeout(() => {
      setSuccessMsg('');
      window.location.reload();
    }, 1500);
  };

  const handleExportJson = () => {
    const jsonStr = exportProductsJson();
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `komondi-products-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setSuccessMsg('تم تصدير ملف المنتجات بنجاح!');
    setTimeout(() => setSuccessMsg(''), 4000);
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        const content = event.target?.result as string;
        if (content) {
          importProductsJson(content);
          setStoreProducts(getSavedProducts());
          onProductsChange?.();
          setSuccessMsg('تم استيراد المنتجات بنجاح!');
          setTimeout(() => setSuccessMsg(''), 4000);
        }
      };
      reader.readAsText(file);
    }
  };

  // Live values displayed inside the price analyzer.
  const analysisCost = Number(prodWholesalePrice) || 0;
  const analysisMargin = Number(profitMargin) || 0;
  const analysisProfit = Math.round(analysisCost * analysisMargin) / 100;
  const analysisPrice = Math.ceil(analysisCost * (1 + analysisMargin / 100));
  const analysisOldPrice = analysisPrice * 2;
  const analysisDiscount = analysisOldPrice > 0 ? Math.round((1 - analysisPrice / analysisOldPrice) * 100) : 0;
  const hasValidCost = analysisCost > 0;

  return (
    <>
      <div className="bg-gradient-to-r from-slate-950 via-gold-950 to-slate-950 text-white px-4 py-2 border-b border-gold-500/40 text-xs shadow-md z-50 relative" dir="rtl">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-gold-400 animate-ping"></span>
            <span className="font-bold text-gold-300 flex items-center gap-1.5">
              <Package className="w-4 h-4 text-gold-400" />
              لوحة التحكم السريعة (منتجات المتجر وصفحات الهبوط):
            </span>
            <span className="bg-slate-900 px-2.5 py-0.5 rounded-md border border-slate-700 text-slate-300 font-mono">
              {storeProducts.length} منتج متاح
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setEditingProduct(null);
                setProdTitle('');
                setProdSku('');
                setProdWholesalePrice('');
                setProfitMargin('50');
                setProdUrl('');
                setProdDesc('');
                setHeroHeadline('');
                setSecondaryImages(['']);
                setProdVideoUrl('');
                setProdVideoUrls([]);
                setHomeMediaType('image');
                setCustomHtml('');
                setProductJson('');
                setJsonImportError('');
                setIsJsonImportOpen(false);
                setIsAddModalOpen(true);
              }}
              className="px-3 py-1.5 bg-gold-500 hover:bg-gold-400 text-gold-950 font-bold rounded-lg transition shadow-sm flex items-center gap-1.5 cursor-pointer text-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              إضافة منتج / لاندينغ باج جديدة
            </button>

            <button
              onClick={handleSaveAllToCloud}
              className="px-3.5 py-1.5 bg-gold-500 hover:bg-gold-400 text-gold-950 font-black rounded-lg transition shadow-md flex items-center gap-1.5 cursor-pointer text-xs"
            >
              <Save className="w-4 h-4" />
              <span>💾 حفظ الكل في السحابة</span>
            </button>

            <button
              onClick={handleExportJson}
              className="px-3 py-1.5 bg-gold-500 hover:bg-gold-400 text-gold-950 font-bold rounded-lg transition text-xs flex items-center gap-1 cursor-pointer shadow"
              title="تحميل نسخة احتياطية بصيغة JSON"
            >
              <Download className="w-3.5 h-3.5" /> 📥 تحميل نسخة
            </button>

            <label
              className="px-3 py-1.5 bg-gold-500 hover:bg-gold-400 text-gold-950 font-bold rounded-lg transition text-xs flex items-center gap-1 cursor-pointer shadow"
              title="استعادة المنتجات من ملف JSON احتياطي"
            >
              <Upload className="w-3.5 h-3.5" /> 📤 استعادة نسخة
              <input type="file" accept=".json" onChange={handleImportJson} className="hidden" />
            </label>

            <button
              onClick={() => setIsManageModalOpen(true)}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-gold-300 font-semibold rounded-lg transition border border-slate-700 flex items-center gap-1.5 cursor-pointer text-xs"
            >
              <Package className="w-3.5 h-3.5 text-gold-400" />
              إدارة وتعديل وحذف المنتجات ({storeProducts.length})
            </button>

            <button
              onClick={onOpenSheetsConfig}
              className="px-3 py-1.5 bg-gold-500 hover:bg-gold-400 text-gold-950 font-semibold rounded-lg transition text-xs flex items-center gap-1.5"
            >
              📊 ربط Google Sheets
            </button>

            <button
              onClick={() => onNavigate('admin-bots')}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-gold-300 font-semibold rounded-lg transition border border-gold-500/40 text-xs flex items-center gap-1.5"
              title="تحكم البوتات الإعلانية في الخلفية"
            >
              <Bot className="w-3.5 h-3.5 text-gold-400" />
              🤖 تحكم البوتات
            </button>

            <button
              onClick={() => onNavigate('admin-orders')}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold rounded-lg transition border border-slate-700 text-xs"
            >
              📦 الطلبات
            </button>
          </div>

        </div>
      </div>

      {successMsg && (
        <div className="bg-gold-900 text-gold-100 px-4 py-2 text-center text-xs font-bold border-b border-gold-700 shadow-inner z-50 flex items-center justify-center gap-2 animate-fade-in" dir="rtl">
          <CheckCircle className="w-4 h-4 text-gold-300" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Add / Edit Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in" dir="rtl">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-2xl w-full p-6 shadow-2xl space-y-4 text-slate-100 max-h-[80vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3 sticky top-0 bg-slate-900 z-10">
              <h3 className="text-base font-bold text-gold-400 flex items-center gap-2">
                <Sparkles className="w-4 h-4" />
                {editingProduct ? `تعديل المنتج: ${editingProduct.title}` : 'إضافة منتج جديد مع صفحة هبوط مدمجة'}
              </h3>
              <button
                onClick={() => { setIsAddModalOpen(false); setEditingProduct(null); }}
                className="text-slate-400 hover:text-white p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="space-y-4">
              <div className="rounded-xl border border-gold-500/30 bg-gold-950/30 p-3 space-y-3">
                <button
                  type="button"
                  onClick={() => setIsJsonImportOpen(open => !open)}
                  className="px-3 py-2 bg-gold-500 hover:bg-gold-400 text-gold-950 font-bold rounded-lg text-xs flex items-center gap-2 transition"
                >
                  <Upload className="w-4 h-4" />
                  استيراد منتج من JSON
                </button>
                {isJsonImportOpen && (
                  <div className="space-y-2">
                    <label className="block text-xs text-slate-300" htmlFor="product-json-import">
                      الصق كود JSON بالحقول المطلوبة، ويمكن إضافة features كمصفوفة مميزات مؤكدة.
                    </label>
                    <textarea
                      id="product-json-import"
                      rows={5}
                      value={productJson}
                      onChange={(e) => handleProductJsonChange(e.target.value)}
                      onBlur={() => {
                        if (!productJson.trim()) return;
                        try {
                          JSON.parse(productJson);
                        } catch {
                          setJsonImportError('تعذر قراءة JSON؛ تحقق من علامات الاقتباس والفواصل ثم الصق الكود كاملاً.');
                        }
                      }}
                      placeholder='{"sku":"ABC-123","title":"اسم المنتج","price":100,"description":"","features":["ميزة أولى","ميزة ثانية"],"image":"https://...","images":["https://..."],"video":"https://..."}'
                      dir="ltr"
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-gold-500 focus:outline-none font-mono"
                    />
                    {jsonImportError && <p role="alert" className="text-xs text-rose-300">{jsonImportError}</p>}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-gold-500/20 bg-gold-950/10 p-3 space-y-2">
                <label htmlFor="product-copy-provider" className="block text-xs font-medium text-slate-300">
                  مزوّد توليد وتحسين المحتوى
                </label>
                <select
                  id="product-copy-provider"
                  value={copyProvider}
                  onChange={(e) => setCopyProvider(e.target.value === 'openrouter' ? 'openrouter' : 'gemini')}
                  disabled={generatingCopyField !== null}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-100 focus:border-gold-500 focus:outline-none"
                >
                  <option value="gemini">Google Gemini (مجاني ضمن الحصة)</option>
                  <option value="openrouter">OpenRouter (موديل مجاني)</option>
                </select>
                <p className="text-[10px] text-slate-400">مفاتيح API تُقرأ من السيرفر ولا تُرسل إلى المتصفح.</p>
              </div>

              {copyGenerationError && (
                <p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-950/30 px-3 py-2 text-xs text-rose-300">
                  {copyGenerationError}
                </p>
              )}

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-medium text-slate-300">اسم المنتج / عنوان العرض *</label>
                  <button
                    type="button"
                    onClick={() => handleGenerateProductCopy('title')}
                    disabled={generatingCopyField !== null}
                    className="px-2.5 py-1 bg-gold-500/10 hover:bg-gold-500/20 text-gold-300 disabled:text-slate-500 disabled:bg-slate-800 rounded-lg text-[11px] font-bold transition whitespace-nowrap"
                  >
                    {generatingCopyField === 'title' ? 'جاري العمل...' : prodTitle.trim() ? '✨ تحسين العنوان' : '✨ توليد العنوان'}
                  </button>
                </div>
                <input
                  type="text"
                  required
                  value={prodTitle}
                  onChange={(e) => {
                    setProdTitle(e.target.value);
                    if (!heroHeadline) setHeroHeadline(e.target.value);
                  }}
                  placeholder="مثال: ساعة ذكية Ultra Series 9"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-slate-100 focus:border-gold-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">رمز SKU</label>
                <input
                  type="text"
                  value={prodSku}
                  onChange={(e) => setProdSku(e.target.value)}
                  placeholder="مثال: ABC-123"
                  dir="ltr"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-slate-100 focus:border-gold-500 focus:outline-none font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">رابط المنتج لدى المورد (اختياري)</label>
                <input
                  type="url"
                  value={prodUrl}
                  onChange={(e) => setProdUrl(e.target.value)}
                  placeholder="https://..."
                  dir="ltr"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-slate-100 focus:border-gold-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">سعر البيع النهائي (د.م.) *</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={prodPrice}
                    onChange={(e) => setProdPrice(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-slate-100 focus:border-gold-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">السعر القديم (شطب)</label>
                  <input
                    type="number"
                    value={prodOldPrice}
                    onChange={(e) => setProdOldPrice(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-slate-100 focus:border-gold-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">سعر الجملة / التكلفة (د.م.)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={prodWholesalePrice}
                    onChange={(e) => {
                      const wholesalePrice = e.target.value;
                      setProdWholesalePrice(wholesalePrice);
                      const cost = Number(wholesalePrice);
                      if (wholesalePrice && Number.isFinite(cost)) {
                        setProdPrice(String(Math.ceil(cost * (1 + (Number(profitMargin) || 0) / 100))));
                      }
                    }}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-slate-100 focus:border-gold-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">هامش الربح (%)</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={profitMargin}
                    onChange={(e) => {
                      const margin = e.target.value;
                      setProfitMargin(margin);
                      const cost = Number(prodWholesalePrice);
                      if (prodWholesalePrice && Number.isFinite(cost)) {
                        setProdPrice(String(Math.ceil(cost * (1 + (Number(margin) || 0) / 100))));
                      }
                    }}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-slate-100 focus:border-gold-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* محلل الثمن: كيحسب سعر البيع من التكلفة + هامش الربح وكيعمّر الثمن المشطوب */}
              <div className="rounded-xl border border-gold-500/30 bg-gold-950/20 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-gold-400">🧮 محلل الثمن</span>
                  <button
                    type="button"
                    onClick={handleApplyPriceAnalysis}
                    disabled={!hasValidCost}
                    className="px-3 py-1.5 bg-gold-500 hover:bg-gold-400 disabled:opacity-40 disabled:cursor-not-allowed text-gold-950 font-black rounded-lg text-[11px] transition"
                  >
                    ⚡ احسب سعر البيع وطبّق التشطيب
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-[11px]">
                  <div className="bg-slate-950/60 rounded-lg p-2 border border-slate-800">
                    <span className="block text-slate-400">سعر التكلفة</span>
                    <span className="font-black text-slate-100">{analysisCost || '—'} د.م.</span>
                  </div>
                  <div className="bg-slate-950/60 rounded-lg p-2 border border-slate-800">
                    <span className="block text-slate-400">الربح ({analysisMargin}%)</span>
                    <span className="font-black text-emerald-300">{analysisProfit || 0} د.م.</span>
                  </div>
                  <div className="bg-slate-950/60 rounded-lg p-2 border border-slate-800">
                    <span className="block text-slate-400">سعر البيع</span>
                    <span className="font-black text-gold-300">{analysisPrice || '—'} د.م.</span>
                  </div>
                  <div className="bg-slate-950/60 rounded-lg p-2 border border-slate-800">
                    <span className="block text-slate-400">الثمن المشطوب</span>
                    <span className="font-black text-rose-300 line-through">{analysisOldPrice || '—'} د.م.</span>
                  </div>
                </div>

                {hasValidCost && (
                  <p className="text-[10px] text-slate-400 leading-relaxed">
                    الثمن المشطوب = سعر البيع × 2 (تخفيض ظاهر {analysisDiscount}%). الزر كيعمّر سعر البيع والثمن المشطوب أوتوماتيكياً.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">رابط الصورة الرئيسية (Main Image URL) *</label>
                <input
                  type="text"
                  required
                  value={prodImage}
                  onChange={(e) => setProdImage(e.target.value)}
                  placeholder="https://... أو /media/products/..."
                  dir="ltr"
                  className={`w-full bg-slate-950 border rounded-xl px-4 py-2.5 text-sm text-slate-100 focus:border-gold-500 focus:outline-none ${
                    brokenAdminImageUrls.includes(prodImage) ? 'border-rose-500' : 'border-slate-800'
                  }`}
                />
                {prodImage.trim() && (
                  <div className="mt-2 flex items-center gap-2">
                    {brokenAdminImageUrls.includes(prodImage) ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-400">
                        <ImageOff className="w-3.5 h-3.5" /> الصورة غير قابلة للتحميل — بدّلها أو احذفها
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400">
                        <CheckCircle className="w-3.5 h-3.5" /> الصورة الرئيسية ظاهرة بشكل جيد
                      </span>
                    )}
                    <img
                      key={prodImage}
                      src={prodImage}
                      alt=""
                      className="hidden"
                      referrerPolicy="no-referrer"
                      onError={() => markAdminImageBroken(prodImage, true)}
                      onLoad={() => markAdminImageBroken(prodImage, false)}
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">ما الذي يظهر في بطاقة المنتج بالرئيسية؟</label>
                <select
                  value={homeMediaType}
                  onChange={(e) => setHomeMediaType(e.target.value as 'image' | 'video')}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-slate-100 focus:border-gold-500 focus:outline-none"
                >
                  <option value="image">صورة المنتج</option>
                  <option value="video" disabled={!prodVideoUrl.trim() && !prodVideoUrls.some(url => url.trim())}>
                    فيديو المنتج
                  </option>
                </select>
              </div>

              {/* Unified Media Section (Secondary Images and Promo Video next to each other) */}
              <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800/60 pb-3">
                  <label className="block text-xs font-bold text-gold-400 flex items-center gap-1.5">
                    <ImageIcon className="w-4 h-4" /> روابط الصور الفرعية والفيديو الترويجي (اختياري)
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleAddSecondaryImage}
                      className="px-2.5 py-1.5 bg-gold-500 hover:bg-gold-400 text-gold-950 font-bold rounded-lg text-xs flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" /> إضافة صورة (+)
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Secondary Images List */}
                  <div className="min-w-0 space-y-2">
                    <span className="block text-[11px] font-bold text-slate-400">روابط الصور الفرعية المضافة:</span>
                    <div className="space-y-2 max-h-[180px] overflow-y-auto overflow-x-hidden pr-1">
                      {secondaryImages.map((imgUrl, idx) => (
                        <div
                          key={idx}
                          draggable
                          onDragStart={(e) => {
                            setDraggedIndex(idx);
                            e.dataTransfer.effectAllowed = 'move';
                          }}
                          onDragOver={(e) => {
                            e.preventDefault();
                          }}
                          onDragEnter={(e) => {
                            if (draggedIndex !== null && draggedIndex !== idx) {
                              const listCopy = [...secondaryImages];
                              const draggedItem = listCopy[draggedIndex];
                              listCopy.splice(draggedIndex, 1);
                              listCopy.splice(idx, 0, draggedItem);
                              setSecondaryImages(listCopy);
                              setDraggedIndex(idx);
                            }
                          }}
                          onDragEnd={() => {
                            setDraggedIndex(null);
                          }}
                          className={`flex w-full min-w-0 items-center gap-1.5 p-1 rounded-xl transition-all ${
                            draggedIndex === idx ? 'bg-gold-600/20 border border-dashed border-gold-500 scale-[1.01]' : 'border border-transparent'
                          }`}
                        >
                          {/* Drag Handle */}
                          <div className="cursor-grab text-slate-500 hover:text-slate-300 p-1 shrink-0" title="اسحب لترتيب الصورة">
                            <GripVertical className="w-4 h-4" />
                          </div>

                          {/* Up & Down arrow helpers */}
                          <div className="flex flex-col shrink-0">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => handleMoveSecondaryImage(idx, 'up')}
                              className="p-0.5 text-slate-500 hover:text-gold-400 disabled:opacity-20 disabled:hover:text-slate-500 transition"
                              title="ترقية لأعلى"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === secondaryImages.length - 1}
                              onClick={() => handleMoveSecondaryImage(idx, 'down')}
                              className="p-0.5 text-slate-500 hover:text-gold-400 disabled:opacity-20 disabled:hover:text-slate-500 transition"
                              title="تخفيض لأسفل"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                          </div>

                          <input
                            type="text"
                            value={imgUrl}
                            onChange={(e) => handleUpdateSecondaryImage(idx, e.target.value)}
                            placeholder={`رابط الصورة الفرعية ${idx + 1} (https://... أو /media/...)`}
                            dir="ltr"
                            className={`min-w-0 flex-1 bg-slate-900 border rounded-lg px-2.5 py-1.5 text-xs text-white focus:border-gold-500 focus:outline-none font-mono ${
                              brokenAdminImageUrls.includes(imgUrl) ? 'border-rose-500' : 'border-slate-800'
                            }`}
                          />
                          {imgUrl.trim() && (
                            <span
                              title={brokenAdminImageUrls.includes(imgUrl) ? 'الصورة غير قابلة للتحميل — احذفها بزر الحذف' : 'الصورة ظاهرة'}
                              className={`p-1 rounded-md shrink-0 ${
                                brokenAdminImageUrls.includes(imgUrl)
                                  ? 'bg-rose-500/20 text-rose-400'
                                  : 'bg-emerald-500/10 text-emerald-400'
                              }`}
                            >
                              {brokenAdminImageUrls.includes(imgUrl) ? (
                                <ImageOff className="w-3.5 h-3.5" />
                              ) : (
                                <CheckCircle className="w-3.5 h-3.5" />
                              )}
                              <img
                                key={imgUrl}
                                src={imgUrl}
                                alt=""
                                className="hidden"
                                referrerPolicy="no-referrer"
                                onError={() => markAdminImageBroken(imgUrl, true)}
                                onLoad={() => markAdminImageBroken(imgUrl, false)}
                              />
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRemoveSecondaryImage(idx)}
                            title="حذف هذه الصورة"
                            aria-label={`حذف الصورة الفرعية ${idx + 1}`}
                            className="p-1.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 rounded-lg border border-rose-500/20 transition shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Video Link Input & Status */}
                  <div className="space-y-2 border-t md:border-t-0 md:border-r border-slate-800/80 pt-3 md:pt-0 md:pr-4">
                    <span className="block text-[11px] font-bold text-slate-400">رابط الفيديو الترويجي (MP4 مباشر أو يوتيوب):</span>
                    <p className="text-[10px] text-slate-500 leading-relaxed">
                      📌 لضمان ظهور الفيديو لكل الزوار بعد النشر، الصق رابط فيديو مباشر (https://...mp4) أو رابط يوتيوب. رفع الفيديو من الجهاز غير متاح لأن الملفات المحلية لا تصل إلى الخادم.
                    </p>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={prodVideoUrl}
                        onChange={(e) => {
                          setProdVideoUrl(e.target.value);
                          if (e.target.value.trim()) setHomeMediaType('video');
                        }}
                        placeholder="https://... رابط فيديو MP4 مباشر أو يوتيوب"
                        className="flex-1 bg-slate-900 border border-slate-800 rounded-lg px-3 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-gold-500 font-mono"
                      />
                      {prodVideoUrl && (
                        <button
                          type="button"
                          onClick={() => setProdVideoUrl('')}
                          className="px-2.5 py-1.5 bg-red-600/10 hover:bg-red-600/20 text-red-400 border border-red-500/20 rounded-lg text-xs font-bold transition"
                        >
                          حذف
                        </button>
                      )}
                    </div>

                    <div className="space-y-2">
                      {prodVideoUrls.map((videoUrl, index) => (
                        <div key={index} className="flex gap-2">
                          <input
                            type="text"
                            value={videoUrl}
                            onChange={(e) => {
                              const updated = [...prodVideoUrls];
                              updated[index] = e.target.value;
                              setProdVideoUrls(updated);
                              if (e.target.value.trim()) setHomeMediaType('video');
                            }}
                            placeholder={`رابط الفيديو الإضافي ${index + 1} (https://... أو /media/videos/...)`}
                            dir="ltr"
                            className="flex-1 bg-slate-900 border border-slate-800 rounded-lg px-3 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-gold-500 font-mono"
                          />
                          <button
                            type="button"
                            onClick={() => setProdVideoUrls(prodVideoUrls.filter((_, videoIndex) => videoIndex !== index))}
                            className="px-2.5 py-1.5 bg-red-600/10 hover:bg-red-600/20 text-red-400 border border-red-500/20 rounded-lg text-xs font-bold transition"
                          >
                            حذف
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() => setProdVideoUrls([...prodVideoUrls, ''])}
                        className="text-[11px] font-bold text-gold-300 hover:text-gold-200"
                      >
                        + إضافة فيديو آخر
                      </button>
                    </div>

                    {prodVideoUrl && (
                      <div className="text-[10px] text-gold-400 font-bold flex items-center gap-1.5 bg-gold-950/20 p-2 rounded-lg border border-gold-500/20 mt-1 animate-fade-in">
                        <span>✓ تم تجهيز الفيديو بنجاح وجاهز للنشر!</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Quantity Bundles Configuration (عروض وباقات الكميات المخصصة) */}
              <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-gold-400 flex items-center gap-1.5">
                    📦 عروض الكميات والتوفير (مثال: قطعتين بسعر خاص)
                  </label>
                  <button
                    type="button"
                    onClick={handleAddBundle}
                    className="px-2.5 py-1 bg-gold-500 hover:bg-gold-400 text-gold-950 font-black rounded-lg text-xs flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> إضافة باقة عرض جديدة (+)
                  </button>
                </div>

                <p className="text-[10px] text-slate-400">
                  قم بإنشاء عروض تشجع الزوار على الشراء بكميات أكبر (مثال: قطعة بـ 150 درهم، قطعتين بـ 250 درهم لزيادة التوفير).
                </p>

                <div className="space-y-3">
                  {bundles.map((bundle, idx) => (
                    <div key={idx} className="p-3 bg-slate-900/60 rounded-xl border border-slate-800/80 space-y-2 relative text-right">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-black text-gold-400">العرض #{idx + 1}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveBundle(idx)}
                          className="text-rose-400 hover:text-rose-300 text-xs font-bold flex items-center gap-0.5 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" /> حذف هذا العرض
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 text-right">
                        {/* Quantity */}
                        <div className="sm:col-span-3">
                          <label className="block text-[9px] font-bold text-slate-400 mb-1 text-right">الكمية (عدد القطع):</label>
                          <input
                            type="number"
                            min="1"
                            value={bundle.quantity}
                            onChange={(e) => handleUpdateBundle(idx, 'quantity', e.target.value)}
                            className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white text-center font-bold"
                          />
                        </div>

                        {/* Label */}
                        <div className="sm:col-span-5">
                          <label className="block text-[9px] font-bold text-slate-400 mb-1 text-right">اسم العرض (الاسم المعروض للزبون):</label>
                          <input
                            type="text"
                            required
                            value={bundle.label}
                            onChange={(e) => handleUpdateBundle(idx, 'label', e.target.value)}
                            placeholder="مثال: قطعة واحدة / قطعتين (الأكثر طلباً)"
                            className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white text-right"
                          />
                        </div>

                        {/* Total Price */}
                        <div className="sm:col-span-4">
                          <label className="block text-[9px] font-bold text-slate-400 mb-1 text-right">السعر الإجمالي للعرض (د.م.):</label>
                          <input
                            type="number"
                            required
                            min="1"
                            value={bundle.totalPrice || ''}
                            onChange={(e) => handleUpdateBundle(idx, 'totalPrice', e.target.value)}
                            placeholder="مثال: 250"
                            className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-gold-400 text-center font-extrabold"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                  
                  {bundles.length === 0 && (
                    <div className="text-center py-6 border border-dashed border-slate-800 rounded-xl">
                      <p className="text-[11px] text-slate-500">لم تقم بإضافة أي عروض كميات لهذا المنتج بعد.</p>
                      <p className="text-[10px] text-slate-600 mt-1">سيتم استخدام السعر الافتراضي مع عداد الكميات التلقائي.</p>
                    </div>
                  )}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-medium text-slate-300">شارة العرض (Badge)</label>
                  <button
                    type="button"
                    onClick={() => handleGenerateProductCopy('badge')}
                    disabled={generatingCopyField !== null}
                    className="px-2.5 py-1 bg-gold-500/10 hover:bg-gold-500/20 text-gold-300 disabled:text-slate-500 disabled:bg-slate-800 rounded-lg text-[11px] font-bold transition whitespace-nowrap"
                  >
                    {generatingCopyField === 'badge' ? 'جاري العمل...' : prodBadge.trim() ? '✨ تحسين الشارة' : '✨ توليد الشارة'}
                  </button>
                </div>
                <input
                  type="text"
                  value={prodBadge}
                  onChange={(e) => setProdBadge(e.target.value)}
                  placeholder="مثال: 🔥 تخفيض 50% لفترة محدودة"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-slate-100 focus:border-gold-500 focus:outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-medium text-slate-300">العنوان الرئيسي لصفحة الهبوط (Headline)</label>
                  <button
                    type="button"
                    onClick={() => handleGenerateProductCopy('headline')}
                    disabled={generatingCopyField !== null}
                    className="px-2.5 py-1 bg-gold-500/10 hover:bg-gold-500/20 text-gold-300 disabled:text-slate-500 disabled:bg-slate-800 rounded-lg text-[11px] font-bold transition whitespace-nowrap"
                  >
                    {generatingCopyField === 'headline' ? 'جاري العمل...' : heroHeadline.trim() ? '✨ تحسين العنوان' : '✨ توليد العنوان'}
                  </button>
                </div>
                <input
                  type="text"
                  value={heroHeadline}
                  onChange={(e) => setHeroHeadline(e.target.value)}
                  placeholder="مثال: اطلب الآن واحصل على توصيل مجاني والدفع عند الاستلام"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-slate-100 focus:border-gold-500 focus:outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-medium text-slate-300">تفاصيل ومميزات المنتج (الوصف والمميزات في حقل واحد)</label>
                  <button
                    type="button"
                    onClick={() => handleGenerateProductCopy('description')}
                    disabled={generatingCopyField !== null}
                    className="px-2.5 py-1 bg-gold-500/10 hover:bg-gold-500/20 text-gold-300 disabled:text-slate-500 disabled:bg-slate-800 rounded-lg text-[11px] font-bold transition"
                  >
                    {generatingCopyField === 'description' ? 'جاري العمل...' : prodDesc.trim() ? '✨ تحسين التفاصيل' : '✨ توليد التفاصيل'}
                  </button>
                </div>
                <textarea
                  rows={12}
                  value={prodDesc}
                  onChange={(e) => setProdDesc(e.target.value)}
                  placeholder={'مقدمة جذابة من جملتين عن المنتج...\n\n📦 المحتويات والمواصفات:\n1. المقاس أو السعة\n2. المادة أو القوة\n3. محتويات العلبة أو طريقة الاستخدام\n\n✨ المميزات:\n✅ ميزة أولى\n✅ ميزة ثانية\n\nاطلب الآن قبل نفاد الكمية!'}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-slate-100 focus:border-gold-500 focus:outline-none"
                />
                <p className="mt-1 text-[10px] text-slate-500">
                  اكتب هنا كل شيء في بلاصة وحدة: مقدمة تسويقية، المحتويات والمواصفات، والمميزات (ابدا كل ميزة بـ ✅).
                  هاد النص الموحّد هو اللي غادي يظهر للزبون في صفحة المنتج تحت &quot;تفاصيل ومميزات المنتج&quot;.
                  اضغط &quot;توليد التفاصيل&quot; باش ينظّم ليك الذكاء الاصطناعي هاد المعلومات في نفس الشكل.
                </p>
              </div>

              {/* Custom HTML Upload or Paste */}
              <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 space-y-3">
                <label className="block text-xs font-bold text-gold-400">
                  ⚡ رفع ملف HTML جاهز أو لصق كود HTML (اختياري)
                </label>
                <div>
                  <input
                    type="file"
                    accept=".html,.htm"
                    onChange={handleFileUpload}
                    className="w-full text-xs text-slate-400 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-gold-500 file:text-gold-950 hover:file:bg-gold-400 cursor-pointer"
                  />
                </div>
                <div>
                  <textarea
                    rows={3}
                    value={customHtml}
                    onChange={(e) => setCustomHtml(e.target.value)}
                    placeholder="أو الصق كود HTML هنا مباشرة..."
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl p-3 text-xs text-slate-200 font-mono focus:border-gold-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => { setIsAddModalOpen(false); setEditingProduct(null); }}
                  className="px-4 py-2 bg-slate-800 text-slate-300 hover:bg-slate-700 rounded-xl text-xs font-medium transition"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 bg-gold-500 hover:bg-gold-400 text-gold-950 font-bold rounded-xl text-xs transition shadow-lg shadow-gold-500/20 flex items-center gap-2 cursor-pointer"
                >
                  <span>{editingProduct ? 'تحديث المنتج في القائمة' : '➕ إضافة إلى قائمة المتجر'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manage & Delete Modal with Checkboxes, Edit & Export/Import */}
      {isManageModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in" dir="rtl">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-2xl w-full p-6 shadow-2xl space-y-6 text-slate-100 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <h3 className="text-lg font-bold text-gold-400 flex items-center gap-2">
                <Package className="w-5 h-5" />
                إدارة وتعديل وحذف منتجات المتجر ({storeProducts.length})
              </h3>
              <button
                onClick={() => setIsManageModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Bulk actions & Export/Import bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-950 p-3 rounded-xl border border-slate-800">
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  onClick={handleSelectAll}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold rounded-lg transition border border-slate-700"
                >
                  {selectedProductIds.length === storeProducts.length && storeProducts.length > 0 ? 'إلغاء تحديد الكل' : 'تحديد الكل'}
                </button>
                
                {selectedProductIds.length > 0 && (
                  <button
                    onClick={handleDeleteSelected}
                    className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold rounded-lg transition flex items-center gap-1 shadow"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    حذف المحدد ({selectedProductIds.length})
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  onClick={handleExportJson}
                  className="px-3 py-1.5 bg-gold-500 hover:bg-gold-400 text-gold-950 text-xs font-bold rounded-lg transition flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" /> تصدير JSON
                </button>

                <label className="px-3 py-1.5 bg-gold-500 hover:bg-gold-400 text-gold-950 text-xs font-bold rounded-lg transition flex items-center gap-1 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" /> استيراد
                  <input type="file" accept=".json" onChange={handleImportJson} className="hidden" />
                </label>
              </div>
            </div>

            <div className="space-y-3">
              {storeProducts.length === 0 ? (
                <p className="text-center text-slate-500 py-8">لا توجد منتجات حالياً في المتجر.</p>
              ) : (
                storeProducts.map((prod) => {
                  const isSelected = selectedProductIds.includes(prod.id);
                  return (
                    <div
                      key={prod.id}
                      className={`border rounded-2xl p-3 flex items-center justify-between gap-4 transition ${
                        isSelected ? 'bg-slate-950 border-gold-500 ring-1 ring-gold-500/30' : 'bg-slate-950 border-slate-800'
                      }`}
                    >
                      <div className="flex items-center gap-3 overflow-hidden">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => handleToggleSelectProduct(prod.id)}
                          className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-gold-500 focus:ring-gold-500 cursor-pointer shrink-0"
                        />
                        <img src={prod.image} alt={prod.title} className="w-12 h-12 rounded-xl object-cover shrink-0 border border-slate-800" referrerPolicy="no-referrer" />
                        <div className="overflow-hidden">
                          <h4 className="text-xs font-bold text-white truncate">{prod.title}</h4>
                          <div className="text-xs text-gold-400 font-semibold mt-0.5">{prod.price} د.م.</div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          onClick={() => {
                            setIsManageModalOpen(false);
                            onNavigate('landing-detail', prod.id);
                          }}
                          className="px-2.5 py-1.5 bg-gold-500 hover:bg-gold-400 text-gold-950 rounded-lg text-xs font-semibold transition"
                        >
                          معاينة
                        </button>
                        
                        <button
                          onClick={() => {
                            setIsManageModalOpen(false);
                            handleOpenEdit(prod);
                          }}
                          className="px-2.5 py-1.5 bg-gold-500/10 hover:bg-gold-500/20 text-gold-400 rounded-lg text-xs font-semibold transition border border-gold-500/20 flex items-center gap-1"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          تعديل
                        </button>

                        <button
                          onClick={() => handleDeleteProduct(prod.id)}
                          className="p-1.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 rounded-lg transition border border-rose-500/20"
                          title="حذف المنتج"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="flex justify-end pt-4 border-t border-slate-800">
              <button
                onClick={() => setIsManageModalOpen(false)}
                className="px-5 py-2 bg-slate-800 text-slate-300 hover:bg-slate-700 rounded-xl text-xs font-medium transition"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Custom Confirmation Modals inside LandingPageAdminBar */}
      {isBulkDeleteConfirmOpen && (
        <div className="fixed inset-0 z-55 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm animate-fadeIn" dir="rtl">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-5 text-right text-slate-100">
            <div className="w-14 h-14 bg-rose-500/10 text-rose-500 rounded-2xl flex items-center justify-center mx-auto">
              <Trash2 className="w-7 h-7" />
            </div>
            <div className="space-y-2 text-center">
              <h4 className="text-xl font-bold text-white">تأكيد الحذف الجماعي</h4>
              <p className="text-sm text-slate-400">
                هل أنت متأكد من رغبتك في حذف <span className="text-rose-400 font-extrabold">{selectedProductIds.length}</span> منتجات محددة نهائياً من المتجر؟
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                onClick={() => setIsBulkDeleteConfirmOpen(false)}
                className="py-3 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold rounded-xl transition cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={confirmBulkDelete}
                className="py-3 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-xl transition shadow-lg shadow-rose-600/20 cursor-pointer"
              >
                نعم، احذف المحدد 🗑️
              </button>
            </div>
          </div>
        </div>
      )}

      {productToDeleteId && (
        <div className="fixed inset-0 z-55 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm animate-fadeIn" dir="rtl">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-5 text-right text-slate-100">
            <div className="w-14 h-14 bg-rose-500/10 text-rose-500 rounded-2xl flex items-center justify-center mx-auto">
              <Trash2 className="w-7 h-7" />
            </div>
            <div className="space-y-2 text-center">
              <h4 className="text-xl font-bold text-white">تأكيد حذف المنتج</h4>
              <p className="text-sm text-slate-400">
                هل أنت متأكد من حذف هذا المنتج نهائياً من المتجر؟ لا يمكن التراجع عن هذا الإجراء لاحقاً.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                onClick={() => setProductToDeleteId(null)}
                className="py-3 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold rounded-xl transition cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={confirmSingleDelete}
                className="py-3 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-xl transition shadow-lg shadow-rose-600/20 cursor-pointer"
              >
                نعم، احذف المنتج 🗑️
              </button>
            </div>
          </div>
        </div>
      )}

    </>
  );
};
