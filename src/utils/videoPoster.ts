// The video poster (thumbnail) is simply the product's first/main image: the
// one chosen at the top of the product form. The video itself is only loaded
// after the visitor clicks the play triangle, so the storefront stays light
// and always shows a real product image instead of a black first frame.

export const isYouTubeUrl = (url?: string): boolean =>
  Boolean(url && (url.includes('youtube.com') || url.includes('youtu.be')));

// Some imported products mistakenly store a video file as their main image.
// Such URLs can never be rendered inside an <img> tag.
const isLikelyVideoFile = (url: string): boolean => {
  const clean = url.split('?')[0].split('#')[0].toLowerCase();
  return /\.(mp4|webm|ogv|mov|m4v|m3u8)$/.test(clean);
};

interface VideoPosterOptions {
  /** Main product image (the first image chosen in the admin form). */
  image?: string;
  /** Gallery images, only used if the main image is missing or unusable. */
  images?: string[];
}

export const getVideoPosterCandidates = ({ image, images = [] }: VideoPosterOptions): string[] => {
  const candidates: string[] = [];

  [image, ...images].forEach(value => {
    const cleaned = (value || '').trim();
    if (!cleaned || cleaned.startsWith('blob-db:') || isLikelyVideoFile(cleaned)) return;
    candidates.push(cleaned);
  });

  return [...new Set(candidates)];
};
