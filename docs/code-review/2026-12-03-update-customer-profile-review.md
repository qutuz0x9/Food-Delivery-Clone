# Code Review: PATCH /api/v1/customers/me (update customer profile, issue #10)

**Ready for Production**: No (one High finding changes the agreed design)
**Critical Issues**: 0 Critical, 1 High, 2 Medium, 3 Low

Scope: the uncommitted work on `feature/update-customer-profile`, the files listed below, checked against the plan in
`.learning/plans/update-customer-profile.md` (sections 2, 3, 7, 8). Risk level: high, because the endpoint changes the
login identifier (email) and the phone number.

Categories checked: A01 access control and IDOR, mass assignment, A03 injection, A04 business logic and verification,
A07 authentication, error and information leaks, transaction use.

## Priority 1 (Must Fix)

- **High: changing the login email (and phone) needs no re-authentication, so a stolen access token becomes an
  account takeover.** `src/modules/customers/customers.service.ts:17-20` and `:88-93`,
  `src/modules/customers/customers.validation.ts:19-29`, `src/modules/auth/auth.repository.ts:110-123`.
  Login is by email (`src/modules/auth/auth.service.ts:127-129`). Anyone holding a customer's access token for its 15
  minutes (XSS in a client, a leaked log, an unlocked phone) can send `PATCH /customers/me {"email":"attacker@evil.test"}`.
  The change commits at once, with no password and no proof that the attacker controls the new address. The victim's
  login email is now one they don't know, so they are locked out once their session ends. When forgot-password ships,
  the reset link goes to the attacker's mailbox and the takeover is complete. Nothing limits the damage: existing
  refresh tokens are not revoked, and nothing is sent to the old address. The same hole lets a user claim an address
  they don't own ("squatting"): `victim@x.com` is then taken, and the real owner gets 409 when they register. The
  spec's own `changePasswordCustomer` (`docs/api/paths/customer.yaml:636-639`) already requires the current password,
  so this is the same class of change without the same protection.
  Fix (pick one):
  1. Minimum: when `email` or `phoneNumber` is in the body, require a `currentPassword` field and check it with
     `PasswordHasher.verify` in the service before opening the transaction (401 `INVALID_CREDENTIALS` if wrong).
     Inside the transaction, revoke the user's other refresh tokens. After the commit, notify the old email.
  2. Better, when verification is built: don't write `users.email` from this endpoint. Store the new address as a
     pending change with a code (`user_tokens`, provider `verification`, name `email`), and swap it in only when the code
     sent to the new address is confirmed. This also ends the squatting.

  Either option changes the agreed design in plan sections 2 and 3 and the spec, so agree on it first.

## Priority 2 (Should Fix)

- **Medium: an unthrottled oracle for registered emails and phone numbers.** `src/routes.ts:14`,
  `src/modules/customers/routes/customer.routes.ts:9`, `src/modules/auth/auth.repository.ts:23-33`. The plan accepts
  the 409 (rule 17), but nothing limits how often it can be asked. The only limiter is on login
  (`src/modules/auth/auth.module.ts:37-40`), and register isn't limited either. One customer account can loop
  `PATCH /customers/me {"phoneNumber":"+2010000000NN"}` and read 409 vs 200 for each number. E.164 numbers for one
  country form a small, guessable keyspace, so this harvests every registered customer phone number, including deleted
  accounts (the constraint counts them). Each 200 also overwrites the caller's own phone, but they can set it back.
  Fix: a per-user limiter on contact changes, keyed by `req.auth.userId`, applied only when `email` or `phoneNumber`
  is in the body (for example 5 per hour). Add an IP limiter to register too. Document 429 on the operation.

- **Medium (future verification bypass, carried from plan rule 19): a pending code survives a contact change.**
  `src/modules/auth/auth.repository.ts:110-123`. Verification isn't built yet, so this can't be exploited today. Once
  it is: request a code for an address you own, change the email to one you don't, then submit the old code. If the
  code isn't tied to the address, the new address ends up verified. A concurrent "verify" that lands just after an
  email change does the same. Fix it now in `updateContact`, so the verify feature can't forget it: in the same
  transaction, delete the `user_tokens` row (`loginProvider = 'verification'`, `tokenName = 'email'` or `'phone'`) for
  each address that changed. The verify step should then set `email_verified_at` with
  `WHERE id = $user AND normalized_email = $addressTheCodeWasSentTo`, not by id alone.

- **Low: writes aren't scoped to a live user, and the 404 is thrown after the commit.**
  `src/modules/customers/customers.service.ts:85` (read outside the transaction), `:91-100`;
  `src/modules/auth/auth.repository.ts:116` (`where({ id })` only); `src/modules/customers/customers.repository.ts:82`
  (row count ignored). If the account is soft-deleted (by an admin, or a future self-delete) between line 85 and the
  transaction, both updates still change the deleted user's rows. The re-read then filters the user out, and
  `CustomerNotFoundError` is thrown at line 100, outside the callback. The client gets 404, but the write has already
  committed, which changes contact data on a deleted account. Fix: add `.where((u) => u.deletedAt.isNull())` to
  `updateContact`, check that `updateAndCount` returns 1 in both repositories, and throw `CustomerNotFoundError` inside
  the transaction callback so it rolls back. Doing the first read inside the transaction also removes the stale
  comparison in `emailChanges`/`phoneChanges`. With the current code a race can only clear verification, never keep
  it, so the stale read is not a bypass today.

