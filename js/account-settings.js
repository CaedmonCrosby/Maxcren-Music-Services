import { 
  getSession, 
  requireAuth, 
  updateUserPassword,
  signInWithEmail,
  signOut,
  supabase,
  getProfile,
  getNewsletterSubscription,
  setNewsletterSubscription,
  upsertProfile
} from "./supabase-client.js";

const emailDisplay = document.getElementById("email-display");
const billingEmail = document.getElementById("billing-email");
const accountCreated = document.getElementById("account-created");
const lastLogin = document.getElementById("last-login");
const accountStatus = document.getElementById("account-status");
const manageSubscriptionBtn = document.getElementById("manage-subscription-btn");
const paymentMethodBtn = document.getElementById("payment-method-btn");
const billingOpenBtn = document.getElementById("billing-open-btn");
const orderHistoryBtn = document.getElementById("order-history-btn");
const referralCenterBtn = document.getElementById("referral-center-btn");
const appearanceCenterBtn = document.getElementById("appearance-center-btn");
const historyLastEntry = document.getElementById("history-last-entry");
const historyTotalRequests = document.getElementById("history-total-requests");
const referralStatus = document.getElementById("referral-status");
const referralLink = document.getElementById("referral-link");
const copyReferralBtn = document.getElementById("copy-referral-btn");
const shareTwitterBtn = document.getElementById("share-twitter-btn");
const shareFacebookBtn = document.getElementById("share-facebook-btn");
const emailNotifications = document.getElementById("email-notifications");
const marketingEmails = document.getElementById("marketing-emails");
const newsletterSubscription = document.getElementById("newsletter-subscription");
const updatePreferencesBtn = document.getElementById("update-preferences-btn");
const communicationsFeedback = document.getElementById("communications-feedback");
const currentPasswordInput = document.getElementById("current-password");
const changePasswordInput = document.getElementById("change-password");
const updatePasswordBtn = document.getElementById("update-password-btn");
const exportDataBtn = document.getElementById("export-data-btn");
const settingsFeedback = document.getElementById("settings-feedback");
const subscriptionFeedback = document.getElementById("subscription-feedback");
const subscriptionModal = document.getElementById("subscription-modal");
const cancelSubscriptionBtn = document.getElementById("cancel-subscription-btn");
const themeStatus = document.getElementById("theme-status");
const themeAccentInput = document.getElementById("theme-accent");
const themeGlowInput = document.getElementById("theme-glow");
const themePanelInput = document.getElementById("theme-panel");
const saveThemeBtn = document.getElementById("save-theme-btn");
const resetThemeBtn = document.getElementById("reset-theme-btn");
const appearanceFeedback = document.getElementById("appearance-feedback");
const deleteAccountBtn = document.getElementById("delete-account-btn");
const signOutBtn = document.getElementById("sign-out-btn");

const deleteModal = document.getElementById("delete-modal");
const confirmEmailInput = document.getElementById("confirm-email");
const confirmPasswordInput = document.getElementById("confirm-password");
const confirmDeleteBtn = document.getElementById("confirm-delete-btn");
const cancelDeleteBtn = document.getElementById("cancel-delete-btn");
const deleteFeedback = document.getElementById("delete-feedback");
const navLinks = Array.from(document.querySelectorAll(".nav-link"));
const themeOptionButtons = Array.from(document.querySelectorAll("[data-theme-option]"));

let currentUserEmail = "";
const THEME_STORAGE_KEY = "maxcren-account-theme-v1";
const LOCAL_PREFS_KEY_PREFIX = "maxcren-account-local-prefs";

const THEME_LABELS = {
  midnight: "Midnight",
  graphite: "Graphite",
  aurora: "Aurora",
  light: "Studio Light",
  custom: "Custom Studio",
};

const THEME_PRESETS = {
  midnight: {
    accent: "#58d0ff",
    glow: "#50f4d2",
    panel: "#162236",
  },
  graphite: {
    accent: "#ffb56b",
    glow: "#7b82ff",
    panel: "#241f29",
  },
  aurora: {
    accent: "#4decc6",
    glow: "#726fff",
    panel: "#102d39",
  },
  light: {
    accent: "#1a5cff",
    glow: "#8ac7ff",
    panel: "#f6f9ff",
  },
  custom: {
    accent: "#58d0ff",
    glow: "#50f4d2",
    panel: "#162236",
  },
};

