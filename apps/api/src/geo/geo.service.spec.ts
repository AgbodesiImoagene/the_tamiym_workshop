import { NotFoundException } from '@nestjs/common';
import { GeoService } from './geo.service';

/**
 * TTW-301: the address forms learn which states and LGAs are delivered to, so a
 * customer is told before the quote. The lists themselves do not change.
 */
describe('GeoService deliverable flag', () => {
  const states = [
    { code: 'AD', name: 'Adamawa' },
    { code: 'EK', name: 'Ekiti' },
    { code: 'LA', name: 'Lagos' },
  ];
  const lgas = [
    { id: 'lga-yola', name: 'Yola North' },
    { id: 'lga-mubi', name: 'Mubi North' },
  ];

  function build(zones: unknown[]) {
    const prisma = {
      geoState: {
        findMany: jest.fn().mockResolvedValue(states),
        findFirst: jest.fn().mockResolvedValue({ code: 'AD' }),
      },
      geoLga: { findMany: jest.fn().mockResolvedValue(lgas) },
      shippingZone: { findMany: jest.fn().mockResolvedValue(zones) },
    };
    return {
      service: new GeoService(prisma as never),
      prisma,
    };
  }

  const zone = (parts: {
    areas?: Array<{ stateCode: string; lgaId: string | null }>;
    rules?: Array<{
      matchType: string;
      matchValue: string;
      matchContext?: string | null;
    }>;
  }) => ({ areas: parts.areas ?? [], rules: parts.rules ?? [] });

  it('only reads zones that are active and have an active internal rate', async () => {
    const { service, prisma } = build([]);
    await service.listStates();
    const args = prisma.shippingZone.findMany.mock.calls[0][0] as {
      where: Record<string, unknown>;
    };
    const where = args.where;
    expect(where.isActive).toBe(true);
    expect(JSON.stringify(where.rates)).toContain('"isActive":true');
    expect(JSON.stringify(where.rates)).toContain('INTERNAL');
  });

  it('flags nothing as deliverable when no zone exists', async () => {
    const { service } = build([]);
    await expect(service.listStates()).resolves.toEqual([
      { code: 'AD', name: 'Adamawa', deliverable: false },
      { code: 'EK', name: 'Ekiti', deliverable: false },
      { code: 'LA', name: 'Lagos', deliverable: false },
    ]);
  });

  it('flags a state covered as a whole by an ADMIN1 rule', async () => {
    const { service } = build([
      zone({ rules: [{ matchType: 'ADMIN1', matchValue: 'LA' }] }),
    ]);
    const result = await service.listStates();
    expect(result.find((s) => s.code === 'LA')?.deliverable).toBe(true);
    expect(result.find((s) => s.code === 'EK')?.deliverable).toBe(false);
  });

  it('flags a state covered as a whole by a legacy area without LGA', async () => {
    const { service } = build([
      zone({ areas: [{ stateCode: 'EK', lgaId: null }] }),
    ]);
    const result = await service.listStates();
    expect(result.find((s) => s.code === 'EK')?.deliverable).toBe(true);
  });

  it('flags a state when only one of its LGAs is covered', async () => {
    const { service } = build([
      zone({ areas: [{ stateCode: 'AD', lgaId: 'lga-yola' }] }),
    ]);
    const result = await service.listStates();
    expect(result.find((s) => s.code === 'AD')?.deliverable).toBe(true);
    expect(result.find((s) => s.code === 'EK')?.deliverable).toBe(false);
  });

  it('flags a state from an ADMIN2 rule through its context state code', async () => {
    const { service } = build([
      zone({
        rules: [
          { matchType: 'ADMIN2', matchValue: 'lga-yola', matchContext: 'AD' },
        ],
      }),
    ]);
    const result = await service.listStates();
    expect(result.find((s) => s.code === 'AD')?.deliverable).toBe(true);
  });

  it('flags a state from an ADMIN1 rule written with the state name', async () => {
    const { service } = build([
      zone({ rules: [{ matchType: 'ADMIN1', matchValue: ' lagos ' }] }),
    ]);
    const result = await service.listStates();
    expect(result.find((s) => s.code === 'LA')?.deliverable).toBe(true);
    expect(result.find((s) => s.code === 'EK')?.deliverable).toBe(false);
  });

  it('flags an LGA from an ADMIN2 rule written with names', async () => {
    const { service } = build([
      zone({
        rules: [
          {
            matchType: 'ADMIN2',
            matchValue: 'yola north',
            matchContext: 'Adamawa',
          },
        ],
      }),
    ]);
    const states = await service.listStates();
    expect(states.find((s) => s.code === 'AD')?.deliverable).toBe(true);
    expect(states.find((s) => s.code === 'EK')?.deliverable).toBe(false);
    const result = await service.listLgas('AD');
    expect(result.map((l) => l.deliverable)).toEqual([true, false]);
  });

  it('flags the state of a CITY rule that names its state', async () => {
    const { service } = build([
      zone({
        rules: [{ matchType: 'CITY', matchValue: 'Ikeja', matchContext: 'LA' }],
      }),
    ]);
    const result = await service.listStates();
    expect(result.find((s) => s.code === 'LA')?.deliverable).toBe(true);
    expect(result.find((s) => s.code === 'EK')?.deliverable).toBe(false);
  });

  it('offers every state and LGA when a rule cannot be placed (postal code)', async () => {
    const { service } = build([
      zone({ rules: [{ matchType: 'POSTAL_PREFIX', matchValue: '100' }] }),
    ]);
    const states = await service.listStates();
    expect(states.every((s) => s.deliverable)).toBe(true);
    const lgaList = await service.listLgas('AD');
    expect(lgaList.every((l) => l.deliverable)).toBe(true);
  });

  it('offers everything when an ADMIN1 rule matches no known state', async () => {
    const { service } = build([
      zone({ rules: [{ matchType: 'ADMIN1', matchValue: 'Atlantis' }] }),
    ]);
    const states = await service.listStates();
    expect(states.every((s) => s.deliverable)).toBe(true);
  });

  it('flags only the covered LGA when the state is covered by LGA', async () => {
    const { service } = build([
      zone({ areas: [{ stateCode: 'AD', lgaId: 'lga-yola' }] }),
    ]);
    await expect(service.listLgas('ad')).resolves.toEqual([
      { id: 'lga-yola', name: 'Yola North', deliverable: true },
      { id: 'lga-mubi', name: 'Mubi North', deliverable: false },
    ]);
  });

  it('flags every LGA of a state covered as a whole', async () => {
    const { service } = build([
      zone({ areas: [{ stateCode: 'AD', lgaId: null }] }),
    ]);
    const result = await service.listLgas('AD');
    expect(result.map((l) => l.deliverable)).toEqual([true, true]);
  });

  it('keeps refusing an unknown state with a 404', async () => {
    const { service, prisma } = build([]);
    prisma.geoState.findFirst.mockResolvedValue(null);
    await expect(service.listLgas('ZZ')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
