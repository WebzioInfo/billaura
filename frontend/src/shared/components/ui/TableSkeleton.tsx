import React from 'react';
import { cn } from '@/lib/utils';

export interface TableSkeletonProps {
  rows?: number;
  cols?: number;
  density?: 'comfortable' | 'compact';
  className?: string;
}

export const TableSkeleton: React.FC<TableSkeletonProps> = ({
  rows = 10,
  cols = 11,
  density = 'comfortable',
  className,
}) => {
  const rowHeightClass = density === 'compact' ? 'h-10' : 'h-[52px]';

  return (
    <div className={cn('w-full border border-[#E9EAF5] rounded-[12px] overflow-hidden bg-white animate-pulse select-none', className)}>
      {/* Light Header Skeleton */}
      <div className="h-12 bg-[#F7F7FB] border-b border-[#E9EAF5] flex items-center px-6 gap-6">
        <div className="w-4 h-4 bg-[#E2E5F1] rounded-[4px] shrink-0" />
        <div className="w-24 h-3.5 bg-[#E2E5F1] rounded" />
        <div className="w-20 h-3.5 bg-[#E2E5F1] rounded" />
        <div className="flex-1 h-3.5 bg-[#E2E5F1] rounded" />
        <div className="w-20 h-3.5 bg-[#E2E5F1] rounded" />
        <div className="w-20 h-3.5 bg-[#E2E5F1] rounded" />
        <div className="w-20 h-3.5 bg-[#E2E5F1] rounded" />
        <div className="w-20 h-3.5 bg-[#E2E5F1] rounded" />
        <div className="w-20 h-3.5 bg-[#E2E5F1] rounded" />
        <div className="w-20 h-3.5 bg-[#E2E5F1] rounded" />
        <div className="w-20 h-3.5 bg-[#E2E5F1] rounded" />
      </div>

      {/* 10 Zebra Skeleton Rows */}
      <div>
        {Array.from({ length: rows }).map((_, rowIdx) => {
          const isEven = rowIdx % 2 === 1;
          return (
            <div
              key={rowIdx}
              className={cn(
                'flex items-center px-6 gap-6 border-b border-[#F1F2F8] last:border-b-0 transition-colors',
                rowHeightClass,
                isEven ? 'bg-[#FAFAFD]' : 'bg-white'
              )}
            >
              <div className="w-4 h-4 bg-black/10 dark:bg-white/10 rounded-[4px] shrink-0" />
              <div className="w-24 h-4 bg-black/10 dark:bg-white/10 rounded shrink-0" />
              <div className="w-20 h-3.5 bg-black/10 dark:bg-white/10 rounded shrink-0" />
              <div className="flex-1 h-4 bg-black/10 dark:bg-white/10 rounded shrink-0" />
              <div className="w-20 h-5 bg-black/10 dark:bg-white/10 rounded-full shrink-0" />
              <div className="w-20 h-4 bg-black/10 dark:bg-white/10 rounded shrink-0" />
              <div className="w-24 h-4 bg-black/10 dark:bg-white/10 rounded shrink-0" />
              <div className="w-20 h-4 bg-black/10 dark:bg-white/10 rounded shrink-0" />
              <div className="w-20 h-5 bg-black/10 dark:bg-white/10 rounded-full shrink-0" />
              <div className="w-24 h-3.5 bg-black/10 dark:bg-white/10 rounded shrink-0" />
              <div className="w-20 h-6 bg-black/10 dark:bg-white/10 rounded shrink-0 ml-auto" />
            </div>
          );
        })}
      </div>
    </div>
  );
};
