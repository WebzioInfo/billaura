import React from 'react';
import { cn } from '@/lib/utils';

export interface TabButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean;
  icon?: React.ReactNode;
}

export const TabButton: React.FC<TabButtonProps> = ({
  active = false,
  icon,
  children,
  className,
  disabled,
  ...props
}) => {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      disabled={disabled}
      className={cn(
        'relative inline-flex items-center gap-1.5 pb-2.5 text-[13px] font-medium bg-transparent border-0 shadow-none transition-colors cursor-pointer select-none',
        'focus:outline-none focus-visible:underline focus-visible:decoration-dashed focus-visible:underline-offset-4',
        active
          ? 'text-[#408DFB] after:content-[""] after:absolute after:left-0 after:right-0 after:bottom-0 after:h-[2px] after:bg-[#408DFB]'
          : 'text-[#64697D] hover:text-[#21263C]',
        disabled && 'opacity-50 cursor-not-allowed pointer-events-none',
        className,
      )}
      {...props}
    >
      {icon}
      {children}
    </button>
  );
};