let selectedTheme = "midnight";
let navProgressFrame = 0;

function setFeedback(element, message, type = "success") {
  if (!element) return;
  element.textContent = message || "";
  element.style.display = message ? "block" : "none";
  element.className = `feedback ${type}`;
}

function formatDate(dateString) {
  if (!dateString) return "Never";
  return new Date(dateString).toLocaleDateString();
}

function getUserLocalPrefs(userId) {
  try {
    return JSON.parse(localStorage.getItem(`${LOCAL_PREFS_KEY_PREFIX}-${userId}`) || "{}");
  } catch {
    return {};
  }
}

function saveUserLocalPrefs(userId, updates) {
  const next = {
    ...getUserLocalPrefs(userId),
    ...updates,
  };

  try {
    localStorage.setItem(`${LOCAL_PREFS_KEY_PREFIX}-${userId}`, JSON.stringify(next));
  } catch {
    // Ignore storage failures and keep the in-memory UI state.
  }

  return next;
}

function hexToRgb(hex) {
  const sanitized = (hex || "").replace("#", "").trim();
  if (sanitized.length !== 6) return null;

  const value = Number.parseInt(sanitized, 16);
  if (Number.isNaN(value)) return null;

  return {
    r: (value >> 16) & 255,
    g: (value >> 8) & 255,
    b: value & 255,
  };
}

function rgbaFromHex(hex, alpha) {
  const rgb = hexToRgb(hex);
  if (!rgb) return `rgba(88, 208, 255, ${alpha})`;
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`;
}

function shadeHex(hex, multiplier = 1) {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;

  const clamp = (value) => Math.max(0, Math.min(255, Math.round(value)));
  const next = [rgb.r, rgb.g, rgb.b]
    .map((value) => clamp(value * multiplier))
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("");

  return `#${next}`;
}

function readStoredTheme() {
  try {
    return JSON.parse(localStorage.getItem(THEME_STORAGE_KEY) || "null");
  } catch {
    return null;
  }
}

function writeStoredTheme(theme, custom) {
  try {
    localStorage.setItem(
      THEME_STORAGE_KEY,
      JSON.stringify({
        theme,
        custom,
      })
    );
  } catch {
    // Ignore storage failures and leave the preview applied for the session.
  }
}

function setThemeInputs(colors = THEME_PRESETS.midnight) {
  if (themeAccentInput) themeAccentInput.value = colors.accent;
  if (themeGlowInput) themeGlowInput.value = colors.glow;
  if (themePanelInput) themePanelInput.value = colors.panel;
}

function readThemeInputs() {
  return {
    accent: themeAccentInput?.value || THEME_PRESETS.midnight.accent,
    glow: themeGlowInput?.value || THEME_PRESETS.midnight.glow,
    panel: themePanelInput?.value || THEME_PRESETS.midnight.panel,
  };
}

function clearCustomThemeProperties() {
  const root = document.documentElement;
  [
    "--accent",
    "--accent-strong",
    "--accent-soft",
    "--border",
    "--panel",
    "--panel-soft",
    "--panel-elevated",
    "--bg-accent-1",
    "--bg-accent-2",
    "--topbar-bg",
    "--stat-bg",
  ].forEach((property) => root.style.removeProperty(property));
}

function applyCustomTheme(colors) {
  const root = document.documentElement;
  const accent = colors?.accent || THEME_PRESETS.custom.accent;
  const glow = colors?.glow || THEME_PRESETS.custom.glow;
  const panel = colors?.panel || THEME_PRESETS.custom.panel;

  root.style.setProperty("--accent", accent);
  root.style.setProperty("--accent-strong", shadeHex(accent, 0.88));
  root.style.setProperty("--accent-soft", rgbaFromHex(accent, 0.16));
  root.style.setProperty("--border", rgbaFromHex(accent, 0.18));
  root.style.setProperty("--panel", rgbaFromHex(panel, 0.9));
  root.style.setProperty("--panel-soft", rgbaFromHex(panel, 0.94));
  root.style.setProperty("--panel-elevated", rgbaFromHex(panel, 0.98));
  root.style.setProperty("--bg-accent-1", rgbaFromHex(glow, 0.22));
  root.style.setProperty("--bg-accent-2", rgbaFromHex(accent, 0.16));
  root.style.setProperty("--topbar-bg", rgbaFromHex(panel, 0.82));
  root.style.setProperty("--stat-bg", rgbaFromHex(accent, 0.08));
}

