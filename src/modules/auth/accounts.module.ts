import { PasswordHasher } from "../../common/password-hasher.js";
import { db } from "../../prisma/db.js";
import { AccountsService } from "./accounts.service.js";
import { AuthRepository } from "./auth.repository.js";

// Kept apart from auth.module.ts, which imports customers: going through it from customers would be circular.
export const accountsService = new AccountsService(new AuthRepository(db), new PasswordHasher());
