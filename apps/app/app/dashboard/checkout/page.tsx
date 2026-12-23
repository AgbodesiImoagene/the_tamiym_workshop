'use client';

import { formatCurrency } from '@/components/customer-dashboard-shell';
import { ApiError } from '@/lib/auth';
import {
  type CartItem,
  cartLineKey,
  clearCartIfPendingOrder,
  getCart,
  rotateCartIdempotencyKey,
  setCartPendingOrder,
  removeCartItem,
  useCart,
} from '@/lib/cart-store';
import { EmailVerificationNotice } from '@/components/email-verification-banner';
import { EMAIL_NOT_VERIFIED_CHECKOUT_MESSAGE, isEmailNotVerified } from '@/lib/email-verification';
import { createOrder, initiateOrderPayment, quoteOrder, type OrderQuote } from '@/lib/checkout';
import { PrintFilesPreparer } from '@/components/workshop/print-files-preparer';
import { useWaitForPrintFiles } from '@/components/workshop/design-face-pictures';
import { deliveryDaysText, selectedServiceLevel, serviceLevelLabel } from '@/lib/delivery-options';
import { ORDER_NOTE_MAX_LENGTH } from '@/lib/order-note';
import {
  discountCodeErrorMessage,
  ADDRESS_LGA_REQUIRED_MESSAGE,
  ADDRESS_STATE_NOT_DELIVERABLE_MESSAGE,
  isAddressStateNotDeliverable,
  isAddressLgaRequired,
  isServiceLevelNotOffered,
  isShippingNotCovered,
  SERVICE_LEVEL_NOT_OFFERED_MESSAGE,
  SHIPPING_NOT_COVERED_MESSAGE,
  unavailableLineVariantId,
} from '@/lib/checkout-errors';
import { DELIVERY_INSTRUCTIONS_MAX_LENGTH, instructionsPayload } from '@/lib/delivery-instructions';
import { getGeoLgas, getGeoStates, isDeliverable, lgaIdPayload } from '@/lib/geo';
import { getUserAddresses, type ShippingAddress, upsertPrimaryAddress } from '@/lib/profile';
import { useQuery } from '@tanstack/react-query';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useCurrentUser } from '@/lib/current-user';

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
  instructions: string;
}

const NOT_DELIVERED_LABEL = 'Not delivered yet';
const NOT_DELIVERED_AREA_MESSAGE =
  "We don't deliver to this area yet. Choose a state and LGA that are not greyed out, or use another delivery address.";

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
    instructions: address?.instructions || '',
  };
}

/**
 * Whether the amounts of a quote are written with kobo (TTW-278): as soon as one that takes
 * part in a sum has some. Rounded to whole naira, the rows could miss the total by one.
 */
function needsMinorUnits(quote: OrderQuote) {
  const summed = [
    ...(quote.items ?? []).map((entry) => entry.lineTotal),
    quote.subtotalAmount,
    quote.discountAmount,
    quote.shippingFee,
    // VAT already included in the prices is not added to anything.
    quote.pricesIncludeVat ? 0 : quote.vatAmount,
  ];
  return summed.some((amount) => Math.round(amount * 100) % 100 !== 0);
}

function quoteMoney(quote: OrderQuote) {
  const withMinorUnits = needsMinorUnits(quote);
  return (amount: number) => formatCurrency(amount, quote.currency, { withMinorUnits });
}

/** Once a quote is shown its line total is the amount; the cart price until then (TTW-278). */
function lineAmount(item: CartItem, quote: OrderQuote | null) {
  // A cart holds one line per variant and design, and so does its quote.
  const quoted = quote?.items?.find(
    (entry) =>
      entry.variantId === item.variantId && (entry.designId ?? null) === (item.designId ?? null)
  );
  return quoted
    ? quoteMoney(quote!)(quoted.lineTotal)
    : formatCurrency(item.unitPrice * item.quantity, item.currency);
}

/** An amount with its sign, for the rows that add to or take from the total. */
function signedAmount(amount: number, quote: OrderQuote) {
  return `${amount < 0 ? '−' : '+'}${quoteMoney(quote)(Math.abs(amount))}`;
}

/** Below one naira a rounding is only written with the kobo of the other rows. */
function showsRounding(quote: OrderQuote) {
  const adjustment = quote.roundingAdjustment ?? 0;
  if (adjustment === 0) return false;
  return Math.abs(adjustment) >= 1 || needsMinorUnits(quote);
}

/** The picture of a cart line, or an empty box when it has none (TTW-361). */
function LineImage({ item }: { item: CartItem }) {
  return (
    <span className="relative block h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-muted">
      {item.imageUrl ? (
        <Image
          src={item.imageUrl}
          alt={item.productName}
          fill
          // As on the cart page: a design thumbnail needs the session cookie.
          unoptimized={Boolean(item.designId)}
          className="object-contain p-1"
          sizes="64px"
        />
      ) : null}
    </span>
  );
}

