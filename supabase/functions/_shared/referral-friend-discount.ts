import {
  descriptionFieldIsYes,
  isLegacyServiceRequestsSchemaError,
  upsertDescriptionFields,
} from "./service-payment-drafts.ts";

export const REFERRAL_FRIEND_DISCOUNT_PERCENT = 15;

type AdminClient = {
  from: (table: string) => any;
};

/**
 * 15% off, but never let the discount push a charge under Stripe's minimum.
 * If the whole pre-discount charge is already under that minimum, skip the discount.
 * If the discounted amount would land under it, clamp the charge to the minimum.
 */
export function applyReferralFriendDiscountCents(amountCents: number, minChargeCents = 50) {
  const amount = Math.round(Number(amountCents) || 0);
  const minimum = Math.max(0, Math.round(Number(minChargeCents) || 0));
  if (!Number.isFinite(amount) || amount <= 0) {
    return { amountCents: 0, discountCents: 0 };
  }
  if (minimum > 0 && amount < minimum) {
    return { amountCents: amount, discountCents: 0 };
  }
  const discounted = Math.round(amount * (1 - (REFERRAL_FRIEND_DISCOUNT_PERCENT / 100)));
  if (minimum > 0 && discounted < minimum) {
    return { amountCents: minimum, discountCents: Math.max(amount - minimum, 0) };
  }
  return { amountCents: discounted, discountCents: Math.max(amount - discounted, 0) };
}

async function hasPendingReferralUse(admin: AdminClient, userId: string) {
  const { data, error } = await admin
    .from("referral_uses")
    .select("id")
    .eq("referred_user_id", userId)
    .eq("status", "pending")
    .limit(1);
  if (error) throw error;
  return Array.isArray(data) && data.length > 0;
}

async function hasPriorFinalizedPayment(admin: AdminClient, userId: string, requestId: number) {
  const { data, error } = await admin
    .from("service_requests")
    .select("id")
    .eq("user_id", userId)
    .not("payment_finalized_at", "is", null)
    .neq("id", requestId)
    .limit(1);
  if (error) {
    if (isLegacyServiceRequestsSchemaError(error)) return false;
    throw error;
  }
  return Array.isArray(data) && data.length > 0;
}

async function reservedOnAnotherDraft(admin: AdminClient, userId: string, requestId: number) {
  const { data, error } = await admin
    .from("service_requests")
    .select("id, description")
    .eq("user_id", userId)
    .eq("status", "pending_payment")
    .neq("id", requestId);
  if (error) throw error;
  return (Array.isArray(data) ? data : []).some((row) =>
    descriptionFieldIsYes(row?.description, "Referral friend discount reserved")
  );
}

export async function priceReferralFriendDiscount(
  admin: AdminClient,
  requestRow: Record<string, unknown>,
  userId: string,
  amountCents: number,
  minChargeCents: number,
) {
  const startingAmount = Math.round(Number(amountCents) || 0);
  const requestId = Number(requestRow?.id || 0);
  let nextAmount = startingAmount;
  let discountCents = 0;
  try {
    const eligible = Boolean(userId)
      && await hasPendingReferralUse(admin, userId)
      && !(await hasPriorFinalizedPayment(admin, userId, requestId))
      && !(await reservedOnAnotherDraft(admin, userId, requestId));
    if (eligible) {
      const priced = applyReferralFriendDiscountCents(startingAmount, minChargeCents);
      nextAmount = priced.amountCents;
      discountCents = priced.discountCents;
    }

    const nextDescription = upsertDescriptionFields(requestRow.description, discountCents > 0
      ? {
        "Referral friend discount reserved": "Yes",
        "Referral friend discount cents": String(discountCents),
      }
      : {
        "Referral friend discount reserved": "",
        "Referral friend discount cents": "",
      });
    if (requestId && nextDescription !== String(requestRow.description || "")) {
      const { error: reserveError } = await admin
        .from("service_requests")
        .update({ description: nextDescription })
        .eq("id", requestId)
        .eq("user_id", userId);
      if (reserveError) throw reserveError;
    }
    requestRow.description = nextDescription;
  } catch (error) {
    console.warn("Referral friend discount skipped.", error);
    return { amountCents: startingAmount, discountCents: 0 };
  }

  return { amountCents: nextAmount, discountCents };
}
