# Runbook — Shipping zone coverage (admin handover)

**Owner:** admin operations  
**Ticket:** TTW-086 (client review row 5.6, client answer Q22)  
**When:** At handover to the workshop admins, and whenever delivery areas change

## Purpose

Checkout only accepts an address that a shipping zone covers. A covered address needs an active zone that matches it and an active rate on that zone. If nothing matches, the customer cannot order to that address. The platform never charges a ₦0 delivery fee by default, because the workshop would then pay for delivery.

The client chose this rule for now (Q22: "for now reject"). A default rate for uncovered addresses is out of scope until the client asks for it as an admin setting.

## What admins must do at handover

1. Enter **every** area the workshop delivers to as a shipping zone, with matching rules (state, LGA, city or postal code). A place can be in only one active zone: see "One place, one zone" below.
2. Give each zone at least one **active** rate in NGN. Customers choose between the active service levels of their zone at checkout (TTW-153): add one rate per level you offer (for example `STANDARD` and `EXPRESS`), each with its own fee and delivery days. Names are saved in capitals. If a zone has no `STANDARD` rate, the cheapest option is selected by default. Switch a rate off to stop offering it. On the zone page, "Offered at checkout" marks the rate customers get for each service level: the active one with the lowest priority (priority only decides between two active rates of the same level). No rate is marked on a deactivated zone. Check the effective dates.
3. Use an explicit ₦0 rate only where delivery really is free. It is accepted as entered.
4. To charge more for bigger orders, edit the rate and choose "By number of items" or "By total weight", then add brackets ("from N, fee X"). The flat fee stays the fee below the first bracket. For a weight rate, every product needs a weight: an order with a product that has none is refused (`SHIPPING_WEIGHT_UNKNOWN`) until the weight is filled in. Orders already placed keep the fee they were charged.
5. Test one address per zone with a checkout quote before go-live.

## One place, one zone (TTW-242)

A state or an LGA can be in **one active zone only**. This is why an address always gets the same delivery fee, whoever edited the zones last.

- **Adding a place that another active zone already holds is refused**, and the message names that zone ("Lagos is already in the active zone …"). On the zone screen, states and LGAs held by another zone are labelled "In zone X", and an LGA of that kind cannot be chosen. Remove the place from the other zone first.
- **Zone names must be different**, capitals ignored.
- **A zone that is switched off frees its places.** Switching it back on is refused if one of its places has been taken by another active zone meanwhile (the message names that zone).
- **An exception** is an LGA with a different price from the rest of its state: put the state in zone A, then add that LGA to zone B. The LGA always wins over its state; there is no priority to set. The screen asks "This LGA will have a different price from the rest of its state. Confirm?" before it saves, labels the LGA on zone B ("Exception: the state of Lagos is in zone A") and says on zone A "1 LGA has a different price (Lagos Island, zone B)". These lines are read from the data, so they are never out of date.
- **Removing, switching off or deleting a zone, an area or a rule that holds an exception** lists the LGAs that go back to their state's zone (and so change price) and asks to confirm. The warning for states that would lose delivery still applies, and a state whose zone goes is reported even if an LGA exception still delivers in a part of it.
- **City and postal-code rules need a state**; the same city or code in two states is two different places.
- **A zone with no active rate** does not take part in matching: its places are treated as not covered by it, so add a rate before relying on a zone. (`NO_RATE` in the logs then appears only when a zone has rates but none that can quote.)
- The order of matching is fixed: postal code, postal prefix (longer first), city, LGA, state. The "priority" of a zone rule no longer exists in the screen or the API; the priority of a **rate** is unchanged.

### After the TTW-242 release

Run the migration, then `pnpm --filter api shipping:backfill-place-keys` (a dry run; add `-- --apply` to write). It fills the new columns. If a place is already in two active zones, or two zones share a name, it lists them, writes **nothing** and exits with an error: fix them in the admin screen (remove the place from one zone, rename a zone), then run it again. Do not go live while it lists a problem. If it was forgotten, the API logs an error at start-up ("… have no place key or name key") naming this command: rows without a key are not protected against duplicates.

