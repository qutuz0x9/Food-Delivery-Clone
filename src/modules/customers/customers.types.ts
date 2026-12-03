export const GENDERS = { male: "male", female: "female" } as const;

export type Gender = (typeof GENDERS)[keyof typeof GENDERS];

export interface CustomerProfileResponse {
  readonly id: string;
  readonly email: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly phoneNumber: string;
  readonly profileImageUrl: string | null;
  readonly dateOfBirth: string | null;
  readonly gender: Gender | null;
  readonly emailVerified: boolean;
  readonly createdAt: string;
}
