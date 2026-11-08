import type { ImgHTMLAttributes } from 'react';
export default function Image({ src, fill, priority, preload, unoptimized, quality, loader, placeholder, blurDataURL, style, ...props }: Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> & { src: string | { src: string }; fill?: boolean; priority?: boolean; preload?: boolean; unoptimized?: boolean; quality?: unknown; loader?: unknown; placeholder?: unknown; blurDataURL?: unknown }) {
  const source = typeof src === 'string' ? src : src.src;
  const brand = source === '/brand/comparacel-logo-2026.png';
  return <img {...props} src={brand ? '/brand/comparacel-user-logo.png' : source} fetchPriority={priority || preload ? 'high' : undefined} style={{ ...(fill ? { position: 'absolute', inset: 0, width: '100%', height: '100%' } as const : {}), ...style, ...(brand ? { objectFit: 'contain', transform: 'none' } as const : {}) }} />;
}
