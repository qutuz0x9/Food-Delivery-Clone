import { databaseEnv } from "../config/database-env.js";

const TEST_DATABASE = "food_test";

export const assertTestDatabase = (): void => {
  const name = new URL(databaseEnv.DATABASE_URL).pathname.slice(1);
  if (name !== TEST_DATABASE) {
    throw new Error(`Tests that commit rows run only on ${TEST_DATABASE}, but DATABASE_URL points to "${name}"`);
  }
};
