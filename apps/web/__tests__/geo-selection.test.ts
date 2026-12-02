/**
 * TTW-087: the fundraiser checkout offers states and LGAs as lists. These pure
 * helpers decide which state is selected and what a state change resets.
 */
import {
  cityAfterStateChange,
  findSelectedState,
  isDeliverable,
  lgaFormPatch,
  lgaIdPayload,
  stateFormPatch,
  type GeoState,
} from '@/lib/geo';

const states: GeoState[] = [
  { code: 'LA', name: 'Lagos' },
  { code: 'OG', name: 'Ogun' },
];

describe('findSelectedState', () => {
  it('prefers the saved state code', () => {
    expect(findSelectedState(states, 'OG', 'Lagos')).toEqual(states[1]);
  });

  it('matches the saved state text by name when there is no code, ignoring case and spaces', () => {
    expect(findSelectedState(states, '', '  lagos ')).toEqual(states[0]);
  });

  it('finds nothing for a text that is not in the list', () => {
    expect(findSelectedState(states, '', 'Lagoss')).toBeUndefined();
  });

  it('finds nothing for a code that is not in the list', () => {
    expect(findSelectedState(states, 'ZZ', 'Lagos')).toBeUndefined();
  });

  it('finds nothing while the list has not loaded', () => {
    expect(findSelectedState(undefined, 'LA', 'Lagos')).toBeUndefined();
  });

  it('finds nothing for an empty form', () => {
    expect(findSelectedState(states, '', '')).toBeUndefined();
  });
});

describe('stateFormPatch', () => {
  it('sets the state name and code and clears the LGA', () => {
    expect(stateFormPatch(states, 'OG')).toEqual({ state: 'Ogun', stateCode: 'OG', lgaId: '' });
  });

  it('clears everything when no state is chosen', () => {
    expect(stateFormPatch(states, '')).toEqual({ state: '', stateCode: '', lgaId: '' });
  });
});

// TTW-193: an emptied LGA select on an address that had an LGA is an explicit "remove it".
describe('lgaIdPayload', () => {
  it('sends the chosen LGA', () => {
    expect(lgaIdPayload('lga-ikeja', 'lga-ikeja')).toEqual({ lgaId: 'lga-ikeja' });
    expect(lgaIdPayload('lga-ikeja', null)).toEqual({ lgaId: 'lga-ikeja' });
  });

  it('sends null when the select is emptied and the saved address had an LGA', () => {
    expect(lgaIdPayload('', 'lga-ikeja')).toEqual({ lgaId: null });
  });

  it('sends nothing when the select is empty and the saved address had no LGA', () => {
    expect(lgaIdPayload('', null)).toEqual({});
    expect(lgaIdPayload('', undefined)).toEqual({});
  });
});

describe('isDeliverable (TTW-302)', () => {
  it('is false only when the API says so', () => {
    expect(isDeliverable({ deliverable: false })).toBe(false);
    expect(isDeliverable({ deliverable: true })).toBe(true);
    expect(isDeliverable({})).toBe(true);
  });
});

describe('lgaFormPatch (TTW-302)', () => {
  const lgas = [
    { id: 'lga-ikeja', name: 'Ikeja' },
    { id: 'lga-eti-osa', name: 'Eti-Osa' },
  ];

  it('fills an empty city with the LGA', () => {
    expect(lgaFormPatch(lgas, { city: '', lgaId: '' }, 'lga-ikeja')).toEqual({
      lgaId: 'lga-ikeja',
      city: 'Ikeja',
    });
  });

  it('moves a city that came from the previous LGA to the new one', () => {
    expect(lgaFormPatch(lgas, { city: 'Ikeja', lgaId: 'lga-ikeja' }, 'lga-eti-osa')).toEqual({
      lgaId: 'lga-eti-osa',
      city: 'Eti-Osa',
    });
  });

  it('keeps a city the customer typed', () => {
    expect(lgaFormPatch(lgas, { city: 'Maryland', lgaId: 'lga-ikeja' }, 'lga-eti-osa')).toEqual({
      lgaId: 'lga-eti-osa',
      city: 'Maryland',
    });
  });

  it('keeps the city when the LGA is emptied', () => {
    expect(lgaFormPatch(lgas, { city: 'Ikeja', lgaId: 'lga-ikeja' }, '')).toEqual({
      lgaId: '',
      city: 'Ikeja',
    });
  });
});

describe('cityAfterStateChange (TTW-302)', () => {
  const lgas = [{ id: 'lga-ikeja', name: 'Ikeja' }];

  it('clears a city that came from the LGA of the previous state', () => {
    expect(cityAfterStateChange(lgas, { city: 'Ikeja', lgaId: 'lga-ikeja' })).toBe('');
  });

  it('keeps a city the customer typed or one with no LGA behind it', () => {
    expect(cityAfterStateChange(lgas, { city: 'Maryland', lgaId: 'lga-ikeja' })).toBe('Maryland');
    expect(cityAfterStateChange(lgas, { city: 'Ikeja', lgaId: '' })).toBe('Ikeja');
    expect(cityAfterStateChange(undefined, { city: 'Ikeja', lgaId: 'lga-ikeja' })).toBe('Ikeja');
  });
});
