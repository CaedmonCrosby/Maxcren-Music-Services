import {
  getAppRole,
  getNewsletterSubscription,
  getProfile,
  requireAuth,
  setNewsletterSubscription,
  signOut,
  supabase,
  upsertProfile,
} from "./supabase-client.js";

const emailEl = document.getElementById("dashboard-email");
const usernameEl = document.getElementById("dashboard-username");
const statusCountsEl = document.getElementById("status-counts");
const ticketForm = document.getElementById("ticket-form");
const ticketFeedback = document.getElementById("ticket-feedback");
const requestsBody = document.getElementById("requests-body");
const profileForm = document.getElementById("profile-form");
const profileFeedback = document.getElementById("profile-feedback");
const newsletterSubscribeBtn = document.getElementById("newsletter-subscribe-btn");
const newsletterUnsubscribeBtn = document.getElementById("newsletter-unsubscribe-btn");
const newsletterStatus = document.getElementById("newsletter-status");
const newsletterFeedback = document.getElementById("newsletter-feedback");
const adminLink = document.getElementById("admin-link");
const logoutBtn = document.getElementById("dashboard-logout-btn");

let currentUser = null;

function setFeedback(el, message, isError = false) {
  if (!el) return;
  el.textContent = message || "";
  el.style.display = message ? "block" : "none";
  el.style.color = isError ? "#ff7b7b" : "#8fffcf";
}

function formatDate(value) {
  if (!value) return "-";
  return new Date(value).toLocaleString();
}

function setButtonLoading(button, loading, labelWhenIdle) {
  if (!button) return;
  if (!button.dataset.originalLabel) {
    button.dataset.originalLabel = labelWhenIdle || button.textContent || "";
  }

  button.disabled = loading;
  button.textContent = loading ? "Saving..." : button.dataset.originalLabel;
}

async function loadProfile() {
  if (emailEl) emailEl.textContent = currentUser.email || "Not set";

  const fallbackUsername =
    currentUser.user_metadata?.username ||
    currentUser.user_metadata?.full_name ||
    "Not set";

  if (usernameEl) {
    usernameEl.textContent = fallbackUsername;
  }

  const profile = await getProfile(currentUser.id);

  if (usernameEl) {
    usernameEl.textContent = profile?.username || fallbackUsername;
  }

  if (profileForm) {
    profileForm.full_name.value = profile?.full_name || "";
    profileForm.username.value = profile?.username || "";
    profileForm.preferred_contact.value = profile?.preferred_contact || "email";
    profileForm.notify_by_email.checked = profile ? !!profile.notify_by_email : true;
  }
}

function summarizeStatuses(requests) {
  const counts = {
    active: 0,
    pending_approval: 0,
    completed: 0,
    cancelled: 0,
  };

  requests.forEach((item) => {
    if (counts[item.status] !== undefined) {
      counts[item.status] += 1;
    }
  });

  if (statusCountsEl) {
    statusCountsEl.innerHTML = "";
    Object.entries(counts).forEach(([status, count]) => {
      const card = document.createElement("div");
      card.className = "status-card";
      card.innerHTML = `<h4>${status.replace("_", " ")}</h4><p>${count}</p>`;
      statusCountsEl.appendChild(card);
    });
  }
}

