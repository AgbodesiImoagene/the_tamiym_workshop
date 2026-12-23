'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { ApiError, User, authApi } from '@/lib/auth';
import { getUserAddresses, upsertPrimaryAddress, type ShippingAddress } from '@/lib/addresses';
import {
  clearCampaignCart,
  loadCampaignCart,
  removeVariantFromCart,
  saveCampaignCart,
  setPendingOrderId,
  withNewIdempotencyKey,
  type CampaignCart,
} from '@/lib/campaign-cart';
import {
  cartLinesToQuoteItems,
  createCampaignOrder,
  initiateOrderPayment,
  quoteCampaignOrder,
  type CampaignOrderQuote,
} from '@/lib/campaign-checkout';
import {
  cityAfterStateChange,
  findSelectedState,
  getGeoLgas,
  getGeoStates,
  isDeliverable,
  lgaFormPatch,
  lgaIdPayload,
  stateFormPatch,
  type GeoLga,
  type GeoState,
} from '@/lib/geo';
import {
  getPublicFundraiser,
  productNameForVariant,
  type PublicFundraiserProduct,
} from '@/lib/fundraisers';
import {
  ADDRESS_LGA_REQUIRED_MESSAGE,
  ADDRESS_STATE_NOT_DELIVERABLE_MESSAGE,
  discountCodeErrorMessage,
  isAddressStateNotDeliverable,
  isAddressLgaRequired,
  isServiceLevelNotOffered,
  isShippingNotCovered,
  unavailableLineVariantId,
  SERVICE_LEVEL_NOT_OFFERED_MESSAGE,
  SHIPPING_NOT_COVERED_MESSAGE,
} from '@/lib/checkout-errors';
import {
  deliveryDaysText,
  optionChangeNeedsNewOrderKey,
  selectedServiceLevel,
  serviceLevelLabel,
} from '@/lib/delivery-options';
import { webLoginWithNext, webRegisterWithNext } from '@/lib/site';

interface CheckoutFormState {
  recipientName: string;
  phone: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  stateCode: string;
  lgaId: string;
  postalCode: string;
  country: string;
}

function addressToForm(address?: ShippingAddress | null): CheckoutFormState {
  return {
    recipientName: address?.recipientName || '',
    phone: address?.phone || '',
    addressLine1: address?.addressLine1 || '',
    addressLine2: address?.addressLine2 || '',
    city: address?.city || '',
    state: address?.state || '',
    stateCode: address?.stateCode || '',
    lgaId: address?.lgaId || '',
    postalCode: address?.postalCode || '',
    country: address?.country || 'Nigeria',
  };
}

function formatCurrency(amount: number, currency: string) {
  return new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: currency || 'NGN',
  }).format(amount);
}

