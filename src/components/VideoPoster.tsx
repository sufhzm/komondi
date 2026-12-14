import React, { useEffect, useState } from 'react';
import { Play, Video } from 'lucide-react';

type PosterVariant = 'card' | 'hero' | 'thumb';

interface VideoPosterImageProps {
  sources: string[];
  alt?: string;
  className?: string;
  fit?: 'cover' | 'contain';
  /** Rendered when every candidate image fails to load. */
  fallback?: React.ReactNode;
}

/**
 * Renders the first poster candidate that loads, walking down the list on
 * error (custom poster -> YouTube maxres -> YouTube hq -> product image).
 */
export const VideoPosterImage: React.FC<VideoPosterImageProps> = ({
  sources,
  alt = '',
  className = 'h-full w-full',
  fit = 'cover',
  fallback = null,
}) => {
  const sourcesKey = sources.join('\n');
  const validSources = sources.filter(Boolean);
  const [failedCount, setFailedCount] = useState(0);

  useEffect(() => {
    setFailedCount(0);
  }, [sourcesKey]);

  const exhausted = validSources.length === 0 || failedCount >= validSources.length;
  if (exhausted) return <>{fallback}</>;

  return (
    <img
      key={validSources[failedCount]}
      src={validSources[failedCount]}
      alt={alt}
      onError={() => setFailedCount(current => current + 1)}
      draggable={false}
      referrerPolicy="no-referrer"
      className={`${className} ${fit === 'contain' ? 'object-contain' : 'object-cover'}`}
    />
  );
};

const PLACEHOLDER = (
  <span className="flex h-full w-full items-center justify-center bg-slate-800 text-slate-400">
    <Video className="h-10 w-10" />
  </span>
);

const VARIANTS: Record<PosterVariant, { circle: string; icon: string; label: boolean; labelText: string }> = {
  thumb: {
    circle: 'h-9 w-9 sm:h-10 sm:w-10',
    icon: 'h-4 w-4 sm:h-5 sm:w-5',
    label: false,
    labelText: ''
  },
  card: {
    circle: 'h-12 w-12 sm:h-14 sm:w-14',
    icon: 'h-6 w-6 sm:h-7 sm:w-7',
    label: true,
    labelText: 'تشغيل الفيديو'
  },
  hero: {
    circle: 'h-16 w-16 sm:h-20 sm:w-20',
    icon: 'h-8 w-8 sm:h-9 sm:w-9',
    label: true,
    labelText: 'اضغط لتشغيل الفيديو'
  }
};

interface VideoPosterProps {
  /** Used for the accessible label and (card/hero) the visible badge. */
  title?: string;
  sources: string[];
  onPlay: () => void;
  variant?: PosterVariant;
  imageFit?: 'cover' | 'contain';
  className?: string;
  label?: string;
}

/**
 * Poster image + play triangle. Clicking it starts the video; the video itself
 * is only mounted by the parent after this click, so cards stay light.
 */
export const VideoPoster: React.FC<VideoPosterProps> = ({
  title,
  sources,
  onPlay,
  variant = 'card',
  imageFit = 'cover',
  className = '',
  label,
}) => {
  const config = VARIANTS[variant];

  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onPlay();
      }}
      aria-label={title ? `تشغيل فيديو ${title}` : 'تشغيل الفيديو'}
      className={`group/poster relative flex h-full w-full cursor-pointer items-center justify-center overflow-hidden bg-slate-200 ${className}`}
    >
      <VideoPosterImage
        sources={sources}
        fit={imageFit}
        alt=""
        className="absolute inset-0 h-full w-full transition-transform duration-500 group-hover/poster:scale-105"
        fallback={PLACEHOLDER}
      />
      <span aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/10 to-black/25" />
      <span className="relative z-10 flex flex-col items-center gap-2">
        <span
          className={`flex items-center justify-center rounded-full bg-white/95 text-gold-700 shadow-xl ring-4 ring-white/30 transition-transform duration-200 group-hover/poster:scale-110 ${config.circle}`}
        >
          <Play className={`fill-current translate-x-[1px] ${config.icon}`} />
        </span>
        {config.label && (
          <span className="rounded-full bg-slate-950/75 px-3 py-1 text-[11px] font-bold text-white backdrop-blur-sm sm:text-xs">
            {label || config.labelText}
          </span>
        )}
      </span>
    </button>
  );
};
