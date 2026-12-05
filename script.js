const initialAuthHash = window.location.hash;
const initialAuthHashParams = new URLSearchParams(initialAuthHash.replace(/^#/, ""));
const initialAuthQueryParams = new URLSearchParams(window.location.search);
const initialRecoveryLinkDetected =
    initialAuthHashParams.get("type") === "recovery" ||
    initialAuthQueryParams.get("type") === "recovery";
const initialSignupConfirmationDetected =
    initialAuthHashParams.get("type") === "signup" ||
    initialAuthQueryParams.get("type") === "signup";
let currentFeedSort = "newest";
let feedbackToastTimer = 0;
let postPhotoUrls = new Map();
const expandedPostComments = new Set();
const expandedCommentReplies = new Set();
const openPostComments = new Set();

const supabaseClient = window.supabase.createClient(
    window.SUPABASE_URL,
    window.SUPABASE_PUBLISHABLE_KEY,
    { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }
);

const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[character]));

const pendingRegistrationAvatarStoreName = "pendingRegistrationAvatars";

function openPendingRegistrationAvatarDatabase() {
    return new Promise((resolve, reject) => {
        const request = window.indexedDB.open("uv-lost-and-found-registration", 1);
        request.onupgradeneeded = () => {
            if (!request.result.objectStoreNames.contains(pendingRegistrationAvatarStoreName)) {
                request.result.createObjectStore(pendingRegistrationAvatarStoreName, { keyPath: "userId" });
            }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error || new Error("Unable to open local registration storage."));
    });
}

async function usePendingRegistrationAvatarStore(mode, operation) {
    const database = await openPendingRegistrationAvatarDatabase();
    try {
        return await new Promise((resolve, reject) => {
            const transaction = database.transaction(pendingRegistrationAvatarStoreName, mode);
            const request = operation(transaction.objectStore(pendingRegistrationAvatarStoreName));
            request.onerror = () => reject(request.error || new Error("Unable to access the saved profile picture."));
            transaction.onerror = () => reject(transaction.error || new Error("Unable to access the saved profile picture."));
            transaction.onabort = () => reject(transaction.error || new Error("Unable to access the saved profile picture."));
            if (mode === "readwrite") {
                transaction.oncomplete = () => resolve(request.result);
            } else {
                request.onsuccess = () => resolve(request.result);
            }
        });
    } finally {
        database.close();
    }
}

function savePendingRegistrationAvatar(userId, file) {
    return usePendingRegistrationAvatarStore("readwrite", store => store.put({ userId, file }));
}

function getPendingRegistrationAvatar(userId) {
    return usePendingRegistrationAvatarStore("readonly", store => store.get(userId));
}

function removePendingRegistrationAvatar(userId) {
    return usePendingRegistrationAvatarStore("readwrite", store => store.delete(userId));
}

async function uploadRegistrationAvatar(userId, file) {
    const extension = file.type === "image/jpeg" ? "jpg" : file.type.split("/")[1];
    const path = `${userId}/avatar-${Date.now()}.${extension}`;
    const { error: uploadError } = await supabaseClient.storage.from("avatars").upload(path, file);
    if (uploadError) return { path: null, error: uploadError };

    const { error: profileError } = await supabaseClient
        .from("profiles")
        .update({ avatar_path: path })
        .eq("id", userId)
        .select("id")
        .single();
    if (profileError) {
        const { error: removeError } = await supabaseClient.storage.from("avatars").remove([path]);
        if (removeError) console.error("Unable to remove unlinked registration profile picture:", removeError);
        return { path: null, error: profileError };
    }
    return { path, error: null };
}

async function restorePendingRegistrationAvatar(state) {
    const userId = state.session.user.id;
    let pendingAvatar;
    try {
        pendingAvatar = await getPendingRegistrationAvatar(userId);
    } catch (error) {
        console.error("Unable to retrieve saved registration profile picture:", error);
        showMessage("Your saved registration picture could not be retrieved. You can upload it from your profile.", "Profile picture unavailable");
        return;
    }
    if (!pendingAvatar) return;

    if (state.profile?.avatar_path) {
        try {
            await removePendingRegistrationAvatar(userId);
        } catch (error) {
            console.error("Unable to clear an outdated registration profile picture:", error);
        }
        return;
    }

    const { path, error } = await uploadRegistrationAvatar(userId, pendingAvatar.file);
    if (error) {
        console.error("Unable to upload saved registration profile picture:", error);
        showMessage("Your saved registration picture could not be uploaded. You can upload it from your profile.", "Profile picture upload failed");
        return;
    }

    state.profile = { ...state.profile, avatar_path: path };
    try {
        await removePendingRegistrationAvatar(userId);
    } catch (error) {
        console.error("Unable to clear uploaded registration profile picture:", error);
    }
}

function renderRoleBadge(role, deleted = false) {
    if (deleted) return "";
    const normalizedRole = String(role || "").trim();
    if (!normalizedRole) return "";
    const roleKey = normalizedRole.toLowerCase();
    const allowedRole = ["student", "faculty", "staff"].includes(roleKey) ? roleKey : "staff";
    const label = normalizedRole.charAt(0).toUpperCase() + normalizedRole.slice(1).toLowerCase();
    return `<span class="role-badge role-badge-${allowedRole}">${escapeHtml(label)}</span>`;
}

const actionIconPaths = {
    edit: '<path d="M12 20h9"></path><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"></path>',
    resolve: '<path d="m5 12 4 4L19 6"></path>',
    reopen: '<path d="M20 7v5h-5"></path><path d="M20 12a8 8 0 1 1-2.34-5.66L20 9"></path>',
    delete: '<path d="M3 6h18"></path><path d="M8 6V4h8v2"></path><path d="m19 6-1 14H6L5 6"></path><path d="M10 11v5M14 11v5"></path>',
    report: '<path d="M5 21V5"></path><path d="M5 5c5-4 9 4 14 0v10c-5 4-9-4-14 0"></path>',
    comment: '<path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z"></path>',
    reply: '<path d="m9 17-5-5 5-5"></path><path d="M4 12h10a6 6 0 0 1 6 6"></path>',
    send: '<path d="m22 2-7 20-4-9-9-4Z"></path><path d="M22 2 11 13"></path>'
};

function renderActionIcon(name) {
    return `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${actionIconPaths[name]}</svg>`;
}

function formatTimeAgo(value) {
    const timestamp = new Date(value).getTime();
    if (!Number.isFinite(timestamp)) return new Date(value).toLocaleString();
    const differenceSeconds = Math.round((timestamp - Date.now()) / 1000);
    if (Math.abs(differenceSeconds) < 60) {
        return differenceSeconds <= 0 ? "just now" : "in a moment";
    }

    const units = [
        ["year", 31536000],
        ["month", 2592000],
        ["week", 604800],
        ["day", 86400],
        ["hour", 3600],
        ["minute", 60]
    ];
    const [unit, secondsPerUnit] = units.find(([, seconds]) =>
        Math.abs(differenceSeconds) >= seconds
    ) || ["second", 1];
    return new Intl.RelativeTimeFormat(undefined, { numeric: "auto" })
        .format(Math.round(differenceSeconds / secondsPerUnit), unit);
}

function setFieldFeedback(input, message) {
    const feedback = document.getElementById(`${input.id}Feedback`);
    const group = input.closest(".form-group, .profile-field-row, .login-message-field");
    feedback.textContent = message;
    feedback.classList.toggle("is-error", Boolean(message));
    group?.classList.toggle("field-invalid", Boolean(message));
    if (message) input.setAttribute("aria-invalid", "true");
    else input.removeAttribute("aria-invalid");
}

function addPasswordVisibilityToggle(input) {
    const wrapper = input.closest(".input-wrapper") || input.parentElement;
    if (!wrapper || wrapper.querySelector(".password-visibility-toggle")) return;
    wrapper.classList.add("has-password-visibility-toggle");

    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "password-visibility-toggle";
    toggle.setAttribute("aria-label", "Show password");
    toggle.setAttribute("aria-pressed", "false");
    toggle.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z"></path><circle cx="12" cy="12" r="3"></circle></svg>`;
    toggle.addEventListener("click", () => {
        const isVisible = input.type === "text";
        input.type = isVisible ? "password" : "text";
        toggle.setAttribute("aria-label", isVisible ? "Show password" : "Hide password");
        toggle.setAttribute("aria-pressed", String(!isVisible));
        toggle.innerHTML = isVisible
            ? `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z"></path><circle cx="12" cy="12" r="3"></circle></svg>`
            : `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18"></path><path d="M10.6 5.2A10.7 10.7 0 0 1 12 5c6.4 0 10 7 10 7a14.8 14.8 0 0 1-3.1 3.8M6.2 6.2C3.5 8 2 12 2 12s3.6 7 10 7a10.7 10.7 0 0 0 3.1-.5"></path><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"></path></svg>`;
    });
    input.form?.addEventListener("reset", () => {
        input.type = "password";
        toggle.setAttribute("aria-label", "Show password");
        toggle.setAttribute("aria-pressed", "false");
        toggle.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z"></path><circle cx="12" cy="12" r="3"></circle></svg>`;
    });
    wrapper.appendChild(toggle);
}

document.querySelectorAll('input[type="password"]').forEach(addPasswordVisibilityToggle);

let loginMessageAction = null;
let loginMessageLinkAction = null;

function hideResetEmailField() {
    const field = document.getElementById("resetEmailField");
    const input = document.getElementById("resetEmail");
    if (field) field.style.display = "none";
    if (input) {
        input.required = false;
        setFieldFeedback(input, "");
    }
}

function hideAccountDeletionPasswordField() {
    const field = document.getElementById("accountDeletionPasswordField");
    const input = document.getElementById("accountDeletionPassword");
    const toggle = document.getElementById("accountDeletionPasswordToggle");
    if (field) {
        field.hidden = true;
        field.style.display = "none";
    }
    if (input) {
        input.value = "";
        input.readOnly = true;
        input.style.webkitTextSecurity = "disc";
        input.autocomplete = "new-password";
    }
    if (toggle) {
        toggle.hidden = true;
        toggle.style.display = "none";
        toggle.setAttribute("aria-label", "Show password");
        toggle.setAttribute("aria-pressed", "false");
    }
}

function showActionConfirmationMessage(messageText, titleText) {
    const modal = document.getElementById("actionConfirmationModal");
    const title = document.getElementById("actionConfirmationTitle");
    const message = document.getElementById("actionConfirmationMessage");
    const inputField = document.getElementById("actionConfirmationInputField");
    const cancel = document.getElementById("actionConfirmationCancel");
    const confirmButton = document.getElementById("actionConfirmationConfirm");
    if (!modal || !title || !message || !cancel || !confirmButton) {
        console.error("Unable to display message because the styled dialog is unavailable:", messageText);
        return;
    }

    hideAccountDeletionPasswordField();
    title.textContent = titleText;
    message.textContent = messageText;
    if (inputField) inputField.style.display = "none";
    cancel.style.display = "none";
    confirmButton.textContent = "OK";
    modal.style.display = "flex";

    const finish = () => {
        confirmButton.removeEventListener("click", onConfirm);
        modal.removeEventListener("click", onBackdrop);
        document.removeEventListener("keydown", onKeyDown);
        modal.style.display = "none";
        cancel.style.display = "";
        confirmButton.textContent = "Delete";
    };
    const onConfirm = () => finish();
    const onBackdrop = event => {
        if (event.target === modal) finish();
    };
    const onKeyDown = event => {
        if (event.key === "Escape") finish();
    };
    confirmButton.addEventListener("click", onConfirm);
    modal.addEventListener("click", onBackdrop);
    document.addEventListener("keydown", onKeyDown);
    confirmButton.focus();
}

function showMessage(message, title = "Notice") {
    const modal = document.getElementById("loginMessageModal");
    const text = document.getElementById("loginMessageText");
    const titleEl = document.getElementById("loginMessageTitle");
    if (modal && text) {
        loginMessageAction = null;
        loginMessageLinkAction = null;
        document.getElementById("loginMessageActionLink").hidden = true;
        titleEl.textContent = title;
        text.textContent = message;
        hideResetEmailField();
        document.getElementById("loginMessageCancel").style.display = "none";
        modal.style.display = "flex";
        const submit = document.getElementById("loginMessageSubmit");
        if (submit) submit.textContent = "OK";
        return;
    }
    showActionConfirmationMessage(message, title);
}

function showFeedbackToast(message, isError = false) {
    let toast = document.getElementById("feedbackToast");
    if (!toast) {
        toast = document.createElement("div");
        toast.id = "feedbackToast";
        toast.className = "feedback-toast";
        document.body.append(toast);
    }

    toast.classList.toggle("is-error", isError);
    toast.setAttribute("role", isError ? "alert" : "status");
    toast.setAttribute("aria-live", isError ? "assertive" : "polite");
    window.clearTimeout(feedbackToastTimer);
    toast.textContent = message;
    toast.classList.add("is-visible");
    feedbackToastTimer = window.setTimeout(() => {
        toast.classList.remove("is-visible");
    }, isError ? 6000 : 3500);
}

function showSuccessToast(message) {
    showFeedbackToast(message);
}

function showErrorToast(message) {
    showFeedbackToast(message, true);
}

function setReportFeedback(actionButton, message) {
    const card = actionButton.closest(".item-card");
    if (!card) return;
    let feedback = card.querySelector(".report-submit-feedback");
    if (!feedback) {
        feedback = document.createElement("p");
        feedback.className = "report-submit-feedback";
        feedback.setAttribute("role", "status");
        feedback.setAttribute("aria-live", "polite");
        card.append(feedback);
    }
    feedback.textContent = message;
}

function clearReportFeedback(actionButton) {
    const card = actionButton.closest(".item-card");
    card?.querySelectorAll(".report-submit-feedback").forEach(feedback => feedback.remove());
}

function showMessageWithActionLink(message, title, linkLabel, action) {
    showMessage(message, title);
    const link = document.getElementById("loginMessageActionLink");
    link.textContent = linkLabel;
    link.hidden = false;
    loginMessageLinkAction = action;
}

document.getElementById("loginMessageActionLink")?.addEventListener("click", async event => {
    event.preventDefault();
    if (!loginMessageLinkAction) return;
    const action = loginMessageLinkAction;
    const link = event.currentTarget;
    link.disabled = true;
    try {
        await action();
    } catch (error) {
        showMessage(error instanceof Error ? error.message : "Unable to resend the confirmation email.", "Unable to resend confirmation");
    } finally {
        link.disabled = false;
    }
});

function requestActionConfirmation(titleText, messageText, actionLabel = "Confirm") {
    const modal = document.getElementById("actionConfirmationModal");
    if (!modal) throw new Error("The styled confirmation dialog is unavailable.");
    const title = document.getElementById("actionConfirmationTitle");
    const message = document.getElementById("actionConfirmationMessage");
    const inputField = document.getElementById("actionConfirmationInputField");
    const cancel = document.getElementById("actionConfirmationCancel");
    const confirmButton = document.getElementById("actionConfirmationConfirm");
    hideAccountDeletionPasswordField();
    title.textContent = titleText;
    message.textContent = messageText;
    if (inputField) inputField.style.display = "none";
    confirmButton.textContent = actionLabel;
    modal.style.display = "flex";

    return new Promise(resolve => {
        const finish = confirmed => {
            cancel.removeEventListener("click", onCancel);
            confirmButton.removeEventListener("click", onConfirm);
            modal.removeEventListener("click", onBackdrop);
            document.removeEventListener("keydown", onKeyDown);
            modal.style.display = "none";
            confirmButton.textContent = "Delete";
            resolve(confirmed);
        };
        const onCancel = () => finish(false);
        const onConfirm = () => finish(true);
        const onBackdrop = event => {
            if (event.target === modal) finish(false);
        };
        const onKeyDown = event => {
            if (event.key === "Escape") finish(false);
        };
        cancel.addEventListener("click", onCancel);
        confirmButton.addEventListener("click", onConfirm);
        modal.addEventListener("click", onBackdrop);
        document.addEventListener("keydown", onKeyDown);
        confirmButton.focus();
    });
}

