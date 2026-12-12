import React from 'react';

export type TaxClassification =
  | 'UNCLASSIFIED'
  | 'GST_TAXABLE'
  | 'GST_EXEMPT'
  | 'NIL_RATED'
  | 'ZERO_RATED'
  | 'NON_GST'
  | 'OTHER';

interface Props {
  value: TaxClassification;
  onChange: (value: TaxClassification) => void;
  disabled?: boolean;
}

export const TaxClassificationSelector: React.FC<Props> = ({ value, onChange, disabled }) => (
  <div>
    <label className="block text-xs font-medium text-slate-700">Tax Classification</label>
    <select
      value={value}
      onChange={(e) => onChange(e.target.value as TaxClassification)}
      disabled={disabled}
      className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900"
    >
      <option value="GST_TAXABLE">GST Taxable (Tax Invoice)</option>
      <option value="GST_EXEMPT">GST Exempt (Bill of Supply)</option>
      <option value="NIL_RATED">Nil Rated (Bill of Supply)</option>
      <option value="ZERO_RATED">Zero Rated (Export / SEZ)</option>
      <option value="NON_GST">Non-GST Supply</option>
      <option value="OTHER">Other</option>
    </select>
  </div>
);
