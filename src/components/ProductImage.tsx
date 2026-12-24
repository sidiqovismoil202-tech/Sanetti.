import { useState } from 'react';
import { Shirt } from 'lucide-react';
import { isSafeImageSrc } from '../lib/format';

interface ProductImageProps {
  src: string;
  alt: string;
  className?: string;
  containerClassName?: string;
  priority?: boolean;
}

export function ProductImage({
  src,
  alt,
  className = 'w-full h-full object-cover object-center',
  containerClassName = 'relative bg-[#F2F1EE] overflow-hidden',
  priority = false,
}: ProductImageProps) {
  const [failed, setFailed] = useState(false);
  const valid = isSafeImageSrc(src) && !failed;

  return (
    <div className={containerClassName}>
      {valid ? (
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          loading={priority ? 'eager' : 'lazy'}
          onError={() => setFailed(true)}
          className={className}
        />
      ) : (
        <div className="w-full h-full min-h-[120px] flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#F2F1EE] to-[#E6E3DD] text-[#71717A] p-4 text-center">
          <Shirt className="w-8 h-8 stroke-[1.5]" />
          <span className="text-xs font-medium line-clamp-2 max-w-[160px]">{alt}</span>
        </div>
      )}
    </div>
  );
}