function setActiveThemeButton(themeKey) {
  themeOptionButtons.forEach((button) => {
    button.classList.toggle("active", button.dataset.themeOption === themeKey);
  });
}

function setThemeStatus(themeKey) {
  if (themeStatus) {
    themeStatus.value = THEME_LABELS[themeKey] || THEME_LABELS.midnight;
  }
}

function applyTheme(themeKey, { customColors = null } = {}) {
  const nextTheme = THEME_LABELS[themeKey] ? themeKey : "midnight";
  const root = document.documentElement;
  selectedTheme = nextTheme;
  root.dataset.theme = nextTheme;

  if (nextTheme === "custom") {
    applyCustomTheme(customColors || readThemeInputs());
  } else {
    clearCustomThemeProperties();
  }

  setThemeStatus(nextTheme);
  setActiveThemeButton(nextTheme);
}

function loadAppearancePreferences() {
  const stored = readStoredTheme();
  if (stored?.custom) {
    setThemeInputs({
      ...THEME_PRESETS.custom,
      ...stored.custom,
    });
  } else {
    setThemeInputs(THEME_PRESETS.midnight);
  }

  if (stored?.theme && THEME_LABELS[stored.theme]) {
    applyTheme(stored.theme, { customColors: stored.custom || readThemeInputs() });
    return;
  }

  applyTheme("midnight");
}

function scheduleNavProgressUpdate() {
  if (navProgressFrame) return;
  navProgressFrame = window.requestAnimationFrame(() => {
    navProgressFrame = 0;
    navLinks.forEach((link) => {
      const target = link.getAttribute("href");
      if (!target || !target.startsWith("#")) return;

      const section = document.querySelector(target);
      if (!section) return;

      const rect = section.getBoundingClientRect();
      const height = Math.max(section.offsetHeight, 1);
      const seen = window.innerHeight * 0.72 - rect.top;
      const progress = Math.max(0, Math.min(100, (seen / height) * 100));
      link.style.setProperty("--progress", progress.toFixed(2));
    });
  });
}

function setActiveNavLink(sectionId) {
  navLinks.forEach((link) => {
    const isActive = link.getAttribute("href") === `#${sectionId}`;
    link.classList.toggle("active", isActive);
    if (isActive) {
      link.setAttribute("aria-current", "true");
    } else {
      link.removeAttribute("aria-current");
    }
  });
}

function initSectionNav() {
  if (!navLinks.length) return;

  navLinks.forEach((link) => {
    link.addEventListener("click", (event) => {
      const target = link.getAttribute("href");
      if (!target || !target.startsWith("#")) return;
      event.preventDefault();
      const section = document.querySelector(target);
      if (section) {
        section.scrollIntoView({ behavior: "smooth", block: "start" });
        setActiveNavLink(target.slice(1));
      }
    });
  });

  const sections = navLinks
    .map((link) => link.getAttribute("href"))
    .filter((href) => href && href.startsWith("#"))
    .map((href) => document.querySelector(href))
    .filter(Boolean);

  if (!sections.length) return;

  const observer = new IntersectionObserver(
    (entries) => {
      const visible = entries
        .filter((entry) => entry.isIntersecting)
        .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];

      if (visible?.target?.id) {
        setActiveNavLink(visible.target.id);
      }
    },
    {
      root: null,
      rootMargin: "-20% 0px -60% 0px",
      threshold: [0.2, 0.5, 0.8],
    }
  );

  sections.forEach((section) => observer.observe(section));
  scheduleNavProgressUpdate();
  window.addEventListener("scroll", scheduleNavProgressUpdate, { passive: true });
  window.addEventListener("resize", scheduleNavProgressUpdate, { passive: true });
}

