# Race condition catalog

The knowledge every mode uses: what a race is, its kinds, where they hide in this project, how PostgreSQL behaves, and
the fixes. The PostgreSQL facts come from the official docs (see "Sources"). This file names patterns. For a feature's
real guards, read its contract models and its code.

## What a race is

A race condition is a bug where the result depends on the timing of two or more operations on the **same state**. The
code is right when the requests come one after another, and wrong when they overlap.

- **The race window** is the time between the moment the code learns something (a read, a check) and the moment it acts
  on it (a write). Another request that writes inside the window makes the check stale.
- **Node runs one thread, and still races.** Code between two `await`s runs without a break, but every `await` (every
  query) lets other requests run. A check and a write with an `await` between them is a window.
- **App instances share nothing in memory.** Two processes, a restart or a serverless copy each have their own
  variables. The database is the only place that sees every request, so the guard belongs there.
- **Two requests collide only on the same key:** the same order, cart, customer, token or payment. Different keys never
  race with each other.

## The kinds

| Kind | Shape in code | What breaks |
| --- | --- | --- |
| **Check-then-insert** | "does it exist?" → insert | duplicates: two rows where the rules allow one |
| **Check-then-update** (limit overrun) | read a status or flag → check it in JS → update | an action that must happen once happens twice: a token used twice, an order both cancelled and accepted |
| **Lost update** (read-modify-write) | read a value → compute in JS → write it back | one writer silently erases the other's change: a counter that loses an increment, a column reset by a whole-row write |
| **Write skew** | two requests read the same set of rows, and each writes a **different** row | a rule about the whole set breaks, though no single row conflicts: no active admin left, two default addresses |
| **Limit on a total** (phantom) | count or sum rows → insert one more | the limit is passed: refunds over the amount paid |
| **Double submit** (idempotency) | the **same** request arrives twice: a double click, a client retry, a repeated provider webhook | two orders, two payments, two refunds |
| **Multi-endpoint** | two **different** endpoints on the same state | the cart changes while the order is placed; a customer cancels while the restaurant accepts |
| **Half-done state** (partial construction) | one action done in several writes without one transaction | another request sees, or a crash leaves, an order with no history row |
| **Side effect before commit** | an email, push or payment call inside a transaction, or before it commits | the effect happened and the transaction rolled back, or the reverse |
| **State outside the database** | a `Map`, flag, rate limit or lock in Node memory | works on one process, breaks with two instances or after a restart |
| **Deadlock** (often made by a fix) | two transactions lock the same rows in opposite order | PostgreSQL aborts one of them with `40P01` |

Who sends the two requests matters too:

- **The same user**, by accident (a double click, a retry after a timeout) or on purpose (an attacker sending many copies
  at once to beat a limit).
- **Two actors** on one row: the customer and the restaurant on an order, two drivers on one offer, two admins.
- **A user and the system:** an expiry, a scheduled job, a provider's webhook.

## Where races hide in this project

Rules that hold only if concurrent requests can't break them. The hunt reads the contract and the code to find each
one's real guard. This table only says where to look.

| Rule (source) | Kind to suspect | The key both requests share |
| --- | --- | --- |
| Email and phone are unique (domain-rules, Accounts) | check-then-insert | the email, the phone |
| Refresh tokens rotate on every use; a reused token revokes the chain (Accounts) | check-then-update | the token |
| A new verification code replaces the old one (Accounts) | check-then-update, double submit | the user |
| The last active administrator can't be deleted or deactivated (Accounts) | write skew | the set of active admins |
| One cart per customer, all items from one restaurant (Cart and orders) | check-then-insert, multi-endpoint | the customer |
| Placing an order turns the cart into an order in one transaction (Cart and orders) | double submit, multi-endpoint, half-done | the cart |
| Who may move an order, and from which status (Cart and orders) | check-then-update, multi-endpoint | the order |
| Cancelling or rejecting a paid order starts a full refund (Cart and orders) | double submit | the order, the payment |
| The first driver to accept an offer wins (Dispatch and deliveries) | check-then-update, check-then-insert | the order |
| An admin assignment replaces the active one, unless picked up; the driver must not be `busy` (Dispatch) | multi-endpoint, write skew | the order, the driver |
| Completing a delivery updates the order, the assignment, earnings, `total_deliveries` and availability (Dispatch) | lost update, half-done | the order, the driver |
| A payout gathers a driver's `pending` earnings (Dispatch) | limit on a total | the driver |
| Cash is confirmed once, while `out_for_delivery` (Payments) | check-then-update | the payment |
| A refund can't exceed what is still refundable (Payments) | limit on a total | the payment |
| One review per order, one reply per review (Reviews) | check-then-insert | the order, the review |
| Publishing a review recalculates the cached rating (Reviews) | lost update | the restaurant, the driver |
| One default delivery address per customer (Delivery Addresses feature) | write skew | the customer |

## How PostgreSQL behaves

The facts the analysis depends on. Quote them when you explain a race.

### Isolation levels

