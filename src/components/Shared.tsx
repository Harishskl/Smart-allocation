import React from 'react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { Heart } from 'lucide-react';
import { UserProfile } from '../types';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const VerifiedTick = () => (
  <svg className="w-4 h-4 text-blue-500 fill-current" viewBox="0 0 24 24">
    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z" />
  </svg>
);

export const TrustBadge = ({ level }: { level: UserProfile['trustLevel'] }) => {
  const configs = {
    HIGH: { color: 'bg-green-100 text-green-700 border-green-200', label: 'Verified' },
    MEDIUM: { color: 'bg-blue-100 text-blue-700 border-blue-200', label: 'Trusted' },
    LOW: { color: 'bg-gray-100 text-gray-700 border-gray-200', label: 'New' },
    BLOCKED: { color: 'bg-red-100 text-red-700 border-red-200', label: 'Blocked' },
  };
  const config = configs[level] || configs.LOW;
  return (
    <span className={cn("px-2 py-0.5 rounded text-[10px] font-bold border uppercase tracking-wider", config.color)}>
      {config.label}
    </span>
  );
};

export const StarRating = ({ score }: { score: number }) => {
  return (
    <div className="flex gap-0.5">
      {[1, 2, 3, 4, 5].map((i) => (
        <Heart
          key={i}
          className={cn("w-3 h-3", i <= score ? "text-red-500 fill-red-500" : "text-gray-200")}
        />
      ))}
    </div>
  );
};

export const ToastNotification = ({ message, type, onClose }: { message: string, type: 'success' | 'error' | 'info', onClose: () => void }) => {
  return (
    <div className={cn(
      "fixed bottom-4 right-4 z-[9999] px-6 py-3 rounded-2xl shadow-2xl flex items-center gap-3 animate-in fade-in slide-in-from-bottom-5 duration-300",
      type === 'success' ? "bg-emerald-600 text-white" :
      type === 'error' ? "bg-red-600 text-white" : "bg-gray-900 text-white"
    )}>
      <span className="text-sm font-bold">{message}</span>
      <button onClick={onClose} className="p-1 hover:bg-white/20 rounded-lg transition-colors">
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </div>
  );
};