async function loadAccountOverview(session) {
  try {
    // Account creation date
    if (accountCreated && session.user?.created_at) {
      accountCreated.value = formatDate(session.user.created_at);
    }

    // Last login (we'll use the session creation time as approximation)
    if (lastLogin && session.created_at) {
      lastLogin.value = formatDate(session.created_at);
    }

    if (billingEmail && currentUserEmail) {
      billingEmail.value = currentUserEmail;
    }

    // Account status is always "Active" for now
    // Could be expanded to check for suspended accounts, etc.
  } catch (error) {
    console.error("Error loading account overview:", error);
  }
}

function loadSubscriptionStatus() {
  // Subscription system is forthcoming. The UI shows a plan comparison
  // grid already; no DOM fields to populate right now.
}

async function loadCommunicationPreferences(userId) {
  try {
    // Load newsletter subscription status
    const newsletterData = await getNewsletterSubscription(userId);
    if (newsletterSubscription) {
      newsletterSubscription.checked = newsletterData?.subscribed ?? true;
    }

    // Load profile preferences
    const profile = await getProfile(userId);
    if (emailNotifications) {
      emailNotifications.checked = profile?.notify_by_email ?? true;
    }

    // Load marketing email preferences from profile
    if (marketingEmails) {
      marketingEmails.checked = profile?.marketing_emails ?? false;
    }
  } catch (error) {
    console.error("Error loading communication preferences:", error);
  }
}

async function updateCommunicationPreferences(userId) {
  try {
    updatePreferencesBtn.disabled = true;
    updatePreferencesBtn.textContent = "Updating...";

    // Update newsletter subscription
    const newsletterSubscribed = newsletterSubscription.checked;
    await setNewsletterSubscription(newsletterSubscribed);

    // Update profile preferences
    const emailNotify = emailNotifications.checked;
    const marketingEmailPrefs = marketingEmails?.checked ?? false;
    await upsertProfile(userId, {
      notify_by_email: emailNotify,
      marketing_emails: marketingEmailPrefs
    });

    setFeedback(communicationsFeedback, "Communication preferences updated.", "success");
  } catch (error) {
    setFeedback(communicationsFeedback, error.message || "Failed to update preferences.", "error");
  } finally {
    updatePreferencesBtn.disabled = false;
    updatePreferencesBtn.textContent = "Update Preferences";
  }
}

