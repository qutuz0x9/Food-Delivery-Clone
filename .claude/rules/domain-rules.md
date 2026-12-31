---
paths:
  - "src/**"
  - "docs/api/**"
---

# Business Rules

The rules the platform follows, taken from `src/prisma/contract.prisma` (its models, enums and constraints) and from the
design decisions recorded in its comments. The contract is the only source of truth: if this list and the contract
disagree, the contract wins. Where the contract does not decide something, see "Gaps in the contract" in `CLAUDE.md`
and ask before inventing a rule.

## Accounts and approvals

- Every actor logs in through a `User` (`email` and `phone_number`, both unique). `Customer`, `Restaurant`, `Driver`
  and `Admin` only hold the profile. A restaurant has no email or phone of its own.
- A user can log in only while `users.account_status` is `active`. Deactivating, locking or suspending any actor sets
  `account_status`, and leaving `active` revokes the user's refresh tokens. Deleting a customer, restaurant or driver is
  a soft delete of the `users` row (`deleted_at`); orders, payments and reviews are kept.
- A deleted account's email and phone number stay taken: the plain `@unique` constraints still count the soft-deleted
  row, so registering with them again answers 409 (`EMAIL_ALREADY_EXISTS` / `VALUE_ALREADY_IN_USE`). Deletion is rare,
  so this is accepted; the delete confirmation warns that the email and phone can't be reused. A deleted account can
  never log in. Decided 2026-10-22; anonymizing on delete is the planned path if this ever needs to change.
- Email and phone are verified with a 6-digit code (`emailVerifiedAt`, `phoneVerifiedAt`). The code is stored hashed,
  with its expiry, in `user_tokens` (provider `verification`, name `email` or `phone`); a new code replaces the old one.
  Verification does not block login, and changing the email or phone clears the matching timestamp.
- Administrators are created by another administrator (a `User` with the admin role plus an `Admin` profile). An
  administrator cannot delete or change the status of their own account, and the last active administrator can never be
  deleted or moved out of `active`.
- Refresh tokens rotate on every use; presenting an already-rotated or revoked token revokes the whole chain. Password
  reset verifies the emailed token (`password_reset_tokens`) and revokes the user's refresh tokens.
- A restaurant registers as `pending` and an admin sets `restaurant_status` to `approved` or `rejected`. Only
  `approved` restaurants are visible and can receive orders.
- A driver registers as `pending` and an admin sets `driver_status` to `active` or `inactive`; there is no `rejected`
  value. A pending driver can log in, edit the profile and upload documents, but cannot go available or receive offers.

## Cities and branches

- `cities` is the only definition of a place. Compare city ids, never names. Cities are deactivated (`is_active`), not
  deleted.
- A restaurant is the brand; it trades through `restaurant_branches`. Address, opening hours and open/closed/busy status
  belong to the branch. Menu, prices, delivery fee, minimum order, delivery time and rating are shared by every branch.
- A new branch starts `closed`. Branches are deactivated (`is_active`), not deleted. A restaurant is visible to customers
  only in a city where it has an active branch.
- A driver serves exactly one city (`working_city_id`).

## Delivery addresses

- A customer saves at most 5 addresses (`delivery_addresses`); one more answers 409. The limit is not in the contract:
  decided 2026-12-03, enforced in `DeliveryAddressesService`.
- At most one address is the default (a partial unique index enforces it). An address saved while the customer has none
  is always the default. Unsetting or deleting the default promotes no other address.
- A new or changed `cityId` must be an active city. An address whose city is deactivated later stays readable and
  editable.
- Every write that counts addresses or sets a default locks the customer row first (`lockCustomer`), or two requests at
  once can pass the limit or both set a default.
- The same address sent twice is saved twice: accepted 2026-12-14, because the customer can delete it.

## Cart and orders

- A customer has at most one cart, and all of its items come from one restaurant. A cart line is a menu item with the
  options and note the customer chose; the same item can sit on several lines when the choices differ. A line's unit
  price is the item's base price plus the price adjustment of every chosen option.
- A cart holds at most 50 lines, a line at most 99, and its note at most 500 characters; the limits are not in the
  contract (decided 2026-12-27). The cart shows the price saved when the line was last added or changed, and checkout
  reads the menu again.
- Changing a line prices it again from the menu, so a sold-out or hidden item can only be removed. A change that makes
  two lines identical joins them into the changed line. Removing the last line deletes the cart. Decided 2026-12-28.