function renderRequests(requests) {
  if (!requestsBody) return;

  requestsBody.innerHTML = "";

  if (!requests.length) {
    const row = document.createElement("tr");
    row.innerHTML = '<td colspan="7">No service requests yet.</td>';
    requestsBody.appendChild(row);
    return;
  }

  requests.forEach((request) => {
    const row = document.createElement("tr");
    const fileLink = request.attachment_path
      ? `<a href="#" data-file-path="${request.attachment_path}" class="file-link">View file</a>`
      : "-";
    
    // Show "Pay to Submit" button for approved copyright registrations
    const actionCell = request.category === "copyright" && request.status === "active"
      ? `<button class="pay-to-submit-btn" data-request-id="${request.id}" style="background:var(--accent);color:#041626;border:none;padding:0.5rem 1rem;border-radius:8px;font-weight:600;cursor:pointer;">Pay to Submit</button>`
      : "-";

    row.innerHTML = `
      <td>${request.id}</td>
      <td>${request.title}</td>
      <td>${request.status}</td>
      <td>${request.notify_by_email ? "Email" : "Portal only"}</td>
      <td>${formatDate(request.created_at)}</td>
      <td>${fileLink}</td>
      <td>${actionCell}</td>
    `;

    requestsBody.appendChild(row);
  });

  requestsBody.querySelectorAll(".file-link").forEach((anchor) => {
    anchor.addEventListener("click", async (event) => {
      event.preventDefault();
      const path = anchor.dataset.filePath;
      if (!path) return;

      const { data, error } = await supabase.storage.from("service-files").createSignedUrl(path, 60);
      if (error) {
        setFeedback(ticketFeedback, error.message || "Unable to open attachment.", true);
        return;
      }

      window.open(data.signedUrl, "_blank", "noopener,noreferrer");
    });
  });

  requestsBody.querySelectorAll(".pay-to-submit-btn").forEach((btn) => {
    btn.addEventListener("click", async (event) => {
      event.preventDefault();
      const requestId = btn.dataset.requestId;
      
      // Create a payment intent for this copyright submission
      try {
        const { data, error } = await supabase.functions.invoke("create-subscription-intent", {
          body: {
            request_id: requestId,
            service_type: "copyright",
          },
        });

        if (error) {
          setFeedback(ticketFeedback, "Unable to initiate payment. Please contact support.", true);
          return;
        }

        if (data && data.payment_url) {
          // Redirect to payment page
          window.location.href = data.payment_url;
        } else if (data && data.client_secret) {
          // Redirect to Stripe checkout
          alert("Redirecting to payment processing...");
          // In production, you would integrate with Stripe here
          window.location.href = `https://dashboard.stripe.com/test/payments/${data.client_secret}`;
        }
      } catch (err) {
        setFeedback(ticketFeedback, "Payment processing failed. Please try again.", true);
      }
    });
  });
}

async function loadRequests() {
  const { data, error } = await supabase
    .from("service_requests")
    .select("id, title, category, status, notify_by_email, attachment_path, created_at")
    .order("created_at", { ascending: false });

  if (error) throw error;

  const requests = data || [];
  summarizeStatuses(requests);
  renderRequests(requests);
}

async function uploadAttachment(file) {
  if (!file) return null;

  const extension = file.name.includes(".") ? file.name.substring(file.name.lastIndexOf(".")) : "";
  const path = `${currentUser.id}/${crypto.randomUUID()}${extension}`;

  const { error } = await supabase.storage.from("service-files").upload(path, file, {
    upsert: false,
  });

  if (error) throw error;
  return path;
}

async function handleTicketSubmit(event) {
  event.preventDefault();
  setFeedback(ticketFeedback, "");
  const submitButton = ticketForm?.querySelector('button[type="submit"]');

  const formData = new FormData(ticketForm);
  const title = String(formData.get("title") || "").trim();
  const category = String(formData.get("category") || "").trim();
  const description = String(formData.get("description") || "").trim();
  const notifyByEmail = formData.get("notify_by_email") === "on";
  const file = formData.get("attachment");

  if (!title || !category || !description) {
    setFeedback(ticketFeedback, "Title, category, and description are required.", true);
    return;
  }

  try {
    setButtonLoading(submitButton, true, "Submit request");
    const attachmentPath = file instanceof File && file.size > 0 ? await uploadAttachment(file) : null;

    const { error } = await supabase.from("service_requests").insert({
      user_id: currentUser.id,
      title,
      category,
      description,
      notify_by_email: notifyByEmail,
      attachment_path: attachmentPath,
      status: "pending_approval",
    });

    if (error) throw error;

    setFeedback(ticketFeedback, "Request submitted successfully.");
    ticketForm.reset();
    await loadRequests();
  } catch (error) {
    setFeedback(ticketFeedback, error.message || "Could not submit request.", true);
  } finally {
    setButtonLoading(submitButton, false, "Submit request");
  }
}

