import { db } from "../../prisma/db.js";
import { AdminsRepository } from "./admins.repository.js";
import { AdminsService } from "./admins.service.js";

export const adminsService = new AdminsService(new AdminsRepository(db));
