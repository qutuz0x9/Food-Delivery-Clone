import { parseUtcTimestamp } from "../../common/timestamps.js";
import type { AdminProfileResponse, AdminRow, AdminUser } from "./admins.types.js";

const toIsoString = (timestamp: string): string => parseUtcTimestamp(timestamp).toISOString();

export const toAdminProfileResponse = (admin: AdminRow, user: AdminUser): AdminProfileResponse => ({
  id: admin.id,
  firstName: admin.firstName,
  lastName: admin.lastName,
  email: user.email,
  phoneNumber: user.phoneNumber,
  profileImageUrl: admin.profileImageUrl,
  createdAt: toIsoString(admin.createdAt),
  updatedAt: admin.updatedAt === null ? null : toIsoString(admin.updatedAt),
});