async function handleProfileSave(event) {
  event.preventDefault();
  setFeedback(profileFeedback, "");
  const submitButton = profileForm?.querySelector('button[type="submit"]');

  const formData = new FormData(profileForm);

  try {
    setButtonLoading(submitButton, true, "Save profile");
    const preferredContact = String(formData.get("preferred_contact") || "email").trim();
    const allowedContacts = new Set(["email", "portal", "email_portal"]);

    const payload = {
      full_name: String(formData.get("full_name") || "").trim() || null,
      username: String(formData.get("username") || "").trim() || null,
      preferred_contact: allowedContacts.has(preferredContact) ? preferredContact : "email",
      notify_by_email: formData.get("notify_by_email") === "on",
    };

    await upsertProfile(currentUser.id, payload);

    setFeedback(profileFeedback, "Profile saved.");
    await loadProfile();
  } catch (error) {
    setFeedback(profileFeedback, error.message || "Could not save profile.", true);
  } finally {
    setButtonLoading(submitButton, false, "Save profile");
  }
}

function renderNewsletterStatus(state) {
  if (!newsletterStatus) return;
  if (!state) {
    newsletterStatus.textContent = "Status: Not subscribed";
    return;
  }

  newsletterStatus.textContent = state.subscribed
    ? `Status: Subscribed (${formatDate(state.updated_at)})`
    : `Status: Unsubscribed (${formatDate(state.updated_at)})`;
}

async function refreshNewsletterState() {
  if (!currentUser) return;
  const state = await getNewsletterSubscription(currentUser.id);
  renderNewsletterStatus(state);
}

async function toggleNewsletter(subscribed) {
  setFeedback(newsletterFeedback, "");
  try {
    if (newsletterSubscribeBtn) newsletterSubscribeBtn.disabled = true;
    if (newsletterUnsubscribeBtn) newsletterUnsubscribeBtn.disabled = true;

    const data = await setNewsletterSubscription(subscribed);
    renderNewsletterStatus(data);
    setFeedback(
      newsletterFeedback,
      subscribed ? "You are now subscribed to updates and announcements." : "You have been unsubscribed from updates and announcements."
    );
  } catch (error) {
    setFeedback(newsletterFeedback, error.message || "Unable to update newsletter preference.", true);
  } finally {
    if (newsletterSubscribeBtn) newsletterSubscribeBtn.disabled = false;
    if (newsletterUnsubscribeBtn) newsletterUnsubscribeBtn.disabled = false;
  }
}

async function init() {
  const session = await requireAuth("auth.html");
  if (!session) return;

  currentUser = session.user;

  const role = await getAppRole();
  if (adminLink && role === "admin") {
    adminLink.style.display = "inline-flex";
  }

  const [profileResult, requestsResult] = await Promise.allSettled([loadProfile(), loadRequests()]);
  if (profileResult.status === "rejected") {
    setFeedback(profileFeedback, profileResult.reason?.message || "Unable to load profile settings.", true);
  }
  if (requestsResult.status === "rejected") {
    setFeedback(ticketFeedback, requestsResult.reason?.message || "Unable to load request history.", true);
    if (requestsBody) {
      requestsBody.innerHTML = '<tr><td colspan="7">Unable to load requests right now.</td></tr>';
    }
  }

  await refreshNewsletterState();

  if (ticketForm) {
    ticketForm.addEventListener("submit", handleTicketSubmit);
  }

  if (profileForm) {
    profileForm.addEventListener("submit", handleProfileSave);
  }

  if (newsletterSubscribeBtn) {
    newsletterSubscribeBtn.addEventListener("click", () => {
      toggleNewsletter(true);
    });
  }

  if (newsletterUnsubscribeBtn) {
    newsletterUnsubscribeBtn.addEventListener("click", () => {
      toggleNewsletter(false);
    });
  }

  if (logoutBtn) {
    logoutBtn.addEventListener("click", async () => {
      await signOut();
      window.location.href = "auth.html";
    });
  }
}

init().catch((error) => {
  setFeedback(ticketFeedback, error.message || "Unable to load dashboard.", true);
});
