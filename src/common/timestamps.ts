import type { TimestampString } from "@prisma/orm-postgres/target/codec-types";

// These columns come back as UTC text with no zone; new Date(value) would read them as local time.
export const parseUtcTimestamp = (value: string): Date => new Date(`${value.replace(" ", "T")}Z`);

export const nowTimestamp = (): TimestampString<6> => new Date().toISOString() as TimestampString<6>;

export const todayUtcDate = (): string => new Date().toISOString().slice(0, 10);
