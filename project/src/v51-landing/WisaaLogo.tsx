import React from 'react';

interface WisaaLogoProps {
  uid?: string;
  size?: number;
  showWordmark?: boolean;
  className?: string;
  wordmarkColor?: string;
}

export const WisaaLogo: React.FC<WisaaLogoProps> = ({
  uid = 'wl51',
  size = 34,
  showWordmark = true,
  className = '',
  wordmarkColor,
}) => {
  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        role="img"
        aria-label="شعار وِساع"
        className="shrink-0"
      >
        <defs>
          <linearGradient id={`${uid}lp`} x1="6" y1="22" x2="35" y2="48" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#1D4ED8" />
            <stop offset="0.6" stopColor="#2563EB" />
            <stop offset="1" stopColor="#0284C7" />
          </linearGradient>
          <linearGradient id={`${uid}sh`} x1="16" y1="22" x2="34" y2="42" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#1E3A8A" stopOpacity="0.48" />
            <stop offset="1" stopColor="#0284C7" stopOpacity="0.06" />
          </linearGradient>
          <linearGradient id={`${uid}sw`} x1="8" y1="50" x2="59" y2="30" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#1D4ED8" />
            <stop offset="0.48" stopColor="#0EA5E9" />
            <stop offset="1" stopColor="#10B981" />
          </linearGradient>
          <linearGradient id={`${uid}w2`} x1="25" y1="54" x2="55" y2="39" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#1D4ED8" />
            <stop offset="0.52" stopColor="#059669" />
            <stop offset="1" stopColor="#34D399" />
          </linearGradient>
          <linearGradient id={`${uid}sp`} x1="36" y1="26" x2="51" y2="11" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#1D4ED8" />
            <stop offset="1" stopColor="#10B981" />
          </linearGradient>
        </defs>
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M21.2 21.8C12.7 21.8 6.4 28.1 6.4 36.2C6.4 44.0 12.2 49.8 19.6 50.2C14.8 48.0 12.1 42.9 12.4 36.8C12.8 30.8 16.9 27.1 22.0 27.3C27.2 27.5 30.5 31.6 29.8 37.2C29.4 40.3 27.9 43.2 25.5 45.6C31.7 42.6 35.6 38.4 35.6 33.4C35.6 26.6 29.4 21.8 21.2 21.8Z"
          fill={`url(#${uid}lp)`}
        />
        <path
          d="M18.4 23.0C25.5 22.2 32.1 26.3 33.6 32.8C34.2 35.4 33.4 38.6 31.1 41.2C32.2 37.8 31.8 33.7 29.5 30.8C26.9 27.5 22.5 25.8 17.6 26.7C14.8 27.2 12.5 28.9 11.1 31.3C12.2 26.8 14.9 23.4 18.4 23.0Z"
          fill={`url(#${uid}sh)`}
        />
        <path
          d="M7.6 43.4C10.9 50.9 18.8 54.6 26.8 51.4C31.0 49.7 34.0 46.1 37.5 42.9C42.9 38.0 48.8 36.1 56.1 36.0L59.4 28.8C49.5 28.6 41.8 31.5 34.8 37.6C30.4 41.4 27.5 45.4 22.7 47.0C16.7 49.0 11.4 47.3 7.6 43.4Z"
          fill={`url(#${uid}sw)`}
        />
        <path
          d="M25.6 54.4C31.8 49.0 37.6 44.3 44.2 42.1C47.7 41.0 51.3 40.5 55.2 40.3L52.3 46.8C47.8 47.0 44.2 47.6 40.5 48.9C35.6 50.6 31.2 52.8 25.6 54.4Z"
          fill={`url(#${uid}w2)`}
        />
        <path
          d="M43.6 9.8C44.3 15.0 46.9 17.6 52.1 18.3C46.9 19.0 44.3 21.6 43.6 26.8C42.9 21.6 40.3 19.0 35.1 18.3C40.3 17.6 42.9 15.0 43.6 9.8Z"
          fill={`url(#${uid}sp)`}
        />
      </svg>
      {showWordmark && (
        <span
          style={wordmarkColor ? { color: wordmarkColor } : undefined}
          className="text-[1.4rem] font-bold leading-none text-[var(--ws-ink)]"
        >
          وِساع
        </span>
      )}
    </span>
  );
};
