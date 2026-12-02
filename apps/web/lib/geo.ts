import { apiClient } from './api';

/** TTW-087: states and LGAs offered in the address forms. */
export interface GeoState {
  code: string;
  name: string;
  /** False when no shipping zone delivers here (TTW-301). Missing is read as delivered. */
  deliverable?: boolean;
}

export interface GeoLga {
  id: string;
  name: string;
  /** False when no shipping zone delivers here (TTW-301). Missing is read as delivered. */
  deliverable?: boolean;
}

/** TTW-302: a state or LGA is offered unless the API says it is not delivered to. */
export function isDeliverable(item: { deliverable?: boolean }): boolean {
  return item.deliverable !== false;
}

export async function getGeoStates() {
  return apiClient.get<GeoState[]>('/geo/states');
}

export async function getGeoLgas(stateCode: string) {
  return apiClient.get<GeoLga[]>(`/geo/states/${encodeURIComponent(stateCode)}/lgas`);
}

/**
 * The state selected in the form: the saved code when there is one, otherwise
 * the saved state text matched to the list by name. Undefined means "not in
 * our list", so the customer must choose one.
 */
export function findSelectedState(
  states: GeoState[] | undefined,
  stateCode: string,
  stateText: string
): GeoState | undefined {
  if (!states) return undefined;
  if (stateCode) return states.find((item) => item.code === stateCode);
  const typed = stateText.trim().toLowerCase();
  return typed ? states.find((item) => item.name.toLowerCase() === typed) : undefined;
}

/** Form fields that change with the state. Another state means another LGA list. */
export function stateFormPatch(states: GeoState[] | undefined, code: string) {
  const next = states?.find((item) => item.code === code);
  return { state: next?.name ?? '', stateCode: next?.code ?? '', lgaId: '' };
}

/**
 * TTW-193: the `lgaId` part of an address save. An LGA left empty on an address that had
 * one is an explicit "remove it" (null); on an address without one there is nothing to
 * send. The API keeps the saved LGA when `lgaId` is absent.
 */
export function lgaIdPayload(formLgaId: string, savedLgaId: string | null | undefined) {
  if (formLgaId) return { lgaId: formLgaId };
  return savedLgaId ? { lgaId: null } : {};
}

/**
 * TTW-302: the form fields that change with the LGA. An empty city, or one filled from the
 * previous LGA, follows the LGA; a city the customer typed stays.
 */
export function lgaFormPatch(
  lgas: GeoLga[] | undefined,
  current: { city: string; lgaId: string },
  nextLgaId: string
) {
  const next = lgas?.find((item) => item.id === nextLgaId);
  const previous = lgas?.find((item) => item.id === current.lgaId);
  const followsLga = current.city.trim() === '' || current.city === previous?.name;
  return { lgaId: nextLgaId, city: next && followsLga ? next.name : current.city };
}

/** TTW-302: another state means another LGA list, so a city that came from the old LGA goes. */
export function cityAfterStateChange(
  lgas: GeoLga[] | undefined,
  current: { city: string; lgaId: string }
): string {
  const previous = lgas?.find((item) => item.id === current.lgaId);
  return previous && current.city === previous.name ? '' : current.city;
}
