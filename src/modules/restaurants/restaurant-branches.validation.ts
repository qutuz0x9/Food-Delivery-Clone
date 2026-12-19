import { z } from "zod";
import { branchSchema } from "./restaurants.validation.js";
import { BRANCH_AVAILABILITY_STATUSES } from "./restaurants.types.js";

export const branchParamsSchema = z.object({
  branchId: z.uuid("Branch id must be a valid UUID"),
});
export type BranchParams = z.infer<typeof branchParamsSchema>;

export const createBranchSchema = branchSchema;
export type CreateBranchInput = z.infer<typeof createBranchSchema>;

export const updateBranchSchema = branchSchema
  .partial()
  .extend({ isActive: z.boolean("isActive must be true or false").optional() })
  .refine((body) => Object.keys(body).length > 0, "Send at least one field to update");
export type UpdateBranchInput = z.infer<typeof updateBranchSchema>;

export const branchAvailabilitySchema = z.object({
  availabilityStatus: z.enum(
    [BRANCH_AVAILABILITY_STATUSES.open, BRANCH_AVAILABILITY_STATUSES.closed, BRANCH_AVAILABILITY_STATUSES.busy],
    "Availability status must be open, closed or busy",
  ),
});
export type BranchAvailabilityInput = z.infer<typeof branchAvailabilitySchema>;
