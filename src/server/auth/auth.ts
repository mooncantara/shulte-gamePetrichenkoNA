import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { APIError } from "better-auth";
import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import {
  assertUniqueEmail,
  assertUniqueName,
} from "@/server/auth/validation";
import { db } from "@/server/db";
import * as schema from "@/server/db/schema";

const authSecret = process.env.BETTER_AUTH_SECRET;
if (!authSecret || authSecret === "replace-with-a-long-random-secret") {
  throw new Error(
    "BETTER_AUTH_SECRET must be set to a secure value in the environment before starting the app."
  );
}

export const auth = betterAuth({
  appName: "Schulte Arena",
  baseURL: process.env.BETTER_AUTH_URL ?? "http://localhost:3000",
  secret: authSecret,
  database: drizzleAdapter(db, {
    provider: "pg",
    schema,
  }),
  emailAndPassword: {
    enabled: true,
  },
  user: {
    changeEmail: {
      enabled: true,
      updateEmailWithoutVerification: true,
    },
  },
  databaseHooks: {
    user: {
      create: {
        before: async (data) => {
          if (data.email) {
            const emailError = await assertUniqueEmail(data.email);
            if (emailError) {
              throw APIError.fromStatus("UNPROCESSABLE_ENTITY", { message: emailError });
            }
          }

          if (data.name) {
            const nameError = await assertUniqueName(data.name);
            if (nameError) {
              throw APIError.fromStatus("UNPROCESSABLE_ENTITY", { message: nameError });
            }
          }
        },
      },
      update: {
        before: async (data, context) => {
          const userId = context?.context.session?.user.id;

          if (data.email) {
            const emailError = await assertUniqueEmail(data.email, userId);
            if (emailError) {
              throw APIError.fromStatus("UNPROCESSABLE_ENTITY", { message: emailError });
            }
          }

          if (data.name) {
            const nameError = await assertUniqueName(data.name, userId);
            if (nameError) {
              throw APIError.fromStatus("UNPROCESSABLE_ENTITY", { message: nameError });
            }
          }
        },
      },
    },
  },
  plugins: [nextCookies()],
});