function requestAccountDeletionDetails(email, userId) {
    const modal = document.getElementById("actionConfirmationModal");
    const field = document.getElementById("actionConfirmationInputField");
    const input = document.getElementById("actionConfirmationInput");
    const passwordField = document.getElementById("accountDeletionPasswordField");
    const passwordInput = document.getElementById("accountDeletionPassword");
    const passwordToggle = document.getElementById("accountDeletionPasswordToggle");
    const title = document.getElementById("actionConfirmationTitle");
    const message = document.getElementById("actionConfirmationMessage");
    const errorText = document.getElementById("actionConfirmationInputError");
    const cancel = document.getElementById("actionConfirmationCancel");
    const confirmButton = document.getElementById("actionConfirmationConfirm");
    const reasonLabel = field?.querySelector("label");
    if (!modal || !field || !input || !passwordField || !passwordInput || !passwordToggle ||
        !title || !message || !errorText || !cancel || !confirmButton || !reasonLabel) {
        throw new Error("The account deletion request dialog is unavailable.");
    }
    if (!email) {
        showMessage("This account has no email address to verify.", "Unable to verify password");
        return Promise.resolve(null);
    }

    const originalMaxLength = input.getAttribute("maxlength");
    let stage = "reason";
    let reason = "";
    let password = "";
    let verifyingPassword = false;
    let finished = false;

    title.textContent = "Request account deletion";
    message.textContent = "Please tell us why you are requesting account deletion.";
    field.style.display = "block";
    reasonLabel.textContent = "Reason for request";
    reasonLabel.style.display = "";
    input.style.display = "";
    errorText.textContent = "";
    input.type = "text";
    input.maxLength = 1000;
    input.autocomplete = "off";
    input.value = "";
    hideAccountDeletionPasswordField();
    confirmButton.textContent = "Next";
    confirmButton.disabled = false;
    cancel.disabled = false;
    modal.style.display = "flex";
    input.focus();

    return new Promise(resolve => {
        const finish = value => {
            if (finished) return;
            finished = true;
            cancel.removeEventListener("click", onCancel);
            confirmButton.removeEventListener("click", onConfirm);
            modal.removeEventListener("click", onBackdrop);
            document.removeEventListener("keydown", onKeyDown);
            passwordInput.removeEventListener("pointerdown", onPasswordPointerDown);
            passwordInput.removeEventListener("keydown", onPasswordKeyDown);
            passwordToggle.removeEventListener("click", onPasswordToggle);
            modal.style.display = "none";
            field.style.display = "none";
            input.value = "";
            input.style.display = "";
            if (originalMaxLength === null) input.removeAttribute("maxlength");
            else input.setAttribute("maxlength", originalMaxLength);
            reasonLabel.style.display = "";
            hideAccountDeletionPasswordField();
            passwordToggle.setAttribute("aria-label", "Show password");
            passwordToggle.setAttribute("aria-pressed", "false");
            passwordToggle.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z"></path><circle cx="12" cy="12" r="3"></circle></svg>`;
            confirmButton.textContent = "Delete";
            confirmButton.disabled = false;
            cancel.disabled = false;
            resolve(value);
        };
        const onCancel = () => finish(null);
        const onConfirm = async () => {
            if (stage === "reason") {
                reason = input.value.trim();
                if (!reason) {
                    errorText.textContent = "Reason for request cannot be empty.";
                    input.focus();
                    return;
                }
                stage = "consequences";
                title.textContent = "Before you submit";
                message.textContent = "If an admin approves your request:\n1. You will no longer be able to sign in or restore this account.\n2. Your posts, comments, and replies will remain in their original places, but their text and photos will be removed and replaced with a gray notice.\n3. Pending requests and claims will be canceled, and uploaded files will be removed.\n4. Only the admin can review your reason.\n\nYour account remains active while the request is pending.";
                field.style.display = "none";
                errorText.textContent = "";
                confirmButton.textContent = "Proceed";
                confirmButton.focus();
                return;
            }
            if (stage === "consequences") {
                stage = "password";
                title.textContent = "Verify your password";
                message.textContent = "Enter your current password to continue.";
                field.style.display = "block";
                reasonLabel.style.display = "none";
                input.style.display = "none";
                passwordField.hidden = false;
                passwordField.style.display = "";
                passwordToggle.hidden = false;
                passwordToggle.style.display = "";
                passwordInput.value = "";
                passwordInput.readOnly = true;
                passwordInput.style.webkitTextSecurity = "disc";
                passwordToggle.setAttribute("aria-label", "Show password");
                passwordToggle.setAttribute("aria-pressed", "false");
                passwordToggle.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z"></path><circle cx="12" cy="12" r="3"></circle></svg>`;
                confirmButton.textContent = "Verify";
                errorText.textContent = "";
                passwordInput.focus();
                return;
            }

            if (stage === "password") {
                password = passwordInput.value;
                if (!password) {
                    errorText.textContent = "Current password cannot be empty.";
                    passwordInput.focus();
                    return;
                }

                verifyingPassword = true;
                cancel.disabled = true;
                confirmButton.disabled = true;
                try {
                    const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
                    if (error) {
                        errorText.textContent = error.code === "invalid_credentials" ||
                            /invalid login credentials/i.test(error.message)
                            ? "The password you entered is incorrect."
                            : error.message || "Unable to verify your password. Please try again.";
                        passwordInput.focus();
                        return;
                    }
                    if (data?.user?.id !== userId) {
                        errorText.textContent = "Password verification did not match the signed-in account.";
                        passwordInput.focus();
                        return;
                    }
                    hideAccountDeletionPasswordField();
                    stage = "final-confirmation";
                    title.textContent = "Submit deletion request";
                    message.textContent = "This sends your reason to the admin for review. Your account will not be deleted unless the request is approved.";
                    field.style.display = "none";
                    confirmButton.textContent = "Request account deletion";
                    confirmButton.focus();
                } catch (error) {
                    errorText.textContent = error instanceof Error
                        ? `Unable to verify your password: ${error.message}`
                        : "Unable to verify your password. Please try again.";
                    passwordInput.focus();
                } finally {
                    verifyingPassword = false;
                    if (!finished) {
                        cancel.disabled = false;
                        confirmButton.disabled = false;
                    }
                }
                return;
            }

            if (stage === "final-confirmation") {
                finish({ reason, password });
            }
        };
        const onBackdrop = event => {
            if (!verifyingPassword && event.target === modal) finish(null);
        };
        const onPasswordPointerDown = () => {
            passwordInput.readOnly = false;
        };
        const onPasswordKeyDown = event => {
            if (event.key.length === 1 || event.key === "Backspace" || event.key === "Delete") {
                passwordInput.readOnly = false;
            }
        };
        const onPasswordToggle = () => {
            const isVisible = passwordInput.style.webkitTextSecurity === "none";
            passwordInput.style.webkitTextSecurity = isVisible ? "disc" : "none";
            passwordToggle.setAttribute("aria-label", isVisible ? "Show password" : "Hide password");
            passwordToggle.setAttribute("aria-pressed", String(!isVisible));
            passwordToggle.innerHTML = isVisible
                ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z"></path><circle cx="12" cy="12" r="3"></circle></svg>`
                : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18"></path><path d="M10.6 5.2A10.7 10.7 0 0 1 12 5c6.4 0 10 7 10 7a14.8 14.8 0 0 1-3.1 3.8M6.2 6.2C3.5 8 2 12 2 12s3.6 7 10 7a10.7 10.7 0 0 0 3.1-.5"></path><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"></path></svg>`;
        };
        const onKeyDown = event => {
            if (!verifyingPassword && event.key === "Escape") finish(null);
        };
        cancel.addEventListener("click", onCancel);
        confirmButton.addEventListener("click", onConfirm);
        modal.addEventListener("click", onBackdrop);
        document.addEventListener("keydown", onKeyDown);
        passwordInput.addEventListener("pointerdown", onPasswordPointerDown);
        passwordInput.addEventListener("keydown", onPasswordKeyDown);
        passwordToggle.addEventListener("click", onPasswordToggle);
    });
}

function requestTextInput(titleText, messageText, fieldLabel, actionLabel = "Submit", initialValue = "", inputType = "text", maxLength = null) {
    const modal = document.getElementById("actionConfirmationModal");
    const field = document.getElementById("actionConfirmationInputField");
    const input = document.getElementById("actionConfirmationInput");
    if (!modal || !field || !input) throw new Error("The styled text input dialog is unavailable.");
    const title = document.getElementById("actionConfirmationTitle");
    const message = document.getElementById("actionConfirmationMessage");
    const errorText = document.getElementById("actionConfirmationInputError");
    const cancel = document.getElementById("actionConfirmationCancel");
    const confirmButton = document.getElementById("actionConfirmationConfirm");
    const toggle = field.querySelector(".password-visibility-toggle");
    const originalType = input.type;
    const originalMaxLength = input.getAttribute("maxlength");
    hideAccountDeletionPasswordField();
    const originalToggleHidden = toggle?.hidden ?? false;
    const originalToggleDisplay = toggle?.style.display || "";
    title.textContent = titleText;
    message.textContent = messageText;
    field.style.display = "block";
    field.querySelector("label").textContent = fieldLabel;
    errorText.textContent = "";
    input.type = inputType;
    if (maxLength !== null) input.maxLength = maxLength;
    input.autocomplete = inputType === "password" ? "current-password" : "off";
    input.value = initialValue;
    if (toggle) {
        toggle.hidden = inputType !== "password";
        toggle.style.display = inputType === "password" ? originalToggleDisplay : "none";
    }
    confirmButton.textContent = actionLabel;
    modal.style.display = "flex";
    input.focus();

    return new Promise(resolve => {
        const finish = value => {
            cancel.removeEventListener("click", onCancel);
            confirmButton.removeEventListener("click", onConfirm);
            modal.removeEventListener("click", onBackdrop);
            document.removeEventListener("keydown", onKeyDown);
            modal.style.display = "none";
            hideAccountDeletionPasswordField();
            field.style.display = "none";
            input.value = "";
            input.type = originalType;
            if (originalMaxLength === null) input.removeAttribute("maxlength");
            else input.setAttribute("maxlength", originalMaxLength);
            if (toggle) {
                toggle.hidden = originalToggleHidden;
                toggle.style.display = originalToggleDisplay;
                toggle.setAttribute("aria-label", "Show password");
                toggle.setAttribute("aria-pressed", "false");
                toggle.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z"></path><circle cx="12" cy="12" r="3"></circle></svg>`;
            }
            confirmButton.textContent = "Delete";
            resolve(value);
        };
        const onCancel = () => finish(null);
        const onConfirm = () => {
            if (!input.value.trim()) {
                errorText.textContent = `${fieldLabel} cannot be empty.`;
                input.focus();
                return;
            }
            finish(inputType === "password" ? input.value : input.value.trim());
        };
        const onBackdrop = event => {
            if (event.target === modal) finish(null);
        };
        const onKeyDown = event => {
            if (event.key === "Escape") finish(null);
        };
        cancel.addEventListener("click", onCancel);
        confirmButton.addEventListener("click", onConfirm);
        modal.addEventListener("click", onBackdrop);
        document.addEventListener("keydown", onKeyDown);
    });
}

document.getElementById("loginMessageForm")?.addEventListener("submit", async event => {
    event.preventDefault();
    if (loginMessageAction) {
        const action = loginMessageAction;
        loginMessageAction = null;
        const submit = document.getElementById("loginMessageSubmit");
        submit.disabled = true;
        try {
            await action();
        } finally {
            submit.disabled = false;
        }
        return;
    }
    document.getElementById("loginMessageModal").style.display = "none";
});
document.getElementById("loginMessageCancel")?.addEventListener("click", () => {
    loginMessageAction = null;
    hideResetEmailField();
    document.getElementById("loginMessageModal").style.display = "none";
});
document.getElementById("loginMessageModal")?.addEventListener("click", event => {
    if (event.target.id === "loginMessageModal") {
        loginMessageAction = null;
        hideResetEmailField();
        event.currentTarget.style.display = "none";
    }
});

function showEmailNotConfirmed(email) {
    showMessageWithActionLink(
        "Your email address has not been confirmed. Please check your email for the confirmation link.",
        "Email not verified",
        "Resend confirmation link",
        async () => {
            const { error } = await supabaseClient.auth.resend({ type: "signup", email });
            if (error) {
                showMessage(error.message, "Unable to resend confirmation");
                return;
            }
            showMessage(`A new confirmation link was sent to ${email}.`, "Confirmation email sent");
        }
    );
}

async function getSessionProfile() {
    const { data: { session } } = await supabaseClient.auth.getSession();
    if (!session) return null;
    const { data: profile, error } = await supabaseClient
        .from("profiles")
        .select("*")
        .eq("id", session.user.id)
        .maybeSingle();
    if (error) throw error;
    return { session, profile };
}

async function requireAuth(requiredPage) {
    const state = await getSessionProfile();
    if (!state) {
        window.location.href = "index.html";
        return null;
    }
    if (state.profile?.deleted_at) {
        await supabaseClient.auth.signOut();
        window.location.href = "index.html?accountDeleted=1";
        return null;
    }
    const { data: adminRows } = await supabaseClient
        .from("admin_users")
        .select("user_id")
        .eq("user_id", state.session.user.id)
        .limit(1);
    state.isAdmin = Boolean(adminRows?.length);
    if (requiredPage === "admin" && !state.isAdmin) {
        window.location.href = "dashboard.html";
        return null;
    }
    if (requiredPage === "dashboard" && state.isAdmin) {
        window.location.href = "admin.html";
        return null;
    }
    return state;
}

async function logout() {
    const confirmed = await requestActionConfirmation(
        "Log out",
        "Are you sure you want to log out?",
        "Log Out"
    );
    if (!confirmed) return;

    const { error } = await supabaseClient.auth.signOut();
    if (error) {
        showMessage(error.message, "Unable to log out");
        return;
    }
    window.location.href = "index.html";
}

if (document.body.classList.contains("login-page")) {
    const loginBox = document.getElementById("loginBoxSection");
    const registerBox = document.getElementById("registerBoxSection");
    const regRoleSelect = document.getElementById("regRole");
    const regUsernameLabel = document.getElementById("usernameLabel");
    const regUsernameInput = document.getElementById("regUsername");
    const regProgramLabel = document.getElementById("regProgramLabel");
    const regProgramInput = document.getElementById("regProgram");
    const regYearLevelSelect = document.getElementById("regYearLevel");
    const regFullNameInput = document.getElementById("regFullname");
    const regEmailInput = document.getElementById("regEmail");
    const regPasswordInput = document.getElementById("regPassword");
    const regRepeatPasswordInput = document.getElementById("regRepeatPassword");
    const registrationTouchedFields = new WeakSet();

    function setRegistrationFeedback(input, message = "") {
        const feedback = document.getElementById(`${input.id}Feedback`);
        const group = input.closest(".login-form-group");
        const isInvalid = Boolean(message);
        const neutralMessage = input === regUsernameInput
            ? regRoleSelect.value === "Student"
                ? "Student ID must be exactly 8 digits."
                : "Username must be 8-15 letters or numbers."
            : input === regPasswordInput
                ? "Use at least 8 characters."
                : "";
        feedback.textContent = message || neutralMessage;
        feedback.classList.toggle("is-error", isInvalid);
        group.classList.toggle("field-invalid", isInvalid);
        if (isInvalid) input.setAttribute("aria-invalid", "true");
        else input.removeAttribute("aria-invalid");
    }

    function getRegistrationFieldError(input) {
        const value = input.value.trim();
        if (input === regRoleSelect) {
            return value ? "" : "Choose your role.";
        }
        if (input === regUsernameInput) {
            if (!value) {
                return regRoleSelect.value === "Student"
                    ? "Student ID must be exactly 8 digits."
                    : "Username must be 8-15 letters or numbers.";
            }
            if (value.toLowerCase() === "admin") return "This username is reserved.";
            if (regRoleSelect.value === "Student") {
                return /^\d{8}$/.test(value) ? "" : "Student ID must be exactly 8 digits.";
            }
            return /^[a-zA-Z0-9]{8,15}$/.test(value) ? "" : "Use 8-15 letters or numbers.";
        }
        if (input === regFullNameInput) return value ? "" : "Enter your full name.";
        if (input === regEmailInput) {
            if (!value) return "Enter your email address.";
            return input.validity.typeMismatch ? "Enter a valid email address." : "";
        }
        if (input === regProgramInput) return value ? "" : "Enter your program or designation.";
        if (input === regYearLevelSelect) {
            return regRoleSelect.value === "Student" && value === "N/A"
                ? "Choose your year level."
                : "";
        }
        if (input === regPasswordInput) {
            if (!input.value) return "Enter a password.";
            return input.value.length >= 8 ? "" : "Password must be at least 8 characters.";
        }
        if (input === regRepeatPasswordInput) {
            if (!input.value) return "Repeat your password.";
            return input.value === regPasswordInput.value ? "" : "Passwords do not match.";
        }
        return "";
    }

    function validateRegistrationField(input, force = false) {
        const error = getRegistrationFieldError(input);
        if (force || registrationTouchedFields.has(input)) setRegistrationFeedback(input, error);
        return !error;
    }

    let usernameAvailabilityCheckId = 0;
    async function validateRegistrationUsernameAvailability() {
        const username = regUsernameInput.value.trim();
        if (getRegistrationFieldError(regUsernameInput)) return false;
        const checkId = ++usernameAvailabilityCheckId;
        const { data: isAvailable, error } = await supabaseClient.rpc(
            "is_username_available",
            { p_username: username }
        );
        if (checkId !== usernameAvailabilityCheckId || username !== regUsernameInput.value.trim()) {
            return false;
        }
        if (error) {
            console.error("Unable to check username availability:", error);
            setRegistrationFeedback(regUsernameInput, "Unable to check username availability. Please try again.");
            return false;
        }
        if (isAvailable !== true) {
            setRegistrationFeedback(regUsernameInput, "This username already exists.");
            return false;
        }
        setRegistrationFeedback(regUsernameInput);
        return true;
    }

    function updateRoleBasedFields() {
        usernameAvailabilityCheckId += 1;
        const isStudent = regRoleSelect.value === "Student";
        regUsernameLabel.textContent = isStudent
            ? "Student ID"
            : "Username";
        regUsernameInput.placeholder = isStudent ? "e.g. 20261234" : "e.g. SirChan26";
        regUsernameInput.maxLength = isStudent ? 8 : 15;
        regUsernameInput.inputMode = isStudent ? "numeric" : "text";
        regProgramLabel.textContent = isStudent ? "Program" : "Designation";
        regProgramInput.placeholder = isStudent ? "e.g. BSIT" : "e.g. Instructor / Office Staff";
        regYearLevelSelect.value = isStudent
            ? (regYearLevelSelect.value === "N/A" ? "1st yr" : regYearLevelSelect.value)
            : "N/A";
        regUsernameInput.value = "";
        registrationTouchedFields.delete(regUsernameInput);
        setRegistrationFeedback(regUsernameInput);
    }

    regRoleSelect.addEventListener("change", updateRoleBasedFields);
    updateRoleBasedFields();

    const registrationFields = [
        regRoleSelect,
        regUsernameInput,
        regFullNameInput,
        regEmailInput,
        regProgramInput,
        regYearLevelSelect,
        regPasswordInput,
        regRepeatPasswordInput
    ];
    registrationFields.forEach(input => {
        const eventName = input.tagName === "SELECT" ? "change" : "input";
        input.addEventListener(eventName, () => {
            registrationTouchedFields.add(input);
            if (input === regUsernameInput) usernameAvailabilityCheckId += 1;
            validateRegistrationField(input);
            if (input === regPasswordInput && registrationTouchedFields.has(regRepeatPasswordInput)) {
                validateRegistrationField(regRepeatPasswordInput);
            }
        });
        input.addEventListener("blur", async () => {
            registrationTouchedFields.add(input);
            if (validateRegistrationField(input) && input === regUsernameInput) {
                await validateRegistrationUsernameAvailability();
            }
        });
    });

    const loginIdentifierInput = document.getElementById("username");
    const loginPasswordInput = document.getElementById("password");
    function validateLoginField(input, showMissingError = false) {
        const hasValue = input === loginPasswordInput ? Boolean(input.value) : Boolean(input.value.trim());
        const message = !hasValue && showMissingError
            ? input === loginIdentifierInput
                ? "Enter your Username or Student ID."
                : "Enter your Password."
            : "";
        const feedback = document.getElementById(input.id === "username" ? "loginUsernameFeedback" : "loginPasswordFeedback");
        const group = input.closest(".login-form-group");
        feedback.textContent = message;
        feedback.classList.toggle("is-error", Boolean(message));
        group.classList.toggle("field-invalid", Boolean(message));
        if (message) input.setAttribute("aria-invalid", "true");
        else input.removeAttribute("aria-invalid");
        return !message;
    }
    [loginIdentifierInput, loginPasswordInput].forEach(input => {
        input.addEventListener("input", () => {
            validateLoginField(input);
        });
    });

    const resetEmailInput = document.getElementById("resetEmail");
    function validateResetEmail() {
        const message = !resetEmailInput.value.trim()
            ? "Enter your email address."
            : resetEmailInput.validity.typeMismatch
                ? "Enter a valid email address."
                : "";
        setFieldFeedback(resetEmailInput, message);
        return !message;
    }
    resetEmailInput.addEventListener("input", validateResetEmail);
    resetEmailInput.addEventListener("blur", validateResetEmail);

    const setPasswordModal = document.getElementById("setNewPasswordModal");
    const setPasswordForm = document.getElementById("setNewPasswordForm");
    const newPasswordInput = document.getElementById("newRecoveryPassword");
    const confirmPasswordInput = document.getElementById("confirmRecoveryPassword");
    const setPasswordError = document.getElementById("setNewPasswordError");
    const setPasswordSubmit = document.getElementById("setNewPasswordSubmit");
    let recoveryModeActive = false;

    function getRecoveryPasswordError(input) {
        if (input === newPasswordInput) {
            if (!input.value) return "Enter a new password.";
            return input.value.length >= 8 ? "" : "Password must be at least 8 characters.";
        }
        if (!input.value) return "Confirm your new password.";
        return input.value === newPasswordInput.value ? "" : "Passwords do not match.";
    }

    function validateRecoveryPasswordField(input) {
        const error = getRecoveryPasswordError(input);
        setFieldFeedback(input, error);
        return !error;
    }

    [newPasswordInput, confirmPasswordInput].forEach(input => {
        input.addEventListener("input", () => {
            validateRecoveryPasswordField(input);
            if (input === newPasswordInput && confirmPasswordInput.value) {
                validateRecoveryPasswordField(confirmPasswordInput);
            }
        });
        input.addEventListener("blur", () => validateRecoveryPasswordField(input));
    });

    function clearAuthUrl() {
        if (window.location.hash || initialAuthQueryParams.has("code")) {
            window.history.replaceState(
                null,
                document.title,
                `${window.location.pathname}${initialAuthQueryParams.has("code") ? "" : window.location.search}`
            );
        }
    }

    function openSetPasswordView() {
        recoveryModeActive = true;
        loginBox.style.display = "none";
        registerBox.style.display = "none";
        setPasswordModal.style.display = "flex";
        setPasswordError.textContent = "";
        newPasswordInput.value = "";
        confirmPasswordInput.value = "";
        setFieldFeedback(newPasswordInput, "");
        setFieldFeedback(confirmPasswordInput, "");
        newPasswordInput.focus();
    }

    function hashRequestsPasswordRecovery() {
        const hash = window.location.hash.replace(/^#/, "");
        const params = new URLSearchParams(hash);
        return initialRecoveryLinkDetected ||
            params.get("type") === "recovery" ||
            initialAuthQueryParams.get("type") === "recovery";
    }

    let signupConfirmationHandled = false;
    function handleSignupConfirmation(session) {
        if (!initialSignupConfirmationDetected || !session || signupConfirmationHandled) return;
        signupConfirmationHandled = true;
        const email = session.user.email || "Your email";
        clearAuthUrl();
        showMessage("Your email has been confirmed. You can log in now.", "Email confirmed");
        window.setTimeout(() => {
            supabaseClient.auth.signOut().then(({ error }) => {
                if (error) console.error("Unable to end the confirmation session:", error);
            });
        }, 0);
    }

    supabaseClient.auth.onAuthStateChange((event, session) => {
        if (event === "PASSWORD_RECOVERY" || (event === "SIGNED_IN" && session && hashRequestsPasswordRecovery())) {
            openSetPasswordView();
        }
        if (event === "SIGNED_IN") handleSignupConfirmation(session);
    });

    setPasswordForm?.addEventListener("submit", async event => {
        event.preventDefault();
        const password = newPasswordInput.value;
        setPasswordError.textContent = "";
        const invalidFields = [newPasswordInput, confirmPasswordInput]
            .filter(input => !validateRecoveryPasswordField(input));
        if (invalidFields.length) {
            invalidFields[0].focus();
            return;
        }

        setPasswordSubmit.disabled = true;
        setPasswordSubmit.textContent = "Updating...";
        let error;
        try {
            const { data: { session } } = await supabaseClient.auth.getSession();
            if (!session) {
                setPasswordError.textContent = "This recovery session is not ready or has expired. Wait a moment, then request a new reset link if needed.";
                return;
            }
            ({ error } = await supabaseClient.auth.updateUser({ password }));
        } catch (requestError) {
            setPasswordError.textContent = requestError instanceof Error
                ? requestError.message
                : "Unable to update the password. Please try again.";
            return;
        } finally {
            setPasswordSubmit.disabled = false;
            setPasswordSubmit.textContent = "Update Password";
        }

        if (error) {
            setPasswordError.textContent = error.message;
            return;
        }

        clearAuthUrl();
        await supabaseClient.auth.signOut();
        recoveryModeActive = false;
        setPasswordModal.style.display = "none";
        loginBox.style.display = "block";
        registerBox.style.display = "none";
        showMessage("Your password was updated successfully. Please sign in with your new password.", "Password updated");
    });

    if (initialRecoveryLinkDetected) openSetPasswordView();
    if (initialSignupConfirmationDetected) {
        supabaseClient.auth.getSession().then(({ data: { session } }) => {
            handleSignupConfirmation(session);
        }).catch(error => {
            console.error("Unable to verify the signup confirmation session:", error);
            showMessage("We could not confirm this email link. Please request a new confirmation email.", "Email confirmation failed");
        });
    }
    document.getElementById("showRegisterBtn")?.addEventListener("click", event => {
        event.preventDefault();
        loginBox.style.display = "none";
        registerBox.style.display = "block";
        document.body.classList.add("registration-mode");
        registerBox.querySelector("input, select, button")?.focus();
    });
    document.getElementById("showLoginBtn")?.addEventListener("click", event => {
        event.preventDefault();
        registerBox.style.display = "none";
        loginBox.style.display = "block";
        document.body.classList.remove("registration-mode");
    });

    const regProfilePicInput = document.getElementById("regProfilePic");
    const regProfileAvatarPreview = document.getElementById("regProfileAvatarPreview");
    const regPhotoUploadButton = document.getElementById("regPhotoUploadButton");
    const regPhotoDeleteButton = document.getElementById("regPhotoDeleteButton");
    const regProfilePicError = document.getElementById("regProfilePicError");
    const defaultRegistrationAvatar = regProfileAvatarPreview.innerHTML;
    let registrationPhotoPreviewUrl = "";

    function clearRegistrationPhotoPreview(errorMessage = "") {
        if (registrationPhotoPreviewUrl) {
            URL.revokeObjectURL(registrationPhotoPreviewUrl);
            registrationPhotoPreviewUrl = "";
        }
        regProfilePicInput.value = "";
        regProfileAvatarPreview.innerHTML = defaultRegistrationAvatar;
        regPhotoUploadButton.hidden = false;
        regPhotoDeleteButton.hidden = true;
        regProfilePicError.textContent = errorMessage;
    }

    regPhotoUploadButton.addEventListener("click", () => regProfilePicInput.click());
    regPhotoDeleteButton.addEventListener("click", () => clearRegistrationPhotoPreview());
    regProfilePicInput.addEventListener("change", () => {
        const file = regProfilePicInput.files[0];
        regProfilePicError.textContent = "";
        if (!file) return;

        const allowedImageTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];
        if (!allowedImageTypes.includes(file.type)) {
            clearRegistrationPhotoPreview("Choose a JPG, PNG, WebP, or GIF image.");
            return;
        }
        if (file.size > 5 * 1024 * 1024) {
            clearRegistrationPhotoPreview("Choose an image smaller than 5 MB.");
            return;
        }

        if (registrationPhotoPreviewUrl) URL.revokeObjectURL(registrationPhotoPreviewUrl);
        registrationPhotoPreviewUrl = URL.createObjectURL(file);
        regProfileAvatarPreview.innerHTML = `<img src="${registrationPhotoPreviewUrl}" alt="Selected profile picture">`;
        regPhotoUploadButton.hidden = true;
        regPhotoDeleteButton.hidden = false;
    });

    document.getElementById("loginForm")?.addEventListener("submit", async event => {
        event.preventDefault();
        const valid = [loginIdentifierInput, loginPasswordInput]
            .map(input => validateLoginField(input, true));
        const firstInvalid = [loginIdentifierInput, loginPasswordInput].find((input, index) => !valid[index]);
        if (firstInvalid) {
            firstInvalid.focus();
            return;
        }
        const identifier = loginIdentifierInput.value.trim();
        const password = loginPasswordInput.value;
        const enteredEmail = identifier.includes("@");
        let email = identifier;
        if (enteredEmail) {
            const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
            if (error) {
                if (error.code === "email_not_confirmed" || /email not confirmed/i.test(error.message)) {
                    showEmailNotConfirmed(email);
                    return;
                }
                showMessage(error.message, "Login failed");
                return;
            }

            const { data: adminRows, error: adminLookupError } = await supabaseClient
                .from("admin_users")
                .select("user_id")
                .eq("user_id", data.user.id)
                .limit(1);
            if (adminLookupError) {
                const { error: signOutError } = await supabaseClient.auth.signOut();
                if (signOutError) console.error("Unable to end unverified email session:", signOutError);
                showMessage(adminLookupError.message, "Unable to verify administrator account");
                return;
            }
            if (!adminRows?.length) {
                const { error: signOutError } = await supabaseClient.auth.signOut();
                if (signOutError) {
                    console.error("Unable to end non-admin email session:", signOutError);
                    showMessage("Email sign-in is reserved for the administrator. Please sign out, then use your username or Student ID.", "Email login not allowed");
                    return;
                }
                showMessage("Only the designated administrator may log in with an email address. Please use your username or Student ID.", "Email login not allowed");
                return;
            }

            window.location.href = "admin.html";
            return;
        }

        const { data: resolvedEmail, error: lookupError } = await supabaseClient.rpc(
            "lookup_password_reset_email",
            { p_identifier: identifier }
        );
        if (lookupError) {
            showMessage(lookupError.message, "Login failed");
            return;
        }
        if (!resolvedEmail) {
            showMessage("Invalid username or password.", "Login failed");
            return;
        }
        email = resolvedEmail;

        const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
        if (error) {
            if (error.code === "email_not_confirmed" || /email not confirmed/i.test(error.message)) {
                showEmailNotConfirmed(email);
                return;
            }
            showMessage(error.message, "Login failed");
            return;
        }
        const { data: adminRows, error: adminLookupError } = await supabaseClient
            .from("admin_users")
            .select("user_id")
            .eq("user_id", data.user.id)
            .limit(1);
        if (adminLookupError) {
            const { error: signOutError } = await supabaseClient.auth.signOut();
            if (signOutError) console.error("Unable to end session after admin lookup failure:", signOutError);
            showMessage(adminLookupError.message, "Unable to verify account role");
            return;
        }
        window.location.href = adminRows?.length ? "admin.html" : "dashboard.html";
    });

    document.getElementById("registerForm")?.addEventListener("submit", async event => {
        event.preventDefault();
        const invalidFields = registrationFields.filter(input => !validateRegistrationField(input, true));
        if (invalidFields.length) {
            invalidFields[0].focus();
            return;
        }
        if (!await validateRegistrationUsernameAvailability()) {
            regUsernameInput.focus();
            return;
        }
        const role = document.getElementById("regRole").value;
        const username = document.getElementById("regUsername").value.trim();
        const fullName = document.getElementById("regFullname").value.trim();
        const email = document.getElementById("regEmail").value.trim();
        const program = document.getElementById("regProgram").value.trim();
        const yearLevel = document.getElementById("regYearLevel").value;
        const password = document.getElementById("regPassword").value;
        const profilePicture = regProfilePicInput.files[0] || null;
        const { data, error } = await supabaseClient.auth.signUp({
            email,
            password,
            options: {
                emailRedirectTo: `${window.location.origin}/index.html`,
                data: { username, full_name: fullName, role, program, year_level: yearLevel }
            }
        });
        if (error) {
            const { data: isUsernameAvailable, error: usernameAvailabilityError } = await supabaseClient.rpc(
                "is_username_available",
                { p_username: username }
            );
            if (usernameAvailabilityError) {
                console.error("Unable to recheck username availability after registration failed:", usernameAvailabilityError);
            } else if (isUsernameAvailable === false) {
                setRegistrationFeedback(regUsernameInput, "This username already exists.");
                regUsernameInput.focus();
                return;
            }
            showMessage(error.message, "Registration failed");
            return;
        }

        let registrationPhotoMessage = "";
        if (profilePicture && data.user) {
            if (data.session) {
                const { error: avatarError } = await uploadRegistrationAvatar(data.user.id, profilePicture);
                if (avatarError) {
                    console.error("Unable to upload registration profile picture:", avatarError);
                    registrationPhotoMessage = "Your account was created, but the picture could not be uploaded. You can upload it from your profile.";
                }
            } else {
                try {
                    await savePendingRegistrationAvatar(data.user.id, profilePicture);
                } catch (avatarStorageError) {
                    console.error("Unable to save registration profile picture for later upload:", avatarStorageError);
                    registrationPhotoMessage = "This browser could not save your selected picture. You can upload it from your profile after signing in.";
                }
            }
        }

        showMessage(
            `Check ${email} for the confirmation link.${registrationPhotoMessage ? ` ${registrationPhotoMessage}` : ""}`,
            "Confirm your email"
        );
        event.target.reset();
        clearRegistrationPhotoPreview();
        registrationFields.forEach(input => {
            registrationTouchedFields.delete(input);
            setRegistrationFeedback(input);
        });
        updateRoleBasedFields();
    });

    document.getElementById("forgotPasswordLink")?.addEventListener("click", async event => {
        event.preventDefault();
        const modal = document.getElementById("loginMessageModal");
        document.getElementById("loginMessageTitle").textContent = "Reset your password";
        document.getElementById("loginMessageText").textContent = "Enter the email address associated with your account. We will email you a secure password reset link.";
        const resetEmailField = document.getElementById("resetEmailField");
        resetEmailField.style.display = "block";
        resetEmailInput.required = true;
        resetEmailInput.value = "";
        setFieldFeedback(resetEmailInput, "");
        document.getElementById("loginMessageCancel").style.display = "";
        document.getElementById("loginMessageSubmit").textContent = "Send Reset Link";
        modal.style.display = "flex";
        resetEmailInput.focus();
        loginMessageAction = async () => {
            if (!validateResetEmail()) {
                resetEmailInput.focus();
                return;
            }
            const email = resetEmailInput.value.trim();
            const { error } = await supabaseClient.auth.resetPasswordForEmail(email, {
                redirectTo: `${window.location.origin}/index.html`
            });
            if (error) {
                const isRateLimited = error.status === 429 || /rate limit/i.test(error.message || "");
                showMessage(
                    isRateLimited
                        ? "The password reset email service has reached its sending limit. Please wait before requesting another link. If this keeps happening, contact the administrator."
                        : error.message,
                    "Unable to send reset link"
                );
                return;
            }
            modal.style.display = "none";
            showMessage("Password reset instructions were sent to your email.", "Check your inbox");
        };
    });

    if (initialAuthQueryParams.get("accountDeleted") === "1") {
        showMessage(
            initialAuthQueryParams.get("deletionWarning") === "1"
                ? "Your account is deleted, but some security or file cleanup steps need admin attention."
                : initialAuthQueryParams.get("signOutWarning") === "1"
                    ? "Your account has been deleted. This browser could not end the session automatically; close it and contact the admin if you remain signed in."
                    : "Your account has been deleted and cannot be restored.",
            "Account deleted"
        );
    }
}

