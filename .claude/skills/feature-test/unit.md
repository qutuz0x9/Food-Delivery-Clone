# Unit level

One part, alone: is its logic right? Everything it depends on is fake. Limit: **4 tests** by the user.

## Unit questions

Part 1:

1. **Rules and branches.** Which part is under test (schema, service method, helper)? List its rules and branches, one
   per line.
2. **Inputs.** For each rule: which groups of input behave the same, valid and invalid? Where are the boundaries (the
   last value that passes, the first that fails)?
3. **Fakes.** Which dependencies does it have? For each case, what does each fake return or throw?

Part 2:

1. **Assert.** For each test: what must be true, and what must **not** have been called?
2. **Break.** For each test: which line, if you delete it, must make it fail? Which cases get no unit test, and why is
   that safe?

## Unit rules

Must:

- cover each rule and branch of the part, and both sides of each boundary: min-1, min, max, max+1
- fake **only direct dependencies**, through the constructor, with `vi.fn()` typed like the real method and cast once
  (`{ findProfileByUserId } as unknown as CustomersRepository`)
- build everything in a `setup()` that returns the object and its fakes, so each test starts clean
- check calls with `toHaveBeenCalledExactlyOnceWith`, and `not.toHaveBeenCalled` for what must not happen
- control time: `vi.setSystemTime`, or dates built from the same `now`

Never:

- a database, the network, a file or the real clock
- a fake of the part under test, or a fake that returns the very value the test asserts
- SQL, constraints or rollback claims: a fake can't prove them
- a test of a library (that Zod checks an email) instead of our rule

## Kinds of unit test

### schema

- `safeParse` with one valid body, then one change per test. `it.each` for a group of invalid values.
- Assert **which field** failed, not only that parsing failed. Test each transform (trim, lowercase).

### service

- Transactions: a fake `db` whose `transaction` calls the callback with a fake `tx`. Assert that the writes got **that
  `tx`**.
- Database errors: the repository translates them, so the fake rejects with the app error
  (`new EmailAlreadyExistsError()`), not with a driver error.
- Rejections: `await expect(service.method(input)).rejects.toThrow(TheError)`. Pass the promise, not its awaited
  result, and always `await` the `expect`.
- The order of checks matters when it leaks information (a wrong password on a suspended account). Test it.

### helper

- Input in, output out, no fakes when it has no dependencies. Cover `null`, empty and the boundary.
- Security helpers also prove the negative: a wrong password, a changed token, another algorithm.

## Unit commands

- One test: `npx vitest run <file> -t "<name>"` · all: `npm test`
- Setup needed: none.
