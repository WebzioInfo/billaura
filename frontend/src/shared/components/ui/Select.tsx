import React from 'react';

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
  helperText?: string;
  options: { label: string; value: string | number }[];
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className = '', label, error, helperText, options, ...props }, ref) => {
    const generatedId = React.useId();
    const id = props.id ?? generatedId;
    return (
      <div className="w-full">
        {label && (
          <label htmlFor={id} className="block text-[10px] font-bold text-muted-foreground uppercase mb-0.5">
            {label}
            {props.required && <span className="text-red-500 ml-1">*</span>}
          </label>
        )}
        <select
          ref={ref}
          className={`w-full h-[34px] px-3 bg-white border border-[#DDDDDD] rounded-[6px] text-[13px] text-[#21263C] focus:outline-none focus:ring-2 focus:ring-[#408DFB]/15 focus:border-[#408DFB] transition-colors ${
            error ? 'border-[#E54B4B]' : 'border-[#D1D5DB] dark:border-border hover:border-[#9CA3AF]'
          } ${className}`}
          {...props}
          id={id}
          aria-invalid={error ? true : props['aria-invalid']}
        >
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        {error && <p className="mt-0.5 text-xs text-red-500">{error}</p>}
        {helperText && !error && <p className="mt-1 text-xs text-muted-foreground">{helperText}</p>}
      </div>
    );
  }
);

Select.displayName = 'Select';