| Level | Dirty read | Nonrepeatable read | Phantom read | Serialization anomaly |
| --- | --- | --- | --- | --- |
| Read Committed (**the default**) | no | possible | possible | possible |
| Repeatable Read | no | no | no (in PostgreSQL) | possible |
| Serializable | no | no | no | no |

- **Read Committed:** every statement sees a fresh snapshot, so two reads in one transaction can return different data.
  **A transaction alone does not stop a check-then-act race:** both transactions read the old value before either one
  writes.
- **Read Committed re-checks a row it waited for.** When an `UPDATE`, `DELETE` or `SELECT ... FOR UPDATE` finds a row
  that a concurrent transaction is changing, it waits. If that transaction commits, the `WHERE` clause "is re-evaluated
  to see if the updated version of the row still matches". So `UPDATE ... WHERE id = $1 AND status = 'pending'` run
  twice at once changes the row once; the second run changes 0 rows, with no error. **That is why a conditional write
  is a safe compare-and-set, as long as the code checks the count.**
- **The re-check covers one statement only.** Logic spread over several statements still reads old snapshots. The docs
  call Read Committed "unsuitable for commands that involve complex search conditions".
- **Repeatable Read:** one snapshot for the whole transaction. Updating a row that a concurrent transaction changed fails
  with `could not serialize access due to concurrent update` (`40001`). It stops lost updates, not write skew.
- **Serializable:** the result equals some one-at-a-time order, so write skew is caught too. It fails with `40001`, and
  the **whole** transaction must be retried. It protects only when **every** competing transaction runs at
  Serializable. Keep those transactions short.

### Row locks

| Lock | Taken by | Conflicts with |
| --- | --- | --- |
| `FOR UPDATE` | `SELECT ... FOR UPDATE`, `DELETE`, an `UPDATE` of a key column | all four |
| `FOR NO KEY UPDATE` | `SELECT ... FOR NO KEY UPDATE`, any other `UPDATE` | `FOR SHARE`, `FOR NO KEY UPDATE`, `FOR UPDATE` |
| `FOR SHARE` | `SELECT ... FOR SHARE` | `FOR NO KEY UPDATE`, `FOR UPDATE` |
| `FOR KEY SHARE` | foreign key checks | `FOR UPDATE` |

- A plain `SELECT` is never blocked by a row lock.
- A row lock is held until the transaction ends, so it works only **inside** `db.transaction`.
- **A lock can't protect a row that doesn't exist yet.** `FOR UPDATE` doesn't stop check-then-insert. Lock a parent row
  that every competing request must pass through (the customer, the order), or use a unique constraint.
- `NOWAIT` fails at once (`55P03`) instead of waiting. `SKIP LOCKED` skips locked rows: it suits a queue of jobs, never a
  business rule.
- `FOR NO KEY UPDATE` queues writers on a parent row without blocking inserts of child rows whose foreign key points at
  it (those take `FOR KEY SHARE`). That is why `DeliveryAddressesRepository.lockCustomer` uses it.

### Deadlocks and advisory locks

- A deadlock: T1 locks A and waits for B, while T2 locks B and waits for A. PostgreSQL aborts one of them with `40P01`,
  and which one is hard to predict. **Prevent it by locking in one fixed order** (for example by id), and take the
  strongest lock first.
- An advisory lock is a lock on a number the application chooses, for when there is no row to lock.
  `pg_advisory_xact_lock(key)` is released when the transaction ends. Prefer it to the session version, which stays held
  after a rollback. Give each kind of lock its own key namespace.

### Error codes

| SQLSTATE | Name | What to do here |
| --- | --- | --- |
| `23505` | unique_violation | the database stopped a duplicate: translate it in the repository to the feature's 409 error, by constraint name, as `uniqueViolationConstraint` in `auth.repository.ts` does |
| `23514` | check_violation | a CHECK stopped bad data: translate it, or treat it as a bug when validation should have caught it |
| `23P01` | exclusion_violation | an exclusion constraint stopped an overlap: translate it like `23505` |
| `40001` | serialization_failure | retry the **whole** transaction (Repeatable Read, Serializable) |
| `40P01` | deadlock_detected | retry the whole transaction, then fix the lock order |
| `55P03` | lock_not_available | `NOWAIT` met a lock: answer 409, or retry |

In Prisma 8 these arrive as a `SqlQueryError` with `sqlState` and `constraint` (`prisma-8` skill,
`references/debug.md`).

## The fixes

In order of preference: the higher a fix is, the less code it needs and the less can go wrong.

### 1. A constraint lets the database decide

A unique constraint, a partial unique index (one per customer `WHERE is_default = true`), a CHECK, or an exclusion
constraint. The second write fails with `23505` whatever the timing; the repository translates it to a 409. **Best for
check-then-insert.** A missing constraint is a contract change: propose it and ask.

### 2. A conditional write (compare-and-set)

Put the condition in the write's `WHERE`, and check how many rows changed. One statement, no window. **Best for
check-then-update.** The project's shape, from `delivery-addresses.service.ts`:

