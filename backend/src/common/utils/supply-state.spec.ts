import { supplyLocation, tenantLocation } from './supply-state';

it('uses the selected state first and Kerala only as the fallback', () => {
  expect(supplyLocation('Tamil Nadu', 'Kerala')).toBe('Tamil Nadu');
  expect(supplyLocation('  ', null)).toBe('Kerala');
  for (const value of ['32', 'KL', '[32] - Kerala', 'Kerala (32)']) {
    expect(supplyLocation(value)).toBe('Kerala');
  }
});

it('uses only the active tenant for state defaults', async () => {
  const findUnique = jest.fn().mockResolvedValue({ state: 'Gujarat' });
  expect(await tenantLocation({ company: { findUnique } } as any, 'tenant')).toBe('Gujarat');
  expect(findUnique).toHaveBeenCalledWith({ where: { id: 'tenant' }, select: { state: true } });
});
