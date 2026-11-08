'use client';
import { useCallback, useState } from 'react';

export function BlogCover({ src, alt = '', title, category, priority = false }: { src?: string; alt?: string; title: string; category: string; priority?: boolean }) {
  const [image, setImage] = useState({ src, format: 'landscape' });
  const classify = useCallback((element: HTMLImageElement | null) => {
    if (!element?.complete) return;
    const next = element.naturalWidth ? (element.naturalWidth / element.naturalHeight < 1.25 ? 'product' : 'landscape') : 'missing';
    setImage(current => current.src === src && current.format === next ? current : { src, format: next });
  }, [src]);
  const format = image.src === src ? image.format : 'landscape';
  const visible = Boolean(src) && format !== 'missing';
  return <div className="blog-cover" data-format={visible ? format : 'missing'}>
    <div className="blog-cover-copy" aria-hidden="true"><span>{category}</span><strong>{title}</strong><b>ComparaCel <span>↗</span></b></div>
    {visible && <img ref={classify} src={src} alt={alt} width={1200} height={675} loading={priority ? 'eager' : 'lazy'} fetchPriority={priority ? 'high' : 'auto'} onLoad={event => classify(event.currentTarget)} onError={() => setImage({ src, format: 'missing' })} />}
  </div>;
}
