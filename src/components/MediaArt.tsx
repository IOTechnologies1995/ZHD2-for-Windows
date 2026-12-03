import { useEffect, useState } from 'react';

import { MediaType } from '../types';

interface MediaArtProps {
  src: string;
  alt: string;
  type?: MediaType;
  className?: string;
}

export function MediaArt({ src, alt, className = '' }: MediaArtProps) {
  const [failed, setFailed] = useState(false);

  useEffect(()=>setFailed(false),[src]);
  if (failed || !src) {
    return (
      <div
        className={`flex items-center justify-center bg-[var(--zhd-surface-2)] text-[var(--zhd-muted)] ${className}`}
        aria-label={alt}
      >
        <svg viewBox="0 0 100 100" width="100%" height="100%" aria-hidden="true"><rect width="100" height="100" fill="#101014"/><path d="M25 28H75L25 72H75" stroke="#e6007e" strokeWidth="9" fill="none" strokeLinejoin="round"/><text x="50" y="90" fill="white" textAnchor="middle" fontSize="10" letterSpacing="3">ZHD2</text></svg>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover block ${className}`}
    />
  );
}
