'use client';

/* eslint-disable react-hooks/set-state-in-effect -- Loaded zone data intentionally initializes the local edit form. */

import { AdminShell, formatAdminCurrency, formatAdminDate } from '@/components/admin-shell';
import { useMyAdminPermissions } from '@/lib/admin-permissions';
import {
  type AdminShippingRate,
  type AdminShippingZone,
  type Confirmation,
  type UncoveredState,
  NOT_CONFIRMED,
  createAdminShippingRate,
  createAdminShippingZoneArea,
  deleteAdminShippingRate,
  deleteAdminShippingRule,
  deleteAdminShippingZone,
  deleteAdminShippingZoneArea,
  getAdminGeoLgas,
  getAdminGeoStates,
  getAdminShippingZone,
  getAdminShippingZones,
  getPriceChangeWarning,
  getUncoveredStates,
  updateAdminShippingRate,
  updateAdminShippingZone,
} from '@/lib/shipping';
import {
  BASIS_UNIT,
  EMPTY_FEE_FIELDS,
  FeeBasisFields,
  readBrackets,
  type FeeFieldsValue,
} from '@/components/shipping-fee-basis-fields';
import { CurrencyCode, ShippingRateProvider } from '@tamiym/types';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  ConfirmDialog,
  EmptyState,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
} from '@tamiym/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

const PRIORITY_HELP =
  'Only decides between two active rates of the same service level: the lowest number is offered.';
const SERVICE_LEVEL_HELP =
  'Customers choose between the active service levels of their zone. Names are saved in capitals. Switch a rate off to stop offering it.';

/** Service levels are written in capitals, as the API saves them (TTW-153). */
const toServiceLevel = (value: string) => value.toUpperCase();

type ZoneFormState = {
  name: string;
  isActive: boolean;
};

type RateEditState = {
  serviceLevel: string;
  flatFee: string;
  priority: string;
  minDeliveryDays: string;
  maxDeliveryDays: string;
  isActive: boolean;
} & FeeFieldsValue;

/**
 * TTW-097: a correction or deletion. `run(false)` is tried first; when the API
 * answers that states would lose delivery, the admin is warned and confirms
 * before `run(true)`.
 */
type PendingAction = {
  title: string;
  description: string;
  confirmLabel: string;
  successMessage: string;
  run: (confirmed: Confirmation) => Promise<unknown>;
  onDone?: () => void;
  /** True when the action deletes the zone shown on this page. */
  removesZone?: boolean;
  warning?: UncoveredState[];
  /** TTW-242: the API says the price of some LGAs changes; the admin must confirm. */
  priceWarning?: string;
  /** What the admin has confirmed so far, sent again with the next try. */
  confirmed?: Confirmation;
};

/** TTW-242: where a state or an LGA already is, among the other active zones. */
function placeHolders(zones: AdminShippingZone[] | undefined, thisZoneId: string) {
  const states = new Map<string, { id: string; name: string }>();
  const lgas = new Map<string, { id: string; name: string }>();
  for (const zone of zones ?? []) {
    if (!zone.isActive || zone.id === thisZoneId) continue;
    for (const rule of zone.rules) {
      if (!rule.isActive || rule.countryCode !== 'NG') continue;
      if (rule.matchType === 'ADMIN1') states.set(rule.matchValue, zone);
      if (rule.matchType === 'ADMIN2') lgas.set(rule.matchValue, zone);
    }
  }
  return { states, lgas };
}

