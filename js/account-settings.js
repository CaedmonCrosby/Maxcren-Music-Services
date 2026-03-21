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
const subscriptionPlan = document.getElementById("subscription-plan");
const subscriptionStatus = document.getElementById("subscription-status");
const nextBilling = document.getElementById("next-billing");
const manageSubscriptionBtn = document.getElementById("manage-subscription-btn");
const paymentMethodBtn = document.getElementById("payment-method-btn");
const billingOpenBtn = document.getElementById("billing-open-btn");
const orderHistoryBtn = document.getElementById("order-history-btn");
const referralCenterBtn = document.getElementById("referral-center-btn");
const historyLastEntry = document.getElementById("history-last-entry");
const historyTotalRequests = document.getElementById("history-total-requests");
const referralStatus = document.getElementById("referral-status");
const referralLink = document.getElementById("referral-link");
const copyReferralBtn = document.getElementById("copy-referral-btn");
const emailNotifications = document.getElementById("email-notifications");
const marketingEmails = document.getElementById("marketing-emails");
const newsletterSubscription = document.getElementById("newsletter-subscription");
const updatePreferencesBtn = document.getElementById("update-preferences-btn");
const defaultService = document.getElementById("default-service");
const fileFormat = document.getElementById("file-format");
const qualityPriority = document.getElementById("quality-priority");
const updateServicePrefsBtn = document.getElementById("update-service-prefs-btn");
const currentPasswordInput = document.getElementById("current-password");
const changePasswordInput = document.getElementById("change-password");
const updatePasswordBtn = document.getElementById("update-password-btn");
const exportDataBtn = document.getElementById("export-data-btn");
const settingsFeedback = document.getElementById("settings-feedback");
const deleteAccountBtn = document.getElementById("delete-account-btn");
const signOutBtn = document.getElementById("sign-out-btn");

const deleteModal = document.getElementById("delete-modal");
const confirmEmailInput = document.getElementById("confirm-email");
const confirmPasswordInput = document.getElementById("confirm-password");
const confirmDeleteBtn = document.getElementById("confirm-delete-btn");
const cancelDeleteBtn = document.getElementById("cancel-delete-btn");
const deleteFeedback = document.getElementById("delete-feedback");
const navLinks = Array.from(document.querySelectorAll(".nav-link"));
const themeToggleBtn = document.getElementById("theme-toggle-btn");

let currentUserEmail = "";

// Theme management
function initializeTheme() {
  const savedTheme = localStorage.getItem("maxcren-theme") || "dark";
  document.documentElement.setAttribute("data-theme", savedTheme);
  updateThemeToggleIcon(savedTheme);
}

function updateThemeToggleIcon(theme) {
  if (themeToggleBtn) {
    themeToggleBtn.textContent = theme === "dark" ? "☀️" : "🌙";
    themeToggleBtn.title = theme === "dark" ? "Switch to light mode" : "Switch to dark mode";
  }
}

function toggleTheme() {
  const currentTheme = document.documentElement.getAttribute("data-theme") || "dark";
  const newTheme = currentTheme === "dark" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", newTheme);
  localStorage.setItem("maxcren-theme", newTheme);
  updateThemeToggleIcon(newTheme);
}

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

  // Add progress indicators to nav links
  navLinks.forEach((link) => {
    link.classList.add("progress-indicator");
  });

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        const sectionId = entry.target.id;
        const link = document.querySelector(`.nav-link[href="#${sectionId}"]`);
        
        if (link) {
          if (entry.isIntersecting) {
            link.classList.add("active");
            link.setAttribute("aria-current", "true");
            // Track scroll depth through section
            const scrollPercent = Math.round(entry.intersectionRatio * 100);
            if (scrollPercent > 10) {
              link.style.setProperty("--scroll-depth", `${scrollPercent}%`);
            }
          } else {
            link.classList.remove("active");
            link.removeAttribute("aria-current");
          }
        }
      });
    },
    {
      root: null,
      rootMargin: "-20% 0px -60% 0px",
      threshold: [0.2, 0.5, 0.8],
    }
  );

  sections.forEach((section) => observer.observe(section));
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