export default function FundraiserCheckoutPage() {
  const params = useParams<{ slug: string }>();
  const router = useRouter();
  const slug = typeof params.slug === 'string' ? params.slug : '';
  const checkoutPath = `/fundraiser/${slug}/checkout`;

  const [user, setUser] = useState<User | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [cart, setCart] = useState<CampaignCart | null>(null);
  const [campaignTitle, setCampaignTitle] = useState<string | null>(null);
  const [fundraiserProducts, setFundraiserProducts] = useState<PublicFundraiserProduct[]>();
  // TTW-300: the API refused a line whose variant is gone; '' when it did not say which.
  const [goneVariantId, setGoneVariantId] = useState<string | null>(null);
  const [campaignMismatch, setCampaignMismatch] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [quote, setQuote] = useState<CampaignOrderQuote | null>(null);
  const [quoteAccepted, setQuoteAccepted] = useState(false);
  // TTW-153: the delivery option the customer chose (null: the server picks one).
  const [serviceLevel, setServiceLevel] = useState<string | null>(null);
  // TTW-096: the code being typed, the code the current quote was priced with (the one
  // sent with the order), and why the last one was refused.
  const [discountCodeInput, setDiscountCodeInput] = useState('');
  const [appliedCode, setAppliedCode] = useState<string | undefined>(undefined);
  const [discountCodeError, setDiscountCodeError] = useState<string | null>(null);
  const [isQuoting, setIsQuoting] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [form, setForm] = useState<CheckoutFormState>(() => addressToForm());
  // LGA currently saved on the account address (TTW-193): emptying it must be sent as null.
  const [savedLgaId, setSavedLgaId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function bootstrap() {
      try {
        const me = await authApi.getMe();
        if (cancelled) return;
        setUser(me);
        // The cart lives in this browser; read it once the session is known.
        const loaded = loadCampaignCart();
        setCart(loaded);
        if (!loaded || loaded.lines.length === 0) {
          setError('Your cart is empty. Choose a product on the fundraiser page first.');
        }
        if (!me.emailVerified) {
          router.replace(`/auth/verify?next=${encodeURIComponent(checkoutPath)}`);
          return;
        }
      } catch (err) {
        const apiError = err as ApiError;
        if (apiError.statusCode === 401) {
          router.replace(webLoginWithNext(checkoutPath));
          return;
        }
        if (!cancelled) {
          setError(apiError.message || 'Failed to load your session');
        }
      } finally {
        if (!cancelled) setAuthChecked(true);
      }
    }
    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [checkoutPath, router]);

  const cartCampaignId = cart && cart.lines.length > 0 ? cart.campaignId : null;

  useEffect(() => {
    if (!authChecked || !user || !cartCampaignId) return;

    let cancelled = false;
    async function matchCampaign() {
      try {
        const fundraiser = await getPublicFundraiser(slug);
        if (cancelled) return;
        if (!fundraiser) {
          setError('We could not load this fundraiser right now.');
          return;
        }
        setCampaignTitle(fundraiser.title);
        setFundraiserProducts(fundraiser.products);
        if (fundraiser.id !== cartCampaignId) {
          setCampaignMismatch(true);
          setError('This checkout page does not match the campaign in your cart.');
        }
      } catch {
        if (!cancelled) {
          setError('We could not load this fundraiser right now.');
        }
      }
    }
    void matchCampaign();

    void (async () => {
      try {
        const addresses = await getUserAddresses();
        if (cancelled) return;
        const address = addresses.find((item) => item.isDefault) ?? addresses[0];
        if (address) {
          setSavedLgaId(address.lgaId ?? null);
          setForm(addressToForm(address));
        }
      } catch {
        // Address form stays blank; user can create one.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authChecked, user, slug, cartCampaignId]);

  // TTW-087: states and LGAs come from our list; the state is never typed.
  const [states, setStates] = useState<GeoState[] | undefined>();
  const [statesFailed, setStatesFailed] = useState(false);
  const [statesAttempt, setStatesAttempt] = useState(0);
  // LGAs are kept with the state they were loaded for, so another state never
  // shows the previous list while the new one loads.
  const [lgaResult, setLgaResult] = useState<{
    stateCode: string;
    attempt: number;
    lgas?: GeoLga[];
    failed?: boolean;
  } | null>(null);
  const [lgasAttempt, setLgasAttempt] = useState(0);

  useEffect(() => {
    if (!authChecked || !user) return;
    let cancelled = false;
    getGeoStates().then(
      (list) => {
        if (!cancelled) setStates(list);
      },
      () => {
        if (!cancelled) setStatesFailed(true);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [authChecked, user, statesAttempt]);

  const selectedState = useMemo(
    () => findSelectedState(states, form.stateCode, form.state),
    [states, form.stateCode, form.state]
  );
  const selectedStateCode = selectedState?.code;
  const savedStateNotListed = !!states && !selectedState && form.state.trim() !== '';

  useEffect(() => {
    if (!selectedStateCode) return;
    let cancelled = false;
    getGeoLgas(selectedStateCode).then(
      (list) => {
        if (!cancelled)
          setLgaResult({ stateCode: selectedStateCode, attempt: lgasAttempt, lgas: list });
      },
      () => {
        if (!cancelled)
          setLgaResult({ stateCode: selectedStateCode, attempt: lgasAttempt, failed: true });
      }
    );
    return () => {
      cancelled = true;
    };
  }, [selectedStateCode, lgasAttempt]);

  const currentLgaResult =
    lgaResult && lgaResult.stateCode === selectedStateCode && lgaResult.attempt === lgasAttempt
      ? lgaResult
      : null;
  const lgas = currentLgaResult?.lgas;
  const selectedLga = lgas?.find((item) => item.id === form.lgaId);
  // TTW-302: told before the quote, from the lists; the quote stays the authority.
  const notDeliveredArea =
    (!!selectedState && !isDeliverable(selectedState)) ||
    (!!selectedLga && !isDeliverable(selectedLga));
  const lgasFailed = !!currentLgaResult?.failed;

  const lineCount = useMemo(
    () => cart?.lines.reduce((sum, line) => sum + line.quantity, 0) ?? 0,
    [cart]
  );

  async function ensureAddress() {
    const address = await upsertPrimaryAddress({
      recipientName: form.recipientName || undefined,
      phone: form.phone || undefined,
      addressLine1: form.addressLine1,
      addressLine2: form.addressLine2 || undefined,
      city: form.city,
      state: selectedState?.name ?? form.state,
      ...(selectedState ? { stateCode: selectedState.code } : {}),
      ...lgaIdPayload(form.lgaId, savedLgaId),
      postalCode: form.postalCode || undefined,
      // TTW-302: the form shows Nigeria only, so that is what is saved.
      country: 'Nigeria',
    });
    setSavedLgaId(address.lgaId ?? null);
    return address.id;
  }

  async function handleReviewQuote(chosenLevel: string | null = serviceLevel) {
    if (!cart) return;
    setError(null);
    setDiscountCodeError(null);
    setGoneVariantId(null);
    setQuoteAccepted(false);
    setIsQuoting(true);
    const code = discountCodeInput.trim() || undefined;
    try {
      const shippingAddressId = await ensureAddress();
      const nextQuote = await quoteCampaignOrder(cart.campaignId, {
        shippingAddressId,
        items: cartLinesToQuoteItems(cart.lines),
        ...(chosenLevel ? { serviceLevel: chosenLevel } : {}),
        ...(code ? { discountCode: code } : {}),
      });
      setQuote(nextQuote);
      setAppliedCode(code);
    } catch (err) {
      // TTW-096: the code was refused; the customer fixes or clears it and reviews again.
      const codeMessage = discountCodeErrorMessage(err);
      if (codeMessage !== null) {
        setQuote(null);
        setAppliedCode(undefined);
        setDiscountCodeError(codeMessage);
        return;
      }
      // TTW-153: the chosen option is gone; the customer reviews the quote again.
      if (isServiceLevelNotOffered(err)) {
        setServiceLevel(null);
        setQuote(null);
        setError(SERVICE_LEVEL_NOT_OFFERED_MESSAGE);
        return;
      }
      if (isShippingNotCovered(err)) {
        setQuote(null);
        setError(SHIPPING_NOT_COVERED_MESSAGE);
        return;
      }
      // TTW-217: the saved address is in a state we stopped delivering to.
      if (isAddressStateNotDeliverable(err)) {
        setQuote(null);
        setError(ADDRESS_STATE_NOT_DELIVERABLE_MESSAGE);
        return;
      }
      if (isAddressLgaRequired(err)) {
        setQuote(null);
        setError(ADDRESS_LGA_REQUIRED_MESSAGE);
        return;
      }
      const goneId = unavailableLineVariantId(err);
      if (goneId !== null) {
        setQuote(null);
        setGoneVariantId(goneId);
        return;
      }
      const apiError = err as ApiError;
      if (apiError.code === 'EMAIL_NOT_VERIFIED') {
        router.replace(`/auth/verify?next=${encodeURIComponent(checkoutPath)}`);
        return;
      }
      setError(apiError.message || 'Failed to calculate your quote');
    } finally {
      setIsQuoting(false);
    }
  }

  const currentLevel = serviceLevel ?? selectedServiceLevel(quote?.shippingOptions);

  async function handlePlaceOrder() {
    if (!cart || !quote || !quoteAccepted) return;
    setError(null);
    setGoneVariantId(null);
    setIsSubmitting(true);
    try {
      const shippingAddressId = await ensureAddress();
      const createdOrder = await createCampaignOrder(cart.campaignId, {
        shippingAddressId,
        items: cartLinesToQuoteItems(cart.lines),
        idempotencyKey: cart.idempotencyKey,
        ...(currentLevel ? { serviceLevel: currentLevel } : {}),
        ...(appliedCode ? { discountCode: appliedCode } : {}),
      });
      const withPending = setPendingOrderId(cart, createdOrder.id);
      saveCampaignCart(withPending);
      setCart(withPending);

      const payment = await initiateOrderPayment(createdOrder.id, user?.email);
      window.location.assign(payment.authorizationUrl);
    } catch (err) {
      // TTW-153: the chosen option is gone; nothing was created.
      if (isServiceLevelNotOffered(err)) {
        setServiceLevel(null);
        setQuote(null);
        setQuoteAccepted(false);
        setError(SERVICE_LEVEL_NOT_OFFERED_MESSAGE);
        return;
      }
      // TTW-096: the code stopped applying since the quote (limit reached); nothing was created.
      const codeMessage = discountCodeErrorMessage(err, { hadCode: Boolean(appliedCode) });
      if (codeMessage !== null) {
        setQuote(null);
        setQuoteAccepted(false);
        setAppliedCode(undefined);
        setDiscountCodeError(codeMessage);
        return;
      }
      // Nothing was created: the customer corrects the address, the cart stays (TTW-086).
      if (isShippingNotCovered(err)) {
        setQuote(null);
        setQuoteAccepted(false);
        setError(SHIPPING_NOT_COVERED_MESSAGE);
        return;
      }
      if (isAddressStateNotDeliverable(err)) {
        setQuote(null);
        setQuoteAccepted(false);
        setError(ADDRESS_STATE_NOT_DELIVERABLE_MESSAGE);
        return;
      }
      if (isAddressLgaRequired(err)) {
        setQuote(null);
        setQuoteAccepted(false);
        setError(ADDRESS_LGA_REQUIRED_MESSAGE);
        return;
      }
      const goneId = unavailableLineVariantId(err);
      if (goneId !== null) {
        setQuote(null);
        setQuoteAccepted(false);
        setGoneVariantId(goneId);
        return;
      }
      const apiError = err as ApiError;
      if (apiError.code === 'EMAIL_NOT_VERIFIED') {
        router.replace(`/auth/verify?next=${encodeURIComponent(checkoutPath)}`);
        return;
      }
      // The key was already used with other content (e.g. an edited address):
      // start a new revision of the same lines and ask for a fresh quote (TTW-037).
      if (apiError.code === 'IDEMPOTENCY_KEY_PAYLOAD_MISMATCH') {
        const rotated = withNewIdempotencyKey(cart);
        saveCampaignCart(rotated);
        setCart(rotated);
        setQuote(null);
        setQuoteAccepted(false);
        setError('Your cart or address changed. Review the quote again.');
        return;
      }
      setError(apiError.message || 'We could not start payment for this order.');
    } finally {
      setIsSubmitting(false);
    }
  }

  // Choosing another delivery option prices the quote again with it. An order already created
  // for this cart revision keeps its option (the API refuses a known key with another one), so
  // a new revision starts first.
  function handleChooseOption(level: string) {
    if (!cart || level === currentLevel || isQuoting) return;
    if (optionChangeNeedsNewOrderKey(cart)) {
      const rotated = withNewIdempotencyKey(cart);
      saveCampaignCart(rotated);
      setCart(rotated);
    }
    setServiceLevel(level);
    void handleReviewQuote(level);
  }

  function handleRemoveGoneLine() {
    if (cart && goneVariantId) {
      const next = removeVariantFromCart(cart, goneVariantId);
      if (next) {
        saveCampaignCart(next);
        setCart(next);
      } else {
        clearCampaignCart();
        setCart(null);
      }
    }
    setGoneVariantId(null);
    setQuote(null);
    setQuoteAccepted(false);
  }

  function handleDiscardCart() {
    clearCampaignCart();
    setCart(null);
    setQuote(null);
    router.push(`/fundraiser/${slug}`);
  }

  if (!authChecked) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-sm text-muted-foreground">
        Checking your session…
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-8 px-6 py-12 lg:px-8">
      <div className="space-y-2">
        <p className="text-xs font-bold uppercase tracking-wide text-black/55">
          Fundraiser checkout
        </p>
        <h1 className="text-3xl font-bold tracking-[-0.02em] text-tamiym-blue">
          {campaignTitle || 'Complete your order'}
        </h1>
        <p className="text-sm text-black/70">
          Review shipping, accept the authoritative quote, then continue to Paystack. Prices in your
          browser cart are never trusted for settlement.
        </p>
      </div>

      {goneVariantId !== null ? (
        <div
          role="alert"
          className="space-y-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          <p>
            {cart ? (
              <>
                <span className="font-semibold">
                  {productNameForVariant(cart.lines, fundraiserProducts, goneVariantId) ??
                    'An item in your cart'}
                </span>{' '}
                is no longer available for ordering. Remove it from your cart, or go back to the
                fundraiser to choose another option.
              </>
            ) : null}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            {goneVariantId ? (
              <button
                type="button"
                onClick={handleRemoveGoneLine}
                className="enabled:hover:bg-red-50 transition inline-flex rounded-lg border border-red-700 px-4 py-2 font-semibold"
              >
                Remove from cart
              </button>
            ) : null}
            <Link
              href={`/fundraiser/${slug}`}
              className="hover:opacity-80 transition font-semibold underline"
            >
              Back to the fundraiser
            </Link>
          </div>
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {error}
        </div>
      ) : null}

      {!cart || cart.lines.length === 0 || campaignMismatch ? (
        <div className="space-y-4 rounded-2xl border border-dashed border-black/20 bg-white p-6">
          <p className="text-sm text-black/70">
            {campaignMismatch
              ? 'Open the fundraiser that matches your cart, or discard the cart and start again.'
              : 'Add a product from the fundraiser page before checking out.'}
          </p>
          <div className="flex flex-wrap gap-3">
            <Link
              href={`/fundraiser/${slug}`}
              className="hover:bg-tamiym-blue/90 transition inline-flex rounded-lg bg-tamiym-blue px-5 py-3 text-sm font-semibold text-white"
            >
              Back to fundraiser
            </Link>
            {cart ? (
              <button
                type="button"
                onClick={handleDiscardCart}
                className="enabled:hover:bg-black/5 transition inline-flex rounded-lg border border-black/15 px-5 py-3 text-sm font-semibold"
              >
                Discard cart
              </button>
            ) : null}
            <Link
              href={webRegisterWithNext(checkoutPath)}
              className="hover:bg-black/5 transition inline-flex rounded-lg border border-black/15 px-5 py-3 text-sm font-semibold"
            >
              Create account
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-8">
          <section className="space-y-3 rounded-2xl border border-black/10 bg-white p-6">
            <h2 className="text-lg font-bold text-black">Cart</h2>
            <p className="text-sm text-black/65">
              {lineCount} item{lineCount === 1 ? '' : 's'} · campaign-scoped · ids only
            </p>
            <ul className="space-y-2 text-sm text-black/80">
              {cart.lines.map((line) => (
                <li key={`${line.campaignProductId}:${line.variantId}`}>
                  Variant {line.variantId.slice(0, 8)}… · qty {line.quantity}
                </li>
              ))}
            </ul>
            {cart.pendingOrderId ? (
              <p className="text-xs text-black/55">
                Pending order retained:{' '}
                <Link
                  href={`/orders/${cart.pendingOrderId}/confirm`}
                  className="hover:opacity-80 transition font-semibold text-tamiym-blue underline"
                >
                  resume confirmation
                </Link>
              </p>
            ) : null}
            <button
              type="button"
              onClick={handleDiscardCart}
              className="enabled:hover:opacity-80 transition text-sm font-semibold text-red-700 underline"
            >
              Discard cart
            </button>
          </section>

          <section className="space-y-4 rounded-2xl border border-black/10 bg-white p-6">
            <h2 className="text-lg font-bold text-black">Delivery address</h2>
            <div className="grid gap-4 md:grid-cols-2">
              {(
                [
                  ['recipientName', 'Recipient name'],
                  ['phone', 'Phone'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="space-y-2 text-sm font-medium text-black">
                  <span>{label}</span>
                  <input
                    value={form[key]}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, [key]: event.target.value }))
                    }
                    className="h-11 w-full rounded-xl border border-black/15 px-4 outline-none"
                  />
                </label>
              ))}
              <div className="space-y-2 text-sm font-medium text-black">
                <label htmlFor="fundraiser-state" className="block">
                  State
                </label>
                <select
                  id="fundraiser-state"
                  value={selectedState?.code ?? ''}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      ...stateFormPatch(states, event.target.value),
                      city: cityAfterStateChange(lgas, current),
                    }))
                  }
                  disabled={!states}
                  className="h-11 w-full rounded-xl border border-black/15 bg-white px-4 outline-none"
                >
                  <option value="">{states ? 'Select a state' : 'Loading states...'}</option>
                  {(states ?? []).map((item) => (
                    <option
                      key={item.code}
                      value={item.code}
                      disabled={!isDeliverable(item) && item.code !== selectedState?.code}
                    >
                      {isDeliverable(item) ? item.name : `${item.name} - Not delivered yet`}
                    </option>
                  ))}
                </select>
                {statesFailed ? (
                  <p className="text-xs font-normal text-red-700">
                    We could not load the states.{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setStatesFailed(false);
                        setStatesAttempt((n) => n + 1);
                      }}
                      className="font-semibold underline"
                    >
                      Try again
                    </button>
                  </p>
                ) : null}
                {savedStateNotListed ? (
                  <p className="text-xs font-normal text-red-700">
                    {/* TTW-217: a saved state code missing from the active list was deactivated. */}
                    {form.stateCode
                      ? ADDRESS_STATE_NOT_DELIVERABLE_MESSAGE
                      : 'Choose a state from the list.'}
                  </p>
                ) : null}
              </div>
              <div className="space-y-2 text-sm font-medium text-black">
                <label htmlFor="fundraiser-lga" className="block">
                  LGA
                </label>
                <select
                  id="fundraiser-lga"
                  value={form.lgaId}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      ...lgaFormPatch(lgas, current, event.target.value),
                    }))
                  }
                  disabled={!selectedState || (!lgas && !lgasFailed)}
                  className="h-11 w-full rounded-xl border border-black/15 bg-white px-4 outline-none"
                >
                  <option value="">
                    {!selectedState
                      ? 'Select a state first'
                      : !lgas && !lgasFailed
                        ? 'Loading LGAs...'
                        : 'Select an LGA'}
                  </option>
                  {(lgas ?? []).map((item) => (
                    <option
                      key={item.id}
                      value={item.id}
                      disabled={!isDeliverable(item) && item.id !== form.lgaId}
                    >
                      {isDeliverable(item) ? item.name : `${item.name} - Not delivered yet`}
                    </option>
                  ))}
                </select>
                {lgasFailed ? (
                  <p className="text-xs font-normal text-red-700">
                    We could not load the LGAs.{' '}
                    <button
                      type="button"
                      onClick={() => setLgasAttempt((n) => n + 1)}
                      className="enabled:hover:opacity-80 transition font-semibold underline"
                    >
                      Try again
                    </button>
                  </p>
                ) : null}
                {notDeliveredArea ? (
                  <p className="text-xs font-normal text-red-700">
                    We don&apos;t deliver to this area yet. Choose a state and LGA that are not
                    greyed out, or use another delivery address.
                  </p>
                ) : null}
              </div>
              <div className="space-y-2 text-sm font-medium text-black">
                <label htmlFor="fundraiser-city" className="block">
                  City
                </label>
                <input
                  id="fundraiser-city"
                  aria-describedby="fundraiser-city-help"
                  value={form.city}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, city: event.target.value }))
                  }
                  className="h-11 w-full rounded-xl border border-black/15 px-4 outline-none"
                  placeholder="City or area"
                />
                <p id="fundraiser-city-help" className="text-xs font-normal text-black/60">
                  Town or area. We fill it from your LGA; change it if needed.
                </p>
              </div>
              <label className="space-y-2 text-sm font-medium text-black">
                <span>Address line 1</span>
                <input
                  value={form.addressLine1}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, addressLine1: event.target.value }))
                  }
                  className="h-11 w-full rounded-xl border border-black/15 px-4 outline-none"
                />
              </label>
              <label className="space-y-2 text-sm font-medium text-black">
                <span>Address line 2</span>
                <input
                  value={form.addressLine2}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, addressLine2: event.target.value }))
                  }
                  className="h-11 w-full rounded-xl border border-black/15 px-4 outline-none"
                />
              </label>
              <label className="space-y-2 text-sm font-medium text-black">
                <span>Postal code</span>
                <input
                  value={form.postalCode}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, postalCode: event.target.value }))
                  }
                  className="h-11 w-full rounded-xl border border-black/15 px-4 outline-none"
                />
              </label>
              <div className="space-y-2 text-sm font-medium text-black">
                <label htmlFor="fundraiser-country" className="block">
                  Country
                </label>
                <input
                  id="fundraiser-country"
                  aria-describedby="fundraiser-country-help"
                  value="Nigeria"
                  readOnly
                  className="h-11 w-full cursor-not-allowed rounded-xl border border-black/15 bg-black/5 px-4 text-black/70 outline-none"
                />
                <p id="fundraiser-country-help" className="text-xs font-normal text-black/60">
                  We deliver within Nigeria only.
                </p>
              </div>
            </div>
            <div className="space-y-1 text-sm font-semibold text-black">
              <label htmlFor="fundraiser-discount-code">Discount code (optional)</label>
              <input
                id="fundraiser-discount-code"
                value={discountCodeInput}
                onChange={(event) => setDiscountCodeInput(event.target.value)}
                maxLength={64}
                autoComplete="off"
                className="h-11 w-full rounded-xl border border-black/15 px-4 font-normal text-black outline-none"
              />
              {discountCodeError ? (
                <p role="alert" className="text-xs font-normal text-red-700">
                  {discountCodeError}
                </p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => void handleReviewQuote()}
              disabled={
                isQuoting || !form.addressLine1 || !form.city || !selectedState || notDeliveredArea
              }
              className="enabled:hover:bg-tamiym-blue/90 transition inline-flex rounded-lg bg-tamiym-blue px-5 py-3 text-sm font-semibold text-white disabled:opacity-50"
            >
              {isQuoting ? 'Calculating…' : 'Review authoritative quote'}
            </button>
          </section>

          {quote ? (
            <section className="space-y-4 rounded-2xl border border-black/10 bg-white p-6">
              <h2 className="text-lg font-bold text-black">Quote</h2>
              <dl className="grid gap-2 text-sm text-black/80 sm:grid-cols-2">
                <div>
                  <dt className="text-black/50">Subtotal</dt>
                  <dd className="font-semibold">
                    {formatCurrency(quote.subtotalAmount, quote.currency)}
                  </dd>
                </div>
                <div>
                  <dt className="text-black/50">Discount</dt>
                  <dd className="font-semibold">
                    {formatCurrency(quote.discountAmount, quote.currency)}
                  </dd>
                </div>
                <div>
                  <dt className="text-black/50">Shipping</dt>
                  <dd className="font-semibold">
                    {formatCurrency(quote.shippingFee, quote.currency)}
                  </dd>
                </div>
                <div>
                  <dt className="text-black/50">Total</dt>
                  <dd className="font-semibold">
                    {formatCurrency(quote.totalAmount, quote.currency)}
                  </dd>
                </div>
              </dl>
              {quote.shippingOptions && quote.shippingOptions.length > 1 ? (
                <fieldset className="space-y-2 rounded-xl border border-black/10 p-3">
                  <legend className="px-1 text-sm font-semibold text-black">Delivery option</legend>
                  {quote.shippingOptions.map((option) => {
                    const days = deliveryDaysText(option.minDeliveryDays, option.maxDeliveryDays);
                    return (
                      <label
                        key={option.serviceLevel}
                        className="flex cursor-pointer items-center justify-between gap-3 text-sm text-black"
                      >
                        <span className="flex items-center gap-2">
                          <input
                            type="radio"
                            name="delivery-option"
                            checked={option.serviceLevel === currentLevel}
                            disabled={isQuoting}
                            onChange={() => handleChooseOption(option.serviceLevel)}
                          />
                          <span>
                            {serviceLevelLabel(option.serviceLevel)}
                            {days ? <span className="text-black/55"> · {days}</span> : null}
                          </span>
                        </span>
                        <span className="font-semibold">
                          {formatCurrency(option.fee, option.currency)}
                        </span>
                      </label>
                    );
                  })}
                </fieldset>
              ) : null}
              {quote.shippingOptions?.length === 1
                ? (() => {
                    const days = deliveryDaysText(
                      quote.shippingOptions[0].minDeliveryDays,
                      quote.shippingOptions[0].maxDeliveryDays
                    );
                    return days ? (
                      <p className="text-xs text-black/55">Estimated delivery: {days}</p>
                    ) : null;
                  })()
                : null}
              <label className="flex items-start gap-3 text-sm text-black">
                <input
                  type="checkbox"
                  checked={quoteAccepted}
                  onChange={(event) => setQuoteAccepted(event.target.checked)}
                  className="mt-1"
                />
                <span>
                  I accept this quote (including any price or availability changes from the public
                  display) and want to place one order for this cart revision.
                </span>
              </label>
              <button
                type="button"
                onClick={() => void handlePlaceOrder()}
                disabled={!quoteAccepted || isSubmitting}
                className="enabled:hover:bg-accent-500 transition inline-flex rounded-lg bg-accent px-5 py-3 text-sm font-bold text-tamiym-blue disabled:opacity-50"
              >
                {isSubmitting ? 'Starting payment…' : 'Accept quote & pay with Paystack'}
              </button>
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
}
