import { BadRequestException } from '@nestjs/common';

export type TaxClassificationType =
  | 'UNCLASSIFIED'
  | 'GST_TAXABLE'
  | 'GST_EXEMPT'
  | 'NIL_RATED'
  | 'ZERO_RATED'
  | 'NON_GST'
  | 'OTHER';

const ZERO_TAX_CLASSIFICATIONS = new Set<TaxClassificationType>([
  'GST_EXEMPT',
  'NIL_RATED',
  'ZERO_RATED',
  'NON_GST',
]);

export function validateTaxClassification(
  classification: TaxClassificationType,
  gstRate: number,
  taxAmount: number,
  isNewDocument = true,
): void {
  if (isNewDocument && (!classification || classification === 'UNCLASSIFIED')) {
    throw new BadRequestException('An explicit taxClassification is required for new documents');
  }
  if (ZERO_TAX_CLASSIFICATIONS.has(classification) && (Number(gstRate) !== 0 || Number(taxAmount) !== 0)) {
    throw new BadRequestException(`GST rate and tax amount must be 0 for ${classification}`);
  }
}

export function resolveDocumentTypeForClassification(classification: TaxClassificationType): string {
  if (classification === 'GST_TAXABLE') return 'TAX_INVOICE';
  if (ZERO_TAX_CLASSIFICATIONS.has(classification)) return 'BILL_OF_SUPPLY';
  return 'RECEIPT_VOUCHER';
}
