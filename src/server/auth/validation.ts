import { and, eq, ne, sql } from "drizzle-orm";
import { db } from "@/server/db";
import { user } from "@/server/db/schema";

export const AUTH_ERRORS = {
  EMAIL_TAKEN: "Этот email уже занят.",
  NAME_TAKEN: "Это имя уже занято.",
} as const;

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

export function normalizeName(name: string) {
  return name.trim();
}

export async function findUserIdByEmail(email: string, excludeUserId?: string) {
  const normalized = normalizeEmail(email);
  const conditions = [eq(user.email, normalized)];
  if (excludeUserId) {
    conditions.push(ne(user.id, excludeUserId));
  }

  const [row] = await db
    .select({ id: user.id })
    .from(user)
    .where(and(...conditions))
    .limit(1);

  return row?.id ?? null;
}

export async function findUserIdByName(name: string, excludeUserId?: string) {
  const normalized = normalizeName(name).toLowerCase();
  const conditions = [sql`lower(${user.name}) = ${normalized}`];
  if (excludeUserId) {
    conditions.push(ne(user.id, excludeUserId));
  }

  const [row] = await db
    .select({ id: user.id })
    .from(user)
    .where(and(...conditions))
    .limit(1);

  return row?.id ?? null;
}

export async function assertUniqueEmail(email: string, excludeUserId?: string) {
  if (await findUserIdByEmail(email, excludeUserId)) {
    return AUTH_ERRORS.EMAIL_TAKEN;
  }
  return null;
}

export async function assertUniqueName(name: string, excludeUserId?: string) {
  if (await findUserIdByName(name, excludeUserId)) {
    return AUTH_ERRORS.NAME_TAKEN;
  }
  return null;
}
