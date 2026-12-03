import { db, type Tx } from "../prisma/db.js";
import { keepTestData } from "./keep-test-data.js";

const ROLLBACK = Symbol("rollback");

// Postgres aborts a transaction after an error: make an expected failure the test's last query.
export const withRollback = async (work: (tx: Tx) => Promise<void>): Promise<void> => {
  if (keepTestData) {
    await db.transaction(work);
    return;
  }
  try {
    await db.transaction(async (tx) => {
      await work(tx);
      throw ROLLBACK;
    });
  } catch (error) {
    if (error !== ROLLBACK) throw error;
  }
};
