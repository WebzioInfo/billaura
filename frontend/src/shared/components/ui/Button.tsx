import React from 'react';
import { cn } from '@/lib/utils';
import { IconLoader2 as Loader2 } from '@tabler/icons-react';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'danger-ghost' | 'link' | 'accent';
  size?: 'sm' | 'md' | 'lg';
  isLoading?: boolean;
  loading?: boolean;
  loadingText?: string;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className = '',
      variant = 'primary',
      size = 'md',
      isLoading = false,
      loading = false,
      loadingText,
      children,
      disabled,
      ...props
    },
    ref
  ) => {
    const isBusy = isLoading || loading;
    const baseStyles = 'inline-flex items-center justify-center font-medium rounded-[4px] select-none transition-colors duration-120 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#408DFB]/40 focus-visible:ring-offset-1 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap';
    
    const variants = {
      // Zoho Books Primary Blue (#408DFB)
      primary: 'bg-[#408DFB] text-white hover:bg-[#3078E0] active:bg-[#2563EB] dark:bg-[#408DFB] dark:text-white dark:hover:bg-[#3078E0]',
      // White background, 1px border #D1D5DB, ink text, hover #F8F9FB
      secondary: 'bg-white dark:bg-[#1E1C26] border border-[#D1D5DB] dark:border-[#374151] text-[#2B2F36] dark:text-[#EDEDED] hover:bg-[#F8F9FB] dark:hover:bg-[#26262A] active:bg-[#F3F4F6]',
      // Alias outline to secondary
      outline: 'bg-white dark:bg-[#1E1C26] border border-[#D1D5DB] dark:border-[#374151] text-[#2B2F36] dark:text-[#EDEDED] hover:bg-[#F8F9FB] dark:hover:bg-[#26262A] active:bg-[#F3F4F6]',
      // Transparent, ink/grey text, hover #F3F4F6
      ghost: 'bg-transparent text-[#4B5563] dark:text-[#A1A1AA] hover:bg-[#F3F4F6] hover:text-[#2B2F36] dark:hover:bg-[#26262A] dark:hover:text-[#EDEDED] active:bg-[#E5E7EB]',
      // Solid #E54B4B, white text
      danger: 'bg-[#E54B4B] text-white hover:bg-[#DC2626] active:bg-[#B91C1C]',
      // Red text with hover #FEF2F2
      'danger-ghost': 'bg-transparent text-[#E54B4B] dark:text-[#F87171] hover:bg-[#FEF2F2] dark:hover:bg-rose-950/30 active:bg-rose-100',
      // Zoho Link Blue
      link: 'bg-transparent text-[#408DFB] dark:text-[#60A5FA] hover:underline p-0 h-auto font-medium',
      // Accent fallback
      accent: 'bg-[#1E2540] text-white hover:bg-[#2A3356] active:bg-[#161B30]',
    };

    const sizes = {
      sm: 'h-[30px] px-2.5 text-[12px] gap-1.5',
      md: 'h-[34px] px-3.5 text-[13px] gap-2',
      lg: 'h-[38px] px-4 text-[13px] gap-2',
    };

    return (
      <button
        ref={ref}
        className={cn(baseStyles, variants[variant], variant !== 'link' && sizes[size], className)}
        disabled={isBusy || disabled}
        aria-busy={isBusy}
        {...props}
      >
        {isBusy ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            <span>{loadingText || children}</span>
          </>
        ) : (
          children
        )}
      </button>
    );
  }
);

Button.displayName = 'Button';
export const MemoizedButton = React.memo(Button);

