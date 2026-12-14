import React, { useEffect, useState } from 'react';
import { Zap } from 'lucide-react';
import { Product } from '../types';
import { getVideoBlobUrl } from '../utils/videoDb';
import { VideoPoster } from './VideoPoster';
import { getVideoPosterCandidates, isYouTubeUrl } from '../utils/videoPoster';

interface ProductCardProps {
  product: Product;
  onOrderClick: (product: Product) => void;
  showHomeMedia?: boolean;
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  onOrderClick,
  showHomeMedia = false,
}) => {
  const discountPercent = product.oldPrice
    ? Math.round(((product.oldPrice - product.price) / product.oldPrice) * 100)
    : 0;
  const homeVideoUrl = product.videoUrl || product.videoUrls?.[0] || '';
  const homeMediaType = product.homeMediaTypeSelected
    ? product.homeMediaType || 'image'
    : homeVideoUrl ? 'video' : 'image';
  const [resolvedHomeVideoUrl, setResolvedHomeVideoUrl] = useState<string | null>(null);
  const [homeVideoStarted, setHomeVideoStarted] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setResolvedHomeVideoUrl(null);
    setHomeVideoStarted(false);

    if (!showHomeMedia || homeMediaType !== 'video' || !homeVideoUrl) {
      return () => { cancelled = true; };
    }

    const resolveVideo = async () => {
      const url = homeVideoUrl.startsWith('blob-db:')
        ? await getVideoBlobUrl(homeVideoUrl)
        : homeVideoUrl;
      if (!cancelled) setResolvedHomeVideoUrl(url);
    };

    void resolveVideo();
    return () => { cancelled = true; };
  }, [showHomeMedia, homeMediaType, homeVideoUrl]);

  const isYouTubeVideo = isYouTubeUrl(homeVideoUrl);
  const youtubeId = homeVideoUrl.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/))([^&#?]+)/)?.[1];
  const youtubeEmbedUrl = youtubeId ? `https://www.youtube.com/embed/${youtubeId}?autoplay=1&mute=1&loop=1&playlist=${youtubeId}` : homeVideoUrl;
  const showHomeVideo = showHomeMedia && homeMediaType === 'video' && Boolean(homeVideoUrl);
  const posterSources = getVideoPosterCandidates({
    image: product.image,
    images: product.images
  });

  return (
    <div
      onClick={() => onOrderClick(product)}
      className="group flex h-full cursor-pointer flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm transition-all duration-300 hover:shadow-xl"
    >
      
      {/* Image & Badges */}
      <div className="relative aspect-square overflow-hidden bg-slate-100 lg:aspect-[4/3]">
        {showHomeVideo ? (
          homeVideoStarted && resolvedHomeVideoUrl ? (
            <div className="h-full w-full" onClick={(event) => event.stopPropagation()}>
              {isYouTubeVideo ? (
                <iframe
                  src={youtubeEmbedUrl}
                  title={`فيديو ${product.title}`}
                  allow="encrypted-media; picture-in-picture"
                  className="h-full w-full border-0"
                />
              ) : (
                <video
                  src={resolvedHomeVideoUrl}
                  controls
                  autoPlay
                  muted
                  playsInline
                  preload="none"
                  aria-label={`فيديو ${product.title}`}
                  className="h-full w-full object-cover object-center"
                />
              )}
            </div>
          ) : (
            <VideoPoster
              title={product.title}
              sources={posterSources}
              onPlay={() => setHomeVideoStarted(true)}
              variant="card"
            />
          )
        ) : (
          <img
            src={product.image}
            alt={product.title}
            className="h-full w-full object-cover object-center transition-transform duration-500 group-hover:scale-105"
            referrerPolicy="no-referrer"
          />
        )}
        {(discountPercent > 0 || product.isBestSeller) && (
          <div dir="ltr" className="absolute inset-x-2 top-2 flex items-start justify-between gap-1">
            {product.isBestSeller ? (
              <span dir="rtl" className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-gold-500 px-2 py-1 text-[10px] font-bold text-gold-950 shadow-sm sm:text-xs">
                <Zap className="h-3 w-3 fill-gold-950" /> الأكثر طلباً
              </span>
            ) : <span />}
            {discountPercent > 0 && (
              <span dir="rtl" className="shrink-0 whitespace-nowrap rounded-md bg-gold-500 px-2 py-1 text-[10px] font-bold text-gold-950 shadow-sm sm:text-xs">
                تخفيض -{discountPercent}%
              </span>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col p-2 sm:p-3 lg:p-2.5">
        <h3 className="mb-1 line-clamp-3 break-words text-xs font-bold leading-[1.3] text-slate-900 transition-colors group-hover:text-gold-700 sm:mb-2 sm:text-sm sm:leading-snug lg:line-clamp-2 lg:mb-1.5">
          {product.title}
        </h3>

        <div className="mt-auto">
          {/* Price */}
          <div className="mb-1 flex items-center justify-between gap-2 border-t border-slate-100 pt-1 whitespace-nowrap sm:mb-2 sm:pt-2 lg:mb-1.5 lg:pt-1.5">
            <span className="shrink-0 text-base font-black text-gold-700 sm:text-xl lg:text-lg">
              {product.price} <span className="text-xs font-bold sm:text-base lg:text-sm">د.م.</span>
            </span>
            {product.oldPrice && (
              <span className="shrink-0 text-sm font-extrabold text-slate-700 line-through decoration-gold-600 decoration-2 sm:text-base lg:text-sm">
                {product.oldPrice} د.م.
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onOrderClick(product);
            }}
            className="lux-cta flex h-9 w-full items-center justify-center gap-2 rounded-lg px-3 text-xs font-bold sm:h-10 sm:text-sm lg:h-9 lg:text-xs"
          >
            <Zap className="h-4 w-4 fill-current lg:h-3.5 lg:w-3.5" />
            اطلب الآن
          </button>
        </div>
      </div>
    </div>
  );
};