async function loadProfilePage(state) {
    const profile = state.profile;
    if (!profile) return;
    const deletionStatus = document.getElementById("accountDeletionRequestStatus");
    const deletionButton = document.getElementById("deleteAccountBtn");
    if (deletionStatus && deletionButton) {
        const { data: deletionRequest, error: deletionRequestError } = await supabaseClient
            .from("account_deletion_requests")
            .select("id,requested_at")
            .eq("user_id", profile.id)
            .eq("status", "PENDING")
            .maybeSingle();
        if (deletionRequestError) {
            deletionStatus.textContent = "Unable to check your account deletion request status.";
            deletionButton.disabled = true;
            showMessage(deletionRequestError.message, "Unable to load deletion request");
        } else if (deletionRequest) {
            deletionStatus.textContent = "Your request is pending admin approval. Your account remains active until it is approved.";
            deletionButton.textContent = "Request Pending";
            deletionButton.disabled = true;
        } else {
            deletionStatus.textContent = "Submitting a request does not delete your account. An admin must approve it.";
            deletionButton.textContent = "Request Account Deletion";
            deletionButton.disabled = false;
        }
    }
    document.getElementById("profileFullName").value = profile.full_name || "";
    document.getElementById("profileUsername").value = profile.username || "";
    document.getElementById("profileProgram").value = profile.program || "";
    document.getElementById("profileYearLevel").value = profile.year_level || "N/A";
    document.getElementById("profileYearLevel").disabled = profile.role !== "Student";
    setFieldFeedback(document.getElementById("profileFullName"), "");
    setFieldFeedback(document.getElementById("profileUsername"), "");
    setFieldFeedback(document.getElementById("profilePicUpload"), "");
    setFieldFeedback(document.getElementById("oldPassword"), "");
    setFieldFeedback(document.getElementById("newPassword"), "");
    document.getElementById("profileProgramLabel").textContent =
        profile.role === "Student" ? "Program" : "Designation";
    const avatarUrl = profile.avatar_path
        ? supabaseClient.storage.from("avatars").getPublicUrl(profile.avatar_path).data.publicUrl
        : "";
    const avatarMarkup = avatarUrl
        ? `<img src="${escapeHtml(avatarUrl)}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:50%">`
        : `<svg class="avatar-placeholder-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="3.5"></circle><path d="M5 20c.7-3.5 3.1-5.3 7-5.3s6.3 1.8 7 5.3"></path></svg>`;
    document.getElementById("profileAvatarDisplay").innerHTML = avatarMarkup;
    document.getElementById("navAvatarContainer").innerHTML = avatarMarkup;
    document.getElementById("feedUserAvatar").innerHTML = avatarMarkup;
}

function renderPostComment(comment, comments, currentUserId, postDeleted = false) {
    const isReply = Boolean(comment.parent_comment_id);
    const parentComment = isReply
        ? comments.find(parent => parent.id === comment.parent_comment_id)
        : null;
    const authorDeleted = Boolean(comment.author?.deleted_at);
    const authorName = authorDeleted
        ? "Deleted account"
        : comment.author?.full_name || comment.author?.username || "User";
    const parentAuthorName = parentComment?.author?.deleted_at
        ? "Deleted account"
        : parentComment?.author?.full_name || parentComment?.author?.username;
    const avatarUrl = !authorDeleted && comment.author?.avatar_path
        ? supabaseClient.storage.from("avatars").getPublicUrl(comment.author.avatar_path).data.publicUrl
        : "";
    const avatarMarkup = avatarUrl
        ? `<img class="comment-avatar-image" src="${escapeHtml(avatarUrl)}" alt="">`
        : `<svg class="avatar-placeholder-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="3.5"></circle><path d="M5 20c.7-3.5 3.1-5.3 7-5.3s6.3 1.8 7 5.3"></path></svg>`;
    const isOwner = !authorDeleted && comment.author_id === currentUserId;
    const replies = comments.filter(reply => reply.parent_comment_id === comment.id);
    const showAllReplies = expandedCommentReplies.has(comment.id);
    const visibleReplies = showAllReplies ? replies : replies.slice(0, 3);
    const repliesToggle = replies.length > 3
        ? `<button type="button" class="comment-replies-toggle" data-action="toggle-replies" aria-expanded="${showAllReplies}">${showAllReplies
            ? "See less"
            : `View ${replies.length - 3} more ${replies.length - 3 === 1 ? "reply" : "replies"}`}</button>`
        : "";
    const deletedText = comment.parent_comment_id
        ? "This reply was deleted because the account no longer exists."
        : "This comment was deleted because the account no longer exists.";
    return `
      <article class="comment-item-card${isReply ? " comment-reply-card" : ""}" data-comment-id="${escapeHtml(comment.id)}">
        <div class="comment-thread-item">
          <div class="comment-author-avatar">${avatarMarkup}</div>
          <div class="comment-content">
            <div class="comment-heading">
              <div class="comment-author-meta">
                <div class="comment-author-name-row">
                  <strong class="comment-author-name">${escapeHtml(authorName)}</strong>
                  ${renderRoleBadge(comment.author?.role, authorDeleted)}
                </div>
                <time class="comment-time-label" title="${escapeHtml(new Date(comment.created_at).toLocaleString())}">${escapeHtml(formatTimeAgo(comment.created_at))}</time>
              </div>
              ${postDeleted ? "" : `<div class="comment-actions">
                ${authorDeleted ? "" : isOwner
                    ? `<button type="button" class="icon-action-btn comment-action-btn delete-icon-btn" data-action="delete-comment" aria-label="Delete comment" title="Delete comment">${renderActionIcon("delete")}</button>`
                    : `<button type="button" class="icon-action-btn comment-action-btn report-icon-btn" data-action="report-comment" aria-label="Report comment" title="Report comment">${renderActionIcon("report")}</button>`}
                <button type="button" class="icon-action-btn comment-action-btn reply-icon-btn" data-action="reply-comment" aria-label="Reply" title="Reply" aria-expanded="false">${renderActionIcon("reply")}</button>
              </div>`}
            </div>
            ${isReply && parentAuthorName ? `<span class="comment-reply-context">Replying to ${escapeHtml(parentAuthorName)}</span>` : ""}
            <p class="comment-text${authorDeleted ? " deleted-content-placeholder" : ""}">${escapeHtml(authorDeleted ? deletedText : comment.text)}</p>
            ${postDeleted ? "" : `<div class="comment-reply-form" data-reply-form hidden>
              <input type="text" data-reply-input maxlength="5000" placeholder="Write a reply..." class="profile-input-field">
              <button type="button" class="primary-button comment-send-button" data-action="send-reply" aria-label="Send reply" title="Send reply">${renderActionIcon("send")}</button>
              <small class="comment-post-status" data-post-status role="status" aria-live="polite" hidden></small>
            </div>`}
            ${replies.length ? `<div class="comment-replies">${visibleReplies.map(reply => renderPostComment(reply, comments, currentUserId, postDeleted)).join("")}
              ${repliesToggle}</div>` : ""}
          </div>
        </div>
      </article>`;
}

