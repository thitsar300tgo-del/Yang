import { useEffect, useState } from 'react';
import { Gamepad2, Newspaper } from 'lucide-react';
import type { GameItem } from '../types/store';

interface GameArtworkProps {
  game: GameItem;
  className?: string;
}

export function GameArtwork({ game, className = '' }: GameArtworkProps) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [game.image]);

  if (game.isNewsCard) {
    return (
      <div
        className={`relative w-full aspect-square rounded-xl overflow-hidden bg-gradient-to-br from-[#452707] via-[#92400e] to-[#f59e0b] flex flex-col items-center justify-center p-2 text-white ${className}`}
      >
        <svg
          viewBox="0 0 80 80"
          className="w-12 h-12 drop-shadow-sm"
          fill="none"
          aria-hidden="true"
        >
          <rect
            x="10"
            y="14"
            width="60"
            height="52"
            rx="10"
            fill="rgba(255,255,255,0.14)"
            stroke="#fef3c7"
            strokeWidth="2.5"
          />
          <path d="M22 28H58" stroke="#fbbf24" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M22 40H48" stroke="#fef3c7" strokeWidth="3" strokeLinecap="round" />
          <path d="M22 50H40" stroke="#fef3c7" strokeWidth="3" strokeLinecap="round" opacity="0.85" />
          <circle cx="56" cy="48" r="7" fill="#fbbf24" />
        </svg>
        <span className="mt-1 text-[10px] font-bold tracking-tight text-amber-100 flex items-center gap-1">
          <Newspaper className="w-3 h-3" />
          Updates
        </span>
      </div>
    );
  }

  if (game.image && !imgError) {
    return (
      <div className={`relative w-full aspect-square rounded-xl overflow-hidden bg-[#fffaf0] ${className}`}>
        <img
          src={game.image}
          alt={game.title}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`w-full aspect-square rounded-xl bg-gradient-to-br from-[#fef3c7] to-[#fde68a] flex flex-col items-center justify-center text-[#92400e] p-2 ${className}`}
    >
      {game.iconBadge ? (
        <span className="text-2xl font-extrabold leading-none mb-1">
          {game.iconBadge}
        </span>
      ) : (
        <Gamepad2 className="w-8 h-8 mb-1" />
      )}
      <span className="text-[10px] font-bold px-1 text-center truncate max-w-full">
        {game.shortTitle}
      </span>
    </div>
  );
}
