// `npm run test:db:keep` sets it: database tests commit their rows instead of removing them. `test:db:clean` empties the tables.
export const keepTestData = process.env["KEEP_TEST_DATA"] === "1";
