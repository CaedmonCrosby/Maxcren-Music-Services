import { initPublicRequestSubmission } from "./public-request-submit.js?v=20260928a";
import { goToOrderConfirmed } from "./order-confirmed.js?v=20261129a";
import { getSession, supabase } from "./supabase-client.js";

// "Basic" is shown as "Single"; the key stays because saved requests store it.
const COPYRIGHT_PLAN_PRICES = {
  Basic: 8900,
  Standard: 16900,
  'Standard Album': 23500,
  Premium: 21900,
  'Premium Album': 30500,
};
const COPYRIGHT_ALBUM_SCOPES = new Set(['album-group', 'gruw']);
const BUNDLE_ELIGIBLE_PLANS = new Set(['Standard', 'Standard Album']);

const PAYMENT_DRAFT_HOLD_MS = 48 * 60 * 60 * 1000;
const BUNDLE_DISCOUNT_RATE = 0.2;

// Standard and Premium use the album price for a same-album (GRAM) or unpublished group (GRUW) filing.
function getCopyrightPlanCode(formData) {
  const plan = String(formData.get('selected-plan') || '').trim();
  const scope = String(formData.get('track-count') || '').trim();
  if ((plan === 'Standard' || plan === 'Premium') && COPYRIGHT_ALBUM_SCOPES.has(scope)) {
    return `${plan} Album`;
  }
  return plan;
}

function collapseFieldText(value) {
  return String(value || '').trim().replace(/\s+/g, ' ');
}

function formatCopyrightSubmissionTotal(plan, bundleRequested) {
  const base = COPYRIGHT_PLAN_PRICES[plan];
  if (!base) return 'Not selected';
  const cents = BUNDLE_ELIGIBLE_PLANS.has(plan) && bundleRequested
    ? Math.round(base * (1 - BUNDLE_DISCOUNT_RATE))
    : base;
  if (cents % 100 === 0) return `$${cents / 100}`;
  return `$${(cents / 100).toFixed(2)}`;
}

