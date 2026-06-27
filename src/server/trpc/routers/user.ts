import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { auth } from "@/server/auth/auth";
import { assertUniqueEmail, normalizeEmail } from "@/server/auth/validation";
import { protectedProcedure, router } from "../init";

export const userRouter = router({
  changeEmail: protectedProcedure
    .input(
      z.object({
        newEmail: z.email(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const newEmail = normalizeEmail(input.newEmail);

      if (newEmail === normalizeEmail(ctx.user.email)) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Новый email совпадает с текущим.",
        });
      }

      const emailError = await assertUniqueEmail(newEmail, ctx.user.id);
      if (emailError) {
        throw new TRPCError({
          code: "CONFLICT",
          message: emailError,
        });
      }

      try {
        await auth.api.changeEmail({
          body: { newEmail },
          headers: ctx.headers,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : "Не удалось сменить почту.";
        throw new TRPCError({
          code: "BAD_REQUEST",
          message,
        });
      }

      return { ok: true as const };
    }),
});
