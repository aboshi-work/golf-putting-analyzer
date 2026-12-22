import { z } from "zod";

import { protectedProcedure, publicProcedure, router } from "./_core/trpc";
import { acceptInvite, createShare, getSharedRounds, leaveShare, listReceived, listShares, previewInvite, revokeShare, updateShare } from "./sharing";

const label = z.string().trim().min(1).max(64);
const idInput = z.object({ id: z.number().int() });
const tokenInput = z.object({ token: z.string().min(1).max(100) });
const ok = { success: true as const };

export const sharingRouter = router({
  // 持ち主
  create: protectedProcedure.input(z.object({ label, showCourse: z.boolean(), showFeel: z.boolean() })).mutation(({ ctx, input }) => createShare(ctx.user.id, input)),
  list: protectedProcedure.query(({ ctx }) => listShares(ctx.user.id)),
  update: protectedProcedure
    .input(idInput.extend({ label: label.optional(), showCourse: z.boolean().optional(), showFeel: z.boolean().optional() }))
    .mutation(async ({ ctx, input: { id, ...patch } }) => {
      await updateShare(ctx.user.id, id, patch);
      return ok;
    }),
  revoke: protectedProcedure.input(idInput).mutation(async ({ ctx, input }) => {
    await revokeShare(ctx.user.id, input.id);
    return ok;
  }),

  // 招待を開いた人。合言葉を記録に残さないよう、URL に入る query ではなく mutation にする
  preview: publicProcedure.input(tokenInput).mutation(({ input }) => previewInvite(input.token)),
  accept: protectedProcedure.input(tokenInput).mutation(({ ctx, input }) => acceptInvite(ctx.user.id, input.token)),

  // 見る人
  received: protectedProcedure.query(({ ctx }) => listReceived(ctx.user.id)),
  leave: protectedProcedure.input(idInput).mutation(async ({ ctx, input }) => {
    await leaveShare(ctx.user.id, input.id);
    return ok;
  }),
  rounds: protectedProcedure.input(idInput).query(({ ctx, input }) => getSharedRounds(ctx.user.id, input.id)),
});
