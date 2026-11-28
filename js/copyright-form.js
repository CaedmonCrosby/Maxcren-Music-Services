  const eligibilityQuestions = Array.from(document.querySelectorAll('[data-eligibility-question]'));
  const eligibilityStatus = document.getElementById('eligibility-status');
  const eligibilityTitle = document.getElementById('eligibility-title');
  const eligibilityCopy = document.getElementById('eligibility-copy');
  const eligibilityPoints = document.getElementById('eligibility-points');
  const eligibilityPrimaryLink = document.getElementById('eligibility-primary-link');
  const selectedPlanInput = document.getElementById('selected-plan-input');
  const selectedPlanLabel = document.getElementById('selected-plan-label');
  const selectedPlanCopy = document.getElementById('selected-plan-copy');
  const planButtons = Array.from(document.querySelectorAll('.plan-select'));
  const planCards = Array.from(document.querySelectorAll('[data-plan-card]'));
  const trackCountSelect = document.getElementById('track-count');
  const copyrightFilesInput = document.getElementById('file-upload');
  const yearOfCreationInput = document.getElementById('year-of-creation');
  const firstPublicationDateInput = document.getElementById('first-publication-date');
  const nationOfFirstPublicationInput = document.getElementById('nation-of-first-publication');
  const fullNameInput = document.getElementById('fullname');
  const signatureInput = document.getElementById('signature');
  const claimantSetupSelect = document.getElementById('claimant-setup');
  const clientCountryInput = document.getElementById('client-country');
  const clientStreetInput = document.getElementById('client-street');
  const clientCityInput = document.getElementById('client-city');
  const clientStateInput = document.getElementById('client-state');
  const clientProvinceInput = document.getElementById('client-province');
  const clientZipInput = document.getElementById('client-zip');
  const phoneInput = document.getElementById('phone');
  const phoneFormatHint = document.getElementById('phone-format-hint');
  const emailInput = document.getElementById('email');
  const bundlePreloadInput = document.getElementById('bundle-preload-input');
  const bundleSourceRequestInput = document.getElementById('bundle-source-request-id');
  const bundlePreloadNote = document.getElementById('bundle-preload-note');
  const registrationPathSelect = document.getElementById('registration-path');
  const publicationStatusSelect = document.getElementById('publication-status');
  const copyrightSummaryPlan = document.getElementById('copyright-summary-plan');
  const copyrightSummaryRelease = document.getElementById('copyright-summary-release');
  const copyrightSummaryRights = document.getElementById('copyright-summary-rights');
  const copyrightSummaryFiles = document.getElementById('copyright-summary-files');
  const copyrightProgressBar = document.getElementById('copyright-progress-bar');
  const copyrightStepCopy = document.getElementById('copyright-step-copy');
  const copyrightStepPanels = Array.from(document.querySelectorAll('[data-copyright-step]'));
  const copyrightStepIndicators = Array.from(document.querySelectorAll('[data-copyright-step-indicator]'));
  const copyrightStepTabs = Array.from(document.querySelectorAll('[data-copyright-step-tab]'));
  const copyrightForm = document.querySelector('form[name="copyright-registration"]');
  const previewAgreementButton = document.getElementById('preview-authorization-agreement');
  const copyrightStepLabels = [
    'Define the filing scope',
    'Upload files and ownership details',
    'Review and send',
  ];
  const copyrightAudioExtensions = new Set(['.mp3', '.wav']);
  // "Basic" is shown as "Single"; the key stays because saved requests store it.
  const COPYRIGHT_DISPLAY_PRICES = { Basic: 8900, Standard: 16900, 'Standard Album': 23500, Premium: 21900, 'Premium Album': 30500 };
  const COPYRIGHT_PLAN_LABELS = { Basic: 'Single', 'Standard Album': 'Standard album', 'Premium Album': 'Premium album' };
  const COPYRIGHT_ALBUM_SCOPES = new Set(['album-group', 'gruw']);
  const COPYRIGHT_BUNDLE_PLANS = new Set(['Standard', 'Standard Album']);
  const COPYRIGHT_BUNDLE_DISCOUNT_RATE = 0.2;

  function copyrightT(key, fallback, vars) {
    const translate = window.i18n && typeof window.i18n.t === 'function'
      ? window.i18n.t.bind(window.i18n)
      : null;
    const text = translate ? translate(key, fallback, vars) : fallback;
    if (translate || !vars) return text;
    return Object.entries(vars).reduce(
      (resolved, [token, value]) => resolved.replaceAll(`{${token}}`, value == null ? '' : String(value)),
      String(text || '')
    );
  }
  const copyrightCompositionExtensions = new Set(['.jpg', '.jpeg', '.png', '.pdf']);
  const activeAgreementPdfUrls = new Set();
  let currentCopyrightStep = 0;

  // Standard and Premium use the album price for a same-album (GRAM) or unpublished group (GRUW) filing.
  function getCopyrightPlanCode() {
    const planName = String(selectedPlanInput?.value || '').trim();
    if ((planName === 'Standard' || planName === 'Premium') && COPYRIGHT_ALBUM_SCOPES.has(trackCountSelect?.value || '')) {
      return `${planName} Album`;
    }
    return planName;
  }

  function getCopyrightPlanLabel(planCode) {
    return COPYRIGHT_PLAN_LABELS[planCode] || planCode;
  }

  function isBundlePreloaded() {
    return String(bundlePreloadInput?.value || '') === '1'
      && Number(bundleSourceRequestInput?.value || '0') > 0;
  }

  function updateBundlePreloadNote() {
    if (!bundlePreloadNote) {
      return;
    }

    if (!isBundlePreloaded()) {
      bundlePreloadNote.hidden = true;
      return;
    }

    const selectedPlan = String(selectedPlanInput?.value || '').trim();
    bundlePreloadNote.hidden = false;
    bundlePreloadNote.textContent = selectedPlan === 'Standard'
      ? 'Bundle pricing from your saved audio request will be verified and applied to this Standard package at secure payment.'
      : 'Bundle pricing only applies to the Standard package. Switching plans removes the discounted bundle checkout.';
  }

  function getFileRule(trackType) {
    if (trackType === 'single') return { min: 1, max: 1, label: 'single work', summaryLabel: 'Single work / one title' };
    if (trackType === 'gruw') return { min: 2, max: 10, label: 'group of unpublished works', summaryLabel: 'Group of unpublished works (2-10 titles)' };
    if (trackType === 'album-group') return { min: 2, max: 20, label: 'same-album release review', summaryLabel: 'Same-album release review (2-20 titles)' };
    if (trackType === 'custom-review') return { min: 1, max: Number.POSITIVE_INFINITY, label: 'manual route review', summaryLabel: 'Manual route review' };
    return null;
  }

  function getFileExtension(fileName) {
    const normalizedName = String(fileName || '').trim().toLowerCase();
    const extensionIndex = normalizedName.lastIndexOf('.');
    return extensionIndex >= 0 ? normalizedName.slice(extensionIndex) : '';
  }

  function categorizeCopyrightFiles(files) {
    const categories = {
      audioFiles: [],
      compositionFiles: [],
      invalidFiles: [],
    };

    files.forEach((file) => {
      const extension = getFileExtension(file?.name);
      if (copyrightAudioExtensions.has(extension)) {
        categories.audioFiles.push(file);
        return;
      }

      if (copyrightCompositionExtensions.has(extension)) {
        categories.compositionFiles.push(file);
        return;
      }

      categories.invalidFiles.push(file?.name || 'Unnamed file');
    });

    return categories;
  }

  function syncPublicationFieldState() {
    if (!nationOfFirstPublicationInput && !firstPublicationDateInput) {
      return;
    }

    const isPublished = publicationStatusSelect?.value === 'published';
    if (firstPublicationDateInput) {
      firstPublicationDateInput.required = isPublished;
      firstPublicationDateInput.disabled = !isPublished;
      firstPublicationDateInput.setCustomValidity('');

      if (!isPublished) {
        firstPublicationDateInput.value = '';
      }
      const pubNote = document.getElementById('first-publication-date-note');
      if (pubNote) pubNote.hidden = isPublished;
    }

    if (nationOfFirstPublicationInput) {
      nationOfFirstPublicationInput.required = isPublished;
      nationOfFirstPublicationInput.disabled = !isPublished;
      nationOfFirstPublicationInput.placeholder = isPublished ? 'United States' : 'Only used for published works';
      nationOfFirstPublicationInput.setCustomValidity('');

      if (!isPublished) {
        nationOfFirstPublicationInput.value = '';
      }
    }
  }

  function validateYearOfCreation() {
    if (!yearOfCreationInput) return true;

    const value = yearOfCreationInput.value.trim();
    const currentYear = new Date().getFullYear();

    if (!value) {
      yearOfCreationInput.setCustomValidity('Enter the 4-digit year the work was created or completed.');
      return false;
    }

    if (!/^\d{4}$/.test(value)) {
      yearOfCreationInput.setCustomValidity('Use a 4-digit year so it matches the eCO record.');
      return false;
    }

    const parsedYear = Number(value);
    if (parsedYear < 1000 || parsedYear > currentYear) {
      yearOfCreationInput.setCustomValidity(`Enter a valid year between 1000 and ${currentYear}.`);
      return false;
    }

    yearOfCreationInput.setCustomValidity('');
    return true;
  }

  function validateNationOfFirstPublication() {
    if (!nationOfFirstPublicationInput) return true;

    if (nationOfFirstPublicationInput.disabled || !nationOfFirstPublicationInput.required) {
      nationOfFirstPublicationInput.setCustomValidity('');
      return true;
    }

    const value = nationOfFirstPublicationInput.value.trim();
    if (!value) {
      nationOfFirstPublicationInput.setCustomValidity('Enter the nation of first publication for the eCO record.');
      return false;
    }

    if (value.length < 2) {
      nationOfFirstPublicationInput.setCustomValidity('Enter the full nation name used for first publication.');
      return false;
    }

    nationOfFirstPublicationInput.setCustomValidity('');
    return true;
  }

  function validateFirstPublicationDate() {
    if (!firstPublicationDateInput) return true;

    if (firstPublicationDateInput.disabled || !firstPublicationDateInput.required) {
      firstPublicationDateInput.setCustomValidity('');
      return true;
    }

    const value = firstPublicationDateInput.value;
    if (!value) {
      firstPublicationDateInput.setCustomValidity('Enter the first publication date used in the eCO record.');
      return false;
    }

    const publicationDate = new Date(`${value}T00:00:00`);
    if (Number.isNaN(publicationDate.getTime())) {
      firstPublicationDateInput.setCustomValidity('Enter a valid first publication date.');
      return false;
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (publicationDate > today) {
      firstPublicationDateInput.setCustomValidity('First publication date cannot be in the future.');
      return false;
    }

    const creationYear = Number(yearOfCreationInput?.value.trim() || '0');
    if (creationYear && publicationDate.getFullYear() < creationYear) {
      firstPublicationDateInput.setCustomValidity('First publication date cannot be earlier than the work year of creation / completion.');
      return false;
    }

    firstPublicationDateInput.setCustomValidity('');
    return true;
  }

  function validateFilingScopeEligibility() {
    if (!trackCountSelect) return true;

    const trackType = trackCountSelect.value;
    const publicationStatus = publicationStatusSelect?.value || '';
    trackCountSelect.setCustomValidity('');

    if (!trackType || !publicationStatus) {
      return true;
    }

    if (trackType === 'gruw' && publicationStatus !== 'unpublished') {
      trackCountSelect.setCustomValidity('Group of unpublished works is only available when every title in the request is unpublished. Switch the publication status or choose another filing scope.');
      return false;
    }

    if (trackType === 'album-group' && publicationStatus !== 'published') {
      trackCountSelect.setCustomValidity('Same-album release review is only for titles first published together on the same album or release. Choose Published or select another filing scope.');
      return false;
    }

    return true;
  }

  function formatPublicationDateValue(value) {
    if (!value) {
      return '';
    }

    const parsed = new Date(`${value}T00:00:00`);
    if (Number.isNaN(parsed.getTime())) {
      return value;
    }

    return window.MaxcrenDateFormatting?.formatLocalDate?.(parsed, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }, value) || parsed.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  }

  function validateTrackFiles(inputEl, trackType, fieldLabel, isRequired, overrideCount = null) {
    if (!inputEl) return true;
    const filesCount = overrideCount ?? (inputEl.files ? inputEl.files.length : 0);
    const rule = getFileRule(trackType);

    if (!rule) {
      inputEl.setCustomValidity('Please choose a track type before uploading files.');
      return false;
    }

    if (isRequired && filesCount === 0) {
      inputEl.setCustomValidity(fieldLabel + ' are required.');
      return false;
    }

    if (filesCount === 0 && !isRequired) {
      inputEl.setCustomValidity('');
      return true;
    }

    if (filesCount < rule.min || filesCount > rule.max) {
      if (rule.max === Number.POSITIVE_INFINITY) {
        inputEl.setCustomValidity(fieldLabel + ' must include at least ' + rule.min + ' files for an ' + rule.label + '.');
      } else if (rule.min === rule.max) {
        inputEl.setCustomValidity(fieldLabel + ' must include exactly ' + rule.min + ' file for a ' + rule.label + '.');
      } else {
        inputEl.setCustomValidity(fieldLabel + ' must include ' + rule.min + '-' + rule.max + ' files for an ' + rule.label + '.');
      }
      return false;
    }

    inputEl.setCustomValidity('');
    return true;
  }

  function runFileValidation() {
    const trackType = trackCountSelect ? trackCountSelect.value : '';
    const registrationPath = registrationPathSelect?.value || '';
    const files = Array.from(copyrightFilesInput?.files || []);

    if (!copyrightFilesInput) {
      return true;
    }

    if (files.length === 0) {
      copyrightFilesInput.setCustomValidity('Copyright files are required.');
      return false;
    }

    const categorizedFiles = categorizeCopyrightFiles(files);

    if (categorizedFiles.invalidFiles.length > 0) {
      copyrightFilesInput.setCustomValidity(
        copyrightT(
          'copyright.form.err_audio_types',
          'Only MP3 or WAV audio and JPG, JPEG, PNG, or PDF composition files are accepted. Remove: {files}',
          { files: categorizedFiles.invalidFiles.join(', ') }
        )
      );
      return false;
    }

    if (!registrationPath) {
      copyrightFilesInput.setCustomValidity('Choose the filing path before uploading deposit files.');
      return false;
    }

    if (registrationPath === 'composition-only') {
      const compositionValid = validateTrackFiles(
        copyrightFilesInput,
        trackType,
        'Composition deposit files',
        true,
        categorizedFiles.compositionFiles.length
      );

      if (!compositionValid) {
        return false;
      }

      copyrightFilesInput.setCustomValidity('');
      return true;
    }

    if (registrationPath === 'not-sure') {
      copyrightFilesInput.setCustomValidity('');
      return true;
    }

    const audioValid = validateTrackFiles(
      copyrightFilesInput,
      trackType,
      'Audio files',
      true,
      categorizedFiles.audioFiles.length
    );

    if (!audioValid) {
      return false;
    }

    copyrightFilesInput.setCustomValidity('');
    return true;
  }

  function renderEligibilityResult(state) {
    const states = {
      pending: {
        statusClass: 'review',
        statusKey: 'copyright.elig_status_pending',
        statusText: 'Review needed',
        titleKey: 'copyright.elig_title_pending',
        title: 'Answer the four questions',
        copyKey: 'copyright.elig_copy_pending',
        copy: 'Once you answer, we\'ll tell you whether a combined filing looks likely, whether separate filings are safer, or whether we need to review the ownership details with you first.',
        points: [
          ['copyright.elig_point1', 'A combined filing can fit when the same claimant owns both the master and the composition, and they are in the same phonorecord.'],
          ['copyright.elig_point2', 'Different claimants for the composition and the recording usually need separate filings. Joint owners of one work are not automatically separate filings.'],
          ['copyright.elig_point3', 'You can still choose a package now and we will verify the filing path before submission.']
        ],
        recommendedPlan: 'Standard',
        linkKey: 'copyright.elig_choose_standard',
        linkText: 'Choose Standard'
      },
      likely: {
        statusClass: 'likely',
        statusKey: 'copyright.elig_status_likely',
        statusText: 'Likely eligible',
        titleKey: 'copyright.elig_title_likely',
        title: 'Combined filing looks like a strong fit',
        copyKey: 'copyright.elig_copy_likely',
        copy: 'Based on your answers, your release likely fits the basic conditions for handling the sound recording and composition together. We still confirm the exact filing path before submission.',
        points: [
          ['copyright.elig_likely_p1', 'Standard is usually the best fit for this situation.'],
          ['copyright.elig_likely_p2', 'If this is a multi-track release, we can confirm whether album/group filing rules apply.'],
          ['copyright.elig_likely_p3', 'Use the package button below and we will review the details before filing.']
        ],
        recommendedPlan: 'Standard',
        linkKey: 'copyright.elig_choose_standard',
        linkText: 'Choose Standard'
      },
      separate: {
        statusClass: 'not-eligible',
        statusKey: 'copyright.elig_status_separate',
        statusText: 'Separate filings likely',
        titleKey: 'copyright.elig_title_separate',
        title: 'You may need separate registration paths',
        copyKey: 'copyright.elig_copy_separate',
        copy: 'One or more answers suggests the composition and recording may not cleanly fit under one filing. We can still handle this, but we should review the ownership setup first.',
        points: [
          ['copyright.elig_separate_p1', 'Single may work if you only want to file one side right now.'],
          ['copyright.elig_separate_p2', 'Premium is safer if ownership or documentation needs extra review.'],
          ['copyright.elig_separate_p3', 'Tell us who owns the song and the master so we can map the correct filing approach.']
        ],
        recommendedPlan: 'Premium',
        linkKey: 'copyright.elig_choose_premium',
        linkText: 'Choose Premium'
      },
      unsure: {
        statusClass: 'review',
        statusKey: 'copyright.elig_status_unsure',
        statusText: 'Manual review',
        titleKey: 'copyright.elig_title_unsure',
        title: 'Your case needs a quick ownership review',
        copyKey: 'copyright.elig_copy_unsure',
        copy: 'You selected at least one unsure answer. That usually means we should look at your release structure before confirming whether a combined filing is appropriate.',
        points: [
          ['copyright.elig_unsure_p1', 'Standard is a good starting point if you want us to review the filing quickly.'],
          ['copyright.elig_unsure_p2', 'Premium is better if there are multiple owners, documents, or transfers involved.'],
          ['copyright.elig_unsure_p3', 'Include any split-sheet or beat lease details in the notes field.']
        ],
        recommendedPlan: 'Standard',
        linkKey: 'copyright.elig_choose_standard',
        linkText: 'Choose Standard'
      }
    };

    const nextState = states[state];
    eligibilityStatus.className = 'eligibility-status ' + nextState.statusClass;
    eligibilityStatus.dataset.key = nextState.statusKey;
    eligibilityStatus.textContent = copyrightT(nextState.statusKey, nextState.statusText);
    eligibilityTitle.dataset.key = nextState.titleKey;
    eligibilityTitle.textContent = copyrightT(nextState.titleKey, nextState.title);
    eligibilityCopy.dataset.key = nextState.copyKey;
    eligibilityCopy.textContent = copyrightT(nextState.copyKey, nextState.copy);
    eligibilityPoints.replaceChildren();
    nextState.points.forEach(([key, fallback]) => {
      const item = document.createElement('li');
      item.dataset.key = key;
      item.textContent = copyrightT(key, fallback);
      eligibilityPoints.appendChild(item);
    });
    eligibilityPrimaryLink.dataset.key = nextState.linkKey;
    eligibilityPrimaryLink.textContent = copyrightT(nextState.linkKey, nextState.linkText);
    eligibilityPrimaryLink.dataset.recommendedPlan = nextState.recommendedPlan;
  }

  function evaluateEligibility() {
    const values = eligibilityQuestions.map((question) => question.value).filter(Boolean);
    if (values.length !== eligibilityQuestions.length) {
      renderEligibilityResult('pending');
      return;
    }

    if (values.includes('no')) {
      renderEligibilityResult('separate');
      return;
    }

    if (values.includes('unsure')) {
      renderEligibilityResult('unsure');
      return;
    }

    renderEligibilityResult('likely');
  }

  function getDisplayedCopyrightTotalCents() {
    const planCode = getCopyrightPlanCode();
    const base = COPYRIGHT_DISPLAY_PRICES[planCode];
    if (!base) return null;
    if (COPYRIGHT_BUNDLE_PLANS.has(planCode) && isBundlePreloaded()) {
      return Math.round(base * (1 - COPYRIGHT_BUNDLE_DISCOUNT_RATE));
    }
    return base;
  }

  function formatDisplayedCopyrightTotal(cents) {
    if (cents == null) return copyrightT('copyright.form.total_empty', '—');
    if (cents % 100 === 0) return `$${cents / 100}`;
    return `$${(cents / 100).toFixed(2)}`;
  }

  function updateOwnershipConfirmText() {
    const text = document.getElementById('ownership-confirm-text');
    if (!text) return;
    const choice = claimantSetupSelect?.value || '';
    const copy = {
      'sole-owner': ['copyright.form.own_sole', 'I confirm that I am the sole owner of the copyright in this work.'],
      'split-owners': ['copyright.form.own_split', 'I confirm that I am authorized to file this work for the owners listed on this form.'],
      'label-admin': ['copyright.form.own_label', 'I confirm that I am the authorized representative of the claimant for this work.'],
      'not-sure': ['copyright.form.own_unsure', 'I confirm that I am authorized to submit this filing for the claimant.'],
    }[choice] || ['copyright.form.own_default', 'I confirm that I am the owner or authorized claimant of the copyright in this work.'];
    text.dataset.key = copy[0];
    text.textContent = copyrightT(copy[0], copy[1]);
  }

  function updateCopyrightSummary() {
    if (copyrightSummaryPlan) {
      const planCode = getCopyrightPlanCode();
      const totalCents = getDisplayedCopyrightTotalCents();
      copyrightSummaryPlan.textContent = planCode
        ? `${getCopyrightPlanLabel(planCode)} · ${formatDisplayedCopyrightTotal(totalCents)}`
        : copyrightT('copyright.form.not_selected', 'Not selected');
    }

    const reviewPackageName = document.getElementById('review-package-name');
    const reviewPackageTotal = document.getElementById('review-package-total');
    const reviewPriceNote = document.getElementById('review-price-note');
    if (reviewPackageName || reviewPackageTotal || reviewPriceNote) {
      const planCode = getCopyrightPlanCode();
      const totalCents = getDisplayedCopyrightTotalCents();
      const bundlePriced = COPYRIGHT_BUNDLE_PLANS.has(planCode) && isBundlePreloaded();
      if (reviewPackageName) {
        reviewPackageName.textContent = getCopyrightPlanLabel(planCode) || copyrightT('copyright.form.not_selected', 'Not selected');
      }
      if (reviewPackageTotal) {
        reviewPackageTotal.textContent = totalCents == null
          ? copyrightT('copyright.form.total_empty', '—')
          : formatDisplayedCopyrightTotal(totalCents);
      }
      if (reviewPriceNote) {
        const noteKey = bundlePriced ? 'copyright.form.review_total_bundle_note' : 'copyright.form.review_total_note';
        const noteFallback = bundlePriced
          ? 'The government fee for the initial eligible filing is included. This total includes the 20% bundle discount and is confirmed when you pay.'
          : 'The government fee for the initial eligible filing is included. You pay this total when you submit.';
        reviewPriceNote.textContent = copyrightT(noteKey, noteFallback);
      }
    }
    updateOwnershipConfirmText();

    if (copyrightSummaryRelease) {
      const artist = document.getElementById('artist-name')?.value.trim() || '';
      const title = document.getElementById('song-title')?.value.trim() || '';
      copyrightSummaryRelease.textContent = title ? `${artist ? artist + ' · ' : ''}${title}` : (artist || 'No title yet');
    }

    if (copyrightSummaryRights) {
      const filingScopeLabel = trackCountSelect?.selectedOptions?.[0]?.textContent || '';
      const rightsLabel = registrationPathSelect?.selectedOptions?.[0]?.textContent || '';
      const publicationLabel = publicationStatusSelect?.selectedOptions?.[0]?.textContent || '';
      const creationYear = yearOfCreationInput?.value.trim() || '';
      const firstPublicationDate = firstPublicationDateInput?.value || '';
      const firstPublicationNation = nationOfFirstPublicationInput?.value.trim() || '';
      const normalizedScope = filingScopeLabel && filingScopeLabel !== 'Select...' ? filingScopeLabel : 'Filing scope not set';
      const normalizedRights = rightsLabel && rightsLabel !== 'Select...' ? rightsLabel : 'Still deciding';
      const normalizedPublication = publicationLabel && publicationLabel !== 'Select...' ? publicationLabel : 'Status not set';
      const summaryParts = [normalizedScope, normalizedRights, normalizedPublication];
      if (creationYear) {
        summaryParts.push(`Created ${creationYear}`);
      }
      if (publicationStatusSelect?.value === 'published' && firstPublicationDate) {
        summaryParts.push(`First published ${formatPublicationDateValue(firstPublicationDate)}`);
      }
      if (publicationStatusSelect?.value === 'published' && firstPublicationNation) {
        summaryParts.push(firstPublicationNation);
      }
      copyrightSummaryRights.textContent = summaryParts.join(' · ');
    }

    if (copyrightSummaryFiles) {
      const categorizedFiles = categorizeCopyrightFiles(Array.from(copyrightFilesInput?.files || []));
      const summaryParts = [];
      const mp3Count = categorizedFiles.audioFiles.filter((file) => getFileExtension(file?.name) === '.mp3').length;
      const wavCount = categorizedFiles.audioFiles.filter((file) => getFileExtension(file?.name) === '.wav').length;
      if (mp3Count > 0) {
        summaryParts.push(`${mp3Count} MP3${mp3Count === 1 ? '' : 's'}`);
      }
      if (wavCount > 0) {
        summaryParts.push(`${wavCount} WAV${wavCount === 1 ? '' : 's'}`);
      }
      if (categorizedFiles.compositionFiles.length > 0) {
        summaryParts.push(`${categorizedFiles.compositionFiles.length} composition file${categorizedFiles.compositionFiles.length === 1 ? '' : 's'}`);
      }
      copyrightSummaryFiles.textContent = summaryParts.length > 0 ? summaryParts.join(' · ') : 'No files uploaded';
    }

    updateBundlePreloadNote();
  }

  function escapeHtml(value) {
    return String(value || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatAgreementDate() {
    return window.MaxcrenDateFormatting?.formatLocalDate?.(new Date(), {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }, '') || new Intl.DateTimeFormat(undefined, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(new Date());
  }

  function getAgreementAuthorNames() {
    const names = Array.from(document.querySelectorAll('#author-list [name="author-name"]'))
      .map((input) => input.value.trim())
      .filter(Boolean);
    return names.length ? names.join(', ') : 'Not provided';
  }

  function sanitizeAgreementFileName(value) {
    const normalized = String(value || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');

    return normalized || 'copyright-request';
  }

  function ensureAgreementPdfLibrary() {
    const jsPDF = window.jspdf?.jsPDF;

    if (typeof jsPDF !== 'function') {
      throw new Error('Agreement PDF tools failed to load. Refresh the page and try again.');
    }

    return jsPDF;
  }

  function collectAgreementData() {
    const title = String(document.getElementById('song-title')?.value || '').trim();
    const fullName = fullNameInput?.value.trim() || 'Not provided';
    const filingScopeLabel = trackCountSelect?.selectedOptions?.[0]?.textContent?.trim() || 'Not provided';
    const publicationStatusLabel = publicationStatusSelect?.selectedOptions?.[0]?.textContent?.trim() || 'Not provided';
    const firstPublicationDate = firstPublicationDateInput?.value || '';
    const nationOfFirstPublication = nationOfFirstPublicationInput?.value.trim() || '';

    const street = clientStreetInput?.value.trim() || '';
    const city = clientCityInput?.value.trim() || '';
    const state = isUsAddress()
      ? (clientStateInput?.value.trim() || '')
      : (clientProvinceInput?.value.trim() || '');
    const zip = clientZipInput?.value.trim() || '';
    const country = clientCountryInput?.value.trim() || '';
    const address = [street, city, state, zip, country === 'United States' ? '' : country].filter(Boolean).join(', ') || 'Not provided';

    return {
      agreementDate: formatAgreementDate(),
      fullName,
      address,
      email: emailInput?.value.trim() || 'Not provided',
      phone: phoneInput?.value.trim() || 'Not provided',
      title: title || 'Not provided',
      authors: getAgreementAuthorNames(),
      filingScope: filingScopeLabel,
      yearOfCreation: yearOfCreationInput?.value.trim() || 'Not provided',
      publicationStatus: publicationStatusLabel,
      firstPublicationDate: publicationStatusSelect?.value === 'published'
        ? (formatPublicationDateValue(firstPublicationDate) || 'Not provided')
        : 'Not applicable (unpublished)',
      nationOfFirstPublication: publicationStatusSelect?.value === 'published'
        ? (nationOfFirstPublication || 'Not provided')
        : 'Not applicable (unpublished)',
      claimantSetup: claimantSetupSelect?.selectedOptions?.[0]?.textContent?.trim() || 'Not provided',
      claimantName: document.getElementById('claimant-legal-name')?.value.trim() || 'Not provided',
      signature: signatureInput?.value.trim() || fullName,
    };
  }

  function createAgreementPdfDocument(jsPDF, agreement) {
    const pdf = new jsPDF({
      compress: true,
      format: 'letter',
      orientation: 'portrait',
      unit: 'pt',
    });
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const marginX = 54;
    const marginBottom = 58;
    const contentWidth = pageWidth - (marginX * 2);
    const colors = {
      ink: [29, 38, 52],
      muted: [89, 102, 122],
      brand: [18, 24, 36],
      accent: [178, 32, 66],
      accentSoft: [233, 240, 247],
      border: [220, 227, 236],
    };

    let currentY = 0;
    let pageCount = 0;

    function drawPageChrome() {
      pageCount += 1;
      pdf.setFillColor(...colors.brand);
      pdf.rect(0, 0, pageWidth, 92, 'F');
      pdf.setFillColor(...colors.accent);
      pdf.rect(0, 92, pageWidth, 4, 'F');

      pdf.setTextColor(255, 255, 255);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(20);
      pdf.text('MAXCREN MUSIC SERVICES', marginX, 40);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(10.5);
      pdf.setTextColor(205, 214, 226);
      pdf.text('Copyright Registration Authorization Agreement', marginX, 58);
      pdf.text(`Prepared ${agreement.agreementDate}`, pageWidth - marginX, 58, { align: 'right' });

      currentY = 128;
    }

    function ensureSpace(requiredHeight) {
      if (currentY + requiredHeight <= pageHeight - marginBottom) {
        return;
      }

      pdf.addPage('letter', 'portrait');
      drawPageChrome();
    }

    function wrapPdfText(text, maxWidth, options = {}) {
      pdf.setFont('helvetica', options.bold ? 'bold' : 'normal');
      pdf.setFontSize(options.fontSize ?? 11.2);
      return pdf.splitTextToSize(String(text), maxWidth);
    }

    function writeParagraph(text, options = {}) {
      const fontSize = options.fontSize ?? 11.2;
      const lineHeight = options.lineHeight ?? fontSize * 1.45;
      const after = options.after ?? 12;
      const indent = options.indent ?? 0;
      const maxWidth = options.maxWidth ?? (contentWidth - indent - 6);
      const lines = wrapPdfText(text, maxWidth, {
        bold: options.bold,
        fontSize,
      });

      ensureSpace((lines.length * lineHeight) + after);
      pdf.setFont('helvetica', options.bold ? 'bold' : 'normal');
      pdf.setFontSize(fontSize);
      pdf.setTextColor(...(options.color ?? colors.ink));
      pdf.text(lines, marginX + indent, currentY);
      currentY += (lines.length * lineHeight) + after;
    }

    function writeBulletList(items) {
      for (const item of items) {
        const bulletIndent = 14;
        const bulletFontSize = 11;
        const lineHeight = 15.8;
        const lines = wrapPdfText(item, contentWidth - 30, {
          fontSize: bulletFontSize,
        });
        const blockHeight = (lines.length * lineHeight) + 8;
        ensureSpace(blockHeight);
        pdf.setFillColor(...colors.accent);
        pdf.circle(marginX + 6, currentY - 4, 2.2, 'F');
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(bulletFontSize);
        pdf.setTextColor(...colors.ink);
        pdf.text(lines, marginX + bulletIndent, currentY);
        currentY += blockHeight;
      }
      currentY += 4;
    }

    function drawSectionHeading(title) {
      ensureSpace(32);
      pdf.setFillColor(...colors.accentSoft);
      pdf.roundedRect(marginX, currentY - 18, contentWidth, 28, 10, 10, 'F');
      pdf.setDrawColor(...colors.border);
      pdf.roundedRect(marginX, currentY - 18, contentWidth, 28, 10, 10, 'S');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(12.5);
      pdf.setTextColor(...colors.brand);
      pdf.text(title, marginX + 14, currentY);
      currentY += 24;
    }

    function drawDetailCard(title, rows) {
      const labelFontSize = 10.6;
      const valueFontSize = 11.2;
      const valueLineHeight = 14.2;
      const valueLineHeightFactor = valueLineHeight / valueFontSize;
      const labelToValueGap = 15;
      const rowBottomPadding = 20;
      const dividerBottomInset = 10;
      const rowHeights = rows.map((row) => {
        const valueLines = wrapPdfText(row.value, contentWidth - 48, {
          fontSize: valueFontSize,
        });
        return {
          row,
          valueLines,
          height: labelToValueGap + (valueLines.length * valueLineHeight) + rowBottomPadding,
        };
      });
      const totalHeight = 28 + rowHeights.reduce((sum, entry) => sum + entry.height, 0) + 12;

      ensureSpace(totalHeight + 12);
      pdf.setFillColor(249, 251, 253);
      pdf.setDrawColor(...colors.border);
      pdf.roundedRect(marginX, currentY - 18, contentWidth, totalHeight, 14, 14, 'FD');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(12);
      pdf.setTextColor(...colors.brand);
      pdf.text(title, marginX + 16, currentY);

      let cardY = currentY + 14;
      rowHeights.forEach((entry, index) => {
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(labelFontSize);
        pdf.setTextColor(...colors.muted);
        pdf.text(entry.row.label.toUpperCase(), marginX + 16, cardY);
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(valueFontSize);
        pdf.setTextColor(...colors.ink);
        pdf.text(entry.valueLines, marginX + 16, cardY + labelToValueGap, {
          lineHeightFactor: valueLineHeightFactor,
        });
        cardY += entry.height;

        if (index < rowHeights.length - 1) {
          pdf.setDrawColor(...colors.border);
          pdf.line(marginX + 16, cardY - dividerBottomInset, pageWidth - marginX - 16, cardY - dividerBottomInset);
        }
      });

      currentY += totalHeight + 14;
    }

    drawPageChrome();

    writeParagraph(
      `This Copyright Registration Authorization Agreement (the “Agreement”) is made and entered into as of ${agreement.agreementDate}, by and between the following parties:`,
      { fontSize: 11.8, lineHeight: 17.2, after: 18, color: colors.ink }
    );

    drawDetailCard('Client', [
      { label: 'Full name', value: agreement.fullName },
      { label: 'Address', value: agreement.address },
      { label: 'Email', value: agreement.email },
      { label: 'Phone', value: agreement.phone },
    ]);

    drawDetailCard('Service Provider', [
      { label: 'Business', value: 'Maxcren Music Services' },
      { label: 'Role', value: 'Administrative filing agent for U.S. Copyright Office submissions' },
    ]);

    drawSectionHeading('Authorization');
    writeParagraph('The Client owns or is the authorized claimant of the following work (the “Work”):', {
      after: 12,
      color: colors.ink,
    });

    drawDetailCard('Work Details', [
      { label: 'Title of work', value: agreement.title },
      { label: 'Author(s)', value: agreement.authors },
      { label: 'Filing scope reviewed', value: agreement.filingScope },
      { label: 'Year of creation / completion', value: agreement.yearOfCreation },
      { label: 'Publication status', value: agreement.publicationStatus },
      { label: 'First publication date', value: agreement.firstPublicationDate },
      { label: 'Nation of first publication', value: agreement.nationOfFirstPublication },
      { label: 'Claimant / ownership setup', value: agreement.claimantSetup },
      { label: 'Claimant', value: agreement.claimantName },
    ]);

    writeParagraph(
      'The Client hereby authorizes Maxcren Music Services and any of its authorized representatives to act as the Client’s duly authorized agent to submit an application for copyright registration of the Work with the U.S. Copyright Office via the eCO system.',
      { after: 14, color: colors.ink }
    );
    writeParagraph('The Agent is authorized to:', { bold: true, after: 8, color: colors.brand });
    writeBulletList([
      'Complete and submit the copyright registration application on the Client’s behalf.',
      'Certify the application as the authorized agent.',
      'Provide the required deposit copy of the Work.',
      'Serve as the correspondent for all communications from the U.S. Copyright Office.',
    ]);

    drawSectionHeading('Client Representations and Warranties');
    writeParagraph('The Client represents and warrants that:', { bold: true, after: 8, color: colors.brand });
    writeBulletList([
      'All information for the registration is accurate and complete.',
      'The Client is the owner or authorized claimant of the copyright in the Work.',
      'The Client has obtained all necessary permissions for any third-party material included in the Work.',
    ]);

    drawSectionHeading('Terms');
    writeBulletList([
      'This authorization is limited to the submission of this specific Work.',
      'The service is administrative assistance only and does not constitute legal advice.',
      'Maxcren Music Services makes no guarantee of registration approval.',
      'The Client is responsible for reviewing all submitted information for accuracy.',
      copyrightT(
        'copyright.form.agreement_refund',
        'If the U.S. Copyright Office rejects the filing, Maxcren refunds the service fee and keeps the government fee.'
      ),
    ]);

    drawSectionHeading('Signature');
    ensureSpace(120);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(11.2);
    pdf.setTextColor(...colors.ink);
    pdf.text('Client Signature', marginX, currentY);
    pdf.text('Date', pageWidth - marginX - 160, currentY);
    currentY += 10;

    pdf.setDrawColor(...colors.brand);
    pdf.line(marginX, currentY + 18, marginX + 330, currentY + 18);
    pdf.line(pageWidth - marginX - 160, currentY + 18, pageWidth - marginX, currentY + 18);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(11.2);
    pdf.setTextColor(...colors.ink);
    pdf.text(agreement.signature, marginX + 2, currentY + 10);
    pdf.text(agreement.agreementDate, pageWidth - marginX - 158, currentY + 10);
    currentY += 46;

    pdf.text('Printed name', marginX, currentY);
    currentY += 10;
    pdf.line(marginX, currentY + 18, pageWidth - marginX, currentY + 18);
    pdf.text(agreement.fullName, marginX + 2, currentY + 10);

    for (let page = 1; page <= pdf.getNumberOfPages(); page += 1) {
      pdf.setPage(page);
      pdf.setDrawColor(...colors.border);
      pdf.line(marginX, pageHeight - 34, pageWidth - marginX, pageHeight - 34);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(9.5);
      pdf.setTextColor(...colors.muted);
      pdf.text('Maxcren Music Services · Administrative filing support only · No legal advice', marginX, pageHeight - 18);
      pdf.text(`Page ${page} of ${pdf.getNumberOfPages()}`, pageWidth - marginX, pageHeight - 18, { align: 'right' });
    }

    return pdf;
  }

  async function createAgreementPdfArtifact(options = {}) {
    const { validate = true } = options;
    if (validate && (!validateCopyrightStep(0) || !validateCopyrightStep(1) || !validateCopyrightStep(2))) {
      return null;
    }

    const jsPDF = ensureAgreementPdfLibrary();
    const agreement = collectAgreementData();
    const pdf = createAgreementPdfDocument(jsPDF, agreement);
    const blob = pdf.output('blob');
    const fileStem = sanitizeAgreementFileName(
      String(document.getElementById('song-title')?.value || '').trim() || agreement.fullName || 'copyright-request'
    );
    const fileName = `${fileStem}-authorization-agreement.pdf`;

    try {
      return {
        blob,
        fileName,
        file: new File([blob], fileName, {
          lastModified: Date.now(),
          type: 'application/pdf',
        }),
      };
    } catch {
      blob.name = fileName;
      blob.lastModified = Date.now();
      return {
        blob,
        fileName,
        file: blob,
      };
    }
  }

  function trackAgreementPdfUrl(fileLike) {
    const objectUrl = URL.createObjectURL(fileLike);
    activeAgreementPdfUrls.add(objectUrl);
    return objectUrl;
  }

  function releaseAgreementPdfUrls() {
    activeAgreementPdfUrls.forEach((objectUrl) => URL.revokeObjectURL(objectUrl));
    activeAgreementPdfUrls.clear();
  }

  function openAgreementViewerWindow(fileName) {
    const previewWindow = window.open('', '_blank');
    if (!previewWindow) {
      return null;
    }

    previewWindow.document.open();
    previewWindow.document.write(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(fileName)}</title>
  <style>
    :root {
      color-scheme: dark;
      --bg: #0f0f0f;
      --panel: rgba(255, 255, 255, 0.06);
      --border: rgba(255, 255, 255, 0.1);
      --copy: #e0e0e0;
      --muted: #a0a0a0;
      --accent: #ff2d55;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      padding: 2rem;
      background: linear-gradient(180deg, #0f0f0f 0%, #0f0f0f 100%);
      color: var(--copy);
      font-family: Inter, system-ui, sans-serif;
    }
    .status-card {
      width: min(520px, 100%);
      padding: 1.5rem;
      border-radius: 16px;
      background: var(--panel);
      border: 1px solid var(--border);
      box-shadow: 0 22px 50px rgba(0, 0, 0, 0.32);
    }
    .status-row {
      display: flex;
      align-items: center;
      gap: 0.95rem;
      margin-bottom: 0.85rem;
    }
    .spinner {
      width: 18px;
      height: 18px;
      border-radius: 999px;
      border: 2px solid rgba(255, 255, 255, 0.16);
      border-top-color: var(--accent);
      animation: spin 0.8s linear infinite;
      flex-shrink: 0;
    }
    strong { font-size: 1.02rem; }
    p {
      margin: 0;
      color: var(--muted);
      line-height: 1.55;
      font-size: 0.95rem;
    }
    @keyframes spin {
      to { transform: rotate(360deg); }
    }
  </style>
</head>
<body>
  <div class="status-card">
    <div class="status-row">
      <div class="spinner" aria-hidden="true"></div>
      <strong>Opening browser PDF viewer...</strong>
    </div>
    <p>The authorization agreement is being prepared and will open in the browser’s native PDF viewer in this tab.</p>
  </div>
</body>
</html>`);
    previewWindow.document.close();
    return previewWindow;
  }

  function openAgreementInNativeViewer(previewWindow, pdfUrl) {
    if (previewWindow && !previewWindow.closed) {
      previewWindow.location.replace(pdfUrl);
      previewWindow.focus();
      return;
    }

    window.location.assign(pdfUrl);
  }

  async function downloadAgreementPdf() {
    if (!validateCopyrightStep(0) || !validateCopyrightStep(1) || !validateCopyrightStep(2)) {
      return;
    }

    const previewWindow = openAgreementViewerWindow('Authorization agreement PDF');

    try {
      const artifact = await createAgreementPdfArtifact({ validate: false });
      if (!artifact) {
        previewWindow?.close();
        return;
      }

      const objectUrl = trackAgreementPdfUrl(artifact.file instanceof Blob ? artifact.file : artifact.blob);
      openAgreementInNativeViewer(previewWindow, objectUrl);
    } catch (error) {
      previewWindow?.close();
      window.alert(error?.message || 'Unable to generate the authorization agreement PDF right now.');
    }
  }

  window.createCopyrightAgreementFile = async function createCopyrightAgreementFile(options = {}) {
    const artifact = await createAgreementPdfArtifact(options);
    return artifact?.file || null;
  };

  function validatePlanSelection() {
    if (selectedPlanInput?.value) {
      return true;
    }

    if (selectedPlanCopy) {
      selectedPlanCopy.textContent = 'Choose a package in the form or pricing section before continuing.';
      selectedPlanCopy.style.color = 'var(--accent-green)';
    }

    document.getElementById('selected-plan-banner')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return false;
  }

  function syncCopyrightStepUi() {
    copyrightStepPanels.forEach((panel, index) => {
      panel.classList.toggle('is-active', index === currentCopyrightStep);
    });

    copyrightStepTabs.forEach((tab, index) => {
      tab.classList.toggle('is-active', index === currentCopyrightStep);
    });

    copyrightStepIndicators.forEach((item, index) => {
      item.classList.toggle('is-active', index === currentCopyrightStep);
    });

    if (copyrightProgressBar) {
      const progressValue = ((currentCopyrightStep + 1) / copyrightStepPanels.length) * 100;
      copyrightProgressBar.style.width = `${progressValue}%`;
      copyrightProgressBar.dataset.step = `${currentCopyrightStep + 1}/${copyrightStepPanels.length}`;
      copyrightProgressBar.parentElement?.style.setProperty('--intake-progress', `${progressValue}%`);
    }

    if (copyrightStepCopy) {
      copyrightStepCopy.textContent = `Step ${currentCopyrightStep + 1} of ${copyrightStepPanels.length} · ${copyrightStepLabels[currentCopyrightStep]}`;
    }
  }

  function scrollCopyrightStepIntoView() {
    const activePanel = copyrightStepPanels[currentCopyrightStep];
    const anchor = activePanel?.querySelector('.step-panel-head') || activePanel;
    if (!anchor) {
      return;
    }

    const top = anchor.getBoundingClientRect().top + window.scrollY - 112;
    window.scrollTo({ top: Math.max(top, 0), behavior: 'smooth' });
  }

  function setCopyrightStep(stepIndex, options = {}) {
    const { scroll = false } = options;
    currentCopyrightStep = Math.min(Math.max(stepIndex, 0), copyrightStepPanels.length - 1);
    syncCopyrightStepUi();

    if (scroll) {
      window.requestAnimationFrame(scrollCopyrightStepIntoView);
    }
  }

  function showStepValidationError(panel, messages) {
    let banner = panel.querySelector('.step-val-err');
    if (!banner) {
      banner = document.createElement('div');
      banner.className = 'step-val-err';
      banner.style.cssText = 'background:rgba(220,50,70,0.13);border-left:3px solid var(--accent-red,#ff2d55);padding:0.75rem 1rem;border-radius:8px;margin-bottom:1rem;';
      panel.insertBefore(banner, panel.firstChild);
    }
    banner.style.display = 'block';
    banner.innerHTML = '<strong style="color:var(--accent-red,#ff2d55);display:block;margin-bottom:0.4rem;">Before continuing, please fix:</strong><ul style="margin:0;padding-left:1.3rem;font-size:0.9rem;">' +
      messages.map((m) => `<li>${m}</li>`).join('') + '</ul>';
    scrollWithinStepPanel(panel, banner);
  }

  // Scroll inside the step's own scroll box so the page itself does not jump.
  function scrollWithinStepPanel(panel, el) {
    if (!panel || !el) return;
    if (panel.scrollHeight > panel.clientHeight + 1) {
      const offset = el.getBoundingClientRect().top - panel.getBoundingClientRect().top;
      panel.scrollTo({ top: panel.scrollTop + offset - panel.clientHeight / 2 + el.offsetHeight / 2, behavior: 'smooth' });
    } else {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  function setCheckboxError(field, show) {
    const card = field.closest('.check-card');
    if (!card) return;
    let msg = card.nextElementSibling;
    if (!msg || !msg.classList.contains('check-err')) {
      if (!show) return;
      msg = document.createElement('p');
      msg.className = 'check-err';
      msg.setAttribute('role', 'alert');
      msg.style.cssText = 'color:var(--accent-red,#ff2d55);font-size:0.85rem;margin:-0.25rem 0 0.75rem;';
      msg.textContent = copyrightT('copyright.form.err_check_required', 'Check this box to continue.');
      card.after(msg);
      field.addEventListener('change', () => { if (field.checked) setCheckboxError(field, false); });
    }
    msg.hidden = !show;
    card.style.outline = show ? '2px solid var(--accent-red,#ff2d55)' : '';
  }

  function clearStepValidationError(panel) {
    const banner = panel?.querySelector('.step-val-err');
    if (banner) banner.style.display = 'none';
  }

  function isWorkForHireYes(value) {
    return value === 'yes-employee' || value === 'yes-commissioned';
  }

  function setConditionalField(group, input, enabled) {
    if (group) group.hidden = !enabled;
    if (!input) return;
    input.disabled = !enabled;
    input.required = Boolean(enabled);
    if (!enabled) {
      input.value = '';
      input.setCustomValidity('');
    }
  }

  function syncAuthorPercentFields() {
    const split = claimantSetupSelect?.value === 'split-owners';
    const note = document.getElementById('author-percent-note');
    if (note) note.hidden = !split;
    const rows = Array.from(document.querySelectorAll('#author-list .author-row'));
    rows.forEach((row, index) => {
      const indexEl = row.querySelector('[data-author-index]');
      if (indexEl) indexEl.textContent = String(index + 1);
      const removeButton = row.querySelector('[data-author-remove]');
      if (removeButton) removeButton.hidden = rows.length < 2;
      const percentField = row.querySelector('.author-percent-field');
      const percentInput = row.querySelector('[name="author-ownership-percent"]');
      if (percentField) percentField.hidden = !split;
      if (percentInput) {
        percentInput.required = split;
        percentInput.disabled = !split;
        if (!split) {
          percentInput.value = '';
          percentInput.setCustomValidity('');
        }
      }
    });
  }

  function syncConditionalCopyrightFields() {
    const workForHire = document.getElementById('work-made-for-hire')?.value || '';
    setConditionalField(
      document.getElementById('work-for-hire-party-group'),
      document.getElementById('work-for-hire-party'),
      isWorkForHireYes(workForHire)
    );

    const derivative = document.getElementById('derivative-work')?.value || '';
    setConditionalField(
      document.getElementById('preexisting-material-group'),
      document.getElementById('preexisting-material'),
      derivative.startsWith('yes-')
    );

    const previously = document.getElementById('previously-registered')?.value || '';
    setConditionalField(
      document.getElementById('prior-registration-group'),
      document.getElementById('prior-registration-number'),
      previously === 'yes'
    );

    const claimantIsAuthor = document.getElementById('claimant-is-author')?.value || '';
    setConditionalField(
      document.getElementById('rights-transfer-group'),
      document.getElementById('rights-transfer-statement'),
      claimantIsAuthor === 'no'
    );

    syncAuthorPercentFields();
  }

  function requireTrimmedText(input, message) {
    if (!input || input.disabled) return true;
    const value = input.value.trim();
    if (!value) {
      input.setCustomValidity(message);
      return false;
    }
    input.value = value;
    input.setCustomValidity('');
    return true;
  }

  function validateWorkForHireParty() {
    const input = document.getElementById('work-for-hire-party');
    if (!input || input.disabled) return true;
    if (!requireTrimmedText(input, copyrightT('copyright.form.err_wfh_party', "Enter the employer or commissioning party's legal name."))) {
      return false;
    }
    if (input.value.trim().length < 2) {
      input.setCustomValidity(copyrightT('copyright.form.err_wfh_party', "Enter the employer or commissioning party's legal name."));
      return false;
    }
    input.setCustomValidity('');
    return true;
  }

  function validateClaimantIdentity() {
    const fields = [
      [document.getElementById('claimant-legal-name'), copyrightT('copyright.form.err_claimant_name', 'Enter the claimant legal name.')],
      [document.getElementById('claimant-street'), copyrightT('copyright.form.err_claimant_street', 'Enter the claimant street address.')],
      [document.getElementById('claimant-city'), copyrightT('copyright.form.err_claimant_city', 'Enter the claimant city.')],
      [document.getElementById('claimant-region'), copyrightT('copyright.form.err_claimant_region', 'Enter the claimant state, province, or region.')],
      [document.getElementById('claimant-postal'), copyrightT('copyright.form.err_claimant_postal', 'Enter the claimant postal code.')],
    ];
    let valid = true;
    fields.forEach(([input, message]) => {
      if (input && !requireTrimmedText(input, message)) valid = false;
    });
    const country = document.getElementById('claimant-country');
    if (country && !country.value) {
      country.setCustomValidity(copyrightT('copyright.form.err_claimant_country', 'Select the claimant country.'));
      valid = false;
    } else if (country) {
      country.setCustomValidity('');
    }
    return valid;
  }

  function validateTransferStatement() {
    const input = document.getElementById('rights-transfer-statement');
    if (!input || input.disabled) return true;
    if (!requireTrimmedText(input, copyrightT('copyright.form.err_transfer', 'Describe how the claimant received the rights from the author.'))) {
      return false;
    }
    if (input.value.trim().length < 8) {
      input.setCustomValidity(copyrightT('copyright.form.err_transfer', 'Describe how the claimant received the rights from the author.'));
      return false;
    }
    input.setCustomValidity('');
    return true;
  }

  function validatePreexistingMaterial() {
    const input = document.getElementById('preexisting-material');
    if (!input || input.disabled) return true;
    if (!requireTrimmedText(input, copyrightT('copyright.form.err_preexisting', 'Describe the preexisting material, such as licensed Splice loops.'))) {
      return false;
    }
    if (input.value.trim().length < 3) {
      input.setCustomValidity(copyrightT('copyright.form.err_preexisting', 'Describe the preexisting material, such as licensed Splice loops.'));
      return false;
    }
    input.setCustomValidity('');
    return true;
  }

  function validatePriorRegistrationNumber() {
    const input = document.getElementById('prior-registration-number');
    if (!input || input.disabled) return true;
    const value = input.value.trim();
    if (!/^[A-Za-z0-9][A-Za-z0-9\- ]{3,39}$/.test(value)) {
      input.setCustomValidity(copyrightT('copyright.form.err_reg_number', 'Enter the registration number from the earlier registration.'));
      return false;
    }
    input.value = value;
    input.setCustomValidity('');
    return true;
  }

  function validateAuthorRows() {
    const rows = Array.from(document.querySelectorAll('#author-list .author-row'));
    if (!rows.length) return false;
    const split = claimantSetupSelect?.value === 'split-owners';
    let valid = true;
    let percentSum = 0;
    const percentInputs = [];

    rows.forEach((row) => {
      const name = row.querySelector('[name="author-name"]');
      const citizenship = row.querySelector('[name="author-citizenship"]');
      const contribution = row.querySelector('[name="author-contribution"]');
      const percent = row.querySelector('[name="author-ownership-percent"]');

      if (name && !requireTrimmedText(name, copyrightT('copyright.form.err_author_name', "Enter this author's legal name."))) {
        valid = false;
      }
      if (citizenship) {
        if (!citizenship.value) {
          citizenship.setCustomValidity(copyrightT('copyright.form.err_author_citizenship', "Select this author's citizenship or domicile."));
          valid = false;
        } else {
          citizenship.setCustomValidity('');
        }
      }
      if (contribution && !requireTrimmedText(contribution, copyrightT('copyright.form.err_author_created', 'Describe what this author created.'))) {
        valid = false;
      }
      if (percent && split && !percent.disabled) {
        const number = Number(percent.value);
        if (!percent.value.trim() || !Number.isFinite(number) || number <= 0 || number > 100) {
          percent.setCustomValidity(copyrightT('copyright.form.err_author_percent', 'Enter an ownership percentage from 0.01 to 100.'));
          valid = false;
        } else {
          percent.setCustomValidity('');
          percentSum += number;
          percentInputs.push(percent);
        }
      }
    });

    if (split && percentInputs.length === rows.length) {
      const rounded = Math.round(percentSum * 100) / 100;
      if (Math.abs(rounded - 100) > 0.02) {
        percentInputs[0].setCustomValidity(copyrightT('copyright.form.err_author_percent_total', 'Ownership percentages must total 100%.'));
        valid = false;
      }
    }

    return valid;
  }

  let authorRowSerial = 0;

  function addAuthorRow() {
    const template = document.getElementById('author-row-template');
    const list = document.getElementById('author-list');
    if (!template || !list) return null;
    const row = template.content.firstElementChild.cloneNode(true);
    authorRowSerial += 1;
    const serial = authorRowSerial;
    row.querySelectorAll('label').forEach((label) => {
      const field = label.parentElement?.querySelector('input, select, textarea');
      if (!field) return;
      const id = `${field.name}-${serial}`;
      field.id = id;
      label.htmlFor = id;
    });
    row.querySelector('[data-author-remove]')?.addEventListener('click', () => {
      if (document.querySelectorAll('#author-list .author-row').length < 2) return;
      row.remove();
      syncAuthorPercentFields();
    });
    list.appendChild(row);
    syncAuthorPercentFields();
    return row;
  }

  function populateClaimantCountries() {
    const source = document.getElementById('client-country');
    const target = document.getElementById('claimant-country');
    if (!source || !target || target.dataset.filled === '1') return;
    Array.from(source.options).forEach((option, index) => {
      if (index === 0) return;
      const clone = option.cloneNode(true);
      clone.selected = false;
      clone.removeAttribute('selected');
      target.appendChild(clone);
    });
    target.value = '';
    target.dataset.filled = '1';
  }

  function validateCopyrightStep(stepIndex) {
    syncConditionalCopyrightFields();
    if (stepIndex === 0 && !validatePlanSelection()) {
      return false;
    }

    const panel = copyrightStepPanels[stepIndex];
    if (!panel) return true;

    const errors = [];
    let firstBad = null;
    const flaggedFields = new Set();

    function flagField(field, msg) {
      if (field && !flaggedFields.has(field)) {
        field.style.outline = '2px solid var(--accent-red,#ff2d55)';
        firstBad = firstBad || field;
        flaggedFields.add(field);
      }
      errors.push(msg);
    }

    if (stepIndex === 0) {
      if (!validateFilingScopeEligibility()) {
        flagField(trackCountSelect, trackCountSelect?.validationMessage || 'Filing scope selection is invalid');
      }
      if (!validateYearOfCreation()) {
        flagField(yearOfCreationInput, yearOfCreationInput?.validationMessage || 'Year of creation is invalid');
      }
      if (!validateFirstPublicationDate()) {
        flagField(firstPublicationDateInput, firstPublicationDateInput?.validationMessage || 'First publication date is invalid');
      }
      if (!validateNationOfFirstPublication()) {
        flagField(nationOfFirstPublicationInput, nationOfFirstPublicationInput?.validationMessage || 'Nation of first publication is required');
      }
      if (fullNameInput && !validateFullLegalName(fullNameInput, { normalize: true })) {
        flagField(fullNameInput, fullNameInput?.validationMessage || 'Full legal name is required');
      }
    }

    if (stepIndex === 0) {
      validateWorkForHireParty();
    }

    if (stepIndex === 1) {
      if (!document.querySelector('#author-list .author-row')) {
        errors.push(copyrightT('copyright.form.err_authors_missing', 'Add at least one author.'));
      }
      validateAuthorRows();
      validateClaimantIdentity();
      validateTransferStatement();
      validatePreexistingMaterial();
      validatePriorRegistrationNumber();
    }

    if (stepIndex === 2 && signatureInput && !validateSignatureMatchesLegalName({ normalize: true })) {
      flagField(signatureInput, signatureInput?.validationMessage || copyrightT('copyright.form.err_signature_match', 'Type the same full legal name you entered in step 1.'));
    }

    const requiredFields = Array.from(panel.querySelectorAll('input, select, textarea')).filter((field) => field.required);
    for (const field of requiredFields) {
      if (field.type === 'checkbox') {
        setCheckboxError(field, !field.checked);
        if (!field.checked && !flaggedFields.has(field)) {
          const text = (document.querySelector(`label[for="${field.id}"]`)?.textContent || field.name).trim();
          firstBad = firstBad || field;
          flaggedFields.add(field);
          errors.push(copyrightT('copyright.form.err_check_prefix', 'Check the box:') + ' ' + text);
        }
        continue;
      }
      if (!field.checkValidity() && !flaggedFields.has(field)) {
        const labelEl = document.querySelector(`label[for="${field.id}"]`) || panel.querySelector(`label[for="${field.id}"]`);
        const fieldName = labelEl?.textContent?.trim().replace(/:$/, '') || field.placeholder || field.name || 'A required field';
        const detail = field.validationMessage ? ': ' + field.validationMessage : ' is required';
        flagField(field, fieldName + detail);
      } else if (field.checkValidity() && !flaggedFields.has(field)) {
        field.style.outline = '';
      }
    }

    if (stepIndex === 1) {
      const filesValid = runFileValidation();
      if (!filesValid) {
        errors.push(copyrightFilesInput?.validationMessage || 'Files are required for this copyright request');
        firstBad = firstBad || copyrightFilesInput;
      }
    }

    if (errors.length > 0) {
      showStepValidationError(panel, errors);
      if (firstBad) {
        scrollWithinStepPanel(panel, firstBad.closest('.check-card') || firstBad);
        firstBad.focus({ preventScroll: true });
      }
      return false;
    }

    clearStepValidationError(panel);
    return true;
  }

  function selectPlan(planName, trackValue) {
    const planLabel = getCopyrightPlanLabel(planName);
    selectedPlanInput.value = planName;
    selectedPlanLabel.textContent = planLabel + ' package selected';
    selectedPlanCopy.textContent = 'Your request will include the ' + planLabel + ' package so you can upload files and complete payment on this page.';
    selectedPlanCopy.style.color = '';

    if (trackCountSelect && trackValue) {
      trackCountSelect.value = trackValue;
    }

    planCards.forEach((card) => {
      const isSelected = card.dataset.planCard === planName.toLowerCase();
      card.classList.toggle('selected', isSelected);
    });

    updateCopyrightSummary();
  }

  eligibilityQuestions.forEach((question) => {
    question.addEventListener('change', evaluateEligibility);
  });

  planButtons.forEach((button) => {
    button.addEventListener('click', function() {
      selectPlan(this.dataset.plan, this.dataset.track);
      if (!this.closest('#registration-form')) {
        document.getElementById('registration-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  });

  document.getElementById('back-to-pricing')?.addEventListener('click', function() {
    document.getElementById('pricing')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  trackCountSelect?.addEventListener('change', () => {
    validateFilingScopeEligibility();
    runFileValidation();
    updateCopyrightSummary();
  });

  const copyrightFileUploadList = document.getElementById('file-upload-list');

  function renderCopyrightFileList() {
    if (!copyrightFileUploadList || !copyrightFilesInput) return;
    copyrightFileUploadList.replaceChildren();
    const files = Array.from(copyrightFilesInput.files || []);
    files.forEach((file, index) => {
      const li = document.createElement('li');
      li.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:0.5rem;padding:0.3rem 0;font-size:0.85rem;color:var(--text-soft);border-bottom:1px solid rgba(255,255,255,0.06);';
      const name = document.createElement('span');
      name.textContent = file.name;
      name.style.cssText = 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;flex:1;';
      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.textContent = '×';
      removeBtn.setAttribute('aria-label', `Remove ${file.name}`);
      removeBtn.style.cssText = 'background:none;border:none;color:var(--accent-red,#ff2d55);cursor:pointer;font-size:1.1rem;line-height:1;padding:0 0.2rem;flex-shrink:0;';
      removeBtn.addEventListener('click', () => {
        const dt = new DataTransfer();
        Array.from(copyrightFilesInput.files).forEach((f, i) => {
          if (i !== index) dt.items.add(f);
        });
        copyrightFilesInput.files = dt.files;
        renderCopyrightFileList();
        runFileValidation();
        updateCopyrightSummary();
      });
      li.append(name, removeBtn);
      copyrightFileUploadList.appendChild(li);
    });
  }

  copyrightFilesInput?.addEventListener('change', () => {
    renderCopyrightFileList();
    runFileValidation();
    updateCopyrightSummary();
  });
  yearOfCreationInput?.addEventListener('input', () => {
    validateYearOfCreation();
    validateFirstPublicationDate();
    updateCopyrightSummary();
  });
  yearOfCreationInput?.addEventListener('blur', validateYearOfCreation);
  firstPublicationDateInput?.addEventListener('input', () => {
    validateFirstPublicationDate();
    updateCopyrightSummary();
  });
  firstPublicationDateInput?.addEventListener('blur', validateFirstPublicationDate);
  nationOfFirstPublicationInput?.addEventListener('input', () => {
    validateNationOfFirstPublication();
    updateCopyrightSummary();
  });
  nationOfFirstPublicationInput?.addEventListener('blur', validateNationOfFirstPublication);

  function normalizePersonName(value) {
    return String(value || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase();
  }

  function validateSignatureMatchesLegalName(options = {}) {
    if (!signatureInput) return true;
    if (!validateFullLegalName(signatureInput, { normalize: Boolean(options.normalize) })) {
      return false;
    }
    const legal = normalizePersonName(fullNameInput?.value || '');
    const signed = normalizePersonName(signatureInput.value);
    if (!legal || signed !== legal) {
      signatureInput.setCustomValidity(copyrightT('copyright.form.err_signature_match', 'Type the same full legal name you entered in step 1.'));
      return false;
    }
    signatureInput.setCustomValidity('');
    return true;
  }

  function validateFullLegalName(inputEl, options = {}) {
    if (!inputEl) return true;

    const { normalize = false, showNote = true } = options;
    const normalizedValue = inputEl.value.trim().replace(/\s+/g, ' ');

    if (normalize) {
      inputEl.value = normalizedValue;
    }

    inputEl.setCustomValidity('');

    if (!normalizedValue) {
      return false;
    }

    const nameParts = normalizedValue.split(' ').filter(Boolean);
    const note = document.getElementById(inputEl.id + '-note');
    if (nameParts.length < 3) {
      const msg = nameParts.length === 2
        ? 'Middle name missing. Type it between your first and last name (for example, ' + nameParts[0] + ' Middle ' + nameParts[1] + ').'
        : 'Please enter your full legal name including middle name.';
      inputEl.setCustomValidity(msg);
      if (note) {
        if (showNote) {
          note.textContent = msg;
          note.hidden = false;
        } else {
          note.hidden = true;
          note.textContent = '';
        }
      }
      return false;
    }
    if (note) { note.hidden = true; note.textContent = ''; }

    return true;
  }

  function bindFullLegalNameValidation(inputEl) {
    if (!inputEl) return;

    inputEl.addEventListener('blur', function() {
      if (!this.value.trim()) return;
      if (!validateFullLegalName(this, { normalize: true })) {
        // message set by validateFullLegalName
      } else {
        this.setCustomValidity('');
      }
    });

    inputEl.addEventListener('input', function() {
      if (!this.value.trim()) {
        this.setCustomValidity('');
        const note = document.getElementById(this.id + '-note');
        if (note) note.hidden = true;
        return;
      }

      // Leave the note hidden while this field is being typed in.
      // Blur, and trying to continue, still show it. A complete name clears it.
      if (validateFullLegalName(this, { showNote: false })) {
        this.setCustomValidity('');
      }
    });
  }

  function isUsAddress() {
    return !clientCountryInput || clientCountryInput.value === 'United States';
  }

  function syncAddressFieldsToCountry() {
    const us = isUsAddress();
    if (clientStateInput) {
      clientStateInput.style.display = us ? '' : 'none';
      clientStateInput.required = us;
      if (!us) clientStateInput.value = '';
    }
    if (clientProvinceInput) {
      clientProvinceInput.style.display = us ? 'none' : '';
    }
    if (clientZipInput) {
      clientZipInput.required = us;
      clientZipInput.placeholder = us ? 'ZIP / Postal code' : 'Postal code (optional)';
    }
    if (phoneFormatHint) {
      phoneFormatHint.textContent = us ? 'Format: (555) 123-4567' : 'Include country code, e.g. +44 7911 123456';
    }
    if (phoneInput) {
      phoneInput.placeholder = us ? '(555) 123-4567' : '+1 555 123 4567';
    }
    if (phoneInput?.value) {
      validatePhoneNumber(phoneInput);
    }
  }

  function formatPhoneNumber(value) {
    if (!isUsAddress()) return value; // no auto-formatting for international
    const digits = String(value || '').replace(/\D/g, '').slice(0, 10);

    if (digits.length === 0) {
      return '';
    }

    if (digits.length < 4) {
      return `(${digits}`;
    }

    if (digits.length < 7) {
      return `(${digits.slice(0, 3)}) ${digits.slice(3)}`;
    }

    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }

  function validatePhoneNumber(inputEl) {
    if (!inputEl) {
      return true;
    }

    inputEl.setCustomValidity('');
    const raw = inputEl.value.trim();

    if (!raw) {
      return false;
    }

    if (isUsAddress()) {
      const digits = raw.replace(/\D/g, '');
      if (digits.length !== 10) {
        inputEl.setCustomValidity('Please enter a 10-digit U.S. phone number.');
        return false;
      }
    } else {
      // International: require at least 7 digits total
      const digits = raw.replace(/\D/g, '');
      if (digits.length < 7) {
        inputEl.setCustomValidity('Please enter a valid phone number including country code.');
        return false;
      }
    }

    return true;
  }

  function bindPhoneFormatting(inputEl) {
    if (!inputEl) {
      return;
    }

    inputEl.addEventListener('input', function() {
      if (isUsAddress()) this.value = formatPhoneNumber(this.value);
      if (validatePhoneNumber(this)) {
        this.setCustomValidity('');
      }
    });

    inputEl.addEventListener('blur', function() {
      if (!this.value.trim()) {
        this.setCustomValidity('');
        return;
      }

      validatePhoneNumber(this);
    });
  }

  bindFullLegalNameValidation(fullNameInput);
  function bindSignatureValidation(inputEl) {
    if (!inputEl) return;
    inputEl.addEventListener('input', () => {
      if (!inputEl.value.trim()) {
        inputEl.setCustomValidity('');
        return;
      }
      validateSignatureMatchesLegalName({ normalize: false });
    });
    inputEl.addEventListener('blur', () => {
      if (!inputEl.value.trim()) {
        inputEl.setCustomValidity('');
        return;
      }
      validateSignatureMatchesLegalName({ normalize: true });
    });
  }
  bindSignatureValidation(signatureInput);
  fullNameInput?.addEventListener('input', () => {
    if (signatureInput?.value.trim()) {
      validateSignatureMatchesLegalName({ normalize: false });
    }
  });
  bindPhoneFormatting(phoneInput);
  syncAddressFieldsToCountry();
  clientCountryInput?.addEventListener('change', syncAddressFieldsToCountry);
  syncPublicationFieldState();

  registrationPathSelect?.addEventListener('change', () => {
    runFileValidation();
    updateCopyrightSummary();
  });
  publicationStatusSelect?.addEventListener('change', () => {
    syncPublicationFieldState();
    validateFilingScopeEligibility();
    validateFirstPublicationDate();
    validateNationOfFirstPublication();
    updateCopyrightSummary();
  });
  claimantSetupSelect?.addEventListener('change', () => {
    syncConditionalCopyrightFields();
    updateCopyrightSummary();
  });
  document.getElementById('work-made-for-hire')?.addEventListener('change', syncConditionalCopyrightFields);
  document.getElementById('derivative-work')?.addEventListener('change', syncConditionalCopyrightFields);
  document.getElementById('previously-registered')?.addEventListener('change', syncConditionalCopyrightFields);
  document.getElementById('claimant-is-author')?.addEventListener('change', syncConditionalCopyrightFields);
  document.getElementById('add-author')?.addEventListener('click', () => {
    addAuthorRow();
  });
  populateClaimantCountries();
  addAuthorRow();
  syncConditionalCopyrightFields();
  document.getElementById('artist-name')?.addEventListener('input', updateCopyrightSummary);
  document.getElementById('song-title')?.addEventListener('input', updateCopyrightSummary);
  previewAgreementButton?.addEventListener('click', downloadAgreementPdf);
  window.addEventListener('beforeunload', releaseAgreementPdfUrls);

  document.querySelectorAll('.check-card[data-checkbox-target]').forEach((card) => {
    card.addEventListener('click', (event) => {
      const interactiveTarget = event.target.closest('a, button, input, label, select, textarea');
      if (interactiveTarget) {
        return;
      }

      const checkboxId = card.getAttribute('data-checkbox-target');
      const checkbox = checkboxId ? document.getElementById(checkboxId) : null;
      if (!(checkbox instanceof HTMLInputElement) || checkbox.type !== 'checkbox') {
        return;
      }

      checkbox.checked = !checkbox.checked;
      checkbox.dispatchEvent(new Event('change', { bubbles: true }));
    });
  });

  copyrightStepTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const nextStep = Number(tab.dataset.copyrightStepTab || '0');
      if (nextStep <= currentCopyrightStep || validateCopyrightStep(currentCopyrightStep)) {
        setCopyrightStep(nextStep, { scroll: nextStep !== currentCopyrightStep });
      }
    });
  });

  document.querySelectorAll('[data-copyright-step-next]').forEach((button) => {
    button.addEventListener('click', () => {
      if (validateCopyrightStep(currentCopyrightStep)) {
        setCopyrightStep(currentCopyrightStep + 1, { scroll: true });
      }
    });
  });

  document.querySelectorAll('[data-copyright-step-prev]').forEach((button) => {
    button.addEventListener('click', () => {
      setCopyrightStep(currentCopyrightStep - 1, { scroll: true });
    });
  });

  copyrightForm?.addEventListener('submit', function(event) {
    if (this.dataset.portalSubmitReady !== '1') {
      event.preventDefault();
      window.alert('The submission service is still loading. Please wait a moment and try again. If this keeps happening, refresh the page.');
      return;
    }

    // Use the same in-form error box as steps 1 and 2 instead of the browser's native bubbles.
    for (let i = 0; i < copyrightStepPanels.length; i += 1) {
      if (!validateCopyrightStep(i)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (i !== currentCopyrightStep) {
          setCopyrightStep(i);
          validateCopyrightStep(i);
        }
        return;
      }
    }

    const hasPlan = validatePlanSelection();
    const filesValid = runFileValidation();
    const filingScopeValid = !trackCountSelect || validateFilingScopeEligibility();
    const creationYearValid = !yearOfCreationInput || validateYearOfCreation();
    const firstPublicationDateValid = !firstPublicationDateInput || validateFirstPublicationDate();
    const nationValid = !nationOfFirstPublicationInput || validateNationOfFirstPublication();
    syncConditionalCopyrightFields();
    validateWorkForHireParty();
    validateAuthorRows();
    validateClaimantIdentity();
    validateTransferStatement();
    validatePreexistingMaterial();
    validatePriorRegistrationNumber();
    const mainNameValid = !fullNameInput || validateFullLegalName(fullNameInput, { normalize: true });
    const signatureValid = !signatureInput || validateSignatureMatchesLegalName({ normalize: true });
    if (!hasPlan) {
      event.preventDefault();
      setCopyrightStep(0, { scroll: true });
      return;
    }

    if (!filesValid) {
      event.preventDefault();
      setCopyrightStep(1, { scroll: true });
      copyrightFilesInput?.reportValidity();
      return;
    }

    if (!filingScopeValid) {
      event.preventDefault();
      setCopyrightStep(0, { scroll: true });
      trackCountSelect?.reportValidity();
      return;
    }

    if (!creationYearValid) {
      event.preventDefault();
      setCopyrightStep(0, { scroll: true });
      yearOfCreationInput?.reportValidity();
      return;
    }

    if (!firstPublicationDateValid) {
      event.preventDefault();
      setCopyrightStep(0, { scroll: true });
      firstPublicationDateInput?.reportValidity();
      return;
    }

    if (!nationValid) {
      event.preventDefault();
      setCopyrightStep(0, { scroll: true });
      nationOfFirstPublicationInput?.reportValidity();
      return;
    }

    if (!mainNameValid) {
      event.preventDefault();
      setCopyrightStep(0, { scroll: true });
      fullNameInput?.reportValidity();
      return;
    }

    if (!signatureValid) {
      event.preventDefault();
      setCopyrightStep(2, { scroll: true });
      signatureInput?.reportValidity();
      return;
    }

    if (!this.checkValidity()) {
      event.preventDefault();
      this.reportValidity();

      const firstInvalidPanel = copyrightStepPanels.findIndex((panel) =>
        Array.from(panel.querySelectorAll('input, select, textarea')).some((field) => !field.checkValidity())
      );

      if (firstInvalidPanel >= 0) {
        setCopyrightStep(firstInvalidPanel, { scroll: true });
      }
    }
  });

  eligibilityPrimaryLink?.addEventListener('click', function(event) {
    event.preventDefault();
    const recommendedPlan = this.dataset.recommendedPlan || 'Standard';
    const suggestedTrack = recommendedPlan === 'Basic' ? 'single' : 'custom-review';
    selectPlan(recommendedPlan, suggestedTrack);
    document.getElementById('registration-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setCopyrightStep(0);
  });

  window.addEventListener('load', function() {
    const queryParams = new URLSearchParams(window.location.search);
    const queryPlan = queryParams.get('plan');
    const bundleSourceRequestId = Number(queryParams.get('source_request_id') || '0');
    if (queryPlan) {
      const normalizedPlan = queryPlan.charAt(0).toUpperCase() + queryPlan.slice(1).toLowerCase();
      const trackMap = { Basic: 'single', Standard: 'custom-review', Premium: 'custom-review' };
      if (trackMap[normalizedPlan]) {
        selectPlan(normalizedPlan, trackMap[normalizedPlan]);
      }
    }

    if (queryParams.get('bundle') === '1' && bundleSourceRequestId > 0) {
      if (bundlePreloadInput) {
        bundlePreloadInput.value = '1';
      }
      if (bundleSourceRequestInput) {
        bundleSourceRequestInput.value = String(bundleSourceRequestId);
      }
    }

    syncPublicationFieldState();
    updateBundlePreloadNote();
    updateCopyrightSummary();
    setCopyrightStep(0);
  });

  renderEligibilityResult('pending');

  // FAQ Accordion
  document.querySelectorAll('.faq-question').forEach(question => {
    question.addEventListener('click', function() {
      const answer = this.nextElementSibling;
      const isActive = this.classList.contains('active');
      
      // Close all other FAQs
      document.querySelectorAll('.faq-question').forEach(q => {
        q.classList.remove('active');
        q.nextElementSibling.classList.remove('active');
        q.nextElementSibling.style.maxHeight = '';
      });
      
      // Toggle current FAQ
      if (!isActive) {
        this.classList.add('active');
        answer.classList.add('active');
        // Fit the real content height so long answers are never clipped by the CSS cap.
        answer.style.maxHeight = answer.scrollHeight + 'px';
      }
    });
  });

  // Smooth scroll for CTA buttons
  document.querySelectorAll('a[href^="#"]').forEach(anchor => {
    anchor.addEventListener('click', function(e) {
      const href = this.getAttribute('href');
      if (href !== '#' && document.querySelector(href)) {
        e.preventDefault();
        document.querySelector(href).scrollIntoView({
          behavior: 'smooth',
          block: 'start'
        });
      }
    });
  });

  // Sticky identity/contact autofill from last form + last copyright request
  (async function hydrateCopyrightFormMemory() {
    const form = copyrightForm || document.querySelector('form[name="copyright-registration"]');
    if (!form || !window.MaxcrenFormMemory?.hydrateForm) return;
    await window.MaxcrenFormMemory.hydrateForm({
      form,
      formName: 'copyright-registration',
      category: 'copyright',
      // Per-song choices must be made fresh on every filing
      skipFields: [
        'track-count',
        'registration-path',
        'publication-status',
        'nature-of-authorship',
        'work-made-for-hire',
        'nation-of-first-publication',
        'claimant-setup',
        'derivative-work',
      ],
      onFilled: () => {
        // Re-run country UI if present after restoring address
        try {
          clientCountryInput?.dispatchEvent(new Event('change', { bubbles: true }));
        } catch (_) { /* ignore */ }
        showReusedDetailsConfirm(form);
      },
    });
  })();

  // Reused details need a fresh look before filing: show them and require a confirm box.
  function showReusedDetailsConfirm(form) {
    const anchor = fullNameInput?.closest('.field-grid');
    if (!anchor || document.getElementById('reuse-confirm')) return;

    const value = (id) => String(document.getElementById(id)?.value || '').trim();
    const rows = () => [
      [copyrightT('copyright.form.reuse_name', 'Full legal name'), value('fullname')],
      [copyrightT('copyright.form.reuse_artist', 'Artist name'), value('artist-name')],
      [copyrightT('copyright.form.reuse_address', 'Mailing address'), [
        value('client-street'),
        value('client-city'),
        isUsAddress() ? value('client-state') : value('client-province'),
        value('client-zip'),
        value('client-country'),
      ].filter(Boolean).join(', ')],
      [copyrightT('copyright.form.reuse_phone', 'Phone'), value('phone')],
      [copyrightT('copyright.form.reuse_email', 'Email'), value('email')],
    ].filter(([, text]) => text);
    if (!rows().length) return;

    const box = document.createElement('div');
    box.id = 'reuse-confirm';
    box.className = 'intake-note';
    box.innerHTML = `
      <p><strong>${escapeHtml(copyrightT('copyright.form.reuse_title', 'Is all of this still correct?'))}</strong></p>
      <dl class="reuse-confirm-list"></dl>
      <p class="step-hint">${escapeHtml(copyrightT('copyright.form.reuse_hint', 'These came from your last filing. Your name is below. Your address, phone and email are in step 3.'))}</p>
      <div><button type="button" class="step-action-btn" id="reuse-edit">${escapeHtml(copyrightT('copyright.form.reuse_edit', 'Edit'))}</button></div>
      <div class="ownership-confirm check-card" data-checkbox-target="reuse-details-confirm">
        <input type="checkbox" id="reuse-details-confirm" name="reuse-details-confirm" required>
        <label for="reuse-details-confirm">${escapeHtml(copyrightT('copyright.form.reuse_check', 'Yes, these details are still correct.'))}</label>
      </div>`;

    const list = box.querySelector('.reuse-confirm-list');
    const renderRows = () => {
      list.innerHTML = rows().map(([label, text]) => `<dt>${escapeHtml(label)}</dt><dd>${escapeHtml(text)}</dd>`).join('');
    };
    renderRows();
    form.addEventListener('input', renderRows);
    form.addEventListener('change', renderRows);

    const checkbox = box.querySelector('#reuse-details-confirm');
    box.querySelector('.check-card').addEventListener('click', (event) => {
      if (event.target.closest('a, button, input, label, select, textarea')) return;
      checkbox.checked = !checkbox.checked;
      checkbox.dispatchEvent(new Event('change', { bubbles: true }));
    });
    box.querySelector('#reuse-edit').addEventListener('click', () => {
      checkbox.checked = false;
      setCopyrightStep(0);
      fullNameInput.focus({ preventScroll: true });
      scrollWithinStepPanel(copyrightStepPanels[0], fullNameInput);
    });

    anchor.before(box);
  }
