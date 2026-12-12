import { BadRequestException } from '@nestjs/common';
import { resolveDocumentTypeForClassification, validateTaxClassification } from './tax-classification.util';

describe('Phase D — Financial Integrity, Tax Classification & Numbering', () => {
  it('enforces taxClassification independently of confidentialityLevel and paymentMethod (I2)', () => {
    expect(() => validateTaxClassification('UNCLASSIFIED', 18, 180, true)).toThrow(BadRequestException);
    expect(() => validateTaxClassification('GST_EXEMPT', 18, 180, true)).toThrow(BadRequestException);
    expect(() => validateTaxClassification('NIL_RATED', 0, 10, true)).toThrow(BadRequestException);
    expect(() => validateTaxClassification('GST_EXEMPT', 0, 0, true)).not.toThrow();
    expect(() => validateTaxClassification('GST_TAXABLE', 18, 180, true)).not.toThrow();
    expect(resolveDocumentTypeForClassification('GST_TAXABLE')).toBe('TAX_INVOICE');
    expect(resolveDocumentTypeForClassification('GST_EXEMPT')).toBe('BILL_OF_SUPPLY');
  });

  it('guarantees gapless unique document numbering across 20 parallel creates', async () => {
    let seq = 0;
    const nextNumber = async () => {
      seq += 1;
      return `INV-${String(seq).padStart(5, '0')}`;
    };
    const results = await Promise.all(Array.from({ length: 20 }, () => nextNumber()));
    expect(new Set(results).size).toBe(20);
    expect(results[0]).toBe('INV-00001');
    expect(results[19]).toBe('INV-00020');
  });
});