async function loadHistorySnapshot(userId) {
  try {
    const { data: requests, error } = await supabase
      .from("service_requests")
      .select("title, status, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(25);

    if (error) throw error;

    const total = requests?.length || 0;
    if (historyTotalRequests) {
      historyTotalRequests.value = String(total);
    }

    const latest = requests?.[0];
    if (historyLastEntry) {
      historyLastEntry.value = latest
        ? `${latest.title || "Untitled request"} (${latest.status || "pending"})`
        : "No recent request activity";
    }
  } catch (error) {
    console.error("Error loading history snapshot:", error);
  }
}

async function loadReferralStats(userId) {
  try {
    const { data: profile, error } = await supabase
      .from('profiles')
      .select('referral_count, earned_credits')
      .eq('id', userId)
      .single();

    if (error) throw error;

    const referralCountEl = document.getElementById('referral-count');
    const earnedCreditsEl = document.getElementById('earned-credits');

    if (referralCountEl) {
      referralCountEl.value = profile.referral_count || 0;
    }
    if (earnedCreditsEl) {
      earnedCreditsEl.value = `$${parseFloat(profile.earned_credits || 0).toFixed(2)}`;
    }
  } catch (error) {
    console.error('Failed to load referral stats:', error);
  }
}

async function loadReferralHistory(userId) {
  try {
    const { data: history, error } = await supabase
      .from('referral_uses')
      .select(`
        used_at,
        status,
        profiles!referral_uses_referred_user_id_fkey(username)
      `)
      .eq('referral_code_id', await getReferralCodeId(userId))
      .order('used_at', { ascending: false });

    if (error) throw error;

    const tbody = document.getElementById('referral-history-body');
    if (!tbody) return;

    if (!history || history.length === 0) {
      tbody.innerHTML = '<tr><td colspan="4" style="text-align: center; color: var(--text-soft);">No referrals yet</td></tr>';
      return;
    }

    tbody.innerHTML = history.map(item => `
      <tr>
        <td>${new Date(item.used_at).toLocaleDateString()}</td>
        <td>${item.profiles?.username || 'Unknown'}</td>
        <td>${item.status}</td>
        <td>${item.status === 'completed' ? '$X.XX' : '-'}</td>
      </tr>
    `).join('');
  } catch (error) {
    console.error('Failed to load referral history:', error);
  }
}

async function loadLeaderboard() {
  try {
    const { data: leaders, error } = await supabase
      .from('profiles')
      .select('username, referral_count')
      .order('referral_count', { ascending: false })
      .limit(10);

    if (error) throw error;

    const leaderboardEl = document.getElementById('leaderboard-list');
    if (!leaderboardEl) return;

    if (!leaders || leaders.length === 0) {
      leaderboardEl.innerHTML = '<div class="leaderboard-item">No data available</div>';
      return;
    }

    leaderboardEl.innerHTML = leaders.map((leader, index) => `
      <div class="leaderboard-item">
        <span class="rank">#${index + 1}</span>
        <span class="name">${leader.username || 'Anonymous'}</span>
        <span class="count">${leader.referral_count || 0} referrals</span>
      </div>
    `).join('');
  } catch (error) {
    console.error('Failed to load leaderboard:', error);
  }
}

async function getReferralCodeId(userId) {
  const { data: codeData, error } = await supabase
    .from('referral_codes')
    .select('id')
    .eq('user_id', userId)
    .single();

  if (error) return null;
  return codeData.id;
}

function initAppearanceStudio() {
  loadAppearancePreferences();

  themeOptionButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const themeKey = button.dataset.themeOption;
      if (!themeKey) return;

      if (themeKey === "custom") {
        const customColors = readThemeInputs();
        applyTheme("custom", { customColors });
        writeStoredTheme("custom", customColors);
        setFeedback(appearanceFeedback, "Custom studio theme saved.", "success");
        return;
      }

      setThemeInputs(THEME_PRESETS[themeKey] || THEME_PRESETS.midnight);
      applyTheme(themeKey);
      writeStoredTheme(themeKey, readThemeInputs());
      setFeedback(appearanceFeedback, `${THEME_LABELS[themeKey]} theme applied.`, "success");
    });
  });

  [themeAccentInput, themeGlowInput, themePanelInput].forEach((input) => {
    input?.addEventListener("input", () => {
      applyTheme("custom", { customColors: readThemeInputs() });
      setFeedback(appearanceFeedback, "Previewing custom studio theme. Save it when you like the result.", "success");
    });
  });

  saveThemeBtn?.addEventListener("click", () => {
    const customColors = readThemeInputs();
    applyTheme("custom", { customColors });
    writeStoredTheme("custom", customColors);
    setFeedback(appearanceFeedback, "Custom studio theme saved for future visits.", "success");
  });

  resetThemeBtn?.addEventListener("click", () => {
    setThemeInputs(THEME_PRESETS.midnight);
    applyTheme("midnight");
    writeStoredTheme("midnight", THEME_PRESETS.custom);
    setFeedback(appearanceFeedback, "Appearance reset to Midnight.", "success");
  });
}

