import { initPublicRequestSubmission } from "./public-request-submit.js?v=20260928a";
import { getSession, supabase } from "./supabase-client.js";

const COPYRIGHT_PLAN_PRICES = {
  Basic: 7900,
  Standard: 14900,
  Premium: 19900,
};

const PAYMENT_DRAFT_HOLD_MS = 48 * 60 * 60 * 1000;

function getCopyrightPagePath() {
  const pathname = window.location.pathname || '/copyright';
  const normalized = pathname === '/' ? '/copyright' : pathname.replace(/\.html$/i, '');
  return normalized || '/copyright';
}

function getCopyrightPaymentReturnUrl(requestId) {
  return `${window.location.origin}/copyright?payment=success&request_id=${requestId}`;
}

async function finalizeReturnedPayment() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('payment') !== 'success') {
    return;
  }

  const requestId = Number(params.get('request_id') || '0');
  const paymentIntentId = String(params.get('payment_intent') || '').trim();
  const redirectStatus = String(params.get('redirect_status') || '').trim();

  if (redirectStatus && redirectStatus !== 'succeeded') {
    window.history.replaceState({}, '', getCopyrightPagePath());
    window.alert('Payment authentication was not completed. Please try again when you are ready.');
    return;
  }

  if (!requestId || !paymentIntentId) {
    return;
  }

  const finalizeKey = `copyright-payment-${requestId}-${paymentIntentId}`;
  if (sessionStorage.getItem(finalizeKey) === 'done') {
    return;
  }

  const session = await getSession();
  if (!session?.user?.id) {
    const next = encodeURIComponent(`${getCopyrightPagePath()}${window.location.search}`);
    window.location.href = `/auth?next=${next}`;
    return;
  }

  sessionStorage.setItem(finalizeKey, 'pending');

  try {
    const { data, error } = await supabase.functions.invoke('submit-copyright', {
      body: {
        request_id: requestId,
        payment_intent_id: paymentIntentId,
      },
    });

    if (error) {
      throw new Error(error.message || 'Unable to finalize your paid copyright request.');
    }

    if (!data?.ok) {
      throw new Error('Your payment was received, but the request could not be finalized.');
    }

    sessionStorage.setItem(finalizeKey, 'done');
    window.history.replaceState({}, '', getCopyrightPagePath());
    window.location.href = '/dashboard?success=copyright-submitted';
  } catch (error) {
    sessionStorage.removeItem(finalizeKey);
    window.alert(error.message || 'Your payment returned successfully, but the submission could not be finalized. Please contact support with your Stripe receipt.');
  }
}

finalizeReturnedPayment();

