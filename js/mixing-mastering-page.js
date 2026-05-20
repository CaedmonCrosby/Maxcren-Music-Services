import { initPublicRequestSubmission } from "./public-request-submit.js";
import { getSession, supabase } from "./supabase-client.js";

const PAID_MIXING_PLANS = {
  'Master Only': 4900,
  'Mix and Master': 9900,
};

const PAYMENT_DRAFT_HOLD_MS = 24 * 60 * 60 * 1000;

function getMixingPagePath() {
  const pathname = window.location.pathname || '/mixing-mastering';
  const normalized = pathname === '/' ? '/mixing-mastering' : pathname.replace(/\.html$/i, '');
  return normalized || '/mixing-mastering';
}

function getCopyrightBundleUrl(sourceRequestId) {
  return `/copyright?plan=standard&bundle=1&source_request_id=${encodeURIComponent(sourceRequestId)}#registration-form`;
}

function getMixingPaymentReturnUrl(requestId, bundleSelected = false) {
  const baseUrl = `${window.location.origin}/mixing-mastering?payment=success&request_id=${requestId}`;
  return bundleSelected ? `${baseUrl}&bundle=1` : baseUrl;
}

async function finalizeReturnedMixingPayment() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('payment') !== 'success') {
    return;
  }

  const requestId = Number(params.get('request_id') || '0');
  const paymentIntentId = String(params.get('payment_intent') || '').trim();
  const redirectStatus = String(params.get('redirect_status') || '').trim();
  const bundleSelected = params.get('bundle') === '1';

  if (redirectStatus && redirectStatus !== 'succeeded') {
    window.history.replaceState({}, '', getMixingPagePath());
    window.alert('Payment authentication was not completed. Please try again when you are ready.');
    return;
  }

  if (!requestId || !paymentIntentId) {
    return;
  }

  const finalizeKey = `mixing-payment-finalized:${requestId}:${paymentIntentId}`;
  if (sessionStorage.getItem(finalizeKey) === 'done') {
    return;
  }

  const session = await getSession();
  if (!session?.user?.id) {
    const next = encodeURIComponent(`${getMixingPagePath()}${window.location.search}`);
    window.location.href = `/auth?next=${next}`;
    return;
  }

  try {
    const { data, error } = await supabase.functions.invoke('submit-mixing', {
      body: {
        request_id: requestId,
        payment_intent_id: paymentIntentId,
      },
    });

    if (error) {
      throw new Error(error.message || 'Unable to finalize your paid mixing request.');
    }

    if (!data?.ok) {
      throw new Error('Your payment was received, but the mixing request could not be finalized.');
    }

    sessionStorage.setItem(finalizeKey, 'done');
    window.history.replaceState({}, '', getMixingPagePath());
    window.location.href = bundleSelected
      ? getCopyrightBundleUrl(requestId)
      : '/dashboard?success=mixing-submitted';
  } catch (error) {
    sessionStorage.removeItem(finalizeKey);
    window.alert(error.message || 'Your payment returned successfully, but the submission could not be finalized. Please contact support with your Stripe receipt.');
  }
}

finalizeReturnedMixingPayment();

initPublicRequestSubmission({
  formSelector: 'form[name="mixing-mastering-submission"]',
  category: 'mixing',
  fileInputSelector: '#file-upload',
  buildTitle(formData) {
    const songTitle = String(formData.get('song-title') || '').trim();
    const selectedPlan = String(formData.get('selected-plan') || '').trim();
    if (selectedPlan && songTitle) {
      return `${selectedPlan}: ${songTitle}`;
    }
    if (songTitle) {
      return `Mixing/mastering request: ${songTitle}`;
    }
    return selectedPlan || 'Mixing/mastering request';
  },
  buildDescription(formData) {
    const notes = String(formData.get('message') || '').trim();
    const email = String(formData.get('email') || '').trim();
    const artistName = String(formData.get('artist-name') || '').trim();
    const selectedPlan = String(formData.get('selected-plan') || '').trim();
    const trackCount = String(formData.get('track-count') || '').trim();
    const trackCountLabel = trackCount === '6plus'
      ? '6+ songs'
      : (/^\d+$/.test(trackCount) ? `${trackCount} song${trackCount === '1' ? '' : 's'}` : trackCount);
    const projectStage = String(formData.get('project-stage') || '').trim();
    const turnaroundGoal = String(formData.get('turnaround-goal') || '').trim();
    const mixStatus = String(formData.get('mix-status') || '').trim();
    const releaseGoal = String(formData.get('release-goal') || '').trim();
    const referenceArtists = String(formData.get('reference-artists') || '').trim();
    const referenceNotes = String(formData.get('reference-notes') || '').trim();
    const bundle = formData.get('bundle') ? 'Yes' : 'No';
    return [
      'Source form: Mixing/mastering page',
      `Selected plan: ${selectedPlan || 'Not provided'}`,
      `Contact email: ${email || 'Not provided'}`,
      `Artist name: ${artistName || 'Not provided'}`,
      `Song count: ${trackCountLabel || 'Not provided'}`,
      `Project stage: ${projectStage || 'Not provided'}`,
      `Turnaround goal: ${turnaroundGoal || 'Not provided'}`,
      `Priority need: ${mixStatus || 'Not provided'}`,
      `Release goal: ${releaseGoal || 'Not provided'}`,
      `Reference artists: ${referenceArtists || 'None'}`,
      `Reference notes: ${referenceNotes || 'None'}`,
      `Bundle selected: ${bundle}`,
      notes ? `Notes: ${notes}` : 'Notes: None',
    ].join('\n');
  },
  async onSubmit({ session, formData, title, description, notifyByEmail, attachmentPaths, createPortalRequest, deleteAttachments }) {
    const selectedPlan = String(formData.get('selected-plan') || '').trim();
    const bundleSelected = formData.get('bundle') != null;
    const isPaidPlan = Object.prototype.hasOwnProperty.call(PAID_MIXING_PLANS, selectedPlan);

    if (!selectedPlan) {
      await deleteAttachments(attachmentPaths);
      throw new Error('Select a package before continuing.');
    }

    try {
      const createdRequest = await createPortalRequest({
        user_id: session.user.id,
        title,
        category: 'mixing',
        description,
        status: isPaidPlan ? 'pending_payment' : 'pending_approval',
        notify_by_email: notifyByEmail,
        attachment_paths: attachmentPaths,
        payment_plan_code: selectedPlan,
        payment_bundle_requested: bundleSelected,
        payment_amount_cents: isPaidPlan ? PAID_MIXING_PLANS[selectedPlan] : null,
        payment_currency: 'usd',
        payment_expires_at: isPaidPlan ? new Date(Date.now() + PAYMENT_DRAFT_HOLD_MS).toISOString() : null,
      });

      const draftRequestId = createdRequest?.id || null;

      if (!draftRequestId) {
        throw new Error('Unable to create your mixing request.');
      }

      if (!isPaidPlan) {
        const { error: notifyError } = await supabase.functions.invoke('notify-new-submission', {
          body: { request_id: draftRequestId },
        });

        if (notifyError) {
          console.warn('notify-new-submission failed:', notifyError);
        }

          return {
            redirectTo: bundleSelected
              ? getCopyrightBundleUrl(draftRequestId)
              : '/dashboard?success=submitted',
          };
      }

      return {
        redirectTo: `/payment?request_id=${encodeURIComponent(draftRequestId)}`,
      };
    } catch (error) {
      if (attachmentPaths.length > 0) {
        await deleteAttachments(attachmentPaths);
      }
      throw error;
    }
  },
});
