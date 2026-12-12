import React from 'react';

export type ConfidentialityLevel = 'NONE' | 'RESTRICTED' | 'CONFIDENTIAL';

export const ConfidentialityBadge: React.FC<{ level?: ConfidentialityLevel }> = ({ level = 'NONE' }) => {
  if (level === 'NONE') return null;
  const isConfidential = level === 'CONFIDENTIAL';
  return (
    <span
      className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium ${
        isConfidential
          ? 'border border-amber-200 bg-amber-50 text-amber-800'
          : 'border border-slate-200 bg-slate-100 text-slate-700'
      }`}
    >
      {isConfidential ? 'Confidential' : 'Restricted'}
    </span>
  );
};

export const MaskedValue: React.FC<{ value?: React.ReactNode; masked?: boolean }> = ({ value, masked }) => {
  if (masked || value === 'Restricted') {
    return <span className="text-xs italic text-slate-400">Restricted</span>;
  }
  return <>{value}</>;
};