async function exportUserData(userId) {
  try {
    exportDataBtn.disabled = true;
    exportDataBtn.textContent = "Preparing...";

    // Get user profile
    const profile = await getProfile(userId);
    
    // Get user's requests
    const { data: requests, error: requestsError } = await supabase
      .from("service_requests")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });

    if (requestsError) throw requestsError;

    // Create export data object
    const exportData = {
      exportDate: new Date().toISOString(),
      userId: userId,
      email: currentUserEmail,
      profile: profile,
      requests: requests || [],
      subscription: {
        plan: "Free Plan",
        status: "Active (Free)",
        nextBilling: "N/A",
      }
    };

    // Create and download JSON file
    const dataStr = JSON.stringify(exportData, null, 2);
    const dataBlob = new Blob([dataStr], { type: "application/json" });
    const url = URL.createObjectURL(dataBlob);
    
    const link = document.createElement("a");
    link.href = url;
    link.download = `maxcren-account-data-${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    setFeedback(settingsFeedback, "Data export completed. Check your downloads.", "success");
  } catch (error) {
    setFeedback(settingsFeedback, error.message || "Failed to export data.", "error");
  } finally {
    exportDataBtn.disabled = false;
    exportDataBtn.textContent = "Export My Data";
  }
}

function showModal() {
  deleteModal.classList.add("active");
  confirmEmailInput.focus();
}

function hideModal() {
  deleteModal.classList.remove("active");
  confirmEmailInput.value = "";
  confirmPasswordInput.value = "";
  setFeedback(deleteFeedback, "", "");
}

async function handlePasswordUpdate() {
  const currentPassword = currentPasswordInput.value;
  const newPassword = changePasswordInput.value.trim();

  if (!currentPassword) {
    setFeedback(settingsFeedback, "Please enter your current password.", "error");
    return;
  }

  if (!newPassword) {
    setFeedback(settingsFeedback, "Please enter a new password.", "error");
    return;
  }

  if (newPassword.length < 6) {
    setFeedback(settingsFeedback, "New password must be at least 6 characters.", "error");
    return;
  }

  try {
    updatePasswordBtn.disabled = true;
    updatePasswordBtn.textContent = "Verifying...";

    // First, verify the current password by attempting to sign in
    const { error: signInError } = await signInWithEmail({ 
      email: currentUserEmail, 
      password: currentPassword 
    });
    
    if (signInError) {
      setFeedback(settingsFeedback, "Current password is incorrect.", "error");
      return;
    }

    updatePasswordBtn.textContent = "Updating...";
    await updateUserPassword(newPassword);
    setFeedback(settingsFeedback, "Password updated successfully.", "success");
    currentPasswordInput.value = "";
    changePasswordInput.value = "";
  } catch (error) {
    setFeedback(settingsFeedback, error.message || "Failed to update password.", "error");
  } finally {
    updatePasswordBtn.disabled = false;
    updatePasswordBtn.textContent = "Update password";
  }
}

async function deleteAccount() {
  const email = confirmEmailInput.value.trim();
  const password = confirmPasswordInput.value;

  if (!email || !password) {
    setFeedback(deleteFeedback, "Please enter both email and password.", "error");
    return;
  }

  // Verify email matches
  if (email !== currentUserEmail) {
    setFeedback(deleteFeedback, "Email does not match your account.", "error");
    return;
  }

  try {
    confirmDeleteBtn.disabled = true;
    confirmDeleteBtn.textContent = "Deleting...";
    setFeedback(deleteFeedback, "", "");

    // Get current session
    const session = await getSession();
    
    if (!session || !session.user) {
      setFeedback(deleteFeedback, "Session expired. Please sign in again.", "error");
      return;
    }

    const userId = session.user.id;

    // Call the delete-user edge function with authorization
    const response = await fetch("/.netlify/functions/delete-user", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({ userId, email, password }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Failed to delete account");
    }

    // Sign out and redirect
    await signOut();
    setFeedback(deleteFeedback, "Account deleted successfully. Redirecting...", "success");
    setTimeout(() => {
      window.location.href = "auth.html";
    }, 2000);
  } catch (error) {
    setFeedback(deleteFeedback, error.message || "Failed to delete account. Password may be incorrect.", "error");
  } finally {
    confirmDeleteBtn.disabled = false;
    confirmDeleteBtn.textContent = "Delete permanently";
  }
}

async function init() {
  initAppearanceStudio();

  const session = await requireAuth("auth.html");
  if (!session) return;

  // Display and store user's email
  currentUserEmail = session.user?.email || "";
  if (emailDisplay) {
    emailDisplay.value = currentUserEmail;
  }

  const userId = session.user?.id;
  if (!userId) {
    setFeedback(settingsFeedback, "Unable to load account data. Please try refreshing.", "error");
    return;
  }

  // Load all account data
  await Promise.allSettled([
    loadAccountOverview(session),
    loadSubscriptionStatus(),
    loadCommunicationPreferences(userId),
    loadHistorySnapshot(userId),
  ]);

  loadReferralSnapshot(userId);
  initSectionNav();

  // Event listeners
  updatePasswordBtn.addEventListener("click", handlePasswordUpdate);
  currentPasswordInput.addEventListener("keypress", (e) => {
    if (e.key === "Enter") handlePasswordUpdate();
  });
  changePasswordInput.addEventListener("keypress", (e) => {
    if (e.key === "Enter") handlePasswordUpdate();
  });

  updatePreferencesBtn.addEventListener("click", () => updateCommunicationPreferences(userId));
  exportDataBtn.addEventListener("click", () => exportUserData(userId));

  manageSubscriptionBtn?.addEventListener("click", () => {
    subscriptionModal?.classList.add("active");
    subscriptionModal?.setAttribute("aria-hidden", "false");
  });

  cancelSubscriptionBtn?.addEventListener("click", () => {
    subscriptionModal?.classList.remove("active");
    subscriptionModal?.setAttribute("aria-hidden", "true");
  });

  subscriptionModal?.addEventListener("click", (e) => {
    if (e.target === subscriptionModal) {
      subscriptionModal.classList.remove("active");
      subscriptionModal.setAttribute("aria-hidden", "true");
    }
  });

  paymentMethodBtn?.addEventListener("click", () => {
    document.querySelector("#billing")?.scrollIntoView({ behavior: "smooth", block: "start" });
    setActiveNavLink("billing");
  });

  appearanceCenterBtn?.addEventListener("click", () => {
    document.querySelector("#appearance")?.scrollIntoView({ behavior: "smooth", block: "start" });
    setActiveNavLink("appearance");
  });

  billingOpenBtn?.addEventListener("click", () => {
    setFeedback(settingsFeedback, "Secure billing vault is coming next. We can add card tokenization next.", "success");
  });

  orderHistoryBtn?.addEventListener("click", () => {
    window.location.href = "dashboard.html#history-feedback";
  });

  referralCenterBtn?.addEventListener("click", () => {
    document.querySelector("#referrals")?.scrollIntoView({ behavior: "smooth", block: "start" });
    setActiveNavLink("referrals");
  });

  copyReferralBtn?.addEventListener("click", async () => {
    if (!referralLink?.value) return;
    const originalText = copyReferralBtn.textContent;
    try {
      await navigator.clipboard.writeText(referralLink.value);
      copyReferralBtn.textContent = "\u2713 Copied!";
      copyReferralBtn.disabled = true;
      copyReferralBtn.style.borderColor = "var(--accent)";
      copyReferralBtn.style.color = "var(--accent)";
      setTimeout(() => {
        copyReferralBtn.textContent = originalText;
        copyReferralBtn.disabled = false;
        copyReferralBtn.style.borderColor = "";
        copyReferralBtn.style.color = "";
      }, 2200);
    } catch {
      copyReferralBtn.textContent = "Copy failed";
      setTimeout(() => {
        copyReferralBtn.textContent = originalText;
      }, 2000);
    }
  });

  shareTwitterBtn?.addEventListener("click", () => {
    const url = encodeURIComponent(referralLink?.value || '');
    const text = encodeURIComponent("Check out Maxcren Music Services for professional mastering! Use my referral link for great results.");
    window.open(`https://twitter.com/intent/tweet?url=${url}&text=${text}`, '_blank');
  });

  shareFacebookBtn?.addEventListener("click", () => {
    const url = encodeURIComponent(referralLink?.value || '');
    window.open(`https://www.facebook.com/sharer/sharer.php?u=${url}`, '_blank');
  });

  deleteAccountBtn.addEventListener("click", showModal);
  cancelDeleteBtn.addEventListener("click", hideModal);
  confirmDeleteBtn.addEventListener("click", deleteAccount);
  signOutBtn.addEventListener("click", async () => {
    await signOut();
    window.location.href = "auth.html";
  });

  // Close modal when clicking outside
  deleteModal.addEventListener("click", (e) => {
    if (e.target === deleteModal) hideModal();
  });
}

init().catch((error) => {
  console.error("Failed to initialize account settings:", error);
});