async function loadPosts(state) {
    const container = document.getElementById("itemsContainer");
    if (!container) return;
    const filter = document.querySelector(".filter-pill.active")?.dataset.filter || "ALL";
    let query = supabaseClient
        .from("lost_found_posts")
        .select("*, owner:profiles(id,username,full_name,avatar_path,role,deleted_at), comments:post_comments(*,author:profiles(id,username,full_name,avatar_path,role,deleted_at)), photos:post_photos(*)")
        .order("created_at", { ascending: false });
    if (filter !== "ALL") query = query.eq("status", filter);
    const { data: posts, error } = await query;
    if (error) {
        container.innerHTML = `<p>${escapeHtml(error.message)}</p>`;
        return;
    }
    const search = document.getElementById("searchInput")?.value.trim().toLowerCase() || "";
    postPhotoUrls = new Map();
    const shown = posts.filter(post =>
        !search || [post.name, post.location, post.description, post.post_type]
            .some(value => String(value || "").toLowerCase().includes(search))
    );
    shown.sort((a, b) => {
        if (currentFeedSort === "most") return (b.comments?.length || 0) - (a.comments?.length || 0);
        if (currentFeedSort === "least") return (a.comments?.length || 0) - (b.comments?.length || 0);
        const order = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
        return currentFeedSort === "oldest" ? order : -order;
    });
    container.innerHTML = shown.length ? shown.map(post => {
        const ownerId = post.owner_id;
        const ownerDeleted = Boolean(post.owner?.deleted_at);
        const ownerName = ownerDeleted
            ? "Deleted account"
            : post.owner?.full_name || post.owner?.username || "User";
        const ownerAvatarUrl = !ownerDeleted && post.owner?.avatar_path
            ? supabaseClient.storage.from("avatars").getPublicUrl(post.owner.avatar_path).data.publicUrl
            : "";
        const ownerAvatarMarkup = ownerAvatarUrl
            ? `<img src="${escapeHtml(ownerAvatarUrl)}" alt="">`
            : `<svg class="avatar-placeholder-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="3.5"></circle><path d="M5 20c.7-3.5 3.1-5.3 7-5.3s6.3 1.8 7 5.3"></path></svg>`;
        const statusClass = ownerDeleted || post.status === "RESOLVED" ? "badge-resolved" : "badge-active";
        const statusLabel = ownerDeleted ? "Deleted" : post.status;
        const canToggleStatus = !ownerDeleted && ownerId === state.session.user.id;
        const statusMarkup = canToggleStatus
            ? `<button type="button" class="status-badge status-badge-button ${statusClass}" data-action="toggle-post" aria-label="${post.status === "ACTIVE" ? "Resolve post" : "Reopen post"}" title="${post.status === "ACTIVE" ? "Mark as resolved" : "Reopen post"}">${escapeHtml(statusLabel)}</button>`
            : `<span class="status-badge ${statusClass}">${escapeHtml(statusLabel)}</span>`;
        const photos = (ownerDeleted ? [] : post.photos || [])
            .slice()
            .sort((a, b) => a.sort_order - b.sort_order)
            .map(photo => supabaseClient.storage.from("post-photos").getPublicUrl(photo.storage_path).data.publicUrl);
        postPhotoUrls.set(post.id, photos);
        const comments = post.comments || [];
        const topLevelComments = comments.filter(comment => !comment.parent_comment_id);
        const showAllComments = expandedPostComments.has(post.id);
        const showComments = openPostComments.has(post.id);
        const visibleComments = showAllComments ? topLevelComments : topLevelComments.slice(0, 5);
        const commentsToggle = topLevelComments.length > 5
            ? `<button type="button" class="comments-more-toggle" data-action="toggle-post-comments" aria-expanded="${showAllComments}">${showAllComments ? "See less" : "See more"}</button>`
            : "";
        return `
        <article class="item-card" data-post-id="${post.id}">
          <div class="item-card-top-header">
            <div class="item-author-area">
              <div class="feed-author-avatar">${ownerAvatarMarkup}</div>
              <div class="item-author-details">
                <div class="author-name-row">
                  <h4>${escapeHtml(ownerName)}</h4>
                  ${renderRoleBadge(post.owner?.role, ownerDeleted)}
                </div>
                <span class="post-date-meta">
                  ${escapeHtml(new Date(post.created_at).toLocaleString())}
                  ${post.edit_count > 0 ? `<span class="post-edited-label">Edited</span>` : ""}
                </span>
              </div>
            </div>
            ${statusMarkup}
          </div>
          ${ownerDeleted
        ? `<p class="deleted-content-placeholder">This post was deleted because the account no longer exists.</p>`
        : `<h3><strong>${escapeHtml(post.post_type)}:</strong> ${escapeHtml(post.name)}</h3>
          ${post.location ? `<p><strong>Location:</strong> ${escapeHtml(post.location)}</p>` : ""}
          ${post.event_date ? `<p><strong>Date lost/found:</strong> ${escapeHtml(post.event_date)}</p>` : ""}
          ${post.description ? `<p><strong>Description:</strong> ${escapeHtml(post.description)}</p>` : ""}`}
          ${photos.length ? `<div class="post-photo-gallery">${photos.map((url, index) => `
            <button type="button" class="post-photo-preview" data-action="view-photo" data-photo-index="${index}" aria-label="View photo ${index + 1} of ${photos.length}">
              <img src="${escapeHtml(url)}" alt="Photo ${index + 1} for ${escapeHtml(post.name)}">
            </button>`).join("")}</div>` : ""}
          <div class="item-card-actions">
            ${ownerDeleted ? "" : ownerId === state.session.user.id ? `
              ${post.edit_count < 1 ? `<button type="button" class="icon-action-btn edit-icon-btn" data-action="edit-post" aria-label="Edit post" title="Edit post">${renderActionIcon("edit")}</button>` : ""}
              <button type="button" class="icon-action-btn delete-icon-btn" data-action="delete-post" aria-label="Delete post" title="Delete post">${renderActionIcon("delete")}</button>` :
              `<button type="button" class="icon-action-btn report-icon-btn" data-action="report-post" aria-label="Report post" title="Report post">${renderActionIcon("report")}</button>`}
            <button type="button" class="icon-action-btn comment-toggle-btn" data-action="toggle-comments"
              aria-expanded="${showComments}" aria-controls="post-comments-${escapeHtml(post.id)}"
              aria-label="${showComments ? "Hide" : "Show"} comments (${comments.length})"
              title="${showComments ? "Hide" : "Show"} comments">
              ${renderActionIcon("comment")}<span>${comments.length}</span>
            </button>
          </div>
          <div id="post-comments-${escapeHtml(post.id)}" class="comments-section-container"${showComments ? "" : " hidden"}>
            <p class="comment-section-heading">Comments</p>
            ${visibleComments.map(comment => renderPostComment(comment, comments, state.session.user.id, ownerDeleted)).join("")}
            ${commentsToggle}
            ${ownerDeleted ? "" : `<div class="comment-input-box">
              <input type="text" data-comment-input maxlength="5000" placeholder="Write a comment..." class="profile-input-field">
              <button type="button" class="primary-button comment-send-button" data-action="add-comment" aria-label="Send comment" title="Send comment">${renderActionIcon("send")}</button>
              <small class="comment-post-status" data-post-status role="status" aria-live="polite" hidden></small>
            </div>`}
          </div>
        </article>`}).join("") :
        `<div class="no-items"><p>No posts found under this filter.</p></div>`;
}

function updateNotificationBadge(notifications) {
    const badge = document.getElementById("notifBadge");
    if (!badge) return;
    const unreadCount = notifications.filter(notification => !notification.read_at).length;
    badge.textContent = String(unreadCount);
    badge.style.display = unreadCount ? "inline-flex" : "none";
    document.getElementById("notifNavButton")?.setAttribute(
        "aria-label",
        unreadCount
            ? `Notifications, ${unreadCount} unread`
            : "Notifications"
    );
    const markAllReadButton = document.getElementById("markAllNotificationsReadButton");
    if (markAllReadButton) markAllReadButton.hidden = unreadCount === 0;
}

async function loadNotifications(state) {
    const { data, error } = await supabaseClient
        .from("notifications")
        .select("*")
        .eq("recipient_id", state.session.user.id)
        .is("read_at", null)
        .order("created_at", { ascending: false });
    if (error) {
        showMessage(error.message, "Unable to load notifications");
        return;
    }
    updateNotificationBadge(data || []);
}

function renderNotificationEntries(notifications) {
    const unreadNotifications = notifications.filter(notification => !notification.read_at);
    const readNotifications = notifications.filter(notification => Boolean(notification.read_at));
    const renderNotification = notification =>
        `<article class="notification-entry${notification.read_at ? "" : " notification-entry-unread"}"
            data-notification-id="${escapeHtml(notification.id)}"
            data-post-id="${escapeHtml(notification.post_id || "")}"
            data-comment-id="${escapeHtml(notification.comment_id || "")}"
            role="button" tabindex="0">
           <span class="notification-entry-icon" aria-hidden="true">●</span>
           <div class="notification-entry-content">
             <p>${escapeHtml(notification.message)}</p>
             <time class="notification-entry-date">${escapeHtml(new Date(notification.created_at).toLocaleString())}</time>
           </div>
         </article>`;

    if (!unreadNotifications.length && !readNotifications.length) {
        return `<p class="notifications-empty">You have no notifications yet.</p>`;
    }

    return `${unreadNotifications.length
        ? `<div class="notification-unread-divider">Unread</div>${unreadNotifications.map(renderNotification).join("")}`
        : ""}
       ${readNotifications.length
        ? `<div class="notification-unread-divider">Read</div>${readNotifications.map(renderNotification).join("")}`
        : ""}`;
}

