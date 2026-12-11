import React from 'react';
import { SchoolLogoMode } from '../types';

interface Props {
  mode?: SchoolLogoMode;
  customLogoUrl?: string | null;
  className?: string;
}

export const DEFAULT_SCHOOL_CREST =
  '/src/assets/images/school_crest_emblem_1797013795113.jpg';

export const SchoolLogoBadge: React.FC<Props> = ({
  mode = 'default',
  customLogoUrl,
  className = 'w-10 h-10',
}) => {
  if (mode === 'none') {
    return null;
  }

  if (mode === 'custom') {
    if (customLogoUrl) {
      return (
        <img
          src={customLogoUrl}
          alt="شعار المؤسسة"
          referrerPolicy="no-referrer"
          className={`${className} rounded-md object-contain border border-slate-200 bg-white shrink-0`}
        />
      );
    }
    return null;
  }

  if (mode === 'emblem_book') {
    return (
      <div
        aria-label="شعار المؤسسة"
        className={`${className} rounded-md border border-emerald-200 bg-emerald-50 flex items-center justify-center shrink-0 p-1`}
      >
        <svg viewBox="0 0 64 64" className="w-full h-full" fill="none">
          <circle cx="32" cy="32" r="28" fill="#0F5132" />
          <circle cx="32" cy="32" r="24" stroke="#D1FAE5" strokeWidth="1.5" />
          <path
            d="M17 24C22 21.5 27.5 22 32 25.5C36.5 22 42 21.5 47 24V42C42 39.5 36.5 40 32 43.5C27.5 40 22 39.5 17 42V24Z"
            fill="#FFFFFF"
          />
          <path d="M32 25.5V43.5" stroke="#0F5132" strokeWidth="2" />
          <path
            d="M32 13L34.2 18.5L39.5 19L35.2 22.3L36.5 27.5L32 24.5L27.5 27.5L28.8 22.3L24.5 19L29.8 18.5L32 13Z"
            fill="#FBBF24"
          />
        </svg>
      </div>
    );
  }

  if (mode === 'emblem_crescent') {
    return (
      <div
        aria-label="شعار المؤسسة"
        className={`${className} rounded-md border border-slate-200 bg-white flex items-center justify-center shrink-0 p-1`}
      >
        <svg viewBox="0 0 64 64" className="w-full h-full" fill="none">
          <rect x="4" y="4" width="56" height="56" rx="12" fill="#FFFFFF" stroke="#0F5132" strokeWidth="3" />
          <path d="M4 4H32V60H16C9.37258 60 4 54.6274 4 48V4Z" fill="#0F5132" fillOpacity="0.12" />
          <path
            d="M35.5 18.5C27.9 18.5 21.8 24.6 21.8 32C21.8 39.4 27.9 45.5 35.5 45.5C39.2 45.5 42.6 44 45 41.5C42.9 42.6 40.5 43.2 38 43.2C30.8 43.2 25 38.2 25 32C25 25.8 30.8 20.8 38 20.8C40.5 20.8 42.9 21.4 45 22.5C42.6 20 39.2 18.5 35.5 18.5Z"
            fill="#DC2626"
          />
          <path
            d="M39.5 26.5L41.1 30.2L45 30.6L42 33.1L42.9 37L39.5 34.9L36.1 37L37 33.1L34 30.6L37.9 30.2L39.5 26.5Z"
            fill="#DC2626"
          />
        </svg>
      </div>
    );
  }

  return (
    <img
      src={DEFAULT_SCHOOL_CREST}
      alt="شعار المؤسسة"
      referrerPolicy="no-referrer"
      className={`${className} rounded-md object-contain border border-slate-200 bg-white shrink-0`}
    />
  );
};
