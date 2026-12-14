import React, { useState, useEffect } from 'react';
import { Product, ViewMode } from '../types';
import { getSavedProducts, deleteProduct, deleteProducts, resetProducts, saveCustomProduct, updateProduct, exportProductsJson, importProductsJson } from '../utils/productStorage';
import { Plus, Trash2, ArrowRight, Eye, Sparkles, ShieldCheck, CheckCircle, Package, RefreshCcw, Image as ImageIcon, Edit3, X, Download, Upload, ChevronRight, GripVertical, ArrowUp, ArrowDown } from 'lucide-react';
import { storeVideoBlob } from '../utils/videoDb';

interface LandingPagesAdminViewProps {
  onNavigate: (view: ViewMode, productId?: string) => void;
}

export const LandingPagesAdminView: React.FC<LandingPagesAdminViewProps> = ({ onNavigate }) => {
  const [storeProducts, setStoreProducts] = useState<Product[]>([]);
  const [isAddingProduct, setIsAddingProduct] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [successMsg, setSuccessMsg] = useState('');
  const [productToDeleteId, setProductToDeleteId] = useState<string | null>(null);
  const [isBulkDeleteConfirmOpen, setIsBulkDeleteConfirmOpen] = useState(false);

  // Product & Landing Page Form state (Add / Edit)
  const [prodTitle, setProdTitle] = useState('');
  const [prodDesc, setProdDesc] = useState('');
  const [prodPrice, setProdPrice] = useState('199');
  const [prodOldPrice, setProdOldPrice] = useState('399');
  const [prodImage, setProdImage] = useState('');
  const [prodUrl, setProdUrl] = useState('');
  const [secondaryImages, setSecondaryImages] = useState<string[]>(['']);
  const [prodBadge, setProdBadge] = useState('🔥 عرض محدود - توصيل مجاني');
  const [heroHeadline, setHeroHeadline] = useState('');
  const [heroSubtext, setHeroSubtext] = useState('');
  const [prodVideoUrl, setProdVideoUrl] = useState('');
  const [prodAdditionalVideoUrls, setProdAdditionalVideoUrls] = useState<string[]>([]);
  const [homeMediaType, setHomeMediaType] = useState<'image' | 'video'>('image');
  const [manualVideoUploading, setManualVideoUploading] = useState(false);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);

  useEffect(() => {
    refreshData();
  }, []);

  const refreshData = () => {
    const prods = getSavedProducts();
    setStoreProducts(prods);
    setSelectedProductIds([]);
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
    setSecondaryImages(secondaryImages.filter((_, i) => i !== index));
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

  const handleOpenEdit = (product: Product) => {
    setEditingProduct(product);
    setProdTitle(product.title);
    setProdDesc(product.description || '');
    setProdPrice(String(product.price));
    setProdOldPrice(product.oldPrice ? String(product.oldPrice) : '');
    setProdImage(product.image);
    setProdUrl(product.productUrl || '');
    setSecondaryImages(product.images && product.images.length > 0 ? [...product.images] : ['']);
    setProdBadge(product.badge || '🔥 عرض محدود - توصيل مجاني');
    setHeroHeadline(product.heroHeadline || product.title);
    setHeroSubtext(product.heroSubtext || product.description || '');
    const productVideoUrls = [...new Set([product.videoUrl, ...(product.videoUrls || [])].filter((url): url is string => Boolean(url)))];
    setProdVideoUrl(productVideoUrls[0] || '');
    setProdAdditionalVideoUrls(productVideoUrls.slice(1));
    setHomeMediaType(product.homeMediaTypeSelected
      ? product.homeMediaType || 'image'
      : productVideoUrls.length > 0 ? 'video' : 'image');
    setIsAddingProduct(false);
  };

  const handleSaveProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!prodTitle || !prodPrice) return;

    const validImages = secondaryImages.filter(url => url.trim() !== '');
    const validVideoUrls = [...new Set([prodVideoUrl.trim(), ...prodAdditionalVideoUrls.map(url => url.trim())].filter(Boolean))];

    if (editingProduct) {
      const updatedProd: Product = {
        ...editingProduct,
        title: prodTitle,
        description: prodDesc,
        price: Number(prodPrice),
        oldPrice: prodOldPrice ? Number(prodOldPrice) : undefined,
        image: prodImage,
        productUrl: prodUrl.trim() || undefined,
        images: validImages,
        badge: prodBadge,
        heroHeadline: heroHeadline || prodTitle,
        heroSubtext: heroSubtext || prodDesc,
        videoUrl: validVideoUrls[0],
        videoUrls: validVideoUrls,
        homeMediaType,
        homeMediaTypeSelected: true,
      };
      updateProduct(updatedProd);
      setEditingProduct(null);
      setSuccessMsg('تم تعديل وتحديث معلومات المنتج بنجاح!');
    } else {
      saveCustomProduct({
        title: prodTitle,
        description: prodDesc || 'منتج أصلي عالي الجودة متوفر مع الدفع عند الاستلام في المغرب.',
        price: Number(prodPrice),
        oldPrice: prodOldPrice ? Number(prodOldPrice) : undefined,
        image: prodImage,
        productUrl: prodUrl.trim() || undefined,
        images: validImages,
        badge: prodBadge,
        heroHeadline: heroHeadline || prodTitle,
        heroSubtext: heroSubtext || prodDesc || 'اطلب الآن والدفع عند الاستلام مع التوصيل إلى مختلف مدن المغرب.',
        videoUrl: validVideoUrls[0],
        videoUrls: validVideoUrls,
        homeMediaType,
        homeMediaTypeSelected: true,
        stockStatus: 'in_stock',
        category: 'عام',
        features: ['توصيل سريع مجاني', 'ضمان الجودة والاستبدال', 'دفع عند الاستلام'],
        specs: { 'البلد': 'المغرب', 'الجودة': 'أصلية 100%' }
      });
      setIsAddingProduct(false);
      setSuccessMsg('تمت إضافة المنتج بنجاح إلى المتجر!');
    }

    refreshData();
    setProdTitle('');
    setProdDesc('');
    setHeroHeadline('');
    setHeroSubtext('');
    setProdUrl('');
    setSecondaryImages(['']);
    setProdVideoUrl('');
    setProdAdditionalVideoUrls([]);
    setHomeMediaType('image');
    setTimeout(() => setSuccessMsg(''), 4000);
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

  const confirmBulkDelete = () => {
    deleteProducts(selectedProductIds);
    refreshData();
    setSelectedProductIds([]);
    setIsBulkDeleteConfirmOpen(false);
    setSuccessMsg(`تم حذف المنتجات المحددة بنجاح.`);
    setTimeout(() => setSuccessMsg(''), 4000);
  };

  const handleDeleteProduct = (id: string) => {
    setProductToDeleteId(id);
  };

  const confirmSingleDelete = () => {
    if (!productToDeleteId) return;
    deleteProduct(productToDeleteId);
    refreshData();
    setProductToDeleteId(null);
    setSuccessMsg('تم حذف المنتج بنجاح.');
    setTimeout(() => setSuccessMsg(''), 4000);
  };

  const handleResetProducts = () => {
    resetProducts();
    refreshData();
    setSuccessMsg('تمت استعادة منتجات المتجر الافتراضية بنجاح.');
    setTimeout(() => setSuccessMsg(''), 4000);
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
          refreshData();
          setSuccessMsg('تم استيراد المنتجات بنجاح!');
          setTimeout(() => setSuccessMsg(''), 4000);
        }
      };
      reader.readAsText(file);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 sm:p-8 font-sans" dir="rtl">
      <div className="max-w-6xl mx-auto space-y-8">
        
        {/* Top bar */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-slate-800 pb-6">
          <div>
            <div className="flex items-center gap-2 text-gold-400 font-medium text-sm mb-1">
              <ShieldCheck className="w-4 h-4" />
              <span>لوحة تحكم المشرف (إدارة وتعديل وحذف منتجات المتجر)</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white flex items-center gap-3">
              <Package className="w-8 h-8 text-gold-500" />
              إدارة منتجات المتجر وصفحات الهبوط ({storeProducts.length})
            </h1>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => onNavigate('admin-orders')}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-sm font-medium transition flex items-center gap-2 border border-slate-700"
            >
              <ArrowRight className="w-4 h-4" />
              لوحة طلبات المتجر
            </button>
            <button
              onClick={() => onNavigate('home')}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-sm font-medium transition border border-slate-700"
            >
              الرئيسية
            </button>
          </div>
        </div>

        {successMsg && (
          <div className="bg-gold-950/80 border border-gold-500/50 text-gold-200 px-4 py-3 rounded-xl flex items-center gap-3 shadow-lg animate-fade-in">
            <CheckCircle className="w-5 h-5 text-gold-400 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Actions Bar (Select All, Bulk Delete, Add, Export/Import, Reset) */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-900 p-4 rounded-2xl border border-slate-800">
          <div className="flex items-center gap-3 flex-wrap">
            <button
              onClick={handleSelectAll}
              className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold rounded-xl transition border border-slate-700"
            >
              {selectedProductIds.length === storeProducts.length && storeProducts.length > 0 ? 'إلغاء تحديد الكل' : 'تحديد الكل'}
            </button>
            {selectedProductIds.length > 0 && (
              <button
                onClick={handleDeleteSelected}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold rounded-xl transition flex items-center gap-1.5 shadow-lg shadow-rose-600/20"
              >
                <Trash2 className="w-4 h-4" />
                حذف المنتجات المحددة ({selectedProductIds.length})
              </button>
            )}

            <button
              onClick={handleExportJson}
              className="px-3.5 py-2 bg-gold-500 hover:bg-gold-400 text-gold-950 text-xs font-bold rounded-xl transition flex items-center gap-1.5"
              title="تصدير جميع المنتجات إلى ملف JSON لحفظها ودعم النشر"
            >
              <Download className="w-4 h-4" />
              تصدير المنتجات (JSON)
            </button>

            <label className="px-3.5 py-2 bg-gold-500 hover:bg-gold-400 text-gold-950 text-xs font-bold rounded-xl transition flex items-center gap-1.5 cursor-pointer shadow">
              <Upload className="w-4 h-4" />
              استيراد المنتجات
              <input type="file" accept=".json" onChange={handleImportJson} className="hidden" />
            </label>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <button
              onClick={() => {
                setEditingProduct(null);
                setIsAddingProduct(!isAddingProduct);
                setProdTitle('');
                setProdDesc('');
                setHeroHeadline('');
                setHeroSubtext('');
                setProdImage('');
                setProdUrl('');
                setSecondaryImages(['']);
                setProdVideoUrl('');
                setProdAdditionalVideoUrls([]);
                setHomeMediaType('image');
              }}
              className="px-5 py-2.5 bg-gold-500 hover:bg-gold-400 text-gold-950 font-bold rounded-xl shadow-lg shadow-gold-500/20 transition flex items-center gap-2 text-sm"
            >
              <Plus className="w-5 h-5" />
              {isAddingProduct ? 'إلغاء' : 'إضافة منتج / لاندينغ باج جديدة'}
            </button>
            <button
              onClick={handleResetProducts}
              className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-sm font-medium transition flex items-center gap-2 border border-slate-700"
            >
              <RefreshCcw className="w-4 h-4 text-gold-400" />
              استعادة الافتراضية
            </button>
          </div>
        </div>

        {/* Add / Edit Product Modal or Form */}
        {(isAddingProduct || editingProduct) && (
          <form onSubmit={handleSaveProduct} className="bg-slate-900 border-2 border-gold-500/50 rounded-2xl p-6 shadow-2xl space-y-6">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-lg font-bold text-gold-400 flex items-center gap-2">
                <Sparkles className="w-5 h-5" />
                {editingProduct ? `تعديل معلومات المنتج: ${editingProduct.title}` : 'إضافة منتج جديد مع صفحة هبوط مدمجة'}
              </h3>
              <button
                type="button"
                onClick={() => { setIsAddingProduct(false); setEditingProduct(null); }}
                className="text-slate-400 hover:text-white p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-2">عنوان المنتج / صفحة الهبوط *</label>
                <input
                  type="text"
                  required
                  value={prodTitle}
                  onChange={(e) => {
                    setProdTitle(e.target.value);
                    if (!heroHeadline) setHeroHeadline(e.target.value);
                  }}
                  placeholder="مثال: ساعة ذكية رياضية Ultra"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-slate-100 focus:outline-none focus:border-gold-500 text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-300 mb-2">رابط الصورة الرئيسية (Main Image URL) *</label>
                <input
                  type="url"
                  required
                  value={prodImage}
                  onChange={(e) => setProdImage(e.target.value)}
                  placeholder="أدخل رابط صورة المنتج الحقيقية (https://...)"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-slate-100 focus:outline-none focus:border-gold-500 text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-300 mb-2">رابط المنتج لدى المورد (اختياري)</label>
                <input
                  type="url"
                  value={prodUrl}
                  onChange={(e) => setProdUrl(e.target.value)}
                  placeholder="https://..."
                  dir="ltr"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-slate-100 focus:outline-none focus:border-gold-500 text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-300 mb-2">السعر الحالي (بالدرهم) *</label>
                <input
                  type="number"
                  required
                  value={prodPrice}
                  onChange={(e) => setProdPrice(e.target.value)}
                  placeholder="199"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-slate-100 focus:outline-none focus:border-gold-500 text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-300 mb-2">السعر القديم / قبل التخفيض (اختياري)</label>
                <input
                  type="number"
                  value={prodOldPrice}
                  onChange={(e) => setProdOldPrice(e.target.value)}
                  placeholder="399"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-slate-100 focus:outline-none focus:border-gold-500 text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-300 mb-2">شارة العرض (Badge)</label>
                <input
                  type="text"
                  value={prodBadge}
                  onChange={(e) => setProdBadge(e.target.value)}
                  placeholder="🔥 عرض خاص - توصيل مجاني"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-slate-100 focus:outline-none focus:border-gold-500 text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-300 mb-2">العنوان الرئيسي لصفحة الهبوط (Hero Headline)</label>
                <input
                  type="text"
                  value={heroHeadline}
                  onChange={(e) => setHeroHeadline(e.target.value)}
                  placeholder="مثال: امتلك المنتج الأكثر طلباً..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-slate-100 focus:outline-none focus:border-gold-500 text-sm"
                />
              </div>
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
                    className="px-3 py-1.5 bg-gold-500 hover:bg-gold-400 text-gold-950 font-black rounded-xl text-xs flex items-center gap-1 shadow transition"
                  >
                    <Plus className="w-3.5 h-3.5" /> إضافة صورة فرعية (+)
                  </button>
                  
                  <input
                    type="file"
                    accept="video/*"
                    id="manual-video-upload"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        setManualVideoUploading(true);
                        try {
                          const videoId = `video-${Date.now()}`;
                          const dbUrl = await storeVideoBlob(videoId, file);
                          setProdVideoUrl(dbUrl);
                          setHomeMediaType('video');
                        } catch (err) {
                          alert('حدث خطأ أثناء حفظ الفيديو في الذاكرة المخصصة للمتصفح');
                        } finally {
                          setManualVideoUploading(false);
                        }
                      }
                    }}
                  />
                  <label
                    htmlFor="manual-video-upload"
                    className="px-3 py-1.5 bg-gold-500 hover:bg-gold-400 text-gold-950 font-black rounded-xl text-xs flex items-center gap-1.5 cursor-pointer transition select-none shadow"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {manualVideoUploading ? 'جاري التحويل...' : 'تحميل فيديو ترويجي 📤'}
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Secondary Images List */}
                <div className="space-y-2">
                  <span className="block text-[11px] font-bold text-slate-400">روابط الصور الفرعية المضافة:</span>
                  <div className="space-y-2 max-h-[180px] overflow-y-auto pr-1">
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
                        className={`flex items-center gap-1.5 p-1 rounded-xl transition-all ${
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
                          type="url"
                          value={imgUrl}
                          onChange={(e) => handleUpdateSecondaryImage(idx, e.target.value)}
                          placeholder={`رابط الصورة الفرعية رقم ${idx + 1} (https://...)`}
                          className="flex-1 bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:border-gold-500 focus:outline-none font-mono"
                        />
                        {secondaryImages.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveSecondaryImage(idx)}
                            className="p-2 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 rounded-xl border border-rose-500/20 transition shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Video Link Input & Status */}
                <div className="space-y-2 border-t md:border-t-0 md:border-r border-slate-800/80 pt-3 md:pt-0 md:pr-4">
                  <span className="block text-[11px] font-bold text-slate-400">رابط الفيديو الترويجي (MP4 أو يوتيوب):</span>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={prodVideoUrl}
                      onChange={(e) => {
                        setProdVideoUrl(e.target.value);
                        if (e.target.value.trim()) setHomeMediaType('video');
                      }}
                      placeholder="https://... رابط فيديو MP4 مباشر أو يوتيوب"
                      className="flex-1 bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-gold-500 font-mono"
                    />
                    {prodVideoUrl && (
                      <button
                        type="button"
                        onClick={() => setProdVideoUrl('')}
                        className="px-3 py-2 bg-red-600/10 hover:bg-red-600/20 text-red-400 border border-red-500/20 rounded-xl text-xs font-bold transition"
                      >
                        حذف
                      </button>
                    )}
                  </div>

                  <div className="space-y-2">
                    {prodAdditionalVideoUrls.map((videoUrl, index) => (
                      <div key={index} className="flex gap-2">
                        <input
                          type="url"
                          value={videoUrl}
                          onChange={(e) => {
                            const updated = [...prodAdditionalVideoUrls];
                            updated[index] = e.target.value;
                            setProdAdditionalVideoUrls(updated);
                            if (e.target.value.trim()) setHomeMediaType('video');
                          }}
                          placeholder={`رابط الفيديو الإضافي ${index + 1}`}
                          className="flex-1 bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-gold-500 font-mono"
                        />
                        <button
                          type="button"
                          onClick={() => setProdAdditionalVideoUrls(prodAdditionalVideoUrls.filter((_, videoIndex) => videoIndex !== index))}
                          className="px-3 py-2 bg-red-600/10 hover:bg-red-600/20 text-red-400 border border-red-500/20 rounded-xl text-xs font-bold transition"
                        >
                          حذف
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => setProdAdditionalVideoUrls([...prodAdditionalVideoUrls, ''])}
                      className="text-[11px] font-bold text-gold-300 hover:text-gold-200"
                    >
                      + إضافة فيديو آخر
                    </button>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">المعروض في بطاقة المنتج بالرئيسية</label>
                    <select
                      value={homeMediaType}
                      onChange={(e) => setHomeMediaType(e.target.value as 'image' | 'video')}
                      className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-gold-500"
                    >
                      <option value="image">صورة المنتج</option>
                      <option value="video" disabled={!prodVideoUrl.trim() && !prodAdditionalVideoUrls.some(url => url.trim())}>فيديو المنتج</option>
                    </select>
                  </div>

                  {prodVideoUrl && (
                    <div className="text-[10px] text-gold-400 font-bold flex items-center gap-1.5 bg-gold-950/20 p-2 rounded-lg border border-gold-500/20 mt-1 animate-fade-in">
                      <span>✓ تم تجهيز الفيديو بنجاح وجاهز للنشر!</span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2">وصف المنتج / تفاصيل صفحة الهبوط</label>
              <textarea
                rows={3}
                value={prodDesc}
                onChange={(e) => {
                  setProdDesc(e.target.value);
                  if (!heroSubtext) setHeroSubtext(e.target.value);
                }}
                placeholder="اكتب تفاصيل المنتج ومميزاته التي ستظهر في المتجر وصفحة الهبوط..."
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-slate-100 focus:outline-none focus:border-gold-500 text-sm"
              />
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => { setIsAddingProduct(false); setEditingProduct(null); }}
                className="px-5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-medium text-sm transition"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="px-6 py-2.5 bg-gold-500 hover:bg-gold-400 text-gold-950 font-bold rounded-xl text-sm transition shadow-lg shadow-gold-500/20"
              >
                {editingProduct ? 'حفظ التعديلات' : 'حفظ ونشر المنتج في المتجر'}
              </button>
            </div>
          </form>
        )}

        {/* Products Grid with Checkboxes and Edit/Delete buttons */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {storeProducts.map((product) => {
            const isSelected = selectedProductIds.includes(product.id);
            return (
              <div
                key={product.id}
                className={`bg-slate-900 border rounded-2xl p-5 flex flex-col justify-between transition shadow-xl relative ${
                  isSelected ? 'border-gold-500 ring-2 ring-gold-500/30 bg-slate-900/90' : 'border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="absolute top-4 right-4 z-10 flex items-center">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => handleToggleSelectProduct(product.id)}
                    className="w-5 h-5 rounded border-slate-700 bg-slate-950 text-gold-500 focus:ring-gold-500 cursor-pointer shadow"
                    title="تحديد للحذف الجماعي"
                  />
                </div>

                <div className="space-y-3">
                  <div className="relative aspect-video rounded-xl overflow-hidden bg-slate-950 border border-slate-800">
                    <img src={product.image} alt={product.title} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                    {product.badge && (
                      <span className="absolute bottom-2 right-2 text-[10px] bg-gold-500 text-gold-950 font-bold px-2 py-0.5 rounded-md shadow">
                        {product.badge}
                      </span>
                    )}
                  </div>

                  <div>
                    <h3 className="text-base font-bold text-white line-clamp-1">{product.title}</h3>
                    <p className="text-xs text-slate-400 line-clamp-2 mt-1">{product.description}</p>
                  </div>

                  <div className="flex items-center justify-between pt-2">
                    <div>
                      <span className="text-lg font-black text-gold-400">{product.price} د.م.</span>
                      {product.oldPrice && (
                        <span className="text-xs text-slate-500 line-through mr-2">{product.oldPrice} د.م.</span>
                      )}
                    </div>
                    <span className="text-[10px] text-gold-400 bg-gold-500/10 px-2 py-0.5 rounded-full border border-gold-500/20">
                      متوفر {product.images && product.images.length > 0 ? `(${product.images.length + 1} صور)` : ''}
                    </span>
                  </div>
                </div>

                <div className="pt-4 mt-4 border-t border-slate-800 flex items-center justify-between gap-2">
                  <button
                    onClick={() => onNavigate('landing-detail', product.id)}
                    className="px-3 py-2 bg-gold-500 hover:bg-gold-400 text-gold-950 rounded-xl transition text-xs font-semibold flex items-center gap-1 shadow"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    معاينة
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => handleOpenEdit(product)}
                      className="px-3 py-1.5 bg-gold-500/10 hover:bg-gold-500/20 text-gold-400 rounded-xl transition border border-gold-500/20 text-xs font-semibold flex items-center gap-1"
                      title="تعديل المنتج"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      تعديل
                    </button>

                    <button
                      onClick={() => handleDeleteProduct(product.id)}
                      className="px-3 py-1.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 rounded-xl transition border border-rose-500/20 text-xs font-semibold flex items-center gap-1"
                      title="حذف المنتج"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      حذف
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {storeProducts.length === 0 && (
          <div className="text-center py-16 bg-slate-900/50 rounded-3xl border border-slate-800">
            <Package className="w-12 h-12 text-slate-600 mx-auto mb-3" />
            <p className="text-slate-400 text-sm">لا توجد منتجات في المتجر حالياً.</p>
            <button
              onClick={handleResetProducts}
              className="mt-4 px-4 py-2 bg-gold-500 text-gold-950 font-bold text-xs rounded-xl"
            >
              استعادة المنتجات الافتراضية
            </button>
          </div>
        )}

        {/* Custom Confirmation Modals */}
        {isBulkDeleteConfirmOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fadeIn">
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-5 text-right">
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
                  className="py-3 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold rounded-xl transition"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  onClick={confirmBulkDelete}
                  className="py-3 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-xl transition shadow-lg shadow-rose-600/20"
                >
                  نعم، احذف المحدد 🗑️
                </button>
              </div>
            </div>
          </div>
        )}

        {productToDeleteId && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fadeIn">
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-5 text-right">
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
                  className="py-3 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold rounded-xl transition"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  onClick={confirmSingleDelete}
                  className="py-3 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-xl transition shadow-lg shadow-rose-600/20"
                >
                  نعم، احذف المنتج 🗑️
                </button>
              </div>
            </div>
          </div>
        )}


      </div>
    </div>
  );
};