function toOrderItems(lines: CartItem[]) {
  return lines.map((item) => ({
    variantId: item.variantId,
    ...(item.designId ? { designId: item.designId } : {}),
    quantity: item.quantity,
  }));
}

// Only server state decides: the device clock may be wrong. A pending order whose
// window has passed is reported by initiate-payment as PAYMENT_WINDOW_EXPIRED.
function isOrderClosed(order: { status: string }) {
  return order.status !== 'PENDING_PAYMENT';
}

export default function DashboardCheckoutPage() {
  const router = useRouter();
  const { items, itemCount, subtotal, currency, idempotencyKey, pendingOrderId } = useCart();
  const { user } = useCurrentUser();
  const [error, setError] = useState<string | null>(null);
  // TTW-387: the designs of the cart whose print files are still being made, by design id.
  const [preparing, setPreparing] = useState<Record<string, boolean>>({});
  const reportPreparing = useCallback(
    (designId: string, busy: boolean) =>
      setPreparing((previous) =>
        previous[designId] === busy ? previous : { ...previous, [designId]: busy }
      ),
    []
  );
  const designIds = useMemo(
    () => [...new Set(items.flatMap((item) => (item.designId ? [item.designId] : [])))],
    [items]
  );
  // Never held for long: a canvas that hangs must not keep anyone from paying.
  const preparingFiles = useWaitForPrintFiles(designIds.some((id) => preparing[id]));
  const [quote, setQuote] = useState<OrderQuote | null>(null);
  const [isQuoting, setIsQuoting] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitMessage, setSubmitMessage] = useState<string | null>(null);
  // TTW-090: the API refused the order because the account email is unverified.
  const [emailNotVerified, setEmailNotVerified] = useState(false);
  // TTW-299: the API refused a line whose variant is gone; '' when it did not say which.
  const [goneVariantId, setGoneVariantId] = useState<string | null>(null);
  const [savedAddressId, setSavedAddressId] = useState<string | null>(null);
  // LGA currently saved on the account address (TTW-193): emptying it must be sent as null.
  const [savedLgaId, setSavedLgaId] = useState<string | null>(null);
  // Instructions saved on the address: emptying them sends null (TTW-198).
  const [savedInstructions, setSavedInstructions] = useState<string | null>(null);
  const [form, setForm] = useState<CheckoutFormState>(() => addressToForm());
  // Optional note about the order (TTW-197). Kept in memory only: it can hold personal data.
  const [customerNote, setCustomerNote] = useState('');
  // Note sent with the order of the current cart revision. The API refuses a known key
  // with another note, so a changed note needs a new key.
  const [sentNote, setSentNote] = useState<{ key: string; note: string | undefined } | null>(null);
  // Address last saved to the account. Orders are always placed with the saved address,
  // so after a reload it is still the address of any earlier attempt. The API returns
  // the existing order for a known key whatever the payload, so quoting a different
  // address needs a new key (TTW-037).
  const [savedAddressJson, setSavedAddressJson] = useState<string | null>(null);
  // TTW-153: the delivery option the customer chose (null: the server picks one).
  const [serviceLevel, setServiceLevel] = useState<string | null>(null);
  // TTW-096: the code being typed, the code the current quote was priced with, and why
  // the last one was refused. Only the quoted code is sent with the order.
  const [discountCodeInput, setDiscountCodeInput] = useState('');
  const [appliedCode, setAppliedCode] = useState<string | undefined>(undefined);
  const [discountCodeError, setDiscountCodeError] = useState<string | null>(null);
  // Option sent with the order of the current cart revision. The API refuses a known key
  // with another option, so a changed option needs a new key (like the note).
  const [sentLevel, setSentLevel] = useState<{ key: string; level: string | undefined } | null>(
    null
  );

  // Any new cart revision (lines changed here or in another tab) needs a new quote.
  const [quotedRevision, setQuotedRevision] = useState(idempotencyKey);
  if (quotedRevision !== idempotencyKey) {
    setQuotedRevision(idempotencyKey);
    setQuote(null);
  }

  const addressesQuery = useQuery({
    queryKey: ['checkout-addresses'],
    queryFn: getUserAddresses,
    enabled: !!user,
  });

  // Prefill the form each time the saved addresses load.
  const [loadedAddresses, setLoadedAddresses] = useState<ShippingAddress[] | undefined>();
  if (loadedAddresses !== addressesQuery.data) {
    setLoadedAddresses(addressesQuery.data);
    const address =
      (addressesQuery.data ?? []).find((item) => item.isDefault) ?? addressesQuery.data?.[0];
    if (address) {
      setSavedAddressId(address.id);
      setSavedLgaId(address.lgaId ?? null);
      setSavedInstructions(address.instructions ?? null);
      setForm(addressToForm(address));
      setSavedAddressJson(JSON.stringify(addressToForm(address)));
    }
  }

  // An order already exists for this cart revision with another note: placing the order
  // again starts a new order (the API refuses one key with two notes). Warn before it happens.
  const noteChangeStartsNewOrder =
    sentNote !== null &&
    sentNote.key === idempotencyKey &&
    sentNote.note !== (customerNote.trim() || undefined);

  const currentLevel = serviceLevel ?? selectedServiceLevel(quote?.shippingOptions);
  // An order already exists for this cart revision with another delivery option.
  const levelChangeStartsNewOrder =
    sentLevel !== null && sentLevel.key === idempotencyKey && sentLevel.level !== currentLevel;

  const goneLine =
    goneVariantId === null ? undefined : items.find((item) => item.variantId === goneVariantId);
  const orderItems = useMemo(() => toOrderItems(items), [items]);

  // TTW-087: the state is chosen from our list. A saved address that has only the
  // state text (no code yet) is matched to the list by name.
  const statesQuery = useQuery({
    queryKey: ['geo-states'],
    queryFn: getGeoStates,
    staleTime: 5 * 60 * 1000,
    enabled: !!user,
  });
  const states = statesQuery.data;
  const selectedState = useMemo(() => {
    if (!states) return undefined;
    if (form.stateCode) return states.find((item) => item.code === form.stateCode);
    const typed = form.state.trim().toLowerCase();
    return typed ? states.find((item) => item.name.toLowerCase() === typed) : undefined;
  }, [states, form.stateCode, form.state]);
  const lgasQuery = useQuery({
    queryKey: ['geo-lgas', selectedState?.code],
    queryFn: () => getGeoLgas(selectedState!.code),
    staleTime: 5 * 60 * 1000,
    enabled: !!selectedState,
  });
  const lgas = lgasQuery.data ?? [];
  const selectedLga = lgas.find((item) => item.id === form.lgaId);
  // TTW-301: told before the quote, from the lists; the quote stays the authority.
  const notDeliveredArea =
    (!!selectedState && !isDeliverable(selectedState)) ||
    (!!selectedLga && !isDeliverable(selectedLga));
  const savedStateNotListed = !!states && !selectedState && form.state.trim() !== '';

  // Counts the address edits, to know whether one happened while a quote was on its way.
  const addressEdits = useRef(0);

  // Editing the address invalidates the quote, so the edited address is saved and priced.
  function updateField(field: keyof CheckoutFormState, value: string) {
    addressEdits.current += 1;
    setForm((current) => ({ ...current, [field]: value }));
    setQuote(null);
  }

  function selectState(code: string) {
    addressEdits.current += 1;
    const next = states?.find((item) => item.code === code);
    setForm((current) => ({
      ...current,
      state: next?.name ?? '',
      stateCode: next?.code ?? '',
      lgaId: '',
    }));
    setQuote(null);
  }

  // TTW-301: an empty city, or one this form filled from the previous LGA, follows the LGA.
  function selectLga(lgaId: string) {
    addressEdits.current += 1;
    const next = lgas.find((item) => item.id === lgaId);
    setForm((current) => {
      const previous = lgas.find((item) => item.id === current.lgaId);
      const followsLga = current.city.trim() === '' || current.city === previous?.name;
      return { ...current, lgaId, city: next && followsLga ? next.name : current.city };
    });
    setQuote(null);
  }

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
      // TTW-301: the form shows Nigeria only, so that is what is saved.
      country: 'Nigeria',
      ...instructionsPayload(form.instructions, savedInstructions),
    });
    setSavedAddressId(address.id);
    setSavedLgaId(address.lgaId ?? null);
    setSavedInstructions(address.instructions ?? null);
    setSavedAddressJson(JSON.stringify(form));
    return address.id;
  }

  async function handleReviewQuote(
    chosenLevel: string | null = serviceLevel,
    code: string | null = appliedCode ?? null
  ) {
    setError(null);
    setDiscountCodeError(null);
    setSubmitMessage(null);
    setGoneVariantId(null);
    setIsQuoting(true);
    try {
      if (savedAddressJson !== null && savedAddressJson !== JSON.stringify(form)) {
        rotateCartIdempotencyKey();
      }
      const revision = getCart()?.idempotencyKey;
      const edits = addressEdits.current;
      const shippingAddressId = await ensureAddress();
      const nextQuote = await quoteOrder({
        shippingAddressId,
        items: orderItems,
        ...(chosenLevel ? { serviceLevel: chosenLevel } : {}),
        ...(code ? { discountCode: code } : {}),
      });
      // The cart or the address changed meanwhile: this quote prices something else.
      if (edits !== addressEdits.current || revision !== getCart()?.idempotencyKey) return;
      setQuote(nextQuote);
      setAppliedCode(code ?? undefined);
    } catch (err) {
      // TTW-096: the code was refused; the previous quote and code stay as they were.
      const codeMessage = discountCodeErrorMessage(err);
      if (codeMessage !== null) {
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
      setError(apiError.message || 'Failed to calculate your quote');
    } finally {
      setIsQuoting(false);
    }
  }

  function startNewRevision(message: string) {
    rotateCartIdempotencyKey();
    setQuote(null);
    setSubmitMessage(message);
  }

  function startNewRevisionAfterExpiry() {
    startNewRevision('Your previous order expired. Review the quote again.');
  }

  // Choosing another delivery option prices the quote again with it.
  function chooseOption(level: string) {
    if (level === currentLevel || isQuoting) return;
    setServiceLevel(level);
    void handleReviewQuote(level);
  }

  function removeLine(line: CartItem) {
    removeCartItem(cartLineKey(line));
    if (line.variantId === goneVariantId) setGoneVariantId(null);
    setQuote(null);
  }

  async function handlePlaceOrder() {
    let cart = getCart();
    if (!cart) return;
    const note = customerNote.trim() || undefined;
    const level = currentLevel;
    const previous = sentNote;
    const previousLevel = sentLevel;
    if (
      (previous && previous.key === cart.idempotencyKey && previous.note !== note) ||
      (previousLevel && previousLevel.key === cart.idempotencyKey && previousLevel.level !== level)
    ) {
      rotateCartIdempotencyKey();
      cart = getCart();
      if (!cart) return;
    }
    setError(null);
    setSubmitMessage(null);
    setGoneVariantId(null);
    setEmailNotVerified(false);
    setIsSubmitting(true);
    try {
      const shippingAddressId = savedAddressId || (await ensureAddress());
      // Same cart revision and note → same key → the API returns the order already created.
      const order = await createOrder({
        shippingAddressId,
        items: toOrderItems(cart.lines),
        idempotencyKey: cart.idempotencyKey,
        customerNote: note,
        ...(level ? { serviceLevel: level } : {}),
        ...(appliedCode ? { discountCode: appliedCode } : {}),
      });
      setSentNote({ key: cart.idempotencyKey, note });
      setSentLevel({ key: cart.idempotencyKey, level });
      // Only the revision this order was created for; another tab may have changed it.
      setCartPendingOrder(order.id, cart.idempotencyKey);

      if (order.paymentStatus === 'SUCCEEDED') {
        // Only the revision this order paid for; a newer cart (other tab) stays.
        clearCartIfPendingOrder(order.id);
        router.push(`/orders/${order.id}/confirm`);
        return;
      }
      if (isOrderClosed(order)) {
        startNewRevisionAfterExpiry();
        return;
      }

      const payment = await initiateOrderPayment(order.id, user?.email);
      // The cart is cleared on the confirmation page once payment is confirmed.
      window.location.assign(payment.authorizationUrl);
    } catch (err) {
      // TTW-153: the chosen option is gone; nothing was created.
      if (isServiceLevelNotOffered(err)) {
        setServiceLevel(null);
        setQuote(null);
        setSubmitMessage(SERVICE_LEVEL_NOT_OFFERED_MESSAGE);
        return;
      }
      // Nothing was created: the customer corrects the address, the cart stays (TTW-086).
      if (isShippingNotCovered(err)) {
        setQuote(null);
        setSubmitMessage(SHIPPING_NOT_COVERED_MESSAGE);
        return;
      }
      if (isAddressStateNotDeliverable(err)) {
        setQuote(null);
        setSubmitMessage(ADDRESS_STATE_NOT_DELIVERABLE_MESSAGE);
        return;
      }
      if (isAddressLgaRequired(err)) {
        setQuote(null);
        setSubmitMessage(ADDRESS_LGA_REQUIRED_MESSAGE);
        return;
      }
      if (isEmailNotVerified(err)) {
        setEmailNotVerified(true);
        return;
      }
      const goneId = unavailableLineVariantId(err);
      if (goneId !== null) {
        setQuote(null);
        setGoneVariantId(goneId);
        return;
      }
      // TTW-096: the code stopped applying since the quote (limit reached); nothing was created.
      const codeMessage = discountCodeErrorMessage(err, { hadCode: Boolean(appliedCode) });
      if (codeMessage !== null) {
        setQuote(null);
        setAppliedCode(undefined);
        setSubmitMessage(`${codeMessage} Review your quote again.`);
        return;
      }
      const apiError = err as ApiError;
      if (apiError.code === 'PAYMENT_WINDOW_EXPIRED') {
        startNewRevisionAfterExpiry();
        return;
      }
      // The API refuses a known key sent with other content (TTW-037).
      if (apiError.code === 'IDEMPOTENCY_KEY_PAYLOAD_MISMATCH') {
        startNewRevision('Your cart or address changed. Review the quote again.');
        return;
      }
      setSubmitMessage(apiError.message || 'We could not initiate your payment.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <>
      <div className="mt-10 space-y-8 lg:mt-0">
        <div className="space-y-2">
          <h1 className="text-[32px] font-bold tracking-[-0.02em] text-black/90">Checkout</h1>
          <p className="text-sm text-black/70">
            Confirm your delivery address, review the quote, and continue to Paystack.
          </p>
        </div>

        {items.length === 0 ? (
          <div className="rounded-[28px] border border-dashed border-black/20 bg-[#f8fbff] px-6 py-8">
            <p className="text-sm text-black/70">
              Your cart is empty. Add products before starting checkout.
            </p>
            <Link
              href="/dashboard/products"
              className="hover:bg-tamiym-blue/90 transition mt-4 inline-flex rounded-lg bg-[#004385] px-5 py-3 text-sm font-semibold text-white"
            >
              Browse products
            </Link>
          </div>
        ) : (
          <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_360px]">
            <section className="space-y-8 rounded-[28px] border border-black/10 bg-white p-6 shadow-[0_4px_12px_rgba(0,0,0,0.08)]">
              <div className="space-y-1">
                <h2 className="text-2xl font-bold text-black/90">Delivery Address</h2>
                <p className="text-sm text-black/65">
                  We will save this as your primary shipping address for pricing and delivery.
                </p>
              </div>

              <div className="grid gap-5 md:grid-cols-2">
                <label className="space-y-2 text-sm font-medium text-black">
                  <span>Recipient Name</span>
                  <input
                    value={form.recipientName}
                    onChange={(event) => updateField('recipientName', event.target.value)}
                    className="h-12 w-full rounded-xl border border-black/15 px-4 outline-none"
                    placeholder="Enter recipient name"
                  />
                </label>

                <label className="space-y-2 text-sm font-medium text-black">
                  <span>Phone</span>
                  <input
                    value={form.phone}
                    onChange={(event) => updateField('phone', event.target.value)}
                    className="h-12 w-full rounded-xl border border-black/15 px-4 outline-none"
                    placeholder="+234..."
                  />
                </label>

                <div className="space-y-2 text-sm font-medium text-black">
                  <label htmlFor="checkout-state" className="block">
                    State
                  </label>
                  <select
                    id="checkout-state"
                    value={selectedState?.code ?? ''}
                    onChange={(event) => selectState(event.target.value)}
                    disabled={!states}
                    className="h-12 w-full rounded-xl border border-black/15 bg-white px-4 outline-none"
                  >
                    <option value="">{states ? 'Select a state' : 'Loading states...'}</option>
                    {(states ?? []).map((item) => (
                      <option
                        key={item.code}
                        value={item.code}
                        disabled={!isDeliverable(item) && item.code !== selectedState?.code}
                      >
                        {isDeliverable(item) ? item.name : `${item.name} - ${NOT_DELIVERED_LABEL}`}
                      </option>
                    ))}
                  </select>
                  {statesQuery.isError ? (
                    <p className="text-xs font-normal text-red-700">
                      We could not load the states.{' '}
                      <button
                        type="button"
                        onClick={() => void statesQuery.refetch()}
                        className="enabled:hover:opacity-80 transition font-semibold underline"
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
                  <label htmlFor="checkout-lga" className="block">
                    LGA
                  </label>
                  <select
                    id="checkout-lga"
                    value={form.lgaId}
                    onChange={(event) => selectLga(event.target.value)}
                    disabled={!selectedState || lgasQuery.isLoading}
                    className="h-12 w-full rounded-xl border border-black/15 bg-white px-4 outline-none"
                  >
                    <option value="">
                      {!selectedState
                        ? 'Select a state first'
                        : lgasQuery.isLoading
                          ? 'Loading LGAs...'
                          : 'Select an LGA'}
                    </option>
                    {lgas.map((item) => (
                      <option
                        key={item.id}
                        value={item.id}
                        disabled={!isDeliverable(item) && item.id !== form.lgaId}
                      >
                        {isDeliverable(item) ? item.name : `${item.name} - ${NOT_DELIVERED_LABEL}`}
                      </option>
                    ))}
                  </select>
                  {lgasQuery.isError ? (
                    <p className="text-xs font-normal text-red-700">
                      We could not load the LGAs.{' '}
                      <button
                        type="button"
                        onClick={() => void lgasQuery.refetch()}
                        className="enabled:hover:opacity-80 transition font-semibold underline"
                      >
                        Try again
                      </button>
                    </p>
                  ) : null}
                  {notDeliveredArea ? (
                    <p className="text-xs font-normal text-red-700">{NOT_DELIVERED_AREA_MESSAGE}</p>
                  ) : null}
                </div>

                <div className="space-y-2 text-sm font-medium text-black">
                  <label htmlFor="checkout-city" className="block">
                    City
                  </label>
                  <input
                    id="checkout-city"
                    aria-describedby="checkout-city-help"
                    value={form.city}
                    onChange={(event) => updateField('city', event.target.value)}
                    className="h-12 w-full rounded-xl border border-black/15 px-4 outline-none"
                    placeholder="City or area"
                  />
                  <p id="checkout-city-help" className="text-xs font-normal text-black/60">
                    Town or area. We fill it from your LGA; change it if needed.
                  </p>
                </div>

                <label className="space-y-2 text-sm font-medium text-black md:col-span-2">
                  <span>Street Address</span>
                  <input
                    value={form.addressLine1}
                    onChange={(event) => updateField('addressLine1', event.target.value)}
                    className="h-12 w-full rounded-xl border border-black/15 px-4 outline-none"
                    placeholder="House number and street"
                  />
                </label>

                <label className="space-y-2 text-sm font-medium text-black md:col-span-2">
                  <span>Address Line 2</span>
                  <input
                    value={form.addressLine2}
                    onChange={(event) => updateField('addressLine2', event.target.value)}
                    className="h-12 w-full rounded-xl border border-black/15 px-4 outline-none"
                    placeholder="Apartment, landmark, or suite"
                  />
                </label>

                <label className="space-y-2 text-sm font-medium text-black">
                  <span>Postal Code</span>
                  <input
                    value={form.postalCode}
                    onChange={(event) => updateField('postalCode', event.target.value)}
                    className="h-12 w-full rounded-xl border border-black/15 px-4 outline-none"
                    placeholder="Optional postal code"
                  />
                </label>

                <div className="space-y-2 text-sm font-medium text-black">
                  <label htmlFor="checkout-country" className="block">
                    Country
                  </label>
                  <input
                    id="checkout-country"
                    aria-describedby="checkout-country-help"
                    value="Nigeria"
                    readOnly
                    className="h-12 w-full cursor-not-allowed rounded-xl border border-black/15 bg-black/5 px-4 text-black/70 outline-none"
                  />
                  <p id="checkout-country-help" className="text-xs font-normal text-black/60">
                    We deliver within Nigeria only.
                  </p>
                </div>

                <label className="space-y-2 text-sm font-medium text-foreground md:col-span-2">
                  <span>Delivery instructions</span>
                  <textarea
                    value={form.instructions}
                    onChange={(event) => updateField('instructions', event.target.value)}
                    maxLength={DELIVERY_INSTRUCTIONS_MAX_LENGTH}
                    rows={3}
                    className="w-full rounded-xl border border-input bg-background px-4 py-3 text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
                    placeholder="Optional, for example: ring twice, or leave with the guard"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => void handleReviewQuote()}
                  disabled={isQuoting || isSubmitting || !selectedState || notDeliveredArea}
                  className="enabled:hover:bg-tamiym-blue/5 transition inline-flex h-12 items-center justify-center rounded-lg border border-[#004385] px-5 text-sm font-bold text-[#004385] disabled:opacity-60"
                >
                  {isQuoting ? 'Reviewing...' : 'Review quote'}
                </button>
                {addressesQuery.data?.length ? (
                  <p className="text-xs text-black/55">
                    {addressesQuery.data.length} saved address(es) found. The default address has
                    been loaded.
                  </p>
                ) : null}
              </div>
            </section>

            <aside className="space-y-6 rounded-[28px] border border-black/10 bg-white p-6 shadow-[0_4px_12px_rgba(0,0,0,0.08)]">
              <div className="space-y-1">
                <h2 className="text-2xl font-bold text-black/90">Order Summary</h2>
                <p className="text-sm text-black/65">{itemCount} item(s) in this order</p>
              </div>

              <div className="space-y-4">
                {items.map((item) => {
                  const unavailable = item.variantId === goneVariantId;
                  return (
                    <div
                      key={cartLineKey(item)}
                      data-testid="summary-line"
                      className={`flex items-start gap-3 text-sm ${
                        unavailable ? 'rounded-xl border border-destructive p-2' : ''
                      }`}
                    >
                      <LineImage item={item} />
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-black">{item.productName}</p>
                        <p className="text-black/60">
                          {item.variantName} x {item.quantity}
                        </p>
                        {item.designId ? (
                          <p className="text-black/60">
                            Your design: {item.designName || 'Saved design'}
                          </p>
                        ) : null}
                        {unavailable ? (
                          <p className="font-semibold text-destructive">Unavailable</p>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => removeLine(item)}
                          disabled={isSubmitting}
                          aria-label={`Remove ${item.productName} (${item.variantName})${
                            item.designId ? `, ${item.designName || 'Saved design'}` : ''
                          }`}
                          className="enabled:hover:opacity-80 transition text-sm font-semibold text-destructive underline disabled:opacity-50"
                        >
                          Remove
                        </button>
                      </div>
                      <span className="font-semibold text-black">{lineAmount(item, quote)}</span>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-2 border-t border-black/10 pt-4">
                <label htmlFor="checkout-order-note" className="text-sm font-semibold text-black">
                  Order note (optional)
                </label>
                <textarea
                  id="checkout-order-note"
                  value={customerNote}
                  onChange={(event) => setCustomerNote(event.target.value)}
                  maxLength={ORDER_NOTE_MAX_LENGTH}
                  rows={3}
                  placeholder="Anything we should know about this order?"
                  className="w-full rounded-lg border border-black/15 px-3 py-2 text-sm text-black"
                />
                <p className="text-right text-xs text-black/55">
                  {customerNote.length} / {ORDER_NOTE_MAX_LENGTH}
                </p>
                {noteChangeStartsNewOrder ? (
                  <p role="status" className="text-xs text-amber-800">
                    Changing the note will create a new order. The previous unpaid order will expire
                    on its own.
                  </p>
                ) : null}
              </div>

              <div className="space-y-2 border-t border-black/10 pt-4">
                <label
                  htmlFor="checkout-discount-code"
                  className="text-sm font-semibold text-black"
                >
                  Discount code (optional)
                </label>
                <div className="flex gap-2">
                  <input
                    id="checkout-discount-code"
                    value={discountCodeInput}
                    onChange={(event) => setDiscountCodeInput(event.target.value)}
                    maxLength={64}
                    autoComplete="off"
                    className="w-full rounded-lg border border-black/15 px-3 py-2 text-sm text-black"
                  />
                  <button
                    type="button"
                    disabled={isQuoting || !discountCodeInput.trim()}
                    onClick={() => void handleReviewQuote(serviceLevel, discountCodeInput.trim())}
                    className="enabled:hover:bg-black/5 transition rounded-lg border border-black/15 px-4 py-2 text-sm font-semibold text-black disabled:opacity-50"
                  >
                    Apply
                  </button>
                </div>
                {discountCodeError ? (
                  <p role="alert" className="text-xs text-red-700">
                    {discountCodeError}
                  </p>
                ) : null}
                {appliedCode && quote ? (
                  <p role="status" className="text-xs text-black/70">
                    Code {appliedCode.toUpperCase()} applied.{' '}
                    <button
                      type="button"
                      disabled={isQuoting}
                      onClick={() => {
                        setDiscountCodeInput('');
                        void handleReviewQuote(serviceLevel, null);
                      }}
                      className="font-semibold underline"
                    >
                      Remove
                    </button>
                  </p>
                ) : null}
              </div>

              <div className="space-y-3 border-t border-black/10 pt-4 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-black/70">Items subtotal</span>
                  <span className="font-semibold text-black">
                    {quote
                      ? quoteMoney(quote)(quote.subtotalAmount)
                      : formatCurrency(subtotal, currency)}
                  </span>
                </div>
                {quote && quote.discountAmount > 0 ? (
                  <div className="flex items-center justify-between">
                    <span className="text-black/70">Discount</span>
                    <span className="font-semibold text-black">
                      {signedAmount(-quote.discountAmount, quote)}
                    </span>
                  </div>
                ) : null}
                {quote?.shippingOptions && quote.shippingOptions.length > 1 ? (
                  <fieldset className="space-y-2 rounded-xl border border-black/10 p-3">
                    <legend className="px-1 text-sm font-semibold text-black">
                      Delivery option
                    </legend>
                    {quote.shippingOptions.map((option) => {
                      const days = deliveryDaysText(option.minDeliveryDays, option.maxDeliveryDays);
                      return (
                        <label
                          key={option.serviceLevel}
                          className="flex cursor-pointer items-center justify-between gap-3 text-sm"
                        >
                          <span className="flex items-center gap-2">
                            <input
                              type="radio"
                              name="delivery-option"
                              checked={option.serviceLevel === currentLevel}
                              disabled={isQuoting}
                              onChange={() => chooseOption(option.serviceLevel)}
                            />
                            <span>
                              {serviceLevelLabel(option.serviceLevel)}
                              {days ? <span className="text-black/55"> · {days}</span> : null}
                            </span>
                          </span>
                          <span className="font-semibold text-black">
                            {quoteMoney(quote)(option.fee)}
                          </span>
                        </label>
                      );
                    })}
                    {levelChangeStartsNewOrder ? (
                      <p role="status" className="text-xs text-amber-800">
                        Changing the delivery option will create a new order. The previous unpaid
                        order will expire on its own.
                      </p>
                    ) : null}
                  </fieldset>
                ) : null}
                <div className="flex items-center justify-between">
                  <span className="text-black/70">Shipping</span>
                  <span className="font-semibold text-black">
                    {quote ? quoteMoney(quote)(quote.shippingFee) : 'Quote first'}
                  </span>
                </div>
                {quote?.shippingOptions?.length === 1
                  ? (() => {
                      const days = deliveryDaysText(
                        quote.shippingOptions[0].minDeliveryDays,
                        quote.shippingOptions[0].maxDeliveryDays
                      );
                      return days ? (
                        <p className="-mt-2 text-xs text-black/55">Estimated delivery: {days}</p>
                      ) : null;
                    })()
                  : null}
                <div className="flex items-center justify-between">
                  <span className="text-black/70">
                    {quote?.pricesIncludeVat ? 'VAT (included)' : 'VAT'}
                  </span>
                  <span className="font-semibold text-black">
                    {quote ? quoteMoney(quote)(quote.vatAmount) : 'Quote first'}
                  </span>
                </div>
                {quote && showsRounding(quote) ? (
                  <div className="flex items-center justify-between">
                    <span className="text-black/70">Rounding</span>
                    <span className="font-semibold text-black">
                      {signedAmount(quote.roundingAdjustment!, quote)}
                    </span>
                  </div>
                ) : null}
                <div className="flex items-center justify-between border-t border-black/10 pt-3">
                  <span className="font-semibold text-black">Total</span>
                  <span className="text-lg font-bold text-black">
                    {quote
                      ? quoteMoney(quote)(quote.totalAmount)
                      : formatCurrency(subtotal, currency)}
                  </span>
                </div>
              </div>

              {error ? (
                <p role="alert" className="text-sm text-red-700">
                  {error}
                </p>
              ) : null}
              {goneVariantId !== null ? (
                <div role="alert" className="space-y-2 text-sm text-red-700">
                  {goneLine ? (
                    <>
                      <div className="flex items-start gap-3">
                        <LineImage item={goneLine} />
                        <p>
                          <span className="font-semibold">{goneLine.productName}</span>
                          {goneLine.variantName ? ` (${goneLine.variantName})` : ''} is no longer
                          available for ordering. Remove it from your cart, or choose another
                          option.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={() => removeLine(goneLine)}
                          className="enabled:hover:bg-red-50 transition rounded-full border border-red-700 px-3 py-1 font-semibold"
                        >
                          Remove from cart
                        </button>
                        <Link
                          href={`/dashboard/products/${goneLine.productId}`}
                          className="hover:opacity-80 transition font-semibold underline"
                        >
                          View product
                        </Link>
                      </div>
                    </>
                  ) : (
                    <p>
                      An item in your cart is no longer available. Go back to your cart, remove it,
                      and add it again.
                    </p>
                  )}
                </div>
              ) : null}
              {emailNotVerified && user ? (
                <EmailVerificationNotice
                  email={user.email}
                  message={EMAIL_NOT_VERIFIED_CHECKOUT_MESSAGE}
                />
              ) : null}
              {submitMessage ? (
                <p role="alert" className="text-sm text-red-700">
                  {submitMessage}
                </p>
              ) : null}

              <button
                type="button"
                onClick={() => void handlePlaceOrder()}
                disabled={!quote || isSubmitting || isQuoting || preparingFiles}
                className="enabled:hover:bg-tamiym-blue/90 transition flex h-12 w-full items-center justify-center rounded-lg bg-[#004385] text-sm font-bold text-white disabled:opacity-60"
              >
                {isSubmitting ? 'Redirecting...' : 'Place order and pay'}
              </button>
              {preparingFiles ? (
                <p role="status" className="text-center text-sm text-muted-foreground">
                  Preparing your print files…
                </p>
              ) : null}
              {designIds.map((designId) => (
                <PrintFilesPreparer
                  key={designId}
                  designId={designId}
                  onBusyChange={reportPreparing}
                />
              ))}

              {pendingOrderId ? (
                <Link
                  href={`/orders/${pendingOrderId}/confirm`}
                  className="hover:text-primary-700 transition block text-center text-sm font-semibold text-primary"
                >
                  View pending order
                </Link>
              ) : null}

              <p className="text-xs leading-5 text-black/55">
                After you place the order we will redirect you to Paystack to complete payment. You
                will return to your order confirmation page afterwards.
              </p>
            </aside>
          </div>
        )}
      </div>
    </>
  );
}
