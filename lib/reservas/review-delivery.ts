import { isValidEmail } from "@/lib/email/send";
import type { getSupabaseAdmin } from "@/lib/supabase/admin";
import { sendReservationReviewEmail } from "./email";

type Db = NonNullable<ReturnType<typeof getSupabaseAdmin>>;
type ReviewInput = Parameters<typeof sendReservationReviewEmail>[0];
type Result =
  | { status: "accepted"; sentAt: string }
  | { status: "skipped" | "failed" | "accepted_unrecorded" };

export function reviewProviderConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim() &&
    (process.env.RESERVAS_EMAIL_FROM?.trim() || process.env.FACTURAS_EMAIL_FROM?.trim()));
}

/** The conditional update claims this booking once across the cron and the staff button. */
export async function deliverReservationReview(db: Db, input: ReviewInput): Promise<Result> {
  if (!isValidEmail(input.to.trim()) || !input.reviewLink.trim() || !reviewProviderConfigured()) {
    return { status: "skipped" };
  }
  const claimedAt = new Date().toISOString();
  const claim = await db.from("reservas").update({ review_email_claimed_at: claimedAt })
    .eq("id", input.reservaId).in("estado", ["Finalizada", "Sentado"]).gt("personas", 0)
    .is("review_email_sent_at", null).is("review_email_claimed_at", null)
    .select("id").maybeSingle();
  if (claim.error) return { status: "failed" };
  if (!claim.data) return { status: "skipped" };

  const result = await sendReservationReviewEmail(input)
    .catch(() => ({ sent: false as const, reason: "request_failed" as const }));
  const sentAt = new Date().toISOString();
  const updated = await db.from("reservas")
    .update(result.sent ? { review_email_sent_at: sentAt } : { review_email_failure: result.reason })
    .eq("id", input.reservaId).eq("review_email_claimed_at", claimedAt)
    .select("id").maybeSingle();
  // Never release a claim automatically: a timeout can follow provider acceptance.
  if (!result.sent) return { status: "failed" };
  if (updated.error || !updated.data) return { status: "accepted_unrecorded" };
  return { status: "accepted", sentAt };
}