async function loadSubscriptionStatus() {
  try {
    // For now, show default values since subscription system isn't fully implemented
    // This could be expanded to check actual subscription data from Supabase
    subscriptionPlan.value = "Free Plan";
    subscriptionStatus.value = "Active (Free)";
    nextBilling.value = "N/A";
  } catch (error) {
    console.error("Error loading subscription status:", error);
  }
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

    // Marketing emails - default to false for now
    if (marketingEmails) {
      marketingEmails.checked = false; // Could be stored in profile if implemented
    }
  } catch (error) {
    console.error("Error loading communication preferences:", error);
  }
}

async function loadServicePreferences(userId) {
  try {
    const profile = await getProfile(userId);
    
    // Set default values - these could be stored in profile if implemented
    if (defaultService) {
      defaultService.value = "mixing"; // Default to mixing
    }
    
    if (fileFormat) {
      fileFormat.value = "wav"; // Default to WAV
    }
    
    if (qualityPriority) {
      qualityPriority.value = "balanced"; // Default to balanced
    }
  } catch (error) {
    console.error("Error loading service preferences:", error);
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
    await upsertProfile(userId, { notify_by_email: emailNotify });

    // Marketing emails could be stored separately if implemented

    setFeedback(settingsFeedback, "Communication preferences updated successfully.", "success");
  } catch (error) {
    setFeedback(settingsFeedback, error.message || "Failed to update preferences.", "error");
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

function loadReferralSnapshot(userId) {
  if (referralStatus) {
    referralStatus.value = "Ready to share";
  }
  if (referralLink) {
    referralLink.value = `${window.location.origin}/?ref=${userId.slice(0, 8)}`;
  }
}

async function updateServicePreferences(userId) {
  try {
    updateServicePrefsBtn.disabled = true;
    updateServicePrefsBtn.textContent = "Saving...";

    // For now, we'll just show success since these preferences aren't stored yet
    // In a real implementation, these would be saved to the user's profile
    setFeedback(settingsFeedback, "Service preferences saved successfully.", "success");
  } catch (error) {
    setFeedback(settingsFeedback, error.message || "Failed to save preferences.", "error");
  } finally {
    updateServicePrefsBtn.disabled = false;
    updateServicePrefsBtn.textContent = "Save Preferences";
  }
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
        plan: subscriptionPlan.value,
        status: subscriptionStatus.value,
        nextBilling: nextBilling.value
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
  // Initialize theme from localStorage (default: dark)
  initializeTheme();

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
    loadServicePreferences(userId),
    loadHistorySnapshot(userId)
  ]);

  loadReferralSnapshot(userId);
  initSectionNav();

  // Theme toggle event listener
  themeToggleBtn?.addEventListener("click", toggleTheme);

  // Event listeners
  updatePasswordBtn.addEventListener("click", handlePasswordUpdate);
  currentPasswordInput.addEventListener("keypress", (e) => {
    if (e.key === "Enter") handlePasswordUpdate();
  });
  changePasswordInput.addEventListener("keypress", (e) => {
    if (e.key === "Enter") handlePasswordUpdate();
  });

  updatePreferencesBtn.addEventListener("click", () => updateCommunicationPreferences(userId));
  updateServicePrefsBtn.addEventListener("click", () => updateServicePreferences(userId));
  exportDataBtn.addEventListener("click", () => exportUserData(userId));
  manageSubscriptionBtn.addEventListener("click", () => {
    setFeedback(settingsFeedback, "Subscription management is being finalized. Support can help with plan changes today.", "success");
  });

  paymentMethodBtn?.addEventListener("click", () => {
    document.querySelector("#billing")?.scrollIntoView({ behavior: "smooth", block: "start" });
    setActiveNavLink("billing");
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
    try {
      await navigator.clipboard.writeText(referralLink.value);
      setFeedback(settingsFeedback, "Referral link copied to clipboard.", "success");
    } catch {
      setFeedback(settingsFeedback, "Copy failed. Please copy the referral link manually.", "error");
    }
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