function describeCopyrightAuthors(formData) {
  const names = formData.getAll('author-name').map((value) => collapseFieldText(value));
  const citizenships = formData.getAll('author-citizenship').map((value) => collapseFieldText(value));
  const contributions = formData.getAll('author-contribution').map((value) => collapseFieldText(value));
  const percents = formData.getAll('author-ownership-percent').map((value) => collapseFieldText(value));
  const rows = names.map((name, index) => {
    if (!name && !citizenships[index] && !contributions[index]) return '';
    const parts = [
      name || 'Name not provided',
      citizenships[index] || 'citizenship not provided',
      contributions[index] || 'contribution not provided',
    ];
    if (percents[index]) parts.push(`${percents[index]}%`);
    return parts.join(' | ');
  }).filter(Boolean);
  return rows.length ? rows.join('; ') : 'Not provided';
}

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
    goToOrderConfirmed('/dashboard?success=copyright-submitted');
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
    const selectedPlan = getCopyrightPlanCode(formData);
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
    const claimantName = collapseFieldText(formData.get('claimant-legal-name'));
    const claimantAddress = [
      formData.get('claimant-street'),
      formData.get('claimant-city'),
      formData.get('claimant-region'),
      formData.get('claimant-postal'),
      formData.get('claimant-country'),
    ].map((value) => collapseFieldText(value)).filter(Boolean).join(', ');
    const claimantIsAuthor = String(formData.get('claimant-is-author') || '').trim();
    const transferStatement = collapseFieldText(formData.get('rights-transfer-statement'));
    const natureOfAuthorship = String(formData.get('nature-of-authorship') || '').trim();
    const workMadeForHire = String(formData.get('work-made-for-hire') || '').trim();
    const workForHireParty = collapseFieldText(formData.get('work-for-hire-party'));
    const authorCitizenship = formData.getAll('author-citizenship').map((value) => collapseFieldText(value)).filter(Boolean).join('; ');
    const authors = describeCopyrightAuthors(formData);
    const derivativeWork = String(formData.get('derivative-work') || '').trim();
    const preexistingMaterial = collapseFieldText(formData.get('preexisting-material'));
    const previouslyRegistered = String(formData.get('previously-registered') || '').trim();
    const priorRegistrationNumber = collapseFieldText(formData.get('prior-registration-number'));
    const workForHireYes = workMadeForHire === 'yes-employee' || workMadeForHire === 'yes-commissioned';
    const derivativeYes = derivativeWork.startsWith('yes-');
    const bundleSourceRequestId = Number(formData.get('bundle-source-request-id') || '0');
    const planCode = getCopyrightPlanCode(formData);
    const bundleRequested = String(formData.get('bundle-preload') || '') === '1'
      && BUNDLE_ELIGIBLE_PLANS.has(planCode)
      && bundleSourceRequestId > 0;
    const agentAuthorization = formData.get('agent-authorize') ? 'Yes' : 'No';
    const certification = formData.get('certification-confirm') ? 'Yes' : 'No';
    const depositExact = formData.get('deposit-exact-confirm') ? 'Yes' : 'No';
    const undisclosedClaims = formData.get('undisclosed-claims-confirm') ? 'Yes' : 'No';
    const adminAssistanceOnly = formData.get('admin-assistance-confirm') ? 'Yes' : 'No';
    const signature = String(formData.get('signature') || '').trim();
    const packageTotal = formatCopyrightSubmissionTotal(planCode, bundleRequested);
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
      `Work made for hire party: ${workForHireYes ? (workForHireParty || 'Not provided') : 'Not applicable'}`,
      `Publication status: ${publicationStatus || 'Not provided'}`,
      `Year of creation / completion: ${yearOfCreation || 'Not provided'}`,
      `First publication date: ${publicationStatus === 'published' ? (formatPublicationDateValue(firstPublicationDate) || 'Not provided') : 'Not applicable (unpublished)'}`,
      `Nation of first publication: ${publicationStatus === 'published' ? (nationOfFirstPublication || 'Not provided') : 'Not applicable (unpublished)'}`,
      `Author citizenship / domicile: ${authorCitizenship || 'Not provided'}`,
      `Claimant legal name: ${claimantName || 'Not provided'}`,
      `Claimant address: ${claimantAddress || 'Not provided'}`,
      `Claimant is an author: ${claimantIsAuthor || 'Not provided'}`,
      `Rights transfer statement: ${claimantIsAuthor === 'no' ? (transferStatement || 'Not provided') : 'Not applicable'}`,
      `Claimant setup: ${claimantSetup || 'Not provided'}`,
      `Authors: ${authors}`,
      `Derivative / sampled work: ${derivativeWork || 'Not provided'}`,
      `Preexisting material: ${derivativeYes ? (preexistingMaterial || 'Not provided') : 'Not applicable'}`,
      `Previously registered: ${previouslyRegistered || 'Not provided'}`,
      `Prior registration number: ${previouslyRegistered === 'yes' ? (priorRegistrationNumber || 'Not provided') : 'Not applicable'}`,
      `Package: ${planCode || 'Not selected'}`,
      `Total due at submission: ${packageTotal}`,
      `Bundle pricing requested: ${bundleRequested ? 'Yes' : 'No'}`,
      `Bundle source mixing request id: ${bundleSourceRequestId || 'None'}`,
      `Contact details confirmed: ${formData.get('contact-accuracy-confirm') ? 'Yes' : 'No'}`,
      `Ownership confirmation: ${formData.get('ownership-confirm') ? 'Yes' : 'No'}`,
      `No undisclosed ownership claims: ${undisclosedClaims}`,
      `Terms accepted: ${formData.get('terms-confirm') ? 'Yes' : 'No'}`,
      `Administrative assistance only acknowledged: ${adminAssistanceOnly}`,
      `Application certified: ${certification}`,
      `Deposit is the exact work: ${depositExact}`,
      `Agent authorization confirmed: ${agentAuthorization}`,
      `Electronic signature: ${signature || 'Not provided'}`,
      'Authorization agreement PDF: Attached automatically',
      notes ? `Notes: ${notes}` : 'Notes: None',
    ].join('\n');
  },
  async onSubmit({ session, formData, title, description, notifyByEmail, attachmentPaths, createPortalRequest, deleteAttachments }) {
    const selectedPlan = getCopyrightPlanCode(formData);
    const bundleSourceRequestId = Number(formData.get('bundle-source-request-id') || '0');
    const bundleRequested = String(formData.get('bundle-preload') || '') === '1'
      && BUNDLE_ELIGIBLE_PLANS.has(selectedPlan)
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
