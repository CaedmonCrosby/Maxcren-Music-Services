    const selectedPlanInput = document.getElementById('selected-plan-input');
    const selectedPlanLabel = document.getElementById('selected-plan-label');
    const selectedPlanCopy = document.getElementById('selected-plan-copy');
    const selectedPlanBanner = document.getElementById('selected-plan-banner');
    const intakePlanGrid = document.querySelector('.intake-plan-grid');
    const trackPackageGuidance = document.getElementById('track-package-guidance');
    const fileUploadGuidance = document.getElementById('file-upload-guidance');
    const planButtons = Array.from(document.querySelectorAll('.plan-select'));
    const planCards = Array.from(document.querySelectorAll('[data-plan-card]'));
    const trackCountSelect = document.getElementById('track-count');
    const audioFilesInput = document.getElementById('file-upload');
    const fullNameInput = document.getElementById('fullname');
    const bundleCheckbox = document.getElementById('bundle-checkbox');
    const formatAppleDigital = document.getElementById('format-apple-digital');
    const formatStemsReturn  = document.getElementById('format-stems-return');
    const mixSummaryPlan = document.getElementById('mix-summary-plan');
    const mixSummaryRelease = document.getElementById('mix-summary-release');
    const mixSummaryScope = document.getElementById('mix-summary-scope');
    const mixSummaryFiles = document.getElementById('mix-summary-files');
    const mixSummaryBundle = document.getElementById('mix-summary-bundle');
    const mixingProgressBar = document.getElementById('mixing-progress-bar');
    const mixingStepCopy = document.getElementById('mixing-step-copy');
    const mixingStepPanels = Array.from(document.querySelectorAll('[data-mixing-step]'));
    const mixingStepIndicators = Array.from(document.querySelectorAll('[data-mixing-step-indicator]'));
    const mixingStepTabs = Array.from(document.querySelectorAll('[data-mixing-step-tab]'));
    const mixingForm = document.querySelector('form[name="mixing-mastering-submission"]');
    const mixingSubmitButton = mixingForm?.querySelector('button[type="submit"]');
    const mixPaymentHint = document.getElementById('mix-payment-hint');
    const mixingStepLabels = [
      'Scope your release',
      'Upload files and notes',
      'Review and send',
    ];
    let currentMixingStep = 0;

    // Plan codes stay as stored values; show canonical names (brand standard §3).
    const PLAN_DISPLAY_NAMES = { 'Mix and Master': 'Mix + Master', 'Project Bundle': 'Project bundle' };
    const displayPlanName = (name) => PLAN_DISPLAY_NAMES[name] || name;

    const fixedPlanPricing = {
      'Master Only': '$49',
      'Mix and Master': '$99',
    };

    // Numeric base prices for add-on total calculation
    const fixedPlanBaseNum = {
      'Master Only': 49,
      'Mix and Master': 99,
    };

    // Separate Stems Return: $9 per uploaded stem file (not per song)
    const ADDON_STEMS_RETURN_PER_STEM = 9;

    function getStemFileCount() {
      const count = audioFilesInput?.files?.length || 0;
      return count > 0 ? count : 0;
    }

    function getAddonTotal() {
      let n = 0;
      if (formatStemsReturn?.checked) {
        // Charge per stem file; show at least 1× while files are not chosen yet
        const stemCount = Math.max(getStemFileCount(), 1);
        n += ADDON_STEMS_RETURN_PER_STEM * stemCount;
      }
      return n;
    }

    function syncStemsReturnBadge() {
      const badge = document.querySelector('#stems-return-option .format-badge.addon');
      if (!badge) return;
      const stemCount = getStemFileCount();
      if (formatStemsReturn?.checked && stemCount > 0) {
        const total = ADDON_STEMS_RETURN_PER_STEM * stemCount;
        badge.textContent = `+$${total} (${stemCount} × $9/stem)`;
      } else {
        badge.textContent = '+$9/stem';
      }
    }

    function getPlanCardKey(planName) {
      if (planName === 'Master Only') return 'master-only';
      if (planName === 'Mix and Master') return 'mix-and-master';
      if (planName === 'Project Bundle') return 'project-bundle';
      return '';
    }

    function getTrackCountQuantity(trackValue) {
      if (/^\d+$/.test(trackValue)) return Number(trackValue);
      if (trackValue === '6plus') return 6;
      return 0;
    }

    function getAllowedPlans(trackValue) {
      if (trackValue === '1') return ['Master Only', 'Mix and Master', 'Project Bundle'];
      if (getTrackCountQuantity(trackValue) >= 2) return ['Project Bundle'];
      return [];
    }

    function isPlanAllowedForTrack(planName, trackValue) {
      const allowedPlans = getAllowedPlans(trackValue);
      return allowedPlans.length === 0 || allowedPlans.includes(planName);
    }

    function getPlanGuidance(trackValue) {
      if (trackValue === '1') {
        return 'Song count = finished songs in the release — not how many stem files you upload. One song with many stems still counts as 1 song.';
      }
      if (/^[2-5]$/.test(trackValue)) {
        return trackValue + '-song releases use a project bundle so we can quote the whole release correctly. Stems for each song can be multiple files.';
      }
      if (trackValue === '6plus') {
        return '6+ song releases use a project bundle so we can scope the full project together. Stems for each song can be multiple files.';
      }
      return 'Choose how many finished songs are in this release (not the number of stem files), then select the matching package below.';
    }

    function getFileUploadGuidance(trackValue, planName) {
      if (trackValue === '1' && planName === 'Master Only') {
        return 'Upload exactly 1 final stereo mix or pre-master (WAV/AIFF). This is one song — not stems.';
      }
      if (trackValue === '1' && planName === 'Mix and Master') {
        return 'Upload all stems / production tracks for this one song (vocals, drums, bass, etc.). Multiple files = stems for 1 song, not multiple songs. You can reopen the picker to add more.';
      }
      if (/^[2-5]$/.test(trackValue)) {
        return 'Upload every file needed for the full release. Name files by song + stem (e.g. Track01_Kick.wav). Song count above is how many songs — not how many files.';
      }
      if (trackValue === '6plus') {
        return 'Upload every file needed across the project. Name files by song + stem so we can group them. Song count is songs, not file count.';
      }
      return 'Song count = songs. File count = stems/mixes for those songs. Single-song Mix + Master can include many stem files.';
    }

    function getFileUploadLabel(trackValue, planName) {
      if (trackValue === '1' && planName === 'Master Only') {
        return 'Upload stereo mix / pre-master *';
      }
      if (trackValue === '1' && planName === 'Mix and Master') {
        return 'Upload stems for this song *';
      }
      if (getTrackCountQuantity(trackValue) >= 2) {
        return 'Upload files for this release *';
      }
      return 'Upload audio files *';
    }

    function getStemReminder(trackValue, planName) {
      if (trackValue === '1' && planName === 'Mix and Master') {
        return 'Reminder: you selected 1 song. Every file you upload is treated as a stem or production track for that same song — not as separate songs.';
      }
      if (trackValue === '1' && planName === 'Master Only') {
        return 'Master Only needs one stereo export. If you have separate stems, choose Mix + Master instead.';
      }
      if (getTrackCountQuantity(trackValue) >= 2) {
        return 'Tip: name files like SongTitle_StemName.wav so we never mix up songs and stems.';
      }
      return '';
    }

    function syncFileUploadLabels() {
      const trackValue = trackCountSelect?.value || '';
      const planName = selectedPlanInput?.value || '';
      const labelEl = document.querySelector('label[for="file-upload"]');
      const reminderEl = document.getElementById('file-stem-reminder');
      if (labelEl) {
        labelEl.textContent = getFileUploadLabel(trackValue, planName);
      }
      if (fileUploadGuidance) {
        fileUploadGuidance.textContent = getFileUploadGuidance(trackValue, planName);
      }
      if (reminderEl) {
        const text = getStemReminder(trackValue, planName);
        reminderEl.textContent = text;
        reminderEl.hidden = !text;
      }
      if (mixSummaryFiles && audioFilesInput) {
        const fileCount = audioFilesInput.files?.length || 0;
        if (trackValue === '1' && planName === 'Mix and Master' && fileCount > 1) {
          mixSummaryFiles.textContent = `${fileCount} stems for 1 song`;
        } else if (trackValue === '1' && planName === 'Master Only') {
          mixSummaryFiles.textContent = fileCount === 1 ? '1 stereo mix' : `${fileCount} files uploaded`;
        } else {
          mixSummaryFiles.textContent = fileCount === 1 ? '1 file uploaded' : `${fileCount} files uploaded`;
        }
      }
    }

    function syncMixingFileSelectionMode() {
      if (!audioFilesInput) {
        return;
      }

      const trackValue = trackCountSelect?.value || '';
      const selectedPlan = selectedPlanInput?.value || '';
      audioFilesInput.multiple = !(trackValue === '1' && selectedPlan === 'Master Only');
      syncFileUploadLabels();
    }

    function focusFirstAvailablePlanButton() {
      const nextPlanButton = planButtons.find((button) => !button.disabled && button.classList.contains('intake-plan-card'))
        || planButtons.find((button) => !button.disabled);
      nextPlanButton?.focus({ preventScroll: true });
    }

    function clearPlanSelection(message = getPlanGuidance(trackCountSelect?.value || '')) {
      if (!selectedPlanInput || !selectedPlanLabel || !selectedPlanCopy) return;

      selectedPlanInput.value = '';
      selectedPlanLabel.textContent = 'Choose a package to start';
      selectedPlanCopy.textContent = message;
      selectedPlanCopy.style.color = '';
      selectedPlanBanner?.classList.remove('error');

      planCards.forEach((card) => {
        card.classList.remove('selected');
      });

      updateMixingSummary();
    }

    function updatePlanAvailability() {
      const trackValue = trackCountSelect?.value || '';
      const guidance = getPlanGuidance(trackValue);

      syncMixingFileSelectionMode();

      planButtons.forEach((button) => {
        const isAllowed = isPlanAllowedForTrack(button.dataset.plan || '', trackValue);
        button.disabled = !isAllowed;
        button.classList.toggle('is-disabled', !isAllowed);
        button.setAttribute('aria-disabled', String(!isAllowed));
        button.closest('.package-card')?.classList.toggle('plan-unavailable', !isAllowed);
      });

      if (trackPackageGuidance) {
        trackPackageGuidance.textContent = guidance;
      }
      if (fileUploadGuidance) {
        fileUploadGuidance.textContent = getFileUploadGuidance(trackValue, selectedPlanInput?.value || '');
      }

      if (selectedPlanInput?.value && !isPlanAllowedForTrack(selectedPlanInput.value, trackValue)) {
        if (getTrackCountQuantity(trackValue) >= 2) {
          selectPlan('Project Bundle', trackValue);
          if (selectedPlanCopy) {
            selectedPlanCopy.textContent = guidance + ' We switched your request to a project bundle.';
            selectedPlanCopy.style.color = '';
          }
        } else {
          clearPlanSelection(guidance);
        }
        return;
      }

      if (!selectedPlanInput?.value && selectedPlanCopy && !selectedPlanBanner?.classList.contains('error')) {
        selectedPlanCopy.textContent = guidance;
        selectedPlanCopy.style.color = '';
      }
    }

    function selectPlan(planName, trackValue) {
      if (!selectedPlanInput || !selectedPlanLabel || !selectedPlanCopy) return;

      const effectiveTrackValue = trackCountSelect?.value || trackValue || '';
      if (!isPlanAllowedForTrack(planName, effectiveTrackValue)) {
        validatePlanSelection();
        return;
      }

      selectedPlanInput.value = planName;
      selectedPlanLabel.textContent = displayPlanName(planName) + ' selected';
      selectedPlanCopy.textContent = 'Your request will include ' + displayPlanName(planName) + ' so you can upload files and complete payment on this page.';
      selectedPlanCopy.style.color = '';
      selectedPlanBanner?.classList.remove('error');

      // Show stems return only for plans that include mixing
      const stemsOption = document.getElementById('stems-return-option');
      if (stemsOption) {
        stemsOption.style.display = planName === 'Master Only' ? 'none' : '';
        if (planName === 'Master Only') {
          const stemsCheck = document.getElementById('format-stems-return');
          if (stemsCheck) stemsCheck.checked = false;
        }
      }

      if (trackCountSelect && trackValue) {
        trackCountSelect.value = trackValue;
      }

      const selectedKey = getPlanCardKey(planName);
      planCards.forEach((card) => {
        card.classList.toggle('selected', card.dataset.planCard === selectedKey);
      });

      updatePlanAvailability();
      updateMixingSummary();
    }

    function getTrackCountLabel() {
      const label = trackCountSelect?.selectedOptions?.[0]?.textContent || '';
      return label && label !== 'Select...' ? label : 'How many songs?';
    }

    function updateMixingSummary() {
      if (mixSummaryPlan) {
        mixSummaryPlan.textContent = selectedPlanInput?.value ? displayPlanName(selectedPlanInput.value) : 'Not selected';
      }

      if (mixSummaryRelease) {
        const artist = document.getElementById('artist-name')?.value.trim() || '';
        const title = document.getElementById('song-title')?.value.trim() || '';
        mixSummaryRelease.textContent = title ? `${artist ? artist + ' · ' : ''}${title}` : (artist || 'No title yet');
      }

      if (mixSummaryScope) {
        mixSummaryScope.textContent = getTrackCountLabel();
      }

      if (mixSummaryFiles) {
        syncFileUploadLabels();
      }

      if (mixSummaryBundle) {
        mixSummaryBundle.textContent = bundleCheckbox?.checked ? 'Discounted copyright follow-up' : 'Mixing only';
      }

      const mixSummaryFormats = document.getElementById('mix-summary-formats');
      if (mixSummaryFormats) {
        const parts = ['Hi-Res WAV', '16-bit', 'MP3'];
        if (formatStemsReturn?.checked) {
          const stemCount = getStemFileCount();
          parts.push(stemCount > 0
            ? `Stems return (${stemCount} × $9)`
            : 'Stems return ($9/stem)');
        }
        mixSummaryFormats.textContent = parts.join(' · ');
      }

      syncStemsReturnBadge();
      updateMixingSubmitCopy();
    }

    function updateMixingSubmitCopy() {
      const selectedPlan = selectedPlanInput?.value || '';
      const addonTotal = getAddonTotal();
      const baseNum     = fixedPlanBaseNum[selectedPlan];
      const totalLabel  = baseNum != null
        ? `$${baseNum + addonTotal}`
        : null;
      const stemCount = getStemFileCount();
      const stemsAddonNote = formatStemsReturn?.checked
        ? (stemCount > 0
          ? `includes $${addonTotal} stems return (${stemCount} × $9)`
          : `includes stems return at $9 per stem file`)
        : '';

      if (mixingSubmitButton) {
        mixingSubmitButton.textContent = totalLabel
          ? `Continue to secure payment · ${totalLabel}`
          : 'Send project for custom quote';
      }

      if (mixPaymentHint) {
        if (totalLabel) {
          const addonNote = addonTotal > 0 ? ` (${stemsAddonNote})` : '';
          mixPaymentHint.textContent = bundleCheckbox?.checked
            ? `${displayPlanName(selectedPlan)} is a fixed-price plan. You will upload your files first, complete payment for ${totalLabel}${addonNote}, then continue into discounted Standard copyright checkout.`
            : `${displayPlanName(selectedPlan)} is a fixed-price plan. You will upload your files first, then open the secure payment form for ${totalLabel}${addonNote}.`;
        } else {
          const addonNote = formatStemsReturn?.checked
            ? ' Separate stems return ($9 per stem file) will be included in your quote.'
            : '';
          mixPaymentHint.textContent = bundleCheckbox?.checked
            ? `Project Bundle stays quote-based. After the brief is saved, we can continue into discounted Standard copyright checkout.${addonNote}`
            : `Project Bundle stays quote-based. We will review the scope and send the next step in your dashboard.${addonNote}`;
        }
      }
    }

    function validatePlanSelection() {
      const trackValue = trackCountSelect?.value || '';

      if (selectedPlanInput?.value && isPlanAllowedForTrack(selectedPlanInput.value, trackValue)) {
        selectedPlanBanner?.classList.remove('error');
        return true;
      }

      if (selectedPlanLabel) {
        selectedPlanLabel.textContent = 'Package required';
      }
      if (selectedPlanCopy) {
        selectedPlanCopy.textContent = trackValue
          ? getPlanGuidance(trackValue)
          : 'Select a package below to continue with your request.';
        selectedPlanCopy.style.color = 'var(--accent-red)';
      }

      selectedPlanBanner?.classList.add('error');
      selectedPlanBanner?.scrollIntoView({ behavior: 'smooth', block: 'start' });

      if (intakePlanGrid) {
        intakePlanGrid.style.animation = 'none';
        setTimeout(() => {
          intakePlanGrid.style.animation = 'highlight-packages 1s ease-in-out';
        }, 10);
      }

      window.setTimeout(focusFirstAvailablePlanButton, 220);

      return false;
    }

    function getFileRule(trackType, planName) {
      if (/^[1-5]$/.test(trackType)) {
        const count = Number(trackType);
        if (count === 1 && planName === 'Master Only') {
          return { min: 1, max: 1, label: 'single-song mastering request' };
        }

        return {
          min: count,
          max: Number.POSITIVE_INFINITY,
          label: count + '-song release',
        };
      }
      if (trackType === '6plus') return { min: 6, max: Number.POSITIVE_INFINITY, label: '6+ song release' };
      return null;
    }

    function validateTrackFiles(inputEl, trackType, planName, fieldLabel, isRequired) {
      if (!inputEl) return true;
      const filesCount = inputEl.files ? inputEl.files.length : 0;
      const rule = getFileRule(trackType, planName);

      if (!rule) {
        inputEl.setCustomValidity('Please choose the number of songs before uploading audio files.');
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
          inputEl.setCustomValidity(fieldLabel + ' must include at least ' + rule.min + ' file' + (rule.min === 1 ? '' : 's') + ' for this ' + rule.label + '.');
        } else if (rule.min === rule.max) {
          inputEl.setCustomValidity(fieldLabel + ' must include exactly ' + rule.min + ' file for this ' + rule.label + '.');
        } else {
          inputEl.setCustomValidity(fieldLabel + ' must include ' + rule.min + '-' + rule.max + ' files for this ' + rule.label + '.');
        }
        return false;
      }

      inputEl.setCustomValidity('');
      return true;
    }

    function runFileValidation() {
      const trackType = trackCountSelect ? trackCountSelect.value : '';
      const selectedPlan = selectedPlanInput?.value || '';
      const mainValid = validateTrackFiles(audioFilesInput, trackType, selectedPlan, 'Audio files', true);
      return mainValid;
    }

    function syncMixingStepUi() {
      mixingStepPanels.forEach((panel, index) => {
        panel.classList.toggle('is-active', index === currentMixingStep);
      });

      mixingStepTabs.forEach((tab, index) => {
        tab.classList.toggle('is-active', index === currentMixingStep);
      });

      mixingStepIndicators.forEach((item, index) => {
        item.classList.toggle('is-active', index === currentMixingStep);
      });

      if (mixingProgressBar) {
        const progressValue = ((currentMixingStep + 1) / mixingStepPanels.length) * 100;
        mixingProgressBar.style.width = `${progressValue}%`;
        mixingProgressBar.dataset.step = `${currentMixingStep + 1}/${mixingStepPanels.length}`;
        mixingProgressBar.parentElement?.style.setProperty('--intake-progress', `${progressValue}%`);
      }

      if (mixingStepCopy) {
        mixingStepCopy.textContent = `Step ${currentMixingStep + 1} of ${mixingStepPanels.length} · ${mixingStepLabels[currentMixingStep]}`;
      }
    }

    function scrollMixingStepIntoView() {
      const activePanel = mixingStepPanels[currentMixingStep];
      const anchor = activePanel?.querySelector('.step-panel-head') || activePanel;
      if (!anchor) {
        return;
      }

      const top = anchor.getBoundingClientRect().top + window.scrollY - 112;
      window.scrollTo({ top: Math.max(top, 0), behavior: 'smooth' });
    }

    function setMixingStep(stepIndex, options = {}) {
      const { scroll = false } = options;
      currentMixingStep = Math.min(Math.max(stepIndex, 0), mixingStepPanels.length - 1);
      syncMixingStepUi();

      if (scroll) {
        window.requestAnimationFrame(scrollMixingStepIntoView);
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
      banner.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    function clearStepValidationError(panel) {
      const banner = panel?.querySelector('.step-val-err');
      if (banner) banner.style.display = 'none';
    }

    function validateMixingStep(stepIndex) {
      if (stepIndex === 0 && !validatePlanSelection()) {
        return false;
      }

      const panel = mixingStepPanels[stepIndex];
      if (!panel) return true;

      const errors = [];
      let firstBad = null;
      const requiredFields = Array.from(panel.querySelectorAll('input, select, textarea')).filter((field) => field.required);
      for (const field of requiredFields) {
        if (!field.checkValidity()) {
          const labelEl = document.querySelector(`label[for="${field.id}"]`) || panel.querySelector(`label[for="${field.id}"]`);
          const fieldName = labelEl?.textContent?.trim().replace(/:$/, '') || field.placeholder || field.name || 'A required field';
          errors.push(fieldName + ' is required');
          field.style.outline = '2px solid var(--accent-red,#ff2d55)';
          firstBad = firstBad || field;
        } else {
          field.style.outline = '';
        }
      }

      if (stepIndex === 1) {
        const filesValid = runFileValidation();
        if (!filesValid) {
          errors.push(audioFilesInput?.validationMessage || 'Audio files are required for this request');
          firstBad = firstBad || audioFilesInput;
        }
      }

      if (errors.length > 0) {
        showStepValidationError(panel, errors);
        if (firstBad) {
          firstBad.scrollIntoView({ behavior: 'smooth', block: 'center' });
          firstBad.focus({ preventScroll: true });
        }
        return false;
      }

      clearStepValidationError(panel);
      return true;
    }

    planButtons.forEach((button) => {
      button.addEventListener('click', function() {
        if (this.disabled) {
          return;
        }

        const targetTrack = this.dataset.plan === 'Project Bundle'
          ? (trackCountSelect?.value || this.dataset.track || '')
          : this.dataset.track;

        selectPlan(this.dataset.plan, targetTrack);
        if (!this.closest('#submission-form')) {
          document.getElementById('submission-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    });

    document.getElementById('back-to-packages')?.addEventListener('click', function() {
      document.getElementById('packages')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    const fileUploadList = document.getElementById('file-upload-list');

    function renderFileList() {
      if (!fileUploadList || !audioFilesInput) return;
      fileUploadList.replaceChildren();
      const files = Array.from(audioFilesInput.files || []);
      files.forEach((file, index) => {
        const li = document.createElement('li');
        li.style.cssText = 'display:flex;flex-direction:column;gap:0;padding:0.4rem 0;font-size:0.85rem;color:var(--text-soft);border-bottom:1px solid rgba(255,255,255,0.06);';
        const row = document.createElement('div');
        row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:0.5rem;';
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
          Array.from(audioFilesInput.files).forEach((f, i) => {
            if (i !== index) dt.items.add(f);
          });
          audioFilesInput.files = dt.files;
          // Let public-request-submit re-sync its selectedFiles list
          audioFilesInput.dataset.filesRewritten = '1';
          audioFilesInput.dispatchEvent(new Event('change', { bubbles: true }));
          renderFileList();
          runFileValidation();
          updateMixingSummary();
        });
        row.append(name, removeBtn);
        li.appendChild(row);
        fileUploadList.appendChild(li);
      });
      // Run quality analysis after all list items exist
      if (window.MaxcrenFileValidator && files.length) {
        window.MaxcrenFileValidator.analyzeFiles(files, fileUploadList);
      }
    }

    trackCountSelect?.addEventListener('change', () => {
      updatePlanAvailability();
      runFileValidation();
      updateMixingSummary();
    });
    audioFilesInput?.addEventListener('change', () => {
      renderFileList();
      runFileValidation();
      updateMixingSummary();
    });
    bundleCheckbox?.addEventListener('change', updateMixingSummary);
    formatAppleDigital?.addEventListener('change', updateMixingSummary);
    formatStemsReturn?.addEventListener('change', updateMixingSummary);
    document.getElementById('artist-name')?.addEventListener('input', updateMixingSummary);
    document.getElementById('song-title')?.addEventListener('input', updateMixingSummary);

    fullNameInput?.addEventListener('blur', function() {
      if (!this.value.trim()) return;
      if (!this.checkValidity()) {
        this.setCustomValidity('Please enter your full name.');
      } else {
        this.setCustomValidity('');
      }
    });

    fullNameInput?.addEventListener('input', function() {
      if (this.checkValidity()) {
        this.setCustomValidity('');
      }
    });

    mixingStepTabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        const nextStep = Number(tab.dataset.mixingStepTab || '0');
        if (nextStep <= currentMixingStep || validateMixingStep(currentMixingStep)) {
          setMixingStep(nextStep, { scroll: nextStep !== currentMixingStep });
        }
      });
    });

    document.querySelectorAll('[data-mixing-step-next]').forEach((button) => {
      button.addEventListener('click', () => {
        if (validateMixingStep(currentMixingStep)) {
          setMixingStep(currentMixingStep + 1, { scroll: true });
        }
      });
    });

    document.querySelectorAll('[data-mixing-step-prev]').forEach((button) => {
      button.addEventListener('click', () => {
        setMixingStep(currentMixingStep - 1, { scroll: true });
      });
    });

    window.MaxcrenMixingForm = {
      getStep: () => currentMixingStep,
      setStep: (step, options) => setMixingStep(step, options),
      selectPlan,
      updateSummary: updateMixingSummary,
      syncPlans: updatePlanAvailability,
    };

    window.addEventListener('load', async () => {
      const urlParams = new URLSearchParams(window.location.search);
      const plan = urlParams.get('plan');
      if (plan === 'master-only') {
        selectPlan('Master Only', '1');
      } else if (plan === 'mix-and-master') {
        selectPlan('Mix and Master', '1');
      } else if (plan === 'project-bundle') {
        selectPlan('Project Bundle', '');
      }

      if (urlParams.get('bundle') === '1' && bundleCheckbox) {
        bundleCheckbox.checked = true;
      }

      // Draft restored by public-request-submit (after login) takes priority over sticky memory.
      const draftRestored = mixingForm?.dataset?.authDraftRestored === '1';
      let restoredStep = 0;

      if (draftRestored) {
        const planValue = selectedPlanInput?.value || '';
        const trackValue = trackCountSelect?.value || '';
        if (planValue) {
          selectPlan(planValue, trackValue || (planValue === 'Project Bundle' ? '' : '1'));
        }
        // Try to recover step from session draft extra
        try {
          const path = (window.location.pathname || '/').replace(/\/+$/, '').replace(/\.html$/i, '') || '/';
          const key = `maxcren-auth-form-draft-v1:${path}:mixing-mastering-submission`;
          const raw = sessionStorage.getItem(key);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Number.isFinite(parsed?.extra?.mixingStep)) {
              restoredStep = Number(parsed.extra.mixingStep);
            }
          }
        } catch {
          /* ignore */
        }
      } else if (window.MaxcrenFormMemory?.hydrateForm && mixingForm) {
        // Restore sticky identity/contact fields from last visit / last request
        await window.MaxcrenFormMemory.hydrateForm({
          form: mixingForm,
          formName: 'mixing-mastering-submission',
          category: 'mixing',
          onFilled: ({ data }) => {
            // Re-apply plan from memory if URL didn't set one
            if (!plan && data?.['selected-plan']) {
              const remembered = String(data['selected-plan']);
              if (remembered === 'Master Only') selectPlan('Master Only', '1');
              else if (remembered === 'Mix and Master') selectPlan('Mix and Master', '1');
              else if (remembered === 'Project Bundle') selectPlan('Project Bundle', '');
            }
            if (data?.['track-count'] && trackCountSelect && !trackCountSelect.value) {
              trackCountSelect.value = data['track-count'];
            }
          },
        });
      }

      updatePlanAvailability();
      syncMixingFileSelectionMode();
      updateMixingSummary();
      setMixingStep(restoredStep, { scroll: draftRestored && restoredStep > 0 });
    });

    mixingForm?.addEventListener('submit', function(event) {
      const hasPlan = validatePlanSelection();
      const filesValid = runFileValidation();
      if (!hasPlan) {
        event.preventDefault();
        setMixingStep(0, { scroll: true });
        return;
      }

      if (!filesValid) {
        event.preventDefault();
        setMixingStep(1, { scroll: true });
        audioFilesInput?.reportValidity();
        return;
      }

      if (!this.checkValidity()) {
        event.preventDefault();
        this.reportValidity();

        const firstInvalidPanel = mixingStepPanels.findIndex((panel) =>
          Array.from(panel.querySelectorAll('input, select, textarea')).some((field) => !field.checkValidity())
        );

        if (firstInvalidPanel >= 0) {
          setMixingStep(firstInvalidPanel, { scroll: true });
        }
      }
    });
