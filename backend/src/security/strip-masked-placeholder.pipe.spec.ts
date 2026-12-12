import { StripMaskedPlaceholderPipe } from './strip-masked-placeholder.pipe';

describe('StripMaskedPlaceholderPipe (Batch 1.1 — Data-Corruption Guard)', () => {
  it('strips "Restricted" placeholder from protected fields on write payloads so stored values are unchanged', () => {
    const pipe = new StripMaskedPlaceholderPipe();
    const input = {
      name: 'Widget A',
      costPrice: 'Restricted',
      margin: 'Restricted',
      grandTotal: 1180,
      items: [{ id: 'i1', costPrice: 'Restricted', qty: 2 }],
    };

    const sanitized = pipe.transform(input, { type: 'body' });
    expect(sanitized.name).toBe('Widget A');
    expect(sanitized.grandTotal).toBe(1180);
    expect('costPrice' in sanitized).toBe(false);
    expect('margin' in sanitized).toBe(false);
    expect('costPrice' in sanitized.items[0]).toBe(false);
    expect(sanitized.items[0].qty).toBe(2);
  });

  it('preserves legitimate free-text fields containing "Restricted" unchanged', () => {
    const pipe = new StripMaskedPlaceholderPipe();
    const input = {
      customerNote: 'Restricted',
      description: 'Restricted access item',
      costPrice: 'Restricted',
    };
    const sanitized = pipe.transform(input, { type: 'body' });
    expect(sanitized.customerNote).toBe('Restricted');
    expect(sanitized.description).toBe('Restricted access item');
    expect('costPrice' in sanitized).toBe(false);
  });
});