- **Low: `profileImageUrl` accepts any http(s) host.** `src/modules/customers/customers.validation.ts:30-36`. Values
  like `http://169.254.169.254/latest/meta-data/` or `http://localhost:3000/...` pass. If anything on the server ever
  fetches this URL (thumbnails, moderation), that is SSRF. If restaurant or driver apps render it, a customer can log
  those users' IP addresses with a tracking URL. Plain `http:` also causes mixed content. Fix: accept only `https`
  on the platform's own CDN host (`z.httpUrl({ protocol: /^https$/, hostname: /^cdn\.example\.com$/ })` or a
  `.refine`), or replace the field with an upload endpoint that stores an object key.

- **Low: names accept control and bidi characters.** `src/modules/customers/customers.validation.ts:8-13`.
  `firstName`/`lastName` are shown to restaurants and drivers. U+202E (right-to-left override), zero-width characters
  and newlines can make a name display differently from what is stored (for example, to impersonate "Support"), or
  break CSV exports and order tickets. Fix: `.regex(/^[^\p{Cc}\p{Cf}]+$/u, "...")` after `.trim()`. Apply the same rule
  to register's `firstName`/`lastName`.

## Checked and found sound

- **IDOR / A01**: the user id comes only from `req.auth.userId` (`customer.controller.ts:24`). There is no id in the
  path. `authenticate` + `requireRole(Customer)` wrap all of `/customers` (`src/routes.ts:14`). `authenticate` re-reads
  the user on every request and rejects deleted and inactive accounts (`auth.service.ts:230-238`). The service checks
  that the customer profile exists (zero trust, `customers.service.ts:85-86`). Nothing found.
- **Mass assignment**: `z.object` strips unknown keys (`role`, `accountStatus`, `emailVerifiedAt`, `passwordHash`,
  `userId`, `__proto__`). The at-least-one-field refine runs after stripping, so a body with only unknown keys gets
  400. `validate` replaces `req.body` with the parsed output (`validate.ts:24`). `toProfileChanges` and
  `toContactChanges` list every field by name, and `UserContactChanges` only allows `null` for the verified
  timestamps. Nothing found.
- **Verification bypass (today)**: every write of a new email also sets `emailVerifiedAt: null`. A case-only change
  writes nothing, which is correct because `normalized_email` is the same mailbox. Zod's default email regex is ASCII,
  so `toLowerCase()` matches register's normalisation. Phone numbers are compared exactly, which is safe because E.164
  is already canonical.
- **Injection**: ORM builder calls only. No `sql`/raw query, and no user-chosen field or sort names. Nothing found.
- **Error and information leaks**: the response goes through `toCustomerProfileResponse`, which lists every field by
  name. `passwordHash` is never selected (`customers.repository.ts:70-72`). Unique violations become fixed messages,
  and anything else becomes a generic 500 with no stack in the body (`error-handler.ts:34-40`). Request bodies are not
  logged. The constraint names in `toContactConflict` match the migration
  (`migrations/app/20260929T0916_add_user_audit_admin/migration.ts:283-295`). Nothing found beyond the accepted 409.
- **Transaction use**: both writes and the re-read get `tx`, and a translated unique violation leaves the callback,
  so everything rolls back. The only problems are in the Low finding above.
- **Spec**: `security: bearerAuth`, 401/403/404/409 are declared, and `minProperties: 1` matches the refine. If the
  High fix adds `currentPassword` and the limiter adds 429, document both.

## Recommended Changes

Re-authentication for contact changes (option 1 of the High finding):

```ts
// customers.validation.ts: currentPassword is required when email or phoneNumber is sent
.superRefine((body, ctx) => {
  if ((body.email !== undefined || body.phoneNumber !== undefined) && body.currentPassword === undefined) {
    ctx.addIssue({ code: "custom", path: ["currentPassword"], message: "Current password is required to change email or phone" });
  }
});

// customers.service.ts, before the transaction, only when contactChanges is not empty
await this.accountsService.verifyPassword(userId, input.currentPassword); // throws InvalidCredentialsError

// inside the transaction
await this.accountsService.updateContact(userId, contactChanges, tx);   // also deletes pending verification codes
await this.accountsService.revokeOtherSessions(userId, tx);
```

Writes scoped to a live user, and the 404 inside the transaction:

```ts
// auth.repository.ts
const changed = await client.orm.identity.User.where({ id: userId })
  .where((u) => u.deletedAt.isNull())
  .updateAndCount({ ...changes, updatedAt: nowTimestamp() });
return changed === 1;

// customers.service.ts
const updated = await this.db.transaction(async (tx) => {
  const current = await this.customersRepository.findProfileByUserId(userId, tx);
  if (!current?.user) throw new CustomerNotFoundError(); // rolls back
  // ...writes with tx...
  const row = await this.customersRepository.findProfileByUserId(userId, tx);
  if (!row?.user) throw new CustomerNotFoundError();
  return row;
});
```

## Not Reviewed

- The tests (`__tests__/`); the review only checked that they exist.
- App-wide hardening outside this feature: `src/app.ts` has no `helmet` and no CORS configuration, and register has no
  rate limit (mentioned above only where it touches this endpoint).
- `src/common/timestamps.ts` changes, the `.redocly.lint-ignore.yaml` change, `docs/api/responses/common.yaml` beyond
  the 409/404 examples, and the full `docs/api/paths/customer.yaml` beyond the `patch` operation.
- Whether `db.transaction` in Prisma 8 rc rolls back on a rejected callback. The plan and the existing register flow
  assume it does, and this was not re-verified at runtime.