async function initDashboard() {
    const state = await requireAuth("dashboard");
    if (!state) return;
    await restorePendingRegistrationAvatar(state);
    await loadProfilePage(state);
    await loadPosts(state);
    await loadNotifications(state);
    window.addEventListener("focus", () => {
        void loadNotifications(state);
    });

    const profileSection = document.getElementById("profileSection");
    const dashboardContent = document.getElementById("mainDashboardContent");
    const backNavButton = document.getElementById("backNavButton");
    const profileNavButton = document.getElementById("profileNavButton");
    const unsavedModal = document.getElementById("profileUnsavedChangesModal");
    const profileSuccessModal = document.getElementById("profileUpdatedSuccessModal");
    function showProfileSuccess(message, title = "Success") {
        document.getElementById("profileUpdatedSuccessTitle").textContent = title;
        document.getElementById("profileUpdatedSuccessMessage").textContent = message;
        profileSuccessModal.style.display = "flex";
    }
    document.getElementById("closeProfileUpdatedSuccess")?.addEventListener("click", () => {
        profileSuccessModal.style.display = "none";
    });
    profileSuccessModal?.addEventListener("click", event => {
        if (event.target === profileSuccessModal) profileSuccessModal.style.display = "none";
    });
    const profileFields = [
        document.getElementById("profileFullName"),
        document.getElementById("profileUsername"),
        document.getElementById("profileProgram"),
        document.getElementById("profileYearLevel")
    ];
    let profileBaseline = "";
    let pendingProfileNavigation = null;
    let profileHistoryActive = false;

    function profileValues() {
        return JSON.stringify(profileFields.map(field => field.value));
    }

    function captureProfileBaseline() {
        const values = profileFields.map(field => field.value);
        values[1] = state.profile.username || "";
        profileBaseline = JSON.stringify(values);
    }

    function restoreProfileBaseline() {
        const values = JSON.parse(profileBaseline || "[]");
        profileFields.forEach((field, index) => {
            if (values[index] !== undefined) field.value = values[index];
        });
    }

    function showDashboardView(view) {
        const hasUnsavedChanges = profileSection.style.display !== "none" && profileValues() !== profileBaseline;
        if (hasUnsavedChanges) {
            pendingProfileNavigation = view;
            unsavedModal.style.display = "flex";
            return;
        }
        const currentlyOnProfile = profileSection.style.display !== "none";
        if (view === "profile" && !currentlyOnProfile && !profileHistoryActive) {
            window.history.pushState({ dashboardView: "profile" }, "", `${window.location.pathname}${window.location.search}#profile`);
            profileHistoryActive = true;
        } else if (view === "home" && currentlyOnProfile && profileHistoryActive) {
            window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
            profileHistoryActive = false;
        }
        profileSection.style.display = view === "profile" ? "block" : "none";
        dashboardContent.style.display = view === "profile" ? "none" : "block";
        backNavButton.style.display = view === "profile" ? "inline-flex" : "none";
    }

    captureProfileBaseline();
    profileNavButton?.addEventListener("click", () => showDashboardView("profile"));
    backNavButton?.addEventListener("click", () => showDashboardView("home"));
    document.getElementById("closeProfileUnsavedChanges")?.addEventListener("click", () => {
        unsavedModal.style.display = "none";
        pendingProfileNavigation = null;
    });
    document.getElementById("discardProfileChanges")?.addEventListener("click", () => {
        restoreProfileBaseline();
        unsavedModal.style.display = "none";
        const destination = pendingProfileNavigation || "home";
        pendingProfileNavigation = null;
        showDashboardView(destination);
    });
    window.addEventListener("popstate", () => {
        if (profileSection.style.display !== "none" && window.location.hash !== "#profile") {
            showDashboardView("home");
        }
    });
    document.getElementById("logoutButton")?.addEventListener("click", logout);
    document.querySelectorAll(".filter-pill").forEach(button => button.addEventListener("click", async () => {
        document.querySelectorAll(".filter-pill").forEach(item => item.classList.remove("active"));
        button.classList.add("active");
        await loadPosts(state);
    }));
    document.getElementById("searchInput")?.addEventListener("input", () => loadPosts(state));
    const feedSortButton = document.getElementById("feedSortButton");
    const feedSortMenu = document.getElementById("feedSortMenu");
    feedSortButton?.addEventListener("click", () => {
        feedSortMenu.hidden = !feedSortMenu.hidden;
        feedSortButton.setAttribute("aria-expanded", String(!feedSortMenu.hidden));
    });
    feedSortMenu?.querySelectorAll("[data-feed-sort]").forEach(option => option.addEventListener("click", async () => {
        currentFeedSort = option.dataset.feedSort;
        feedSortMenu.querySelectorAll("[role='menuitemradio']").forEach(item =>
            item.setAttribute("aria-checked", String(item === option))
        );
        feedSortMenu.hidden = true;
        feedSortButton.setAttribute("aria-expanded", "false");
        await loadPosts(state);
    }));
    document.addEventListener("click", event => {
        if (!feedSortButton?.contains(event.target) && !feedSortMenu?.contains(event.target)) {
            if (feedSortMenu) feedSortMenu.hidden = true;
            feedSortButton?.setAttribute("aria-expanded", "false");
        }
    });

    const photoViewer = document.getElementById("photoViewer");
    const photoViewerImage = document.getElementById("photoViewerImage");
    const previousPhotoButton = document.getElementById("previousPhotoBtn");
    const nextPhotoButton = document.getElementById("nextPhotoBtn");
    const closePhotoViewerButton = document.getElementById("closePhotoViewerBtn");
    let activePhotoUrls = [];
    let activePhotoIndex = 0;
    function showPhotoViewerImage(index) {
        activePhotoIndex = index;
        photoViewerImage.src = activePhotoUrls[activePhotoIndex];
        previousPhotoButton.hidden = activePhotoUrls.length < 2;
        nextPhotoButton.hidden = activePhotoUrls.length < 2;
    }
    function closePhotoViewer() {
        photoViewer.style.display = "none";
        photoViewerImage.removeAttribute("src");
        activePhotoUrls = [];
    }
    previousPhotoButton?.addEventListener("click", () => {
        if (activePhotoUrls.length) showPhotoViewerImage((activePhotoIndex - 1 + activePhotoUrls.length) % activePhotoUrls.length);
    });
    nextPhotoButton?.addEventListener("click", () => {
        if (activePhotoUrls.length) showPhotoViewerImage((activePhotoIndex + 1) % activePhotoUrls.length);
    });
    closePhotoViewerButton?.addEventListener("click", closePhotoViewer);
    photoViewer?.addEventListener("click", event => {
        if (event.target === photoViewer) closePhotoViewer();
    });
    document.addEventListener("keydown", event => {
        if (photoViewer?.style.display !== "flex") return;
        if (event.key === "Escape") closePhotoViewer();
        if (event.key === "ArrowLeft" && activePhotoUrls.length > 1) {
            showPhotoViewerImage((activePhotoIndex - 1 + activePhotoUrls.length) % activePhotoUrls.length);
        }
        if (event.key === "ArrowRight" && activePhotoUrls.length > 1) {
            showPhotoViewerImage((activePhotoIndex + 1) % activePhotoUrls.length);
        }
    });

    const profileFullNameInput = document.getElementById("profileFullName");
    profileFullNameInput?.addEventListener("input", () => {
        setFieldFeedback(profileFullNameInput, profileFullNameInput.value.trim() ? "" : "Enter your full name.");
    });
    profileFullNameInput?.addEventListener("blur", () => {
        if (!profileFullNameInput.value.trim()) setFieldFeedback(profileFullNameInput, "Enter your full name.");
    });

    document.getElementById("saveGeneralProfileBtn")?.addEventListener("click", async () => {
        const updates = {
            full_name: profileFullNameInput.value.trim(),
            program: document.getElementById("profileProgram").value.trim(),
            year_level: document.getElementById("profileYearLevel").value
        };
        if (!updates.full_name) {
            setFieldFeedback(profileFullNameInput, "Enter your full name.");
            profileFullNameInput.focus();
            return;
        }
        setFieldFeedback(profileFullNameInput, "");
        const { error } = await supabaseClient.from("profiles").update(updates).eq("id", state.session.user.id);
        if (error) {
            showMessage(error.message, "Profile update failed");
            return;
        }
        state.profile = { ...state.profile, ...updates };
        captureProfileBaseline();
        showProfileSuccess("Profile updated successfully!");
    });

    const oldPasswordInput = document.getElementById("oldPassword");
    const newPasswordField = document.getElementById("newPassword");
    function getChangePasswordFieldError(input) {
        if (input === oldPasswordInput) return input.value ? "" : "Enter your current password.";
        if (!input.value) return "Enter a new password.";
        return input.value.length >= 8 ? "" : "Password must be at least 8 characters.";
    }
    function validateChangePasswordField(input) {
        const error = getChangePasswordFieldError(input);
        setFieldFeedback(input, error);
        return !error;
    }
    [oldPasswordInput, newPasswordField].forEach(input => {
        input.addEventListener("input", () => validateChangePasswordField(input));
        input.addEventListener("blur", () => validateChangePasswordField(input));
    });

    document.getElementById("changePasswordForm")?.addEventListener("submit", async event => {
        event.preventDefault();
        const invalidFields = [oldPasswordInput, newPasswordField]
            .filter(input => !validateChangePasswordField(input));
        if (invalidFields.length) {
            invalidFields[0].focus();
            return;
        }
        const oldPassword = oldPasswordInput.value;
        const newPassword = newPasswordField.value;
        const email = state.session.user.email;
        const verification = await supabaseClient.auth.signInWithPassword({ email, password: oldPassword });
        if (verification.error) {
            setFieldFeedback(oldPasswordInput, "Current password is incorrect.");
            oldPasswordInput.focus();
            return;
        }
        const { error } = await supabaseClient.auth.updateUser({ password: newPassword });
        if (error) {
            setFieldFeedback(newPasswordField, error.message);
            newPasswordField.focus();
            return;
        }
        showMessage("Password updated successfully!", "Success");
        event.target.reset();
        setFieldFeedback(oldPasswordInput, "");
        setFieldFeedback(newPasswordField, "");
    });

    document.getElementById("deleteAccountBtn")?.addEventListener("click", async event => {
        const deleteButton = event.currentTarget;
        let requestDetails;
        try {
            requestDetails = await requestAccountDeletionDetails(
                state.session.user.email,
                state.session.user.id
            );
        } catch (error) {
            showMessage(
                error instanceof Error ? error.message : "Unable to open the account deletion request dialog.",
                "Deletion request failed"
            );
            return;
        }
        if (!requestDetails) return;

        deleteButton.disabled = true;
        const requestStatus = document.getElementById("accountDeletionRequestStatus");
        requestStatus.textContent = "Submitting your deletion request...";
        const markRequestPending = () => {
            requestStatus.textContent =
                "Your request is pending admin approval. Your account remains active until it is approved.";
            deleteButton.textContent = "Request Pending";
            deleteButton.disabled = true;
        };
        try {
            const { data, error } = await supabaseClient.functions.invoke("admin-users", {
                body: {
                    action: "request_account_deletion",
                    reason: requestDetails.reason,
                    password: requestDetails.password
                }
            });
            if (error || data?.ok !== true) {
                const { data: existingRequest, error: existingRequestError } = await supabaseClient
                    .from("account_deletion_requests")
                    .select("id")
                    .eq("user_id", state.profile.id)
                    .eq("status", "PENDING")
                    .maybeSingle();
                if (!existingRequestError && existingRequest) {
                    markRequestPending();
                    showSuccessToast("A pending account deletion request is already on file.");
                    return;
                }
                deleteButton.disabled = false;
                requestStatus.textContent = error?.message || data?.error ||
                    "The server did not confirm that your request was saved.";
                showMessage(
                    requestStatus.textContent,
                    "Deletion request failed"
                );
                return;
            }
            markRequestPending();
            showSuccessToast(data.message || "Your account deletion request was submitted for admin review.");
        } catch (error) {
            deleteButton.disabled = false;
            requestStatus.textContent = error instanceof Error
                ? error.message
                : "An unexpected error occurred while submitting your request.";
            showMessage(
                requestStatus.textContent,
                "Deletion request failed"
            );
        }
    });

    const profileUsernameInput = document.getElementById("profileUsername");
    function getProfileUsernameError() {
        const requested = profileUsernameInput.value.trim();
        if (!requested) {
            return state.profile.role === "Student"
                ? "Student ID must be exactly 8 digits."
                : "Username must be 8-15 letters or numbers.";
        }
        if (requested.toLowerCase() === "admin") return "This username is reserved.";
        if (requested.toLowerCase() === state.profile.username.toLowerCase()) {
            return "Enter a username different from your current one.";
        }
        return state.profile.role === "Student"
            ? /^\d{8}$/.test(requested) ? "" : "Student ID must be exactly 8 digits."
            : /^[a-zA-Z0-9]{8,15}$/.test(requested) ? "" : "Username must be 8-15 letters or numbers.";
    }
    function validateProfileUsername() {
        const error = getProfileUsernameError();
        setFieldFeedback(profileUsernameInput, error);
        return !error;
    }
    profileUsernameInput?.addEventListener("input", validateProfileUsername);
    profileUsernameInput?.addEventListener("blur", validateProfileUsername);

    document.getElementById("requestUsernameBtn")?.addEventListener("click", async () => {
        const pendingRequestMessage =
            "You already have a username change request waiting for admin approval. Please wait for the review before submitting another request.";
        const { data: pendingRequest, error: pendingRequestError } = await supabaseClient
            .from("username_change_requests")
            .select("id")
            .eq("user_id", state.session.user.id)
            .eq("status", "PENDING")
            .maybeSingle();
        if (pendingRequestError) {
            console.error("Unable to check for a pending username change request", pendingRequestError);
            showMessage("We couldn't check your request right now. Please try again.", "Request status unavailable");
            return;
        }
        if (pendingRequest) {
            showMessage(pendingRequestMessage, "Request pending");
            return;
        }
        if (!validateProfileUsername()) {
            profileUsernameInput.focus();
            return;
        }
        const requested = profileUsernameInput.value.trim();
        const { error } = await supabaseClient.from("username_change_requests").insert({
            user_id: state.session.user.id,
            current_username: state.profile.username,
            requested_username: requested
        });
        if (error) {
            const isPendingRequestConflict = error.code === "23505" &&
                `${error.message || ""} ${error.details || ""}`.includes("username_request_pending_uq");
            if (isPendingRequestConflict) {
                showMessage(pendingRequestMessage, "Request pending");
                return;
            }
            console.error("Unable to submit username change request", error);
            showMessage("We couldn't submit your username change request. Please try again.", "Request not submitted");
            return;
        }
        profileUsernameInput.value = state.profile.username;
        setFieldFeedback(profileUsernameInput, "");
        captureProfileBaseline();
        showMessage("Your request is pending admin approval. We'll notify you when it's reviewed.", "Username request submitted");
    });

    document.getElementById("profilePicUpload")?.addEventListener("change", async event => {
        const file = event.target.files[0];
        if (!file) return;
        const allowedTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];
        if (!allowedTypes.includes(file.type) || file.size > 5 * 1024 * 1024) {
            event.target.value = "";
            setFieldFeedback(event.target, "Choose a JPG, PNG, WebP, or GIF image smaller than 5 MB.");
            return;
        }
        setFieldFeedback(event.target, "");
        const path = `${state.session.user.id}/avatar-${Date.now()}.${file.type === "image/jpeg" ? "jpg" : file.type.split("/")[1]}`;
        const { error: uploadError } = await supabaseClient.storage.from("avatars").upload(path, file);
        if (uploadError) {
            showMessage(uploadError.message, "Upload failed");
            event.target.value = "";
            return;
        }
        const { error } = await supabaseClient.from("profiles")
            .update({ avatar_path: path }).eq("id", state.session.user.id);
        if (error) {
            await supabaseClient.storage.from("avatars").remove([path]);
            showMessage(error.message, "Profile picture update failed");
        } else {
            const previousPath = state.profile.avatar_path;
            state.profile = { ...state.profile, avatar_path: path };
            await loadProfilePage(state);
            if (previousPath) {
                const { error: removeError } = await supabaseClient.storage.from("avatars").remove([previousPath]);
                if (removeError) console.error("Unable to remove previous profile picture:", removeError);
            }
            showProfileSuccess("Profile picture updated!");
        }
        event.target.value = "";
    });

    const profilePictureMenuButton = document.getElementById("profilePictureMenuButton");
    const profilePictureMenu = document.getElementById("profilePictureMenu");
    const profilePicUpload = document.getElementById("profilePicUpload");
    profilePictureMenuButton?.addEventListener("click", () => {
        const isOpen = profilePictureMenu.hidden;
        profilePictureMenu.hidden = !isOpen;
        profilePictureMenuButton.setAttribute("aria-expanded", String(isOpen));
    });
    document.getElementById("uploadProfilePictureOption")?.addEventListener("click", () => {
        profilePictureMenu.hidden = true;
        profilePictureMenuButton.setAttribute("aria-expanded", "false");
        profilePicUpload.click();
    });
    document.getElementById("deleteProfilePictureOption")?.addEventListener("click", async () => {
        profilePictureMenu.hidden = true;
        profilePictureMenuButton.setAttribute("aria-expanded", "false");
        if (!state.profile.avatar_path) {
            showMessage("There is no profile picture to remove.");
            return;
        }
        if (!await requestActionConfirmation("Remove profile picture", "Remove your current profile picture?", "Remove")) return;
        const oldPath = state.profile.avatar_path;
        const { error } = await supabaseClient.from("profiles")
            .update({ avatar_path: null }).eq("id", state.session.user.id);
        if (error) {
            showMessage(error.message, "Profile picture removal failed");
            return;
        }
        state.profile = { ...state.profile, avatar_path: null };
        await loadProfilePage(state);
        const { error: removeError } = await supabaseClient.storage.from("avatars").remove([oldPath]);
        if (removeError) console.error("Unable to remove deleted profile picture from storage:", removeError);
        showProfileSuccess("Profile picture removed.");
    });
    document.addEventListener("click", event => {
        if (!profilePictureMenuButton?.contains(event.target) && !profilePictureMenu?.contains(event.target)) {
            if (profilePictureMenu) profilePictureMenu.hidden = true;
            profilePictureMenuButton?.setAttribute("aria-expanded", "false");
        }
    });

    const itemForm = document.getElementById("itemForm");
    const postModal = document.getElementById("postModal");
    const postModalTitle = document.getElementById("postModalTitle");
    const publishPostButtonText = document.getElementById("publishPostButtonText");
    const editPostDisclaimer = document.getElementById("editPostDisclaimer");
    const postPhotoUploadCard = document.getElementById("postPhotoUploadCard");
    const currentPostPhotoPreview = document.getElementById("currentPostPhotoPreview");
    const postPhotoPreviewImage = document.getElementById("postPhotoPreviewImage");
    const itemPhotoInput = document.getElementById("itemPhoto");
    const itemTypeInput = document.getElementById("itemType");
    const itemNameInput = document.getElementById("itemName");
    const removePostPhotoButton = document.getElementById("removePostPhotoButton");
    let editingPostId = null;
    let editingPhotoRecords = [];
    let removeExistingPostPhoto = false;
    let selectedPostPhotoPreviewUrl = "";

    function getPostFieldError(input) {
        return input === itemTypeInput
            ? input.value ? "" : "Choose Lost or Found."
            : input.value.trim() ? "" : "Enter an item name.";
    }

    function validatePostField(input) {
        const error = getPostFieldError(input);
        setFieldFeedback(input, error);
        return !error;
    }

    itemTypeInput.addEventListener("change", () => validatePostField(itemTypeInput));
    itemTypeInput.addEventListener("blur", () => validatePostField(itemTypeInput));
    itemNameInput.addEventListener("input", () => validatePostField(itemNameInput));
    itemNameInput.addEventListener("blur", () => validatePostField(itemNameInput));

    function showPostPhotoPreview(url, isObjectUrl = false) {
        if (selectedPostPhotoPreviewUrl) URL.revokeObjectURL(selectedPostPhotoPreviewUrl);
        selectedPostPhotoPreviewUrl = isObjectUrl ? url : "";
        postPhotoPreviewImage.src = url;
        currentPostPhotoPreview.hidden = false;
        postPhotoUploadCard.hidden = true;
    }

    function clearPostPhotoPreview() {
        if (selectedPostPhotoPreviewUrl) {
            URL.revokeObjectURL(selectedPostPhotoPreviewUrl);
            selectedPostPhotoPreviewUrl = "";
        }
        postPhotoPreviewImage.removeAttribute("src");
        currentPostPhotoPreview.hidden = true;
        postPhotoUploadCard.hidden = false;
    }

    function resetPostModal() {
        itemForm.reset();
        editingPostId = null;
        editingPhotoRecords = [];
        removeExistingPostPhoto = false;
        clearPostPhotoPreview();
        setFieldFeedback(itemTypeInput, "");
        setFieldFeedback(itemNameInput, "");
        setFieldFeedback(itemPhotoInput, "");
        postModalTitle.textContent = "Create Lost / Found Post";
        publishPostButtonText.textContent = "Publish Post";
        editPostDisclaimer.hidden = true;
    }

    async function openPostEditor(postId) {
        const { data: post, error } = await supabaseClient.from("lost_found_posts")
            .select("id,post_type,name,location,event_date,description,edit_count")
            .eq("id", postId).single();
        if (error) {
            showMessage(error.message, "Unable to edit post");
            return;
        }
        const { data: photos, error: photoError } = await supabaseClient.from("post_photos")
            .select("id,storage_path,sort_order").eq("post_id", postId).order("sort_order");
        if (photoError) {
            showMessage(photoError.message, "Unable to edit post");
            return;
        }
        resetPostModal();
        editingPostId = post.id;
        editingPhotoRecords = photos || [];
        document.getElementById("itemType").value = post.post_type;
        document.getElementById("itemName").value = post.name;
        document.getElementById("location").value = post.location || "";
        document.getElementById("date").value = post.event_date || "";
        document.getElementById("description").value = post.description || "";
        postModalTitle.textContent = "Edit Lost / Found Post";
        publishPostButtonText.textContent = "Save Changes";
        editPostDisclaimer.hidden = false;
        if (editingPhotoRecords.length) {
            const { data } = supabaseClient.storage.from("post-photos").getPublicUrl(editingPhotoRecords[0].storage_path);
            showPostPhotoPreview(data.publicUrl);
        }
        postModal.style.display = "flex";
    }

    itemPhotoInput?.addEventListener("change", () => {
        const file = itemPhotoInput.files[0];
        if (!file) {
            setFieldFeedback(itemPhotoInput, "");
            return;
        }
        const allowedTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];
        if (!allowedTypes.includes(file.type) || file.size > 10 * 1024 * 1024) {
            itemPhotoInput.value = "";
            setFieldFeedback(itemPhotoInput, "Choose a JPG, PNG, WebP, or GIF image smaller than 10 MB.");
            return;
        }
        setFieldFeedback(itemPhotoInput, "");
        removeExistingPostPhoto = editingPhotoRecords.length > 0;
        showPostPhotoPreview(URL.createObjectURL(file), true);
    });

    removePostPhotoButton?.addEventListener("click", () => {
        if (itemPhotoInput.files.length) itemPhotoInput.value = "";
        if (editingPhotoRecords.length) removeExistingPostPhoto = true;
        setFieldFeedback(itemPhotoInput, "");
        clearPostPhotoPreview();
    });

    async function savePostForm() {
        const postType = itemTypeInput.value;
        const name = itemNameInput.value.trim();
        const postValues = {
            post_type: postType,
            name,
            location: document.getElementById("location").value.trim(),
            event_date: document.getElementById("date").value || null,
            description: document.getElementById("description").value.trim()
        };
        const isNewPost = !editingPostId;
        let post = null;
        if (editingPostId) {
            const { data, error } = await supabaseClient.from("lost_found_posts")
                .update(postValues).eq("id", editingPostId).select().single();
            if (error) {
                showMessage(error.message, "Unable to save post");
                return;
            }
            post = data;
        } else {
            const { data, error } = await supabaseClient.from("lost_found_posts").insert({
                ...postValues,
                owner_id: state.session.user.id
            }).select().single();
            if (error) {
                showMessage(error.message, "Unable to publish post");
                return;
            }
            post = data;
        }
        const file = itemPhotoInput.files[0];
        if (file) {
            const path = `${state.session.user.id}/${post.id}-${Date.now()}.${file.type === "image/jpeg" ? "jpg" : file.type.split("/")[1]}`;
            const { error: uploadError } = await supabaseClient.storage.from("post-photos").upload(path, file);
            if (uploadError) {
                showMessage(`The post was saved, but its photo could not be uploaded: ${uploadError.message}`, "Photo upload failed");
                if (isNewPost) {
                    postModal.style.display = "none";
                    resetPostModal();
                }
                await loadPosts(state);
                return;
            }
            if (editingPhotoRecords.length && removeExistingPostPhoto) {
                const photoIds = editingPhotoRecords.map(photo => photo.id);
                const { error: deleteRowError } = await supabaseClient.from("post_photos").delete().in("id", photoIds);
                if (deleteRowError) {
                    await supabaseClient.storage.from("post-photos").remove([path]);
                    showMessage(`The post was saved, but its previous photo could not be replaced: ${deleteRowError.message}`, "Photo update failed");
                    return;
                }
                const { error: deleteFileError } = await supabaseClient.storage.from("post-photos")
                    .remove(editingPhotoRecords.map(photo => photo.storage_path));
                if (deleteFileError) console.error("Unable to remove the previous post photo:", deleteFileError);
            }
            const { error: photoRowError } = await supabaseClient.from("post_photos").insert({
                post_id: post.id,
                storage_path: path,
                sort_order: 0
            });
            if (photoRowError) {
                await supabaseClient.storage.from("post-photos").remove([path]);
                showMessage(`The post was saved, but its photo could not be attached: ${photoRowError.message}`, "Photo update failed");
                if (isNewPost) {
                    postModal.style.display = "none";
                    resetPostModal();
                }
                await loadPosts(state);
                return;
            }
        } else if (editingPhotoRecords.length && removeExistingPostPhoto) {
            const photoIds = editingPhotoRecords.map(photo => photo.id);
            const { error: deleteRowError } = await supabaseClient.from("post_photos").delete().in("id", photoIds);
            if (deleteRowError) {
                showMessage(deleteRowError.message, "Unable to remove post photo");
                return;
            }
            const { error: deleteFileError } = await supabaseClient.storage.from("post-photos")
                .remove(editingPhotoRecords.map(photo => photo.storage_path));
            if (deleteFileError) console.error("Unable to remove post photo from storage:", deleteFileError);
        }
        postModal.style.display = "none";
        resetPostModal();
        await loadPosts(state);
        showMessage(isNewPost ? "Your post has been published." : "Your post has been updated.", "Success");
    }

    itemForm?.addEventListener("submit", async event => {
        event.preventDefault();
        const invalidFields = [itemTypeInput, itemNameInput].filter(input => !validatePostField(input));
        if (invalidFields.length) {
            invalidFields[0].focus();
            return;
        }
        const publishPostButton = document.getElementById("publishPostButton");
        if (publishPostButton.disabled) return;
        publishPostButton.disabled = true;
        publishPostButtonText.textContent = "Posting...";
        try {
            await savePostForm();
        } finally {
            publishPostButton.disabled = false;
            publishPostButtonText.textContent = editingPostId ? "Save Changes" : "Publish Post";
        }
    });

    document.getElementById("openPostModalBtn")?.addEventListener("click", () => {
        resetPostModal();
        postModal.style.display = "flex";
    });
    document.getElementById("closePostModalBtn")?.addEventListener("click", () => {
        postModal.style.display = "none";
        resetPostModal();
    });

    document.getElementById("itemsContainer")?.addEventListener("click", async event => {
        const actionButton = event.target.closest("[data-action]");
        if (!actionButton) return;
        const card = actionButton.closest(".item-card");
        const postId = card.dataset.postId;
        const action = actionButton.dataset.action;
        let successfulCommentPost = null;
        if (action === "view-photo") {
            activePhotoUrls = postPhotoUrls.get(postId) || [];
            if (activePhotoUrls.length) {
                showPhotoViewerImage(Number(actionButton.dataset.photoIndex) || 0);
                photoViewer.style.display = "flex";
            }
            return;
        }
        if (action === "reply-comment") {
            const form = actionButton.closest(".comment-item-card").querySelector("[data-reply-form]");
            form.hidden = !form.hidden;
            actionButton.setAttribute("aria-expanded", String(!form.hidden));
            if (!form.hidden) form.querySelector("[data-reply-input]").focus();
            return;
        }
        if (action === "toggle-post-comments") {
            if (expandedPostComments.has(postId)) expandedPostComments.delete(postId);
            else expandedPostComments.add(postId);
            await loadPosts(state);
            return;
        }
        if (action === "toggle-comments") {
            if (openPostComments.has(postId)) openPostComments.delete(postId);
            else openPostComments.add(postId);
            await loadPosts(state);
            return;
        }
        if (action === "toggle-replies") {
            const commentId = actionButton.closest(".comment-item-card").dataset.commentId;
            if (expandedCommentReplies.has(commentId)) expandedCommentReplies.delete(commentId);
            else expandedCommentReplies.add(commentId);
            await loadPosts(state);
            return;
        }
        if (action === "send-reply" || action === "add-comment") {
            const isReply = action === "send-reply";
            const commentCard = isReply ? actionButton.closest(".comment-item-card") : null;
            const form = actionButton.closest(isReply ? ".comment-reply-form" : ".comment-input-box");
            const input = form.querySelector(isReply ? "[data-reply-input]" : "[data-comment-input]");
            const text = input.value.trim();
            if (!text || actionButton.disabled) return;

            const status = form.querySelector("[data-post-status]");
            actionButton.disabled = true;
            input.disabled = true;
            input.value = "";
            status.textContent = "Posting...";
            status.hidden = false;

            const comment = {
                post_id: postId,
                author_id: state.session.user.id,
                text
            };
            if (isReply) {
                comment.parent_comment_id = commentCard.dataset.commentId;
                comment.reply_to_comment_id = commentCard.dataset.commentId;
            }
            const { error } = await supabaseClient.from("post_comments").insert(comment);
            if (error) {
                actionButton.disabled = false;
                input.disabled = false;
                if (!input.value.trim()) input.value = text;
                status.textContent = "";
                status.hidden = true;
                showMessage(error.message, isReply ? "Reply failed" : "Comment failed");
                return;
            }
            successfulCommentPost = {
                postId,
                commentId: commentCard?.dataset.commentId || null
            };
        }
        if (action === "edit-post") {
            await openPostEditor(postId);
            return;
        }
        if (action === "delete-post") {
            if (!await requestActionConfirmation("Delete post", "Are you sure you want to delete this post?", "Delete")) return;
            const { data: photos, error: photosError } = await supabaseClient.from("post_photos")
                .select("storage_path").eq("post_id", postId);
            if (photosError) {
                showMessage(photosError.message, "Unable to delete post");
                return;
            }
            const { error } = await supabaseClient.from("lost_found_posts").delete().eq("id", postId);
            if (error) {
                showMessage(error.message, "Unable to delete post");
                return;
            }
            const paths = (photos || []).map(photo => photo.storage_path);
            if (paths.length) {
                const { error: storageError } = await supabaseClient.storage.from("post-photos").remove(paths);
                if (storageError) console.error("Unable to remove post photos from storage:", storageError);
            }
        }
        if (action === "toggle-post") {
            const { data: post, error: fetchError } = await supabaseClient.from("lost_found_posts").select("status").eq("id", postId).single();
            if (fetchError) {
                showMessage(fetchError.message, "Unable to update post");
                return;
            }
            const { error } = await supabaseClient.from("lost_found_posts").update({
                status: post.status === "ACTIVE" ? "RESOLVED" : "ACTIVE"
            }).eq("id", postId);
            if (error) {
                showMessage(error.message, "Unable to update post");
                return;
            }
        }
        if (action === "report-post") {
            try {
                const reason = await requestTextInput(
                    "Report post",
                    "Tell us why you are reporting this post.",
                    "Report reason",
                    "Submit report"
                );
                if (!reason) return;
                clearReportFeedback(actionButton);
                setReportFeedback(actionButton, "Submitting report...");
                const { data: post, error: fetchError } = await supabaseClient.from("lost_found_posts")
                    .select("name,owner_id").eq("id", postId).single();
                if (fetchError) {
                    clearReportFeedback(actionButton);
                    showErrorToast(fetchError.message);
                    return;
                }
                const { error } = await supabaseClient.from("reports").insert({
                    reporter_id: state.session.user.id,
                    target_type: "POST",
                    post_id: postId,
                    post_name_snapshot: post.name,
                    reported_user_id: post.owner_id,
                    reason: reason.trim(),
                    status: "PENDING"
                });
                if (error) {
                    clearReportFeedback(actionButton);
                    showErrorToast(error.message);
                    return;
                }
                clearReportFeedback(actionButton);
                showSuccessToast("Report submitted. An administrator will review it.");
            } catch (error) {
                const message = error instanceof Error
                    ? error.message
                    : "An unexpected error occurred while submitting your report.";
                clearReportFeedback(actionButton);
                showErrorToast(message);
            }
            return;
        }
        if (action === "report-comment") {
            const commentId = actionButton.closest("[data-comment-id]").dataset.commentId;
            try {
                const reason = await requestTextInput(
                    "Report comment",
                    "Tell us why you are reporting this comment or reply.",
                    "Report reason",
                    "Submit report"
                );
                if (!reason) return;
                clearReportFeedback(actionButton);
                setReportFeedback(actionButton, "Submitting report...");
                const { data: comment, error: fetchError } = await supabaseClient.from("post_comments")
                    .select("text,author_id,parent_comment_id").eq("id", commentId).single();
                if (fetchError) {
                    clearReportFeedback(actionButton);
                    showErrorToast(fetchError.message);
                    return;
                }
                const { error } = await supabaseClient.from("reports").insert({
                    reporter_id: state.session.user.id,
                    target_type: comment.parent_comment_id ? "REPLY" : "COMMENT",
                    post_id: postId,
                    comment_id: commentId,
                    reported_content_snapshot: comment.text,
                    reported_user_id: comment.author_id,
                    reason: reason.trim(),
                    status: "PENDING"
                });
                if (error) {
                    clearReportFeedback(actionButton);
                    showErrorToast(error.message);
                    return;
                }
                clearReportFeedback(actionButton);
                showSuccessToast("Report submitted. An administrator will review it.");
            } catch (error) {
                const message = error instanceof Error
                    ? error.message
                    : "An unexpected error occurred while submitting your report.";
                clearReportFeedback(actionButton);
                showErrorToast(message);
            }
            return;
        }
        if (action === "delete-comment") {
            const commentId = actionButton.closest("[data-comment-id]").dataset.commentId;
            if (!await requestActionConfirmation("Delete comment", "Are you sure you want to delete this comment?", "Delete")) return;
            const { error } = await supabaseClient.from("post_comments").delete().eq("id", commentId);
            if (error) {
                showMessage(error.message, "Unable to delete comment");
                return;
            }
        }
        await loadPosts(state);
        if (successfulCommentPost) {
            const postCard = Array.from(document.querySelectorAll(".item-card"))
                .find(item => item.dataset.postId === successfulCommentPost.postId);
            const commentCard = successfulCommentPost.commentId
                ? Array.from(postCard?.querySelectorAll(".comment-item-card") || [])
                    .find(item => item.dataset.commentId === successfulCommentPost.commentId)
                : null;
            const form = successfulCommentPost.commentId
                ? commentCard?.querySelector("[data-reply-form]")
                : postCard?.querySelector(".comment-input-box");
            const status = form?.querySelector("[data-post-status]");
            if (status) {
                status.textContent = "Posted!";
                status.hidden = false;
                window.setTimeout(() => {
                    if (status.isConnected && status.textContent === "Posted!") {
                        status.textContent = "";
                        status.hidden = true;
                    }
                }, 2500);
            }
        }
    });

    document.getElementById("notifNavButton")?.addEventListener("click", async () => {
        const modal = document.getElementById("notificationsModal");
        const list = document.getElementById("notificationsList");
        const { data, error } = await supabaseClient.from("notifications")
            .select("*").eq("recipient_id", state.session.user.id)
            .order("created_at", { ascending: false });
        if (error) {
            showMessage(error.message, "Unable to load notifications");
            return;
        }
        updateNotificationBadge(data || []);
        list.innerHTML = renderNotificationEntries(data || []);
        modal.style.display = "flex";
    });
    const notificationsList = document.getElementById("notificationsList");
    const markAllReadButton = document.getElementById("markAllNotificationsReadButton");
    markAllReadButton?.addEventListener("click", async () => {
        if (markAllReadButton.disabled) return;
        if (!await requestActionConfirmation(
            "Mark all notifications as read?",
            "Mark all unread notifications as read? They will move to the Read section.",
            "Mark all as read"
        )) return;

        markAllReadButton.disabled = true;
        const { error } = await supabaseClient.from("notifications")
            .update({ read_at: new Date().toISOString() })
            .eq("recipient_id", state.session.user.id)
            .is("read_at", null);
        if (error) {
            markAllReadButton.disabled = false;
            showMessage(error.message, "Unable to mark notifications as read");
            return;
        }

        updateNotificationBadge([]);
        markAllReadButton.disabled = false;
        const { data, error: refreshError } = await supabaseClient.from("notifications")
            .select("*")
            .eq("recipient_id", state.session.user.id)
            .order("created_at", { ascending: false });
        if (refreshError) {
            notificationsList.innerHTML = `<p class="notifications-empty">Notifications were marked as read, but the list could not be refreshed. Close and reopen notifications.</p>`;
            showMessage(refreshError.message, "Unable to refresh notifications");
            return;
        }
        notificationsList.innerHTML = renderNotificationEntries(data || []);
        updateNotificationBadge(data || []);
    });
    notificationsList?.addEventListener("click", async event => {
        const entry = event.target.closest("[data-notification-id]");
        if (!entry) return;
        const notificationId = entry.dataset.notificationId;
        const postId = entry.dataset.postId;
        const commentId = entry.dataset.commentId;
        if (entry.classList.contains("notification-entry-unread")) {
            const { error: readError } = await supabaseClient.from("notifications")
                .update({ read_at: new Date().toISOString() })
                .eq("id", notificationId)
                .eq("recipient_id", state.session.user.id)
                .is("read_at", null);
            if (readError) {
                showMessage(readError.message, "Unable to mark notification as read");
                return;
            }
            const { data: refreshedNotifications, error: refreshError } = await supabaseClient.from("notifications")
                .select("*")
                .eq("recipient_id", state.session.user.id)
                .order("created_at", { ascending: false });
            if (refreshError) {
                showMessage(refreshError.message, "Unable to refresh notifications");
                return;
            }
            notificationsList.innerHTML = renderNotificationEntries(refreshedNotifications);
            await loadNotifications(state);
        }
        if (!postId) return;
        document.getElementById("notificationsModal").style.display = "none";
        const allPostsFilter = document.querySelector('.filter-pill[data-filter="ALL"]');
        if (allPostsFilter) {
            document.querySelectorAll(".filter-pill").forEach(button => button.classList.toggle("active", button === allPostsFilter));
        }
        const feedSearch = document.getElementById("searchInput");
        if (feedSearch) feedSearch.value = "";
        if (commentId) {
            openPostComments.add(postId);
            expandedPostComments.add(postId);
            let currentCommentId = commentId;
            for (let depth = 0; currentCommentId && depth < 30; depth++) {
                const { data: comment, error } = await supabaseClient.from("post_comments")
                    .select("parent_comment_id").eq("id", currentCommentId).maybeSingle();
                if (error) {
                    showMessage(error.message, "Unable to open notification");
                    return;
                }
                if (!comment?.parent_comment_id) break;
                expandedCommentReplies.add(comment.parent_comment_id);
                currentCommentId = comment.parent_comment_id;
            }
        }
        await loadPosts(state);
        showDashboardView("home");
        window.setTimeout(() => {
            const postCard = Array.from(document.querySelectorAll(".item-card[data-post-id]"))
                .find(card => card.dataset.postId === postId);
            if (!postCard) return;
            postCard.scrollIntoView({ behavior: "auto", block: "center" });
            const comment = Array.from(postCard.querySelectorAll("[data-comment-id]"))
                .find(row => row.dataset.commentId === commentId);
            (comment || postCard).classList.add("notification-target-highlight");
            window.setTimeout(() => (comment || postCard).classList.remove("notification-target-highlight"), 1800);
        }, 0);
    });
    notificationsList?.addEventListener("keydown", event => {
        if ((event.key === "Enter" || event.key === " ") && event.target.matches("[role='button']")) {
            event.preventDefault();
            event.target.click();
        }
    });
    document.getElementById("closeNotificationsBtn")?.addEventListener("click", () => {
        document.getElementById("notificationsModal").style.display = "none";
    });
    document.getElementById("notificationsModal")?.addEventListener("click", event => {
        if (event.target.id === "notificationsModal") event.currentTarget.style.display = "none";
    });
}