initPublicRequestSubmission({
  formSelector: 'form[name="copyright-registration"]',
  category: 'copyright',
  fileInputSelector: '#file-upload',
  async buildAttachments() {
    const agreementFile = await window.createCopyrightAgreementFile?.({ validate: false });
    return agreementFile ? [agreementFile] : [];
  },
  buildTitle(formData) {
    const songTitle = String(formData.get('song-title') || '').trim();
    const selectedPlan = String(formData.get('selected-plan') || '').trim();
    if (selectedPlan && songTitle) {
      return `${selectedPlan}: ${songTitle}`;
    }
    if (songTitle) {
      return `Copyright request: ${songTitle}`;
    }
    return selectedPlan || 'Copyright request';
  },
  buildDescription(formData) {
    const notes = String(formData.get('message') || '').trim();
    const street = String(formData.get('client-street') || '').trim();
    const city = String(formData.get('client-city') || '').trim();
    const country = String(formData.get('client-country') || '').trim();
    const stateOrProvince = country === 'United States'
      ? String(formData.get('client-state') || '').trim()
      : String(formData.get('client-province') || '').trim();
    const zip = String(formData.get('client-zip') || '').trim();
    const address = [street, city, stateOrProvince, zip, country === 'United States' ? '' : country].filter(Boolean).join(', ');
    const phone = String(formData.get('phone') || '').trim();
    const email = String(formData.get('email') || '').trim();
    const artistName = String(formData.get('artist-name') || '').trim();
    const fullName = String(formData.get('fullname') || '').trim();
    const trackCount = String(formData.get('track-count') || '').trim();
    const registrationPath = String(formData.get('registration-path') || '').trim();
    const publicationStatus = String(formData.get('publication-status') || '').trim();
    const yearOfCreation = String(formData.get('year-of-creation') || '').trim();
    const firstPublicationDate = String(formData.get('first-publication-date') || '').trim();
    const nationOfFirstPublication = String(formData.get('nation-of-first-publication') || '').trim();
    const claimantSetup = String(formData.get('claimant-setup') || '').trim();
    const cowriters = String(formData.get('co-writers') || '').trim();
    const natureOfAuthorship = String(formData.get('nature-of-authorship') || '').trim();
    const workMadeForHire = String(formData.get('work-made-for-hire') || '').trim();
    const authorCitizenship = String(formData.get('author-citizenship') || '').trim();
    const derivativeWork = String(formData.get('derivative-work') || '').trim();
    const bundleSourceRequestId = Number(formData.get('bundle-source-request-id') || '0');
    const bundleRequested = String(formData.get('bundle-preload') || '') === '1'
      && String(formData.get('selected-plan') || '').trim() === 'Standard'
      && bundleSourceRequestId > 0;
    const agentAuthorization = formData.get('agent-authorize') ? 'Yes' : 'No';
    const signature = String(formData.get('signature') || '').trim();
    return [
      'Source form: Copyright registration page',
      `Mailing address: ${address || 'Not provided'}`,
      `Phone: ${phone || 'Not provided'}`,
      `Contact email: ${email || 'Not provided'}`,
      `Full legal name: ${fullName || 'Not provided'}`,
      `Artist name: ${artistName || 'Not provided'}`,
      `Filing scope: ${getFileRule(trackCount)?.summaryLabel || trackCount || 'Not provided'}`,
      `Registration path: ${registrationPath || 'Not provided'}`,
      `Nature of authorship: ${natureOfAuthorship || 'Not provided'}`,
      `Work made for hire: ${workMadeForHire || 'Not provided'}`,
      `Publication status: ${publicationStatus || 'Not provided'}`,
      `Year of creation / completion: ${yearOfCreation || 'Not provided'}`,
      `First publication date: ${publicationStatus === 'published' ? (formatPublicationDateValue(firstPublicationDate) || 'Not provided') : 'Not applicable (unpublished)'}`,
      `Nation of first publication: ${publicationStatus === 'published' ? (nationOfFirstPublication || 'Not provided') : 'Not applicable (unpublished)'}`,
      `Author citizenship / domicile: ${authorCitizenship || 'Not provided'}`,
      `Claimant setup: ${claimantSetup || 'Not provided'}`,
      `Co-writers / producers: ${cowriters || 'None'}`,
      `Derivative / sampled work: ${derivativeWork || 'Not provided'}`,
      `Bundle pricing requested: ${bundleRequested ? 'Yes' : 'No'}`,
      `Bundle source mixing request id: ${bundleSourceRequestId || 'None'}`,
      `Agent authorization confirmed: ${agentAuthorization}`,
      `Electronic signature: ${signature || 'Not provided'}`,
      'Authorization agreement PDF: Attached automatically',
      notes ? `Notes: ${notes}` : 'Notes: None',
    ].join('\n');
  },
  async onSubmit({ session, formData, title, description, notifyByEmail, attachmentPaths, createPortalRequest, deleteAttachments }) {
    const selectedPlan = String(formData.get('selected-plan') || '').trim();
    const bundleSourceRequestId = Number(formData.get('bundle-source-request-id') || '0');
    const bundleRequested = String(formData.get('bundle-preload') || '') === '1'
      && selectedPlan === 'Standard'
      && bundleSourceRequestId > 0;

    if (!selectedPlan) {
      await deleteAttachments(attachmentPaths);
      throw new Error('Select a package before continuing to payment.');
    }
    try {
      const createdRequest = await createPortalRequest({
        user_id: session.user.id,
        title,
        category: 'copyright',
        description,
        status: 'pending_payment',
        notify_by_email: notifyByEmail,
        attachment_paths: attachmentPaths,
        payment_plan_code: selectedPlan,
        payment_bundle_requested: bundleRequested,
        bundle_source_request_id: bundleRequested ? bundleSourceRequestId : null,
        payment_amount_cents: bundleRequested ? null : (COPYRIGHT_PLAN_PRICES[selectedPlan] || null),
        payment_currency: 'usd',
        payment_expires_at: new Date(Date.now() + PAYMENT_DRAFT_HOLD_MS).toISOString(),
      });

      const draftRequestId = createdRequest?.id || null;

      if (!draftRequestId) {
        throw new Error('Unable to create your copyright payment draft.');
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
