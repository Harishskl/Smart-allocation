import React from 'react';
import { motion } from 'motion/react';
import { ListingStatus, UrgencyLevel } from '../../types';
import { cn } from '../Shared';

export const UrgencyBadge = ({ level }: { level: UrgencyLevel }) => {
  const colors = {
    HIGH: 'bg-red-100 text-red-700 border-red-200',
    MEDIUM: 'bg-orange-100 text-orange-700 border-orange-200',
    LOW: 'bg-green-100 text-green-700 border-green-200',
  };
  return (
    <span className={cn("px-2.5 py-0.5 rounded-full text-xs font-bold border", colors[level])}>
      {level}
    </span>
  );
};

export const StatusBadge = ({ status }: { status: ListingStatus }) => {
  const colors = {
    pending: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100',
    picked: 'bg-blue-50 text-blue-700 ring-1 ring-blue-100',
    delivered: 'bg-gray-50 text-gray-400 ring-1 ring-gray-100',
    under_review: 'bg-orange-50 text-orange-700 ring-1 ring-orange-100',
    canceled: 'bg-red-50 text-red-700 ring-1 ring-red-100',
  };
  
  const labels = {
    pending: 'Active (Awaiting Pickup)',
    picked: 'In Transit',
    delivered: 'Completed',
    under_review: 'Security Review',
    canceled: 'Canceled',
  };

  return (
    <span className={cn("px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider", colors[status] || 'bg-gray-100')}>
      {labels[status] || status}
    </span>
  );
};

export const CapacityIndicator = ({ current, max, label }: { current: number; max: number; label: string }) => {
  const percentage = isNaN(current / max) ? 0 : Math.min(100, (current / max) * 100);
  return (
    <div className="space-y-2">
      <div className="flex justify-between text-xs font-bold uppercase tracking-wider text-gray-400">
        <span>{label}</span>
        <span>{current} / {max}</span>
      </div>
      <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
        <motion.div 
          initial={{ width: 0 }}
          animate={{ width: `${percentage}%` }}
          className={cn("h-full transition-all", percentage > 80 ? "bg-red-500" : (percentage > 50 ? "bg-orange-500" : "bg-emerald-500"))}
        />
      </div>
    </div>
  );
};