- Every write to a cart locks the customer row first (`CustomersService.lockProfile`), or two requests at once can
  create two carts, lose a quantity or save a wrong subtotal. Checkout must do the same.
- Placing an order turns the cart into an order in one transaction: the order starts `pending` with a unique
  `order_number`, the delivery address and the chosen options are copied into the order (snapshots), the first row goes
  into `order_status_history`, a `payment` is created for the chosen method, and the cart is deleted.
- The fulfilling branch is the nearest active, open branch of the restaurant in the delivery address's city, measured
  from the address coordinates. `orders` references it with a composite key, so it always belongs to the same restaurant.
- Totals are always calculated by the server: `total_amount = subtotal + delivery_fee + tax_amount - discount_amount`
  (a database CHECK enforces it). Prices are read from the menu when the order is placed.
- Status changes always append to `order_status_history` with `changed_by_user_id`, and set the matching timestamp on
  the order. Who may move an order: the restaurant accepts or rejects a `pending` order, then marks it `preparing` and
  `ready_for_pickup`; the driver marks it `picked_up`, `out_for_delivery` and `delivered`; the customer may cancel only
  while it is `pending`; an admin may set any status.
- Cancelling or rejecting an order that was already paid starts a full refund.

## Dispatch and deliveries

- When the restaurant accepts an order, a `delivery_offers` row is created for every available, `active` driver whose
  working city is the branch's city. The first driver to accept wins: the unique index on `driver_assignments` lets only
  one active assignment exist per order, and every other open offer is marked `withdrawn`. Offers expire (`expires_at`).
- An admin can assign a driver by hand, or offer the order to drivers again, while the order is `accepted`, `preparing`
  or `ready_for_pickup`. Assigning replaces any existing assignment (it is cancelled) unless the order is already picked
  up; the chosen driver must be `active`, work in the branch's city and not be `busy`.
- `busy` is set by the system while a driver has a delivery in progress; a driver cannot set it, and a `busy` driver
  cannot change availability. Only an `active` driver can change it. These checks are part of the write, not a read
  before it. Dispatch must do the same when it sets `busy`, and require both `active` and `available`.
- Setting a driver `inactive` also sets them `offline`, unless they are `busy`: they stay `busy` and can finish the order
  they carry. Decided 2026-12-31.
- A driver sends locations only while `active` and not `offline`, or while `busy`. The app's time (`recorded_at`) may be at most 1 minute
  in the future and 1 hour old. Nothing deletes old locations yet. Decided 2026-12-31.
- A driver has one vehicle in use (`is_active`); the others are history. Adding a vehicle replaces the active one in one
  transaction, and adding the plate of one of the driver's own old vehicles turns that row on again. A `busy` driver
  can't add or edit vehicles. A swap by an approved driver needs no new approval: the contract has none for vehicles.
  Every vehicle write locks the driver row first; dispatch must lock it too when it sets `busy`. Decided 2026-12-28.
- Completing a delivery moves the order to `delivered`, the assignment to `completed`, creates an `earnings` row
  (`pending`), increases the driver's `total_deliveries` and makes the driver `available` again, or `offline` if they are no
  longer `active` (checked inside the `UPDATE`).
- A payout gathers a driver's `pending` earnings for a period; the earnings take the payout's status.

## Payments

- Online methods are paid with a provider token: the payment goes `processing`, then `paid` (with `paid_at` and the
  provider's `transaction_reference`) or `failed` (with `failure_reason`). `cash` is paid to the driver on delivery: the
  driver confirms it while the order is `out_for_delivery`, which makes the payment `paid` (the collecting driver is the
  one assigned to the order), and a cash delivery cannot be completed until then.
- A refund cannot exceed what is still refundable on the payment. When refunds complete, the payment becomes
  `partially_refunded` or `refunded`. Financial records are never deleted or rewritten once processed.

## Reviews

- A restaurant review and a driver review are written only for a `delivered` order, once per order each (`order_id` is
  unique). A new review is `pending`; an admin moderates it through `review_status`, and only `published` reviews are
  public. Editing a review keeps its status; a customer deleting one sets it to `deleted`.
- A restaurant can reply once per review (`restaurant_review_replies.review_id` is unique). Publishing or unpublishing a
  review recalculates the cached `rating_average` / `rating_count` (restaurant) or `rating` (driver).