export default function AdminShippingZoneDetailPage() {
  const params = useParams<{ id: string }>();
  const zoneId = params.id;
  const router = useRouter();
  const queryClient = useQueryClient();
  // TTW-324: shipping writes need `shipping.manage`. Nothing is offered until the permissions are
  // known; the API refuses the writes anyway.
  const permissions = useMyAdminPermissions();
  const canManage = permissions.can('shipping.manage');
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const loadedZoneKey = useRef<string | null>(null);
  const [editingRateId, setEditingRateId] = useState<string | null>(null);
  const [rateEdit, setRateEdit] = useState<RateEditState | null>(null);
  const [zoneForm, setZoneForm] = useState<ZoneFormState>({ name: '', isActive: true });
  const [stateCode, setStateCode] = useState('');
  const [lgaId, setLgaId] = useState('');
  const [serviceLevel, setServiceLevel] = useState('STANDARD');
  const [flatFee, setFlatFee] = useState('');
  const [priority, setPriority] = useState('100');
  const [newFeeFields, setNewFeeFields] = useState<FeeFieldsValue>(EMPTY_FEE_FIELDS);
  const [minDeliveryDays, setMinDeliveryDays] = useState('');
  const [maxDeliveryDays, setMaxDeliveryDays] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const zoneQuery = useQuery({
    queryKey: ['admin-shipping-zone', zoneId],
    queryFn: () => getAdminShippingZone(zoneId),
  });
  const statesQuery = useQuery({
    queryKey: ['admin-geo-states'],
    queryFn: getAdminGeoStates,
    enabled: canManage,
  });
  const lgasQuery = useQuery({
    queryKey: ['admin-geo-lgas', stateCode],
    queryFn: () => getAdminGeoLgas(stateCode),
    enabled: canManage && Boolean(stateCode),
  });

  useEffect(() => {
    // Reload the form only for another zone or a saved change, not on every
    // refetch (a rate edit must not wipe a name being typed).
    const key = zoneQuery.data ? `${zoneQuery.data.id}:${zoneQuery.data.updatedAt}` : null;
    if (zoneQuery.data && key !== loadedZoneKey.current) {
      loadedZoneKey.current = key;
      setZoneForm({
        name: zoneQuery.data.name,
        isActive: zoneQuery.data.isActive,
      });
    }
  }, [zoneQuery.data]);

  async function execute(action: PendingAction, confirmed: Confirmation) {
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      await action.run(confirmed);
      if (action.removesZone) {
        // The zone is gone: drop its cache entry instead of refetching a 404.
        queryClient.removeQueries({ queryKey: ['admin-shipping-zone', zoneId] });
      } else {
        await queryClient.invalidateQueries({ queryKey: ['admin-shipping-zone', zoneId] });
      }
      await queryClient.invalidateQueries({ queryKey: ['admin-shipping-zones'] });
      setPending(null);
      setMessage(action.successMessage);
      action.onDone?.();
    } catch (actionError) {
      const uncovered = confirmed.coverage ? null : getUncoveredStates(actionError);
      const priceChange = confirmed.price ? null : getPriceChangeWarning(actionError);
      if (uncovered || priceChange) {
        setPending({
          ...action,
          warning: uncovered ?? undefined,
          // Each dialog shows only the warning that has just been raised.
          priceWarning: priceChange?.message,
          confirmed: {
            coverage: confirmed.coverage || Boolean(uncovered),
            price: confirmed.price || Boolean(priceChange),
          },
        });
        setDialogOpen(true);
      } else {
        setPending(null);
        setError((actionError as { message?: string }).message || 'We could not save this change.');
        if ((actionError as { statusCode?: number }).statusCode === 403) void permissions.refetch();
      }
    } finally {
      setBusy(false);
    }
  }

  function askToConfirm(action: PendingAction) {
    setMessage(null);
    setError(null);
    setPending(action);
    setDialogOpen(true);
  }

  function startEditingRate(rate: AdminShippingRate) {
    setEditingRateId(rate.id);
    setRateEdit({
      serviceLevel: rate.serviceLevel,
      flatFee: String(Number(rate.flatFee)),
      priority: String(rate.priority),
      minDeliveryDays: rate.minDeliveryDays != null ? String(rate.minDeliveryDays) : '',
      maxDeliveryDays: rate.maxDeliveryDays != null ? String(rate.maxDeliveryDays) : '',
      isActive: rate.isActive,
      feeBasis: rate.bracketBasis ?? 'FLAT',
      brackets: (rate.brackets ?? []).map((bracket) => ({
        minValue: String(bracket.minValue),
        fee: String(Number(bracket.fee)),
      })),
    });
  }

  function saveRate(rateId: string) {
    if (!rateEdit) return;
    const { brackets, problem } = readBrackets(rateEdit);
    if (problem) {
      setError(problem);
      return;
    }
    void execute(
      {
        title: 'Save rate',
        description: '',
        confirmLabel: 'Save',
        successMessage: 'Shipping rate updated. Existing orders keep the fee they were charged.',
        run: (confirmed) =>
          updateAdminShippingRate(
            rateId,
            {
              serviceLevel: rateEdit.serviceLevel.trim() || 'STANDARD',
              flatFee: Number(rateEdit.flatFee),
              priority: Number(rateEdit.priority),
              isActive: rateEdit.isActive,
              minDeliveryDays: rateEdit.minDeliveryDays ? Number(rateEdit.minDeliveryDays) : null,
              maxDeliveryDays: rateEdit.maxDeliveryDays ? Number(rateEdit.maxDeliveryDays) : null,
              // Only touch the brackets when there is something to set or clear.
              ...(rateEdit.feeBasis !== 'FLAT'
                ? { bracketBasis: rateEdit.feeBasis, brackets }
                : zoneQuery.data?.rates.find((rate) => rate.id === rateId)?.bracketBasis
                  ? { bracketBasis: null }
                  : {}),
            },
            confirmed
          ),
        onDone: () => {
          setEditingRateId(null);
          setRateEdit(null);
        },
      },
      NOT_CONFIRMED
    );
  }

  const dialogDescription = pending
    ? pending.priceWarning
      ? pending.priceWarning
      : pending.warning
        ? `${pending.warning.map((state) => state.name).join(', ')} would no longer have any delivery rate, so delivery quotes for customers there would stop working. ${pending.description}`
        : pending.description
    : undefined;

  const zonesQuery = useQuery({
    queryKey: ['admin-shipping-zones'],
    queryFn: getAdminShippingZones,
  });
  const holders = placeHolders(zonesQuery.data, zoneId);
  const stateHolder = stateCode ? holders.states.get(stateCode) : undefined;
  const lgaHolder = lgaId ? holders.lgas.get(lgaId) : undefined;
  const chosenState = (statesQuery.data ?? []).find((state) => state.code === stateCode);
  const chosenLga = (lgasQuery.data ?? []).find((lga) => lga.id === lgaId);
  // The whole state is in another active zone: only an LGA exception can be added.
  const stateTaken = Boolean(stateHolder) && !lgaId;

  // TTW-242: exceptions are read from the data, never typed, so they cannot go stale.
  const thisZone = zoneQuery.data;
  const heldStates = new Set(
    (thisZone?.rules ?? [])
      .filter((rule) => rule.isActive && rule.matchType === 'ADMIN1')
      .map((rule) => rule.matchValue)
  );
  const lgasInOtherZones = (zonesQuery.data ?? [])
    .filter((zone) => zone.isActive && zone.id !== zoneId)
    .flatMap((zone) =>
      zone.areas
        .filter((area) => area.lgaId && heldStates.has(area.stateCode))
        .map((area) => ({ lgaName: area.lga?.name ?? area.lgaId ?? '', zoneName: zone.name }))
    );

  function addArea() {
    const label = chosenLga
      ? `${chosenState?.name ?? stateCode} · ${chosenLga.name}`
      : (chosenState?.name ?? stateCode);
    void execute(
      {
        title: `Add ${label}?`,
        description: '',
        confirmLabel: 'Add',
        successMessage: 'Zone area added.',
        run: (confirmed) =>
          createAdminShippingZoneArea(zoneId, { stateCode, lgaId: lgaId || null }, confirmed),
        onDone: () => setLgaId(''),
      },
      NOT_CONFIRMED
    );
  }

  const newBracketProblem = readBrackets(newFeeFields).problem;

  const addRateMutation = useMutation({
    mutationFn: () => {
      const { brackets } = readBrackets(newFeeFields);
      return createAdminShippingRate(zoneId, {
        provider: ShippingRateProvider.INTERNAL,
        serviceLevel: serviceLevel.trim() || 'STANDARD',
        currency: CurrencyCode.NGN,
        flatFee: Number(flatFee),
        priority: Number(priority),
        minDeliveryDays: minDeliveryDays ? Number(minDeliveryDays) : null,
        maxDeliveryDays: maxDeliveryDays ? Number(maxDeliveryDays) : null,
        ...(newFeeFields.feeBasis !== 'FLAT'
          ? { bracketBasis: newFeeFields.feeBasis, brackets }
          : {}),
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['admin-shipping-zone', zoneId] });
      setMessage('Shipping rate added.');
      setError(null);
      setServiceLevel('STANDARD');
      setFlatFee('');
      setPriority('100');
      setNewFeeFields(EMPTY_FEE_FIELDS);
      setMinDeliveryDays('');
      setMaxDeliveryDays('');
    },
    onError: (mutationError: { message?: string }) => {
      setError(mutationError.message || 'We could not add the shipping rate.');
      if ((mutationError as { statusCode?: number }).statusCode === 403) void permissions.refetch();
      setMessage(null);
    },
  });

  return (
    <AdminShell
      activeNav="shipping"
      title="Shipping zone detail"
      description="Manage one zone’s activation, geographic coverage, and active delivery rates."
    >
      {zoneQuery.isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-14 w-full rounded-2xl" />
          ))}
        </div>
      ) : zoneQuery.isError || !zoneQuery.data ? (
        <Card className="rounded-[1.75rem] border-black/8 shadow-none">
          <CardContent className="p-8 text-sm text-red-700">
            We could not load this shipping zone.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          {message ? (
            <p role="status" className="text-sm text-emerald-700">
              {message}
            </p>
          ) : null}
          {error ? (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          ) : null}
          {permissions.isError ? (
            <p role="alert" className="text-sm text-red-700">
              We could not check what you are allowed to change.{' '}
              <button
                type="button"
                className="underline"
                onClick={() => void permissions.refetch()}
              >
                Try again
              </button>
            </p>
          ) : !permissions.isLoading && !canManage ? (
            <p role="note" className="text-sm text-black/65">
              You can view shipping but not change it.
            </p>
          ) : null}
          <div
            className={canManage ? 'grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]' : 'grid gap-6'}
          >
            <div className="space-y-6">
              <Card className="rounded-[1.75rem] border-black/8 shadow-none">
                <CardHeader>
                  <CardTitle>Zone summary</CardTitle>
                  <CardDescription>
                    Review the zone profile before changing delivery coverage or rate cards.
                  </CardDescription>
                </CardHeader>
                <CardContent className="grid gap-4 md:grid-cols-2">
                  <div className="rounded-2xl bg-[#f7f9fc] p-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-black/45">
                      Zone name
                    </p>
                    <p className="mt-2 text-lg font-semibold text-tamiym-blue">
                      {zoneQuery.data.name}
                    </p>
                    <p className="mt-2 text-xs text-black/55">
                      Updated {formatAdminDate(zoneQuery.data.updatedAt)}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-[#f7f9fc] p-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-black/45">
                      Coverage
                    </p>
                    <p className="mt-2 text-sm text-black/70">
                      {zoneQuery.data.areas.length} area(s), {zoneQuery.data.rules.length} rule(s),{' '}
                      {zoneQuery.data.rates.length} rate(s)
                    </p>
                    <p className="mt-2 text-xs text-black/55">
                      {zoneQuery.data.isActive ? 'Active for resolution' : 'Inactive'}
                    </p>
                  </div>
                </CardContent>
              </Card>

              <Card className="rounded-[1.75rem] border-black/8 shadow-none">
                <CardHeader>
                  <CardTitle>Coverage areas</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {lgasInOtherZones.length ? (
                    <p
                      role="note"
                      className="rounded-2xl bg-amber-50 px-4 py-3 text-xs text-amber-900"
                    >
                      {lgasInOtherZones.length} LGA
                      {lgasInOtherZones.length === 1 ? ' has' : 's have'} a different price (
                      {lgasInOtherZones
                        .map((item) => `${item.lgaName}, zone ${item.zoneName}`)
                        .join('; ')}
                      )
                    </p>
                  ) : null}
                  {zoneQuery.data.areas.length ? (
                    zoneQuery.data.areas.map((area) => (
                      <div
                        key={area.id}
                        className="flex items-start justify-between gap-3 rounded-2xl border border-black/8 bg-white px-4 py-3"
                      >
                        <div>
                          <p className="text-sm font-semibold text-tamiym-blue">
                            {area.state.name}
                            {area.lga ? ` · ${area.lga.name}` : ' · All LGAs'}
                          </p>
                          <p className="mt-1 text-xs text-black/55">State code: {area.stateCode}</p>
                          {area.lga && holders.states.get(area.stateCode) ? (
                            <p className="mt-1 text-xs font-medium text-amber-800">
                              Exception: the state of {area.state.name} is in zone{' '}
                              {holders.states.get(area.stateCode)?.name}
                            </p>
                          ) : null}
                        </div>
                        {canManage ? (
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={busy}
                            onClick={() => {
                              const label = area.lga
                                ? `${area.state.name} · ${area.lga.name}`
                                : area.state.name;
                              askToConfirm({
                                title: `Remove ${label} from this zone?`,
                                description:
                                  'Addresses there will no longer match this zone. The matching delivery rule is removed too.',
                                confirmLabel: 'Remove',
                                successMessage: `${label} removed from this zone.`,
                                run: (confirmed) =>
                                  deleteAdminShippingZoneArea(zoneId, area.id, confirmed),
                              });
                            }}
                          >
                            Remove
                            <span className="sr-only">
                              {' '}
                              {area.state.name}
                              {area.lga ? ` ${area.lga.name}` : ''}
                            </span>
                          </Button>
                        ) : null}
                      </div>
                    ))
                  ) : (
                    <p className="text-sm text-black/55">No areas mapped to this zone yet.</p>
                  )}
                </CardContent>
              </Card>

              <Card className="rounded-[1.75rem] border-black/8 shadow-none">
                <CardHeader>
                  <CardTitle>Delivery rules</CardTitle>
                  <CardDescription>
                    Rules decide which addresses belong to this zone. Adding a coverage area creates
                    one.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {zoneQuery.data.rules.length ? (
                    zoneQuery.data.rules.map((rule) => (
                      <div
                        key={rule.id}
                        className="flex items-start justify-between gap-3 rounded-2xl border border-black/8 bg-white px-4 py-3"
                      >
                        <div>
                          <p className="text-sm font-semibold text-tamiym-blue">
                            {rule.matchType} · {rule.matchValue}
                            {rule.matchContext ? ` (${rule.matchContext})` : ''}
                          </p>
                          <p className="mt-1 text-xs text-black/55">
                            {rule.countryCode} · {rule.isActive ? 'Active' : 'Inactive'}
                          </p>
                        </div>
                        {canManage ? (
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={busy}
                            onClick={() =>
                              askToConfirm({
                                title: 'Delete this delivery rule?',
                                description:
                                  'Addresses it matched will no longer map to this zone.',
                                confirmLabel: 'Delete rule',
                                successMessage: 'Delivery rule deleted.',
                                run: (confirmed) => deleteAdminShippingRule(rule.id, confirmed),
                              })
                            }
                          >
                            Delete
                            <span className="sr-only"> rule {rule.matchValue}</span>
                          </Button>
                        ) : null}
                      </div>
                    ))
                  ) : (
                    <p className="text-sm text-black/55">No delivery rules for this zone yet.</p>
                  )}
                </CardContent>
              </Card>

              <Card className="rounded-[1.75rem] border-black/8 shadow-none">
                <CardHeader>
                  <CardTitle>Rates</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {zoneQuery.data.rates.length ? (
                    zoneQuery.data.rates.map((rate) => (
                      <div
                        key={rate.id}
                        className="rounded-2xl border border-black/8 bg-white px-4 py-3"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="text-sm font-semibold text-tamiym-blue">
                              {rate.serviceLevel}
                            </p>
                            <p className="mt-1 text-xs text-black/55">
                              Priority {rate.priority} · {rate.provider}
                            </p>
                            {rate.offeredAtCheckout ? (
                              <p className="mt-1 text-xs font-semibold text-tamiym-blue">
                                Offered at checkout
                              </p>
                            ) : null}
                          </div>
                          <p className="text-sm font-semibold text-black">
                            {formatAdminCurrency(Number(rate.flatFee), rate.currency)}
                          </p>
                        </div>
                        <p className="mt-2 text-xs text-black/55">
                          Delivery window:{' '}
                          {rate.minDeliveryDays != null || rate.maxDeliveryDays != null
                            ? `${rate.minDeliveryDays ?? '?'}-${rate.maxDeliveryDays ?? '?'} day(s)`
                            : 'Not specified'}
                          {rate.isActive ? '' : ' · Inactive'}
                        </p>
                        {rate.bracketBasis && rate.brackets?.length ? (
                          <ul
                            className="mt-2 space-y-1 text-xs text-black/55"
                            aria-label={`${rate.serviceLevel} brackets`}
                          >
                            {rate.brackets.map((bracket) => (
                              <li key={bracket.minValue}>
                                From {bracket.minValue} {BASIS_UNIT[rate.bracketBasis!]}:{' '}
                                {formatAdminCurrency(Number(bracket.fee), rate.currency)}
                              </li>
                            ))}
                          </ul>
                        ) : null}
                        {canManage && editingRateId === rate.id && rateEdit ? (
                          <div className="mt-4 space-y-4 border-t border-black/8 pt-4">
                            <div className="space-y-2">
                              <Label htmlFor={`edit-service-${rate.id}`}>Service level</Label>
                              <Input
                                id={`edit-service-${rate.id}`}
                                value={rateEdit.serviceLevel}
                                onChange={(event) =>
                                  setRateEdit({
                                    ...rateEdit,
                                    serviceLevel: toServiceLevel(event.target.value),
                                  })
                                }
                              />
                              <p className="text-xs text-black/55">{SERVICE_LEVEL_HELP}</p>
                            </div>
                            <div className="grid gap-4 md:grid-cols-2">
                              <div className="space-y-2">
                                <Label htmlFor={`edit-fee-${rate.id}`}>Flat fee</Label>
                                <Input
                                  id={`edit-fee-${rate.id}`}
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  value={rateEdit.flatFee}
                                  onChange={(event) =>
                                    setRateEdit({ ...rateEdit, flatFee: event.target.value })
                                  }
                                />
                              </div>
                              <div className="space-y-2">
                                <Label htmlFor={`edit-priority-${rate.id}`}>Priority</Label>
                                <Input
                                  id={`edit-priority-${rate.id}`}
                                  type="number"
                                  min="0"
                                  value={rateEdit.priority}
                                  onChange={(event) =>
                                    setRateEdit({ ...rateEdit, priority: event.target.value })
                                  }
                                />
                                <p className="text-xs text-black/55">{PRIORITY_HELP}</p>
                              </div>
                              <div className="space-y-2">
                                <Label htmlFor={`edit-min-${rate.id}`}>Min delivery days</Label>
                                <Input
                                  id={`edit-min-${rate.id}`}
                                  type="number"
                                  min="0"
                                  value={rateEdit.minDeliveryDays}
                                  onChange={(event) =>
                                    setRateEdit({
                                      ...rateEdit,
                                      minDeliveryDays: event.target.value,
                                    })
                                  }
                                />
                              </div>
                              <div className="space-y-2">
                                <Label htmlFor={`edit-max-${rate.id}`}>Max delivery days</Label>
                                <Input
                                  id={`edit-max-${rate.id}`}
                                  type="number"
                                  min="0"
                                  value={rateEdit.maxDeliveryDays}
                                  onChange={(event) =>
                                    setRateEdit({
                                      ...rateEdit,
                                      maxDeliveryDays: event.target.value,
                                    })
                                  }
                                />
                              </div>
                            </div>
                            <FeeBasisFields
                              idPrefix={`edit-${rate.id}`}
                              value={rateEdit}
                              busy={busy}
                              onChange={(next) => setRateEdit({ ...rateEdit, ...next })}
                            />
                            <label className="flex items-center gap-3 text-sm">
                              <Checkbox
                                checked={rateEdit.isActive}
                                onCheckedChange={(checked) =>
                                  setRateEdit({ ...rateEdit, isActive: checked as boolean })
                                }
                              />
                              Rate is active
                            </label>
                            <div className="flex gap-2">
                              <Button
                                size="sm"
                                disabled={busy || !rateEdit.flatFee.trim()}
                                onClick={() => saveRate(rate.id)}
                              >
                                {busy ? 'Saving...' : 'Save rate'}
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busy}
                                onClick={() => {
                                  setEditingRateId(null);
                                  setRateEdit(null);
                                }}
                              >
                                Cancel
                              </Button>
                            </div>
                          </div>
                        ) : canManage ? (
                          <div className="mt-3 flex gap-2">
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() => startEditingRate(rate)}
                            >
                              Edit
                              <span className="sr-only"> {rate.serviceLevel} rate</span>
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() =>
                                askToConfirm({
                                  title: `Delete the ${rate.serviceLevel} rate?`,
                                  description:
                                    'Existing orders keep the fee they were charged; only new quotes are affected.',
                                  confirmLabel: 'Delete rate',
                                  successMessage: 'Shipping rate deleted.',
                                  run: (confirmed) => deleteAdminShippingRate(rate.id, confirmed),
                                })
                              }
                            >
                              Delete
                              <span className="sr-only"> {rate.serviceLevel} rate</span>
                            </Button>
                          </div>
                        ) : null}
                      </div>
                    ))
                  ) : (
                    <p className="text-sm text-black/55">No rates configured for this zone yet.</p>
                  )}
                </CardContent>
              </Card>
            </div>

            {canManage ? (
              <div className="space-y-6">
                <Card className="rounded-[1.75rem] border-black/8 shadow-none">
                  <CardHeader>
                    <CardTitle>Edit zone</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="zoneName">Zone name</Label>
                      <Input
                        id="zoneName"
                        value={zoneForm.name}
                        onChange={(event) =>
                          setZoneForm((current) => ({ ...current, name: event.target.value }))
                        }
                      />
                    </div>
                    <label className="flex items-start gap-3 rounded-2xl border border-black/8 bg-[#f7f9fc] p-4">
                      <Checkbox
                        className="mt-1"
                        checked={zoneForm.isActive}
                        onCheckedChange={(checked) =>
                          setZoneForm((current) => ({ ...current, isActive: checked as boolean }))
                        }
                      />
                      <div className="space-y-1">
                        <p className="text-sm font-semibold text-black">Zone is active</p>
                        <p className="text-xs leading-5 text-black/60">
                          Disable the zone if it should stop participating in delivery matching.
                        </p>
                      </div>
                    </label>
                    <Button
                      className="w-full"
                      onClick={() =>
                        void execute(
                          {
                            title: 'Save zone',
                            description: '',
                            confirmLabel: 'Save',
                            successMessage: 'Zone details updated.',
                            run: (confirmed) =>
                              updateAdminShippingZone(
                                zoneId,
                                { name: zoneForm.name.trim(), isActive: zoneForm.isActive },
                                confirmed
                              ),
                          },
                          NOT_CONFIRMED
                        )
                      }
                      disabled={busy || !zoneForm.name.trim()}
                    >
                      {busy ? 'Saving...' : 'Save zone'}
                    </Button>
                    <Button
                      className="w-full"
                      variant="outline"
                      onClick={() =>
                        askToConfirm({
                          title: `Delete zone “${zoneQuery.data?.name ?? ''}”?`,
                          description:
                            'The zone, its areas, rules and rates are deleted for good. Existing orders keep the fee they were charged.',
                          confirmLabel: 'Delete zone',
                          successMessage: 'Zone deleted.',
                          run: (confirmed) => deleteAdminShippingZone(zoneId, confirmed),
                          removesZone: true,
                          onDone: () => router.push('/admin/shipping/zones'),
                        })
                      }
                      disabled={busy}
                    >
                      Delete zone
                    </Button>
                  </CardContent>
                </Card>

                <Card className="rounded-[1.75rem] border-black/8 shadow-none">
                  <CardHeader>
                    <CardTitle>Add coverage area</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="stateCode">State</Label>
                      <Select
                        value={stateCode}
                        onValueChange={(val) => {
                          setStateCode(val);
                          setLgaId('');
                        }}
                      >
                        <SelectTrigger id="stateCode" className="h-11 w-full rounded-xl">
                          <SelectValue placeholder="Select state" />
                        </SelectTrigger>
                        <SelectContent>
                          {(statesQuery.data ?? []).map((state) => (
                            <SelectItem
                              key={state.code}
                              value={state.code}
                              disabled={!state.isActive}
                            >
                              {state.isActive ? state.name : `${state.name} (deactivated)`}
                              {holders.states.get(state.code)
                                ? ` — In zone ${holders.states.get(state.code)?.name}`
                                : ''}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="lgaId">LGA (optional)</Label>
                      <Select value={lgaId} onValueChange={setLgaId} disabled={!stateCode}>
                        <SelectTrigger id="lgaId" className="h-11 w-full rounded-xl">
                          <SelectValue placeholder="All LGAs in state" />
                        </SelectTrigger>
                        <SelectContent>
                          {(lgasQuery.data ?? []).map((lga) => (
                            <SelectItem
                              key={lga.id}
                              value={lga.id}
                              disabled={!lga.isActive || holders.lgas.has(lga.id)}
                            >
                              {lga.isActive ? lga.name : `${lga.name} (deactivated)`}
                              {holders.lgas.get(lga.id)
                                ? ` — In zone ${holders.lgas.get(lga.id)?.name}`
                                : ''}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <Button
                      className="w-full"
                      onClick={addArea}
                      disabled={busy || !stateCode || stateTaken || Boolean(lgaHolder)}
                    >
                      {busy ? 'Adding...' : 'Add coverage area'}
                    </Button>
                    {stateTaken ? (
                      <p role="note" className="text-xs text-amber-800">
                        {chosenState?.name ?? stateCode} is already in zone {stateHolder?.name}.
                        Choose an LGA to give it a different price, or remove the state from that
                        zone first.
                      </p>
                    ) : null}
                    {stateHolder && lgaId && !lgaHolder ? (
                      <p role="note" className="text-xs text-amber-800">
                        Exception: {chosenLga?.name ?? 'this LGA'} will have a different price from
                        the rest of {chosenState?.name ?? stateCode} (zone {stateHolder.name}). You
                        will be asked to confirm.
                      </p>
                    ) : null}
                  </CardContent>
                </Card>

                <Card className="rounded-[1.75rem] border-black/8 shadow-none">
                  <CardHeader>
                    <CardTitle>Add shipping rate</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="serviceLevel">Service level</Label>
                      <Input
                        id="serviceLevel"
                        value={serviceLevel}
                        onChange={(event) => setServiceLevel(toServiceLevel(event.target.value))}
                        placeholder="STANDARD"
                      />
                      <p className="text-xs text-black/55">{SERVICE_LEVEL_HELP}</p>
                    </div>
                    <div className="grid gap-4 md:grid-cols-2">
                      <div className="space-y-2">
                        <Label htmlFor="flatFee">Flat fee</Label>
                        <Input
                          id="flatFee"
                          type="number"
                          min="0"
                          step="0.01"
                          value={flatFee}
                          onChange={(event) => setFlatFee(event.target.value)}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="priority">Priority</Label>
                        <Input
                          id="priority"
                          type="number"
                          min="0"
                          value={priority}
                          onChange={(event) => setPriority(event.target.value)}
                        />
                        <p className="text-xs text-black/55">{PRIORITY_HELP}</p>
                      </div>
                    </div>
                    <div className="grid gap-4 md:grid-cols-2">
                      <div className="space-y-2">
                        <Label htmlFor="minDeliveryDays">Min delivery days</Label>
                        <Input
                          id="minDeliveryDays"
                          type="number"
                          min="0"
                          value={minDeliveryDays}
                          onChange={(event) => setMinDeliveryDays(event.target.value)}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="maxDeliveryDays">Max delivery days</Label>
                        <Input
                          id="maxDeliveryDays"
                          type="number"
                          min="0"
                          value={maxDeliveryDays}
                          onChange={(event) => setMaxDeliveryDays(event.target.value)}
                        />
                      </div>
                    </div>
                    <FeeBasisFields
                      idPrefix="new-rate"
                      value={newFeeFields}
                      busy={addRateMutation.isPending}
                      onChange={setNewFeeFields}
                    />
                    {newBracketProblem ? (
                      <p role="alert" className="text-xs text-red-700">
                        {newBracketProblem}
                      </p>
                    ) : null}
                    <Button
                      className="w-full"
                      onClick={() => {
                        setMessage(null);
                        setError(null);
                        addRateMutation.mutate();
                      }}
                      disabled={
                        addRateMutation.isPending || !flatFee.trim() || newBracketProblem !== null
                      }
                    >
                      {addRateMutation.isPending ? 'Adding...' : 'Add shipping rate'}
                    </Button>
                  </CardContent>
                </Card>
              </div>
            ) : null}
          </div>
        </div>
      )}
      <ConfirmDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={
          pending?.priceWarning
            ? 'Confirm the price change'
            : pending?.warning
              ? `${pending.title.replace(/\?$/, '')} anyway?`
              : (pending?.title ?? '')
        }
        description={dialogDescription}
        confirmLabel={
          pending?.warning || pending?.priceWarning
            ? 'Yes, continue'
            : (pending?.confirmLabel ?? 'Confirm')
        }
        destructive
        onConfirm={() => {
          if (pending) void execute(pending, pending.confirmed ?? NOT_CONFIRMED);
        }}
      />
    </AdminShell>
  );
}