## What the customer sees

On the standard checkout and the fundraiser checkout, "Review quote" (or "Place order") on an uncovered address shows:

> We don't deliver to this address yet. Check the state and LGA, or use another delivery address. Your cart is saved.

No total is shown and no order is created. The cart stays as it is. After correcting the address, the customer can quote again.

## API contract

`POST /v1/orders/quote`, `POST /v1/orders`, `POST /v1/campaigns/{id}/orders/quote` and `POST /v1/campaigns/{id}/orders` answer `400` with the body `{ "code": "SHIPPING_ADDRESS_NOT_COVERED", "message": "…" }`. Nothing is written and no stock is reserved. A retry with the same idempotency key after the address is corrected creates the order (TTW-037).

## Spotting a missing zone

Each refusal logs a warning from `PricingService`:

```
Quote refused: address not covered by any shipping rate (reason=NO_ZONE|NO_RATE, country=NG, state=<code or none>, zone=<id or none>)
```

- `NO_ZONE`: no active zone rule matches the address. Add or fix a zone rule for that state or LGA.
  Since TTW-200 the admin API refuses a new rule or area (`POST .../rules`, `POST .../areas`, or a rule edit that changes its state) for a state that is deactivated, with 400 `State <code> is deactivated`, because no address can name that state any more (TTW-194). Reactivate the state first. Rules created earlier for a state deactivated later are kept and stay editable.
  Since TTW-202 the same applies to an LGA: a new ADMIN2 rule or LGA area (or a rule edit that moves it to another LGA) for a deactivated LGA is refused with 400 `LGA <name> is deactivated`, because customers are only offered active LGAs. Reactivate the LGA first. Existing rules for an LGA deactivated later are kept and stay editable. Likewise, a customer address is no longer linked to a deactivated LGA (its `lgaId` stays empty); an address saved earlier keeps its LGA. Deactivating an LGA does not deactivate its shipping rules, but since TTW-217 it does stop quotes and new orders for addresses linked to that LGA.
  Since TTW-217 deactivating a **state** (or an LGA, see below) also stops quotes and new orders for addresses saved earlier in that state: the quote and the order answer 400 `ADDRESS_STATE_NOT_DELIVERABLE` ("We do not deliver to this area.") and nothing is created. The saved address still loads, so the customer can edit it and choose another state. Orders already created keep their path (payment, shipment, cancellation, refund) and the same idempotency key still returns the order already created. The same applies to a deactivated **LGA**: an address linked to it is refused with the same code and message.
- `NO_RATE`: a zone matches and has an active rate, but none can quote the order. Since TTW-242 a zone with no active rate inside its dates is ignored when the address is matched, so that case now shows as `NO_ZONE`: add a rate or fix its dates.

The log carries no street, city, name or user id. Repeated warnings for the same state usually mean that a zone is missing.

`state=none` means the saved address names a state the platform does not recognise. Since TTW-087 this can only be an address saved before that change: the checkout forms offer the states and LGAs as lists, and the API refuses to save or to change an address to a Nigerian state it does not know (400 `ADDRESS_STATE_UNKNOWN`), so the saved state and LGA are never replaced by a guess (this replaces the TTW-185 rule that dropped the old state code on such an edit). An older address with an unknown state still loads; editing only the phone or street keeps it as it is, and the checkout asks the customer to choose a state from the list before a quote. Customers read the lists from `GET /v1/geo/states` and `GET /v1/geo/states/:code/lgas`. Since TTW-186 an address never carries an LGA its state does not contain: an `lgaId` sent for an address with no state code is ignored, and an edit that names another LGA (an `lgaId` or an LGA text that differs from the saved one) clears the saved `lgaId` unless the new LGA is found in the address's state. Resending the same LGA changes nothing.