```ts
const count = await this.addressesRepository.updateOwned(customerId, addressId, toChanges(input), tx);
if (count === 0) throw new DeliveryAddressNotFoundError();
```

`updateOwned` is `where({ id: addressId, customerId }).updateAndCount(...)`. For a status move, the `where` also holds
the expected status, and a count of 0 means someone else moved it first. Read the row again only to choose between 404
and 409.

### 3. Do the math in SQL

`SET total_deliveries = total_deliveries + 1`, never "read, add in JS, write back". **Best for counters.** Check the
`prisma-8` skill for an ORM way first; otherwise use the raw lane, as `lockCustomer` does (adapt the names from the
contract):

```ts
const plan = this.db.raw.sql`UPDATE public.drivers SET total_deliveries = total_deliveries + 1 WHERE id = ${driverId}::uuid`
  .affectedCount()
  .build();
await tx.execute(plan);
```

A cached aggregate (`rating_average`) is recalculated from its rows in one statement, never adjusted from a value read
earlier.

### 4. Lock, then check (pessimistic)

Inside `db.transaction`, lock the row every competing request must pass through, then read, check and write. **Best for
write skew, and for decisions that need JS logic between the read and the write.** The project's example is
`DeliveryAddressesRepository.lockCustomer`: `FOR NO KEY UPDATE` on the customer row, through the raw lane and
`tx.execute`.

- Lock first, then read. A read before the lock is already stale.
- Keep the transaction short: no HTTP call, email or payment provider inside.
- Several rows: lock them in one fixed order (by id).

### 5. A version column (optimistic)

`WHERE id = $1 AND version = $2`, with `version = version + 1` in the same update. A count of 0 means someone changed
the row since the client read it: answer 409, and the client reloads. **Best for slow, human edits** of one record by
two people. Needs a contract change.

### 6. Serializable, with a retry

For a rule over many rows, with no single row to lock. Here `db.transaction(fn)` takes only the callback (no isolation
option), so the level would be set by `SET TRANSACTION ISOLATION LEVEL SERIALIZABLE` as the **first** statement of the
callback, through the raw lane. **No code in this project does this yet:** prove it with a `db-test` race test before
relying on it. Wrap the whole transaction in a small retry on `40001` and `40P01` (a few attempts, a short random wait),
and run every competing transaction at the same level.

### 7. An idempotency key

The client sends a unique key with a request that must happen once (place an order, pay, refund). The server stores the
key under a unique constraint, with the result; a repeat with the same key gets the stored result, not a second action.
**Best for double submits and provider webhooks.** A natural key works too: a row that exists once per order, with
`order_id` unique. A key table is not in the contract, so it is a gap: ask.

### 8. An advisory lock

`pg_advisory_xact_lock(<namespace>, <id>)` inside the transaction, when the thing to protect has no row yet. Every code
path that touches the rule must take the same lock.

### Never a fix

- a mutex, `Map` or flag in Node memory: one process only, and lost on restart
- "wrap it in a transaction" at Read Committed, with no lock and no conditional write
- `sleep`, or a retry that hopes the timing changes
- catching `23505` and hiding it: the client must learn it lost (409)
- a read outside the transaction that decides a write inside it, unless the write repeats the condition in its `WHERE`
- a lock taken after the read it should protect

### Choosing

| The race | First choice | When that isn't enough |
| --- | --- | --- |
| check-then-insert | 1, a constraint | 4, lock the parent row, or 8, an advisory lock, when the rule can't be a constraint |
| check-then-update | 2, a conditional write | 4, a lock, when the decision needs JS logic |
| lost update | 3, math in SQL | 5, a version column, for human edits |
| write skew | 4, lock the parent row | 6, Serializable |
| limit on a total | 4, lock the parent row (the payment, the driver) | 6, Serializable |
| double submit | 1, a unique natural key | 7, an idempotency key |
| multi-endpoint | the same guard on **every** endpoint that writes the state | — |
| half-done state | one `db.transaction` for all the writes | — |
| side effect before commit | run it after the commit | a table of pending effects (an outbox): a contract gap |

## Sources

- PostgreSQL: [Transaction Isolation](https://www.postgresql.org/docs/current/transaction-iso.html),
  [Explicit Locking](https://www.postgresql.org/docs/current/explicit-locking.html),
  [Serialization Failure Handling](https://www.postgresql.org/docs/current/mvcc-serialization-failure-handling.html),
  [SELECT, the locking clause](https://www.postgresql.org/docs/current/sql-select.html#SQL-FOR-UPDATE-SHARE)
- PortSwigger: [Race conditions](https://portswigger.net/web-security/race-conditions),
  [Smashing the state machine](https://portswigger.net/research/smashing-the-state-machine)
- Stripe: [Designing robust and predictable APIs with idempotency](https://stripe.com/blog/idempotency)
- Prisma: [Race conditions in serverless apps](https://www.prisma.io/blog/race-conditions-in-serverless-apps)
- Mikael Lirbank: [Harnessing Postgres race conditions](https://www.lirbank.com/harnessing-postgres-race-conditions)