async function initAdmin() {
    const state = await requireAuth("admin");
    if (!state) return;
    const reviewerProfileId = state.profile?.id || null;
    document.getElementById("adminLogoutButton")?.addEventListener("click", logout);
    let accountSearch = "";
    let accountRoleFilter = "ALL";
    let accountStatusFilter = "ALL";
    let accountSort = "newest";
    let accountManagementTab = "pending-deletions";
    let pendingDeletionSearch = "";
    let pendingDeletionRoleFilter = "ALL";
    let pendingDeletionSort = "newest";
    let usernameRequestSearch = "";
    let usernameRequestRole = "ALL";
    let usernameRequestSort = "oldest";
    let reportFilter = "ALL";
    let reportSort = "newest";
    let loadedReportGroups = new Map();
    let reportedPostsById = new Map();
    let reportedCommentsById = new Map();
    let deletionRequestsById = new Map();
    let deletionRequestsByUser = new Map();

    function renderAccountFilterToolbar({
        scope,
        searchId,
        searchPlaceholder,
        buttonId,
        menuId,
        filterLabel,
        roleFilter,
        sort,
        statusFilter
    }) {
        const roleAttribute = `data-${scope}-role-filter`;
        const sortAttribute = `data-${scope}-sort`;
        const statusAttribute = `data-${scope}-status-filter`;
        const statusFilters = statusFilter === undefined ? "" : `
            <div class="admin-filter-group" role="group" aria-label="Filter by account status">
              <span class="admin-filter-heading">Account status</span>
              <button type="button" role="menuitemradio" aria-checked="${statusFilter === "ALL"}" ${statusAttribute}="ALL">All statuses</button>
              <button type="button" role="menuitemradio" aria-checked="${statusFilter === "ACTIVE"}" ${statusAttribute}="ACTIVE">Active</button>
              <button type="button" role="menuitemradio" aria-checked="${statusFilter === "REQUESTED"}" ${statusAttribute}="REQUESTED">Requested Deletion</button>
            </div>`;
        return `
          <div class="reported-search-controls account-search-controls">
            <div class="search-box reported-search-box">
              <span class="search-icon" aria-hidden="true">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
              </span>
              <input type="search" id="${searchId}" placeholder="${searchPlaceholder}" aria-label="${searchPlaceholder}">
            </div>
            <div class="report-sort-control">
              <button type="button" id="${buttonId}" class="report-sort-button" aria-label="Filter ${filterLabel}" aria-haspopup="menu" aria-expanded="false" aria-controls="${menuId}">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M4 5h16l-6.5 7.5v5L10.5 20v-7.5L4 5z"></path>
                </svg>
              </button>
              <div id="${menuId}" class="report-sort-menu account-filter-menu" role="menu" hidden>
                <div class="admin-filter-group" role="group" aria-label="Filter by role">
                  <span class="admin-filter-heading">Role</span>
                  <button type="button" role="menuitemradio" aria-checked="${roleFilter === "ALL"}" ${roleAttribute}="ALL">All roles</button>
                  <button type="button" role="menuitemradio" aria-checked="${roleFilter === "Student"}" ${roleAttribute}="Student">Students</button>
                  <button type="button" role="menuitemradio" aria-checked="${roleFilter === "Faculty"}" ${roleAttribute}="Faculty">Faculty</button>
                  <button type="button" role="menuitemradio" aria-checked="${roleFilter === "Staff"}" ${roleAttribute}="Staff">Staff</button>
                </div>
                ${statusFilters}
                <div class="admin-filter-group" role="group" aria-label="Sort ${filterLabel}">
                  <span class="admin-filter-heading">Sort by</span>
                  <button type="button" role="menuitemradio" aria-checked="${sort === "newest"}" ${sortAttribute}="newest">Newest</button>
                  <button type="button" role="menuitemradio" aria-checked="${sort === "oldest"}" ${sortAttribute}="oldest">Oldest</button>
                </div>
              </div>
            </div>
          </div>`;
    }

    function selectAccountManagementTab(tab) {
        accountManagementTab = tab;
        const tabs = [
            ["pending-deletions", "pendingDeletionRequestsTab", "pendingDeletionRequestsPanel"],
            ["registered", "registeredAccountsTab", "registeredAccountsPanel"]
        ];
        tabs.forEach(([tabName, buttonId, panelId]) => {
            const selected = tabName === tab;
            const button = document.getElementById(buttonId);
            const panel = document.getElementById(panelId);
            button?.classList.toggle("active", selected);
            button?.setAttribute("aria-selected", String(selected));
            if (panel) panel.hidden = !selected;
        });
    }

    async function reloadAccountManagement() {
        await loadAccounts();
        await loadPasswordRequests();
    }

    async function loadAccounts() {
        const container = document.getElementById("adminAccountsContainer");
        deletionRequestsById = new Map();
        deletionRequestsByUser = new Map();
        const [profileResult, deletionRequestResult] = await Promise.all([
            supabaseClient.from("profiles").select("*"),
            supabaseClient.from("account_deletion_requests")
                .select("id,user_id,reason,requested_at")
                .eq("status", "PENDING")
        ]);
        const profiles = profileResult.data || [];
        const deletionRequests = deletionRequestResult.data || [];
        const profileLoadError = profileResult.error;
        const deletionRequestsError = deletionRequestResult.error;
        if (deletionRequestsError) {
            container.innerHTML = `<p>${escapeHtml(deletionRequestsError.message)}</p>`;
            return;
        }
        deletionRequestsById = new Map((deletionRequests || []).map(request => [request.id, request]));
        deletionRequestsByUser = new Map((deletionRequests || []).map(request => [request.user_id, request]));
        const profilesById = new Map(profiles.map(profile => [profile.id, profile]));
        const normalizedDeletionSearch = pendingDeletionSearch.toLowerCase().trim();
        const filteredDeletionRequests = deletionRequests.filter(request => {
            const profile = profilesById.get(request.user_id);
            return (pendingDeletionRoleFilter === "ALL" || profile?.role === pendingDeletionRoleFilter) &&
                [profile?.full_name, profile?.username, profile?.email, profile?.role, request.reason, request.user_id]
                    .some(value => String(value || "").toLowerCase().includes(normalizedDeletionSearch));
        }).sort((a, b) => {
            const requestedDifference = new Date(a.requested_at).getTime() - new Date(b.requested_at).getTime();
            return pendingDeletionSort === "oldest" ? requestedDifference : -requestedDifference;
        });
        const pendingDeletionQueue = `
          <section class="pending-deletion-queue">
            ${filteredDeletionRequests.length ? filteredDeletionRequests.map(request => {
                const profile = profilesById.get(request.user_id);
                const accountName = profile?.full_name || profile?.username || request.user_id;
                const accountUsername = profile?.username || request.user_id;
                return `<article class="pending-deletion-request-card item-card"
                    data-user-id="${escapeHtml(request.user_id)}"
                    data-username="${escapeHtml(accountUsername)}"
                    data-deletion-request-id="${escapeHtml(request.id)}">
                    <div>
                      <strong>${escapeHtml(accountName)}</strong>
                      <p><strong>Username:</strong> ${escapeHtml(accountUsername)}</p>
                      <p><strong>Reason:</strong> ${escapeHtml(request.reason)}</p>
                      <p><strong>Requested:</strong> ${escapeHtml(new Date(request.requested_at).toLocaleString())}</p>
                      ${profileLoadError ? `<p class="report-load-warning">${escapeHtml(profileLoadError.message)}</p>` : ""}
                    </div>
                    <div class="admin-actions">
                      <button type="button" class="review-deletion-request-button" data-admin-action="review-deletion-request">Review Request</button>
                      <button type="button" class="deny-deletion-request-button" data-admin-action="deny-deletion-request">Deny Request</button>
                      <button type="button" class="delete-button" data-admin-action="approve-deletion-request">Approve &amp; Delete</button>
                    </div>
                </article>`;
            }).join("") : `<div class="no-items"><p>${deletionRequests.length ? "No matching pending account deletion requests." : "No pending account deletion requests."}</p></div>`}
          </section>`;
        const visibleProfiles = profiles.filter(profile =>
            !profile.deleted_at || deletionRequestsByUser.has(profile.id)
        );
        const sortedProfiles = visibleProfiles.slice().sort((a, b) => {
            const aRequestedDeletion = deletionRequestsByUser.has(a.id);
            const bRequestedDeletion = deletionRequestsByUser.has(b.id);
            if (aRequestedDeletion !== bRequestedDeletion) return aRequestedDeletion ? -1 : 1;
            const createdDifference = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
            return accountSort === "oldest" ? createdDifference : -createdDifference;
        });
        const normalizedSearch = accountSearch.toLowerCase().trim();
        const filteredProfiles = sortedProfiles.filter(profile => {
            const hasDeletionRequest = deletionRequestsByUser.has(profile.id);
            return (
            (accountRoleFilter === "ALL" || profile.role === accountRoleFilter) &&
            (accountStatusFilter === "ALL" ||
                (accountStatusFilter === "REQUESTED" ? hasDeletionRequest : !hasDeletionRequest)) &&
            [profile.full_name, profile.username, profile.email, profile.role]
                .some(value => String(value || "").toLowerCase().includes(normalizedSearch))
            );
        });
        container.innerHTML = `
          <div class="report-filter-tabs account-management-tabs" role="tablist" aria-label="User account management sections">
            <button type="button" id="pendingDeletionRequestsTab" class="report-filter-tab" role="tab" aria-controls="pendingDeletionRequestsPanel" data-account-management-tab="pending-deletions">Account Deletion Requests (${deletionRequests.length})</button>
            <button type="button" id="registeredAccountsTab" class="report-filter-tab" role="tab" aria-controls="registeredAccountsPanel" data-account-management-tab="registered">Registered Accounts (${visibleProfiles.length})</button>
          </div>
          <section id="pendingDeletionRequestsPanel" class="account-management-panel" role="tabpanel" aria-labelledby="pendingDeletionRequestsTab">
            ${renderAccountFilterToolbar({
                scope: "pending-deletion",
                searchId: "pendingDeletionSearch",
                searchPlaceholder: "Search pending requests...",
                buttonId: "pendingDeletionFilterButton",
                menuId: "pendingDeletionFilterMenu",
                filterLabel: "pending deletion requests",
                roleFilter: pendingDeletionRoleFilter,
                sort: pendingDeletionSort
            })}
            ${pendingDeletionQueue}
          </section>
          <section id="registeredAccountsPanel" class="account-management-panel" role="tabpanel" aria-labelledby="registeredAccountsTab">
            ${renderAccountFilterToolbar({
                scope: "account",
                searchId: "adminAccountSearch",
                searchPlaceholder: "Search accounts...",
                buttonId: "accountFilterButton",
                menuId: "accountFilterMenu",
                filterLabel: "user accounts",
                roleFilter: accountRoleFilter,
                sort: accountSort,
                statusFilter: accountStatusFilter
            })}
            ${profileLoadError
                ? `<p class="report-load-warning" role="status">Unable to load account profiles: ${escapeHtml(profileLoadError.message)}</p>`
                : ""}
            <div class="registered-account-list">
              ${filteredProfiles.length ? filteredProfiles.map(profile => {
            const deletionRequest = deletionRequestsByUser.get(profile.id);
            const hasDeletionRequest = Boolean(deletionRequest);
            const isCurrentAdmin = profile.id === state.session.user.id;
            const deleteAction = hasDeletionRequest ? "approve-deletion-request" : "soft-delete-user";
            const deleteButton = `<button class="delete-button" data-admin-action="${deleteAction}">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M4 7h16"></path><path d="M10 11v6"></path><path d="M14 11v6"></path><path d="M5 7l1 14h12l1-14"></path><path d="M9 7V4h6v3"></path>
                </svg><span>Delete Account</span></button>`;
            const profileDetails = profile.role === "Student"
                ? `<p><strong>Program:</strong> ${escapeHtml(profile.program || "Not provided")} <span aria-hidden="true">·</span> <strong>Year Level:</strong> ${escapeHtml(profile.year_level || "N/A")}</p>`
                : `<p><strong>Designation:</strong> ${escapeHtml(profile.program || "Not provided")}</p>`;
            const roleBadgeClass = ({
                Student: "role-badge-student",
                Faculty: "role-badge-faculty",
                Staff: "role-badge-staff"
            })[profile.role] || "";
            return `
            <article class="item-card admin-account-card" data-user-id="${profile.id}" data-username="${escapeHtml(profile.username)}" data-deletion-request-id="${deletionRequest?.id || ""}">
                <span class="status-badge ${hasDeletionRequest ? "badge-resolved" : "badge-active"} ${roleBadgeClass}">${escapeHtml(profile.role)} · ${hasDeletionRequest ? "Requested Deletion" : "Active"}</span>
                <h3>${escapeHtml(profile.full_name || profile.username)}</h3>
                <p><strong>Username / ID:</strong> ${escapeHtml(profile.username)}</p>
                ${profileDetails}
                <p><strong>Email:</strong> ${escapeHtml(profile.email || "")}</p>
                <div class="admin-actions">
                  <button class="primary-button" data-admin-action="reset-password">Reset Password</button>
                  ${isCurrentAdmin ? "" : hasDeletionRequest
                    ? `<span class="profile-disclaimer deletion-request-disclaimer">Pending Account Deletion Request.</span>`
                    : deleteButton}
                </div>
            </article>`;
              }).join("") : `<div class="no-items"><p>No matching accounts.</p></div>`}
            </div>
          </section>`;

        selectAccountManagementTab(accountManagementTab);
        container.querySelectorAll("[data-account-management-tab]").forEach(button => {
            button.addEventListener("click", () => selectAccountManagementTab(button.dataset.accountManagementTab));
        });

        const pendingDeletionSearchInput = document.getElementById("pendingDeletionSearch");
        pendingDeletionSearchInput.value = pendingDeletionSearch;
        pendingDeletionSearchInput.addEventListener("input", async () => {
            pendingDeletionSearch = pendingDeletionSearchInput.value;
            await reloadAccountManagement();
        });
        const pendingDeletionFilterButton = document.getElementById("pendingDeletionFilterButton");
        const pendingDeletionFilterMenu = document.getElementById("pendingDeletionFilterMenu");
        pendingDeletionFilterButton.addEventListener("click", () => {
            pendingDeletionFilterMenu.hidden = !pendingDeletionFilterMenu.hidden;
            pendingDeletionFilterButton.setAttribute("aria-expanded", String(!pendingDeletionFilterMenu.hidden));
        });
        pendingDeletionFilterMenu.querySelectorAll("[data-pending-deletion-role-filter]").forEach(option => option.addEventListener("click", async () => {
            pendingDeletionRoleFilter = option.dataset.pendingDeletionRoleFilter;
            pendingDeletionFilterMenu.querySelectorAll("[data-pending-deletion-role-filter]").forEach(item =>
                item.setAttribute("aria-checked", String(item === option))
            );
            pendingDeletionFilterMenu.hidden = true;
            pendingDeletionFilterButton.setAttribute("aria-expanded", "false");
            await reloadAccountManagement();
        }));
        pendingDeletionFilterMenu.querySelectorAll("[data-pending-deletion-sort]").forEach(option => option.addEventListener("click", async () => {
            pendingDeletionSort = option.dataset.pendingDeletionSort;
            pendingDeletionFilterMenu.querySelectorAll("[data-pending-deletion-sort]").forEach(item =>
                item.setAttribute("aria-checked", String(item === option))
            );
            pendingDeletionFilterMenu.hidden = true;
            pendingDeletionFilterButton.setAttribute("aria-expanded", "false");
            await reloadAccountManagement();
        }));

        const searchInput = document.getElementById("adminAccountSearch");
        searchInput.value = accountSearch;
        searchInput.addEventListener("input", async () => {
            accountSearch = searchInput.value;
            await reloadAccountManagement();
        });

        const accountFilterButton = document.getElementById("accountFilterButton");
        const accountFilterMenu = document.getElementById("accountFilterMenu");
        accountFilterButton.addEventListener("click", () => {
            accountFilterMenu.hidden = !accountFilterMenu.hidden;
            accountFilterButton.setAttribute("aria-expanded", String(!accountFilterMenu.hidden));
        });
        accountFilterMenu.querySelectorAll("[data-account-role-filter]").forEach(option => option.addEventListener("click", async () => {
            accountRoleFilter = option.dataset.accountRoleFilter;
            accountFilterMenu.querySelectorAll("[data-account-role-filter]").forEach(item =>
                item.setAttribute("aria-checked", String(item === option))
            );
            accountFilterMenu.hidden = true;
            accountFilterButton.setAttribute("aria-expanded", "false");
            await reloadAccountManagement();
        }));
        accountFilterMenu.querySelectorAll("[data-account-status-filter]").forEach(option => option.addEventListener("click", async () => {
            accountStatusFilter = option.dataset.accountStatusFilter;
            accountFilterMenu.querySelectorAll("[data-account-status-filter]").forEach(item =>
                item.setAttribute("aria-checked", String(item === option))
            );
            accountFilterMenu.hidden = true;
            accountFilterButton.setAttribute("aria-expanded", "false");
            await reloadAccountManagement();
        }));
        accountFilterMenu.querySelectorAll("[data-account-sort]").forEach(option => option.addEventListener("click", async () => {
            accountSort = option.dataset.accountSort;
            accountFilterMenu.querySelectorAll("[data-account-sort]").forEach(item =>
                item.setAttribute("aria-checked", String(item === option))
            );
            accountFilterMenu.hidden = true;
            accountFilterButton.setAttribute("aria-expanded", "false");
            await reloadAccountManagement();
        }));
    }

    async function loadUsernameRequests() {
        const container = document.getElementById("usernameRequestsContainer");
        const { data, error } = await supabaseClient
            .from("username_change_requests")
            .select("*, user:profiles!username_change_requests_user_id_fkey(full_name,username,role)")
            .eq("status", "PENDING")
            .order("requested_at", { ascending: usernameRequestSort === "oldest" });
        if (error) {
            container.innerHTML = `<p>${escapeHtml(error.message)}</p>`;
            return;
        }
        const filteredRequests = (data || []).filter(request =>
            (usernameRequestRole === "ALL" || request.user?.role === usernameRequestRole) &&
            [request.user?.full_name, request.user?.role, request.current_username, request.requested_username]
                .some(value => String(value || "").toLowerCase().includes(usernameRequestSearch.toLowerCase().trim()))
        );
        document.getElementById("usernameReqCount").textContent = `(${filteredRequests.length})`;
        container.innerHTML = filteredRequests.length ? filteredRequests.map(request => `
            <article class="item-card admin-username-request-card" data-request-id="${request.id}"
                data-requester-name="${escapeHtml(request.user?.full_name || request.current_username)}"
                data-current-username="${escapeHtml(request.current_username)}"
                data-requested-username="${escapeHtml(request.requested_username)}">
                ${renderRoleBadge(request.user?.role)}
                <h3>${escapeHtml(request.user?.full_name || request.current_username)}</h3>
                <p><strong>Current Username / ID:</strong> ${escapeHtml(request.current_username)}</p>
                <p><strong>Requested Username / ID:</strong> ${escapeHtml(request.requested_username)}</p>
                <p><strong>Requested At:</strong> ${escapeHtml(new Date(request.requested_at).toLocaleString())}</p>
                <div class="admin-actions">
                  <button type="button" class="primary-button" data-request-action="approve">Approve</button>
                  <button type="button" class="delete-button" data-request-action="deny">Deny</button>
                </div>
            </article>`).join("") :
            `<div class="no-items"><p>No pending username change requests.</p></div>`;
    }

    async function loadPasswordRequests() {
        const container = document.querySelector("#registeredAccountsPanel .registered-account-list");
        const { data, error } = await supabaseClient
            .from("password_reset_requests")
            .select("*, user:profiles!password_reset_requests_user_id_fkey(id,username,full_name,role,deleted_at)")
            .eq("status", "PENDING")
            .order("requested_at");
        if (error) {
            showMessage(error.message, "Unable to load password requests");
            return;
        }
        const deletionRequestUserIds = new Set(deletionRequestsByUser.keys());
        const filteredRequests = (data || []).filter(request =>
            !request.user?.deleted_at &&
            (accountRoleFilter === "ALL" || request.user?.role === accountRoleFilter) &&
            (accountStatusFilter === "ALL" ||
                (accountStatusFilter === "REQUESTED"
                    ? deletionRequestUserIds.has(request.user_id)
                    : !deletionRequestUserIds.has(request.user_id))) &&
            [request.user?.username, request.user?.full_name, request.user?.role, request.requested_at]
                .some(value => String(value || "").toLowerCase().includes(accountSearch.toLowerCase().trim()))
        );
        if (filteredRequests.length) {
            if (!container) {
                showMessage("Unable to display password reset requests. Please reload the page.", "Unable to load password requests");
                return;
            }
            container.insertAdjacentHTML("afterbegin", filteredRequests.map(request => `
              <article class="item-card" data-reset-user-id="${request.user_id}">
                <h3>Password reset: ${escapeHtml(request.user?.username || "")}</h3>
                <button class="primary-button" data-admin-action="reset-password">Provide Temporary Password</button>
                <button class="delete-button" data-admin-action="dismiss-reset">Dismiss</button>
              </article>`).join(""));
        }
    }

    function renderReportOwnerAvatar(profile, name) {
        const avatarUrl = !profile?.deleted_at && profile?.avatar_path
            ? supabaseClient.storage.from("avatars").getPublicUrl(profile.avatar_path).data.publicUrl
            : "";
        const initial = escapeHtml((name || "U").trim().charAt(0).toUpperCase());
        return `<span class="reported-owner-avatar" aria-hidden="true">${avatarUrl
            ? `<img src="${escapeHtml(avatarUrl)}" alt="">`
            : initial}</span>`;
    }

    async function loadReports() {
        const container = document.getElementById("reportsContainer");
        const { data, error } = await supabaseClient
            .from("reports")
            .select("*")
            .eq("status", "PENDING")
            .order("created_at");
        if (error) {
            container.innerHTML = `<p>${escapeHtml(error.message)}</p>`;
            return;
        }
        const pendingReports = data || [];
        const postIds = [...new Set(pendingReports.map(report => report.post_id).filter(Boolean))];
        const commentIds = [...new Set(pendingReports.map(report => report.comment_id).filter(Boolean))];
        const reporterIds = [...new Set(pendingReports.map(report => report.reporter_id).filter(Boolean))];
        const postRequest = postIds.length
            ? supabaseClient.from("lost_found_posts")
                .select("id,name,post_type,location,event_date,description,status,created_at,owner:profiles!lost_found_posts_owner_id_fkey(full_name,username,avatar_path,deleted_at),photos:post_photos(storage_path,sort_order)")
                .in("id", postIds)
            : Promise.resolve({ data: [], error: null });
        const commentRequest = commentIds.length
            ? supabaseClient.from("post_comments")
                .select("id,post_id,parent_comment_id,text,created_at,author:profiles!post_comments_author_id_fkey(full_name,username,avatar_path,deleted_at)")
                .in("id", commentIds)
            : Promise.resolve({ data: [], error: null });
        const reporterRequest = reporterIds.length
            ? supabaseClient.from("profiles").select("id,full_name,username").in("id", reporterIds)
            : Promise.resolve({ data: [], error: null });
        const [postResult, commentResult, reporterResult] = await Promise.all([
            postRequest,
            commentRequest,
            reporterRequest
        ]);
        reportedPostsById = new Map((postResult.data || []).map(post => [post.id, post]));
        reportedCommentsById = new Map((commentResult.data || []).map(comment => [comment.id, comment]));
        const reportersById = new Map((reporterResult.data || []).map(reporter => [reporter.id, reporter]));
        pendingReports.forEach(report => {
            report.reporter = reportersById.get(report.reporter_id) || null;
        });
        const enrichmentErrors = [postResult.error, commentResult.error, reporterResult.error]
            .filter(Boolean)
            .map(loadError => loadError.message);

        const groupedReports = new Map();
        pendingReports.forEach(report => {
            const targetId = report.target_type === "POST" ? report.post_id : report.comment_id;
            const key = `${report.target_type}:${targetId}`;
            if (!groupedReports.has(key)) {
                groupedReports.set(key, {
                    key,
                    targetType: report.target_type,
                    targetId,
                    postId: report.post_id,
                    reports: []
                });
            }
            groupedReports.get(key).reports.push(report);
        });
        const allGroups = [...groupedReports.values()];
        const postGroups = allGroups.filter(group => group.targetType === "POST");
        const commentGroups = allGroups.filter(group => group.targetType !== "POST");
        document.getElementById("allPendingReportsTab").textContent = `All Pending (${allGroups.length})`;
        document.getElementById("reportedPostsTab").textContent = `Posts (${postGroups.length})`;
        document.getElementById("reportedCommentsTab").textContent = `Comments & Replies (${commentGroups.length})`;

        const search = document.getElementById("adminSearchInput").value.toLowerCase().trim();
        const groups = allGroups.filter(group => reportFilter === "ALL" ||
            (reportFilter === "POST"
                ? group.targetType === "POST"
                : group.targetType === "COMMENT" || group.targetType === "REPLY")
        ).filter(group => {
            const post = reportedPostsById.get(group.postId);
            const comment = reportedCommentsById.get(group.targetId);
            const reportText = group.reports.map(report =>
                `${report.reason} ${report.reporter?.full_name || ""} ${report.reporter?.username || ""}`
            ).join(" ");
            return [
                post?.name,
                post?.post_type,
                post?.location,
                post?.description,
                comment?.text,
                reportText,
                group.reports[0]?.post_name_snapshot,
                group.reports[0]?.reported_content_snapshot
            ].some(value => String(value || "").toLowerCase().includes(search));
        });
        groups.sort((a, b) => {
            if (reportSort === "most" || reportSort === "least") {
                const countDifference = b.reports.length - a.reports.length;
                if (countDifference) return reportSort === "most" ? countDifference : -countDifference;
            }
            const dateSelector = reportSort === "oldest" ? Math.min : Math.max;
            const aDate = dateSelector(...a.reports.map(report => new Date(report.created_at).getTime()));
            const bDate = dateSelector(...b.reports.map(report => new Date(report.created_at).getTime()));
            return reportSort === "oldest" ? aDate - bDate : bDate - aDate;
        });

        loadedReportGroups = new Map(groups.map(group => [group.key, group]));
        container.innerHTML = `${enrichmentErrors.length
            ? `<p class="report-load-warning" role="status">Some reporter or content details could not be loaded: ${escapeHtml(enrichmentErrors.join("; "))}. Pending reports are still listed below.</p>`
            : ""}${groups.length ? groups.map(group => {
            const report = group.reports[0];
            const post = reportedPostsById.get(group.postId);
            const comment = reportedCommentsById.get(group.targetId);
            const isPost = group.targetType === "POST";
            const isReply = group.targetType === "REPLY";
            const itemLabel = isPost ? "Post" : isReply ? "Reply" : "Comment";
            const postName = post?.name || report.post_name_snapshot || "Reported post";
            const commentAuthor = comment?.author?.deleted_at
                ? "Deleted account"
                : comment?.author?.full_name || comment?.author?.username || "Unknown user";
            const postAuthor = post?.owner?.deleted_at
                ? "Deleted account"
                : post?.owner?.full_name || post?.owner?.username || "Unknown user";
            const postPhotos = (post?.owner?.deleted_at ? [] : post?.photos || [])
                .slice()
                .sort((a, b) => a.sort_order - b.sort_order)
                .map(photo => {
                    const url = supabaseClient.storage.from("post-photos").getPublicUrl(photo.storage_path).data.publicUrl;
                    return `<img src="${escapeHtml(url)}" alt="Photo for ${escapeHtml(postName)}">`;
                }).join("");
            const reportDetails = group.reports.map((entry, index) => {
                const reporterName = entry.reporter?.full_name || entry.reporter?.username || "Unknown user";
                const reportedAt = entry.created_at ? new Date(entry.created_at).toLocaleString() : "";
                return `<div class="reported-reason-row${index >= 3 ? " reported-reason-extra" : ""}"${index >= 3 ? " hidden" : ""}>
                    <span class="reported-reason-text"><strong>Reason:</strong> ${escapeHtml(entry.reason)}</span>
                    <span class="reported-reporter-meta">${escapeHtml(reporterName)} · ${escapeHtml(reportedAt)}</span>
                </div>`;
            }).join("");
            const reasonsToggle = group.reports.length > 3
                ? `<button type="button" class="reported-reasons-toggle" data-report-reasons-toggle aria-expanded="false">See more</button>`
                : "";
            const postDetails = isPost
                ? post
                    ? `<p class="reported-post-caption">${escapeHtml(postName)}</p>
                       ${post.post_type ? `<p><strong>Type:</strong> ${escapeHtml(post.post_type)}</p>` : ""}
                       ${post.location ? `<p><strong>Location:</strong> ${escapeHtml(post.location)}</p>` : ""}
                       ${post.event_date ? `<p><strong>Date lost/found:</strong> ${escapeHtml(post.event_date)}</p>` : ""}
                       ${post.description ? `<p><strong>Description:</strong> ${escapeHtml(post.description)}</p>` : ""}
                       ${postPhotos ? `<div class="post-photo-gallery">${postPhotos}</div>` : ""}`
                    : `<p class="reported-content-unavailable">This post is no longer available.</p>`
                : `<div class="reported-comment-quote">
                    <div class="reported-comment-author">${renderReportOwnerAvatar(comment?.author, commentAuthor)}<strong>${escapeHtml(commentAuthor)}</strong></div>
                    <p>${escapeHtml(comment?.text || report.reported_content_snapshot || "This comment or reply is no longer available.")}</p>
                   </div>`;
            const reportActions = `<div class="admin-actions">
                <button type="button" class="dismiss-button" data-report-action="dismiss">Dismiss</button>
                ${!isPost && group.postId ? `<button type="button" class="view-reported-post-button" data-report-action="preview">View Post</button>` : ""}
                ${isPost && post
                    ? `<button type="button" class="delete-button" data-report-action="delete">Delete Post</button>`
                    : !isPost && comment
                        ? `<button type="button" class="delete-button" data-report-action="delete">Delete ${itemLabel}</button>`
                        : ""}
            </div>`;
            return `<article class="item-card admin-report-card ${isPost ? "admin-report-post" : "admin-report-comment"}"
                    data-report-group="${escapeHtml(group.key)}" data-post-id="${escapeHtml(group.postId || "")}"
                    data-comment-id="${escapeHtml(isPost ? "" : group.targetId)}">
                <span class="item-type">Reported ${itemLabel} · ${group.reports.length}</span>
                ${isPost ? `<div class="reported-post-heading">${renderReportOwnerAvatar(post?.owner, postAuthor)}<h3>${escapeHtml(postAuthor)}</h3></div>` : ""}
                ${postDetails}
                <div class="reported-reasons">${reportDetails}${reasonsToggle}</div>
                ${reportActions}
            </article>`;
        }).join("") : `<div class="no-items"><p>${search
            ? `No ${reportFilter === "ALL" ? "pending reports" : reportFilter === "POST" ? "reported posts" : "reported comments"} match your search.`
            : `No ${reportFilter === "ALL" ? "pending reports" : reportFilter === "POST" ? "reported posts" : "reported comments"} at the moment.`}</p></div>`}`;
    }

    async function showReportPreview(group) {
        const body = document.getElementById("reportedPostPreviewBody");
        const title = document.getElementById("reportedPostPreviewTitle");
        const report = group.reports[0];
        const post = reportedPostsById.get(group.postId);
        const selectedCommentId = group.targetType === "POST" ? "" : group.targetId;
        let comments = [];
        if (post) {
            const { data, error } = await supabaseClient.from("post_comments")
                .select("id,post_id,parent_comment_id,text,created_at,author:profiles!post_comments_author_id_fkey(full_name,username,avatar_path,deleted_at)")
                .eq("post_id", group.postId)
                .order("created_at");
            if (error) {
                showMessage(error.message, "Unable to load reported post comments");
                return;
            }
            comments = data || [];
        }
        if (selectedCommentId && !comments.some(comment => comment.id === selectedCommentId)) {
            let reportedComment = reportedCommentsById.get(selectedCommentId);
            if (!reportedComment) {
                const { data, error } = await supabaseClient.from("post_comments")
                    .select("id,post_id,parent_comment_id,text,created_at,author:profiles!post_comments_author_id_fkey(full_name,username,avatar_path,deleted_at)")
                    .eq("id", selectedCommentId)
                    .maybeSingle();
                if (error) {
                    showMessage(error.message, "Unable to load reported comment");
                    return;
                }
                reportedComment = data;
            }
            if (reportedComment) comments.push(reportedComment);
        }

        const renderContextEntry = (comment, isReply) => {
            const authorDeleted = Boolean(comment.author?.deleted_at);
            const authorName = authorDeleted
                ? "Deleted account"
                : comment.author?.full_name || comment.author?.username || "User";
            const avatarUrl = !authorDeleted && comment.author?.avatar_path
                ? supabaseClient.storage.from("avatars").getPublicUrl(comment.author.avatar_path).data.publicUrl
                : "";
            const avatar = avatarUrl
                ? `<img class="comment-avatar-image" src="${escapeHtml(avatarUrl)}" alt="">`
                : escapeHtml(authorName.charAt(0).toUpperCase());
            const highlighted = comment.id === selectedCommentId;
            return `<div class="comment-item-card comment-thread-item reported-context-entry ${isReply ? "comment-reply-card reported-context-reply" : "reported-context-comment"}${highlighted ? " reported-context-highlight" : ""}" data-comment-id="${escapeHtml(comment.id)}">
                <div class="comment-author-avatar">${avatar}</div>
                <div class="reported-context-entry-content">
                    <strong>${escapeHtml(authorName)}</strong>
                    <p>${escapeHtml(comment.text)}</p>
                </div>
            </div>`;
        };
        const commentsById = new Map(comments.map(comment => [comment.id, comment]));
        const repliesByParentId = new Map();
        comments.forEach(comment => {
            if (!comment.parent_comment_id || !commentsById.has(comment.parent_comment_id)) return;
            if (!repliesByParentId.has(comment.parent_comment_id)) repliesByParentId.set(comment.parent_comment_id, []);
            repliesByParentId.get(comment.parent_comment_id).push(comment);
        });
        const renderThread = (comment, ancestors = new Set()) => {
            if (ancestors.has(comment.id)) return "";
            const nextAncestors = new Set(ancestors);
            nextAncestors.add(comment.id);
            const replies = (repliesByParentId.get(comment.id) || [])
                .map(reply => renderThread(reply, nextAncestors))
                .join("");
            return `<div class="reported-context-thread-group">
                ${renderContextEntry(comment, Boolean(comment.parent_comment_id))}
                ${replies ? `<div class="reported-context-replies">${replies}</div>` : ""}
            </div>`;
        };
        const commentsMarkup = comments
            .filter(comment => !comment.parent_comment_id || !commentsById.has(comment.parent_comment_id))
            .map(comment => renderThread(comment))
            .join("");
        const postName = post?.name || report.post_name_snapshot || "Reported post";
        const ownerDeleted = Boolean(post?.owner?.deleted_at);
        const ownerName = ownerDeleted
            ? "Deleted account"
            : post?.owner?.full_name || post?.owner?.username || "Unknown user";
        const ownerAvatarUrl = !ownerDeleted && post?.owner?.avatar_path
            ? supabaseClient.storage.from("avatars").getPublicUrl(post.owner.avatar_path).data.publicUrl
            : "";
        const ownerAvatar = ownerAvatarUrl
            ? `<img src="${escapeHtml(ownerAvatarUrl)}" alt="">`
            : escapeHtml(ownerName.charAt(0).toUpperCase());
        const postPhotos = (ownerDeleted ? [] : post?.photos || [])
            .slice()
            .sort((a, b) => a.sort_order - b.sort_order)
            .map(photo => {
                const url = supabaseClient.storage.from("post-photos").getPublicUrl(photo.storage_path).data.publicUrl;
                return `<button type="button" class="post-photo-preview" aria-label="Reported post photo">
                    <img src="${escapeHtml(url)}" alt="Reported item photo">
                </button>`;
            }).join("");
        title.textContent = `Post: ${postName}`;
        body.innerHTML = `<article class="item-card reported-post-context">
            ${post ? `<div class="item-card-top-header">
                <div class="item-author-area">
                    <div class="feed-author-avatar">${ownerAvatar}</div>
                    <div><h4>${escapeHtml(ownerName)}</h4><span class="post-date-meta">Posted on ${escapeHtml(new Date(post.created_at).toLocaleDateString())}</span></div>
                </div>
                <span class="status-badge ${ownerDeleted || post.status === "RESOLVED" ? "badge-resolved" : "badge-active"}">${ownerDeleted ? "Deleted" : escapeHtml(post.status)}</span>
            </div>
            ${ownerDeleted
                ? `<p class="deleted-content-placeholder">This post was deleted because the account no longer exists.</p>`
                : `<h3><strong>${escapeHtml(post.post_type)}:</strong> ${escapeHtml(post.name)}</h3>
                    ${post.location ? `<p><strong>Location:</strong> ${escapeHtml(post.location)}</p>` : ""}
                    ${post.event_date ? `<p><strong>Date lost/found:</strong> ${escapeHtml(post.event_date)}</p>` : ""}
                    ${post.description ? `<p><strong>Description:</strong> ${escapeHtml(post.description)}</p>` : ""}
                    ${postPhotos ? `<div class="post-photo-gallery">${postPhotos}</div>` : ""}`}
            ` : `<h3>${escapeHtml(postName)}</h3><p class="reported-content-unavailable">This post is no longer available.</p>`}
            <div class="reported-preview-comment-count">Comments (${comments.length})</div>
            <div class="reported-context-thread">
                <h4>Comments</h4>
                ${commentsMarkup || `<p class="reported-context-empty">There are no comments on this post.</p>`}
            </div>
        </article>`;
        document.getElementById("reportedPostPreviewModal").style.display = "flex";
        document.getElementById("closeReportedPostPreview").focus({ preventScroll: true });
        const highlightedComment = body.querySelector(".reported-context-highlight");
        if (highlightedComment) {
            requestAnimationFrame(() => highlightedComment.scrollIntoView({ block: "center", behavior: "smooth" }));
        }
    }

    function requestTemporaryPassword() {
        const modal = document.getElementById("actionConfirmationModal");
        const title = document.getElementById("actionConfirmationTitle");
        const message = document.getElementById("actionConfirmationMessage");
        const inputField = document.getElementById("actionConfirmationInputField");
        const input = document.getElementById("actionConfirmationInput");
        const toggle = input.parentElement.querySelector(".password-visibility-toggle");
        const errorText = document.getElementById("actionConfirmationInputError");
        const cancel = document.getElementById("actionConfirmationCancel");
        const confirmButton = document.getElementById("actionConfirmationConfirm");
        title.textContent = "Reset account password";
        message.textContent = "Enter a temporary password with at least 8 characters.";
        inputField.style.display = "block";
        inputField.querySelector("label").textContent = "Temporary password";
        errorText.textContent = "";
        input.value = "";
        confirmButton.textContent = "Reset Password";
        modal.style.display = "flex";
        input.focus();
        return new Promise(resolve => {
            const finish = value => {
                cancel.removeEventListener("click", onCancel);
                confirmButton.removeEventListener("click", onConfirm);
                modal.style.display = "none";
                inputField.style.display = "none";
                input.value = "";
                input.type = "password";
                if (toggle) {
                    toggle.hidden = false;
                    toggle.setAttribute("aria-label", "Show password");
                    toggle.setAttribute("aria-pressed", "false");
                    toggle.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z"></path><circle cx="12" cy="12" r="3"></circle></svg>`;
                }
                confirmButton.textContent = "Delete";
                resolve(value);
            };
            const onCancel = () => finish(null);
            const onConfirm = () => {
                if (input.value.length < 8) {
                    errorText.textContent = "Password must be at least 8 characters.";
                    input.focus();
                    return;
                }
                finish(input.value);
            };
            cancel.addEventListener("click", onCancel);
            confirmButton.addEventListener("click", onConfirm);
        });
    }

    await loadAccounts();
    await loadPasswordRequests();
    await loadUsernameRequests();
    await loadReports();

    document.querySelectorAll(".admin-tab-btn").forEach(button => button.addEventListener("click", () => {
        document.querySelectorAll(".admin-tab-btn").forEach(tab => tab.classList.toggle("active", tab === button));
        document.querySelectorAll(".admin-group-panel").forEach(panel => {
            panel.style.display = panel.id === button.dataset.target ? "block" : "none";
            panel.classList.toggle("active-panel", panel.id === button.dataset.target);
        });
    }));
    document.getElementById("adminRequestSearch")?.addEventListener("input", event => {
        usernameRequestSearch = event.target.value;
        loadUsernameRequests();
    });
    const usernameRequestFilterButton = document.getElementById("usernameRequestFilterButton");
    const usernameRequestFilterMenu = document.getElementById("usernameRequestFilterMenu");
    usernameRequestFilterButton?.addEventListener("click", () => {
        usernameRequestFilterMenu.hidden = !usernameRequestFilterMenu.hidden;
        usernameRequestFilterButton.setAttribute("aria-expanded", String(!usernameRequestFilterMenu.hidden));
    });
    usernameRequestFilterMenu?.querySelectorAll("[data-request-role-filter]").forEach(option => option.addEventListener("click", () => {
        usernameRequestRole = option.dataset.requestRoleFilter;
        usernameRequestFilterMenu.querySelectorAll("[data-request-role-filter]").forEach(item =>
            item.setAttribute("aria-checked", String(item === option))
        );
        usernameRequestFilterMenu.hidden = true;
        usernameRequestFilterButton.setAttribute("aria-expanded", "false");
        loadUsernameRequests();
    }));
    usernameRequestFilterMenu?.querySelectorAll("[data-request-sort]").forEach(option => option.addEventListener("click", () => {
        usernameRequestSort = option.dataset.requestSort;
        usernameRequestFilterMenu.querySelectorAll("[data-request-sort]").forEach(item =>
            item.setAttribute("aria-checked", String(item === option))
        );
        usernameRequestFilterMenu.hidden = true;
        usernameRequestFilterButton.setAttribute("aria-expanded", "false");
        loadUsernameRequests();
    }));
    const reportSearchInput = document.getElementById("adminSearchInput");
    reportSearchInput?.addEventListener("input", loadReports);
    const reportTabs = [
        [document.getElementById("allPendingReportsTab"), "ALL"],
        [document.getElementById("reportedPostsTab"), "POST"],
        [document.getElementById("reportedCommentsTab"), "COMMENT"]
    ];
    reportTabs.forEach(([button, filter]) => button?.addEventListener("click", () => {
        reportFilter = filter;
        reportTabs.forEach(([tab]) => {
            tab.classList.toggle("active", tab === button);
            tab.setAttribute("aria-selected", String(tab === button));
        });
        reportSearchInput.placeholder = filter === "ALL"
            ? "Search all pending reports..."
            : filter === "POST" ? "Search reported posts..." : "Search reported comments...";
        loadReports();
    }));
    const reportSortButton = document.getElementById("reportSortButton");
    const reportSortMenu = document.getElementById("reportSortMenu");
    reportSortButton?.addEventListener("click", () => {
        reportSortMenu.hidden = !reportSortMenu.hidden;
        reportSortButton.setAttribute("aria-expanded", String(!reportSortMenu.hidden));
    });
    reportSortMenu?.querySelectorAll("[data-report-sort]").forEach(option => option.addEventListener("click", () => {
        reportSort = option.dataset.reportSort;
        reportSortMenu.querySelectorAll("[role='menuitemradio']").forEach(item =>
            item.setAttribute("aria-checked", String(item === option))
        );
        reportSortMenu.hidden = true;
        reportSortButton.setAttribute("aria-expanded", "false");
        loadReports();
    }));
    let adminRefreshTimer;
    let adminDataRefreshInProgress = false;
    const refreshAdminData = async () => {
        if (document.visibilityState !== "visible" || adminDataRefreshInProgress) return;
        adminDataRefreshInProgress = true;
        try {
            await Promise.all([reloadAccountManagement(), loadReports()]);
        } finally {
            adminDataRefreshInProgress = false;
        }
    };
    const refreshAdminDataWhenVisible = () => {
        if (document.visibilityState !== "visible") return;
        clearTimeout(adminRefreshTimer);
        adminRefreshTimer = setTimeout(() => {
            void refreshAdminData();
        }, 100);
    };
    window.addEventListener("focus", refreshAdminDataWhenVisible);
    document.addEventListener("visibilitychange", refreshAdminDataWhenVisible);
    window.setInterval(() => {
        void refreshAdminData();
    }, 15000);
    document.getElementById("closeReportedPostPreview")?.addEventListener("click", () => {
        document.getElementById("reportedPostPreviewModal").style.display = "none";
    });
    document.getElementById("reportedPostPreviewModal")?.addEventListener("click", event => {
        if (event.target.id === "reportedPostPreviewModal") event.currentTarget.style.display = "none";
    });

    document.getElementById("adminAccountsContainer")?.addEventListener("click", async event => {
        const button = event.target.closest("[data-admin-action]");
        if (!button) return;
        const card = button.closest("[data-user-id],[data-reset-user-id]");
        if (!card) return;
        const userId = card.dataset.userId || card.dataset.resetUserId;
        const action = button.dataset.adminAction;
        if (action === "review-deletion-request") {
            const deletionRequest = deletionRequestsById.get(card.dataset.deletionRequestId);
            if (!deletionRequest) {
                showMessage("Refresh the account list and try again.", "Deletion request unavailable");
                return;
            }
            await requestActionConfirmation(
                "Review deletion request",
                `Reason: ${deletionRequest.reason}\n\nRequested: ${new Date(deletionRequest.requested_at).toLocaleString()}`,
                "Close"
            );
            return;
        }
        if (action === "deny-deletion-request") {
            const deletionRequest = deletionRequestsById.get(card.dataset.deletionRequestId);
            if (!deletionRequest) {
                showMessage("Refresh the account list and try again.", "Deletion request unavailable");
                return;
            }
            const reason = await requestTextInput(
                "Deny account deletion request",
                "Enter the reason for denying this request. The user will receive this reason in a notification.",
                "Reason for denial",
                "Continue",
                "",
                "text",
                1000
            );
            if (!reason) return;
            if (!await requestActionConfirmation(
                "Confirm request denial",
                `Deny this account deletion request? The user will be notified with this reason: ${reason}`,
                "Deny Request"
            )) return;
            const { error } = await supabaseClient.functions.invoke("admin-users", {
                body: {
                    action: "deny_deletion_request",
                    requestId: deletionRequest.id,
                    reason
                }
            });
            if (error) {
                showMessage(error.message, "Unable to deny request");
                return;
            }
            accountStatusFilter = "ALL";
            await reloadAccountManagement();
            showMessage("The deletion request was denied. The user was notified with your reason.", "Request denied");
            return;
        }
        if (action === "reset-password") {
            const password = await requestTemporaryPassword();
            if (!password) return;
            const { error } = await supabaseClient.functions.invoke("admin-users", {
                body: { action: "reset_password", userId, password }
            });
            if (error) {
                showMessage(error.message, "Password reset failed");
                return;
            }
            if (card.dataset.resetUserId) {
                const { error: requestError } = await supabaseClient.from("password_reset_requests").update({
                    status: "APPROVED", reviewed_at: new Date().toISOString(), reviewed_by: reviewerProfileId
                }).eq("user_id", userId).eq("status", "PENDING");
                if (requestError) {
                    showMessage(requestError.message, "Password reset request update failed");
                    return;
                }
            }
            showMessage("Temporary password assigned.", "Password reset");
        }
        if (action === "soft-delete-user") {
            if (!await requestActionConfirmation(
                "Confirm account deletion",
                "Deleting this account permanently disables the account. The user will no longer be able to sign in or restore it. Their posts, comments, and replies will remain with gray account-deleted notices; uploaded files will be removed and pending requests and claims will be canceled.",
                "Permanently Delete Account"
            )) return;
            const { data, error } = await supabaseClient.functions.invoke("admin-users", {
                body: {
                    action: "soft_delete_user",
                    userId,
                    reason: "Admin-initiated deletion without a user request"
                }
            });
            if (error) {
                showMessage(error.message, "Account update failed");
                return;
            }
            const username = card.dataset.username || "The account";
            showMessage(data?.deletionWarning
                ? `${username} was permanently deleted, but cleanup needs attention: ${data.deletionWarning}`
                : `${username} was permanently deleted.`, "Account deleted permanently");
        }
        if (action === "approve-deletion-request") {
            const deletionRequest = deletionRequestsById.get(card.dataset.deletionRequestId);
            if (!deletionRequest) {
                showMessage("Refresh the account list and try again.", "Deletion request unavailable");
                return;
            }
            if (!await requestActionConfirmation(
                "Approve account deletion",
                "Approving this request permanently disables the account. The user will no longer be able to sign in or restore it. Their posts, comments, and replies will remain with gray account-deleted notices; uploaded files will be removed and pending requests and claims will be canceled. The request reason remains available to the admin.",
                "Permanently Delete Account"
            )) return;
            const { data, error } = await supabaseClient.functions.invoke("admin-users", {
                body: { action: "approve_deletion_request", requestId: deletionRequest.id }
            });
            if (error) {
                showMessage(error.message, "Account deletion failed");
                return;
            }
            await reloadAccountManagement();
            const username = card.dataset.username || "The account";
            showMessage(data?.deletionWarning
                ? `${username} was permanently deleted, but cleanup needs attention: ${data.deletionWarning}`
                : `${username} was permanently deleted.`, "Account deleted permanently");
            return;
        }
        if (action === "dismiss-reset") {
            const { error } = await supabaseClient.from("password_reset_requests").update({
                status: "DISMISSED", reviewed_at: new Date().toISOString(), reviewed_by: reviewerProfileId
            }).eq("user_id", userId).eq("status", "PENDING");
            if (error) {
                showMessage(error.message, "Unable to dismiss request");
                return;
            }
        }
        await loadAccounts();
        await loadPasswordRequests();
    });

    document.getElementById("usernameRequestsContainer")?.addEventListener("click", async event => {
        const button = event.target.closest("[data-request-action]");
        if (!button) return;
        const card = button.closest("[data-request-id]");
        const requestId = card.dataset.requestId;
        const action = button.dataset.requestAction;
        const isApprove = action === "approve";
        const confirmationMessage = isApprove
            ? `Approve ${card.dataset.requesterName}'s request to change their username from "${card.dataset.currentUsername}" to "${card.dataset.requestedUsername}"? This will update their username and notify them.`
            : `Deny ${card.dataset.requesterName}'s request to change their username to "${card.dataset.requestedUsername}"? They will be notified and may submit a new request.`;
        if (!await requestActionConfirmation(
            isApprove ? "Approve username request" : "Deny username request",
            confirmationMessage,
            isApprove ? "Approve" : "Deny"
        )) return;

        button.disabled = true;
        const rpc = isApprove
            ? "approve_username_change"
            : "deny_username_change";
        const { error } = await supabaseClient.rpc(rpc, { p_request_id: requestId });
        if (error) {
            console.error("Unable to review username change request", error);
            const errorText = [error.message, error.details, error.hint].filter(Boolean).join(" ");
            const message = error.message === "Username already taken"
                ? "That username is already in use. The request is still pending."
                : error.message === "Username reserved"
                    ? "That username is reserved. The request is still pending."
                    : error.code === "23503" && errorText.includes("username_change_requests_reviewed_by_fkey")
                        ? "The admin reviewer profile is missing. Apply the latest Supabase migration, then try again."
                        : error.message === "Pending request not found"
                            ? "This request is no longer pending. Refresh the list to see its current status."
                            : "We couldn't update this request. It is still pending; please try again.";
            button.disabled = false;
            showMessage(message, "Request not updated");
            return;
        }
        await loadUsernameRequests();
        showMessage(
            isApprove ? "The username change request was approved." : "The username change request was denied.",
            isApprove ? "Request approved" : "Request denied"
        );
    });

    document.getElementById("reportsContainer")?.addEventListener("click", async event => {
        const reasonsToggle = event.target.closest("[data-report-reasons-toggle]");
        if (reasonsToggle) {
            const expanded = reasonsToggle.getAttribute("aria-expanded") === "true";
            reasonsToggle.closest(".reported-reasons").querySelectorAll(".reported-reason-extra").forEach(reason => {
                reason.hidden = expanded;
            });
            reasonsToggle.setAttribute("aria-expanded", String(!expanded));
            reasonsToggle.textContent = expanded ? "See more" : "See less";
            return;
        }

        const button = event.target.closest("[data-report-action]");
        if (!button) return;
        const card = button.closest("[data-report-group]");
        const group = loadedReportGroups.get(card.dataset.reportGroup);
        if (!group) {
            showMessage("Refresh the reported content list and try again.", "Report group unavailable");
            return;
        }
        if (button.dataset.reportAction === "preview") {
            await showReportPreview(group);
            return;
        }
        const reportIds = group.reports.map(report => report.id);
        if (button.dataset.reportAction === "dismiss") {
            const itemLabel = group.targetType === "POST"
                ? "post"
                : group.targetType === "REPLY" ? "reply" : "comment";
            const reportCount = reportIds.length;
            const reportLabel = reportCount === 1 ? "report" : "reports";
            if (!await requestActionConfirmation(
                "Confirm report dismissal",
                `Dismiss ${reportCount} pending ${reportLabel} about this ${itemLabel}? The ${itemLabel} will remain and will not be deleted.`,
                "Dismiss"
            )) return;

            const { error } = await supabaseClient.from("reports").update({
                status: "DISMISSED",
                reviewed_at: new Date().toISOString(),
                reviewed_by: reviewerProfileId
            }).in("id", reportIds);
            if (error) {
                showMessage(error.message, "Unable to dismiss report");
                return;
            }
        } else {
            const itemLabel = group.targetType === "POST"
                ? "post"
                : group.targetType === "REPLY" ? "reply" : "comment";
            if (!await requestActionConfirmation(
                `Delete reported ${itemLabel}`,
                "Delete this content and resolve all of its pending reports?",
                `Delete ${itemLabel[0].toUpperCase()}${itemLabel.slice(1)}`
            )) return;

            if (group.targetType === "POST") {
                const { data: photos, error: photoError } = await supabaseClient.from("post_photos")
                    .select("storage_path").eq("post_id", group.postId);
                if (photoError) {
                    showMessage(photoError.message, "Unable to delete post");
                    return;
                }
                const { error } = await supabaseClient.from("lost_found_posts").delete().eq("id", group.postId);
                if (error) {
                    showMessage(error.message, "Unable to delete post");
                    return;
                }
                const paths = (photos || []).map(photo => photo.storage_path);
                if (paths.length) {
                    const { error: storageError } = await supabaseClient.storage.from("post-photos").remove(paths);
                    if (storageError) console.error("Unable to remove moderated post photos:", storageError);
                }
            } else {
                const { error } = await supabaseClient.from("post_comments").delete().eq("id", group.targetId);
                if (error) {
                    showMessage(error.message, `Unable to delete ${itemLabel}`);
                    return;
                }
            }
            const { error } = await supabaseClient.from("reports").update({
                status: "RESOLVED",
                reviewed_at: new Date().toISOString(),
                reviewed_by: reviewerProfileId
            }).in("id", reportIds);
            if (error) {
                showMessage(error.message, "Unable to resolve reports");
                return;
            }
        }
        await loadReports();
    });
}

if (window.location.pathname.endsWith("/dashboard.html")) initDashboard();
if (window.location.pathname.endsWith("/admin.html")) initAdmin();
