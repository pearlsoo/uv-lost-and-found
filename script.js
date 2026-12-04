const initialAuthHash = window.location.hash;
const initialAuthHashParams = new URLSearchParams(initialAuthHash.replace(/^#/, ""));
const initialAuthQueryParams = new URLSearchParams(window.location.search);
const initialRecoveryLinkDetected =
    initialAuthHashParams.get("type") === "recovery" ||
    initialAuthHashParams.has("access_token");
const initialSignupConfirmationDetected =
    initialAuthHashParams.get("type") === "signup" ||
    initialAuthQueryParams.get("type") === "signup";

const supabaseClient = window.supabase.createClient(
    window.SUPABASE_URL,
    window.SUPABASE_PUBLISHABLE_KEY,
    { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }
);

const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[character]));

function showMessage(message, title = "Notice") {
    const modal = document.getElementById("loginMessageModal");
    const text = document.getElementById("loginMessageText");
    const titleEl = document.getElementById("loginMessageTitle");
    if (modal && text) {
        titleEl.textContent = title;
        text.textContent = message;
        modal.style.display = "flex";
        const submit = document.getElementById("loginMessageSubmit");
        if (submit) submit.textContent = "OK";
        return;
    }
    alert(message);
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
    await supabaseClient.auth.signOut();
    window.location.href = "index.html";
}

if (document.body.classList.contains("login-page")) {
    const loginBox = document.getElementById("loginBoxSection");
    const registerBox = document.getElementById("registerBoxSection");

    const setPasswordModal = document.getElementById("setNewPasswordModal");
    const setPasswordForm = document.getElementById("setNewPasswordForm");
    const newPasswordInput = document.getElementById("newRecoveryPassword");
    const confirmPasswordInput = document.getElementById("confirmRecoveryPassword");
    const setPasswordError = document.getElementById("setNewPasswordError");
    const setPasswordSubmit = document.getElementById("setNewPasswordSubmit");
    let recoveryModeActive = false;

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
        newPasswordInput.focus();
    }

    function hashRequestsPasswordRecovery() {
        const hash = window.location.hash.replace(/^#/, "");
        const params = new URLSearchParams(hash);
        return initialRecoveryLinkDetected ||
            params.get("type") === "recovery" ||
            params.has("access_token");
    }

    let signupConfirmationHandled = false;
    function handleSignupConfirmation(session) {
        if (!initialSignupConfirmationDetected || !session || signupConfirmationHandled) return;
        signupConfirmationHandled = true;
        const email = session.user.email || "Your email";
        clearAuthUrl();
        showMessage(`${email} is verified. You may now log in.`, "Email verified");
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
        const confirmation = confirmPasswordInput.value;
        setPasswordError.textContent = "";

        if (password.length < 8) {
            setPasswordError.textContent = "Password must be at least 8 characters.";
            newPasswordInput.focus();
            return;
        }
        if (password !== confirmation) {
            setPasswordError.textContent = "Passwords do not match.";
            confirmPasswordInput.focus();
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

    document.getElementById("loginForm")?.addEventListener("submit", async event => {
        event.preventDefault();
        const identifier = document.getElementById("username").value.trim();
        const password = document.getElementById("password").value;
        if (!identifier || !password) {
            showMessage("Enter your username/email and password.");
            return;
        }

        let email = identifier;
        if (!identifier.includes("@")) {
            const { data } = await supabaseClient.rpc("lookup_password_reset_email", { p_identifier: identifier });
            if (!data) {
                showMessage("Invalid username or password.", "Login failed");
                return;
            }
            email = data;
        }
        const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
        if (error) {
            if (error.code === "email_not_confirmed" || /email not confirmed/i.test(error.message)) {
                showMessage(`Verify ${email} before you can log in. Check your inbox for the confirmation link.`, "Email not verified");
                return;
            }
            showMessage(error.message, "Login failed");
            return;
        }
        const { data: adminRows } = await supabaseClient
            .from("admin_users").select("user_id").eq("user_id", data.user.id).limit(1);
        window.location.href = adminRows?.length ? "admin.html" : "dashboard.html";
    });

    document.getElementById("registerForm")?.addEventListener("submit", async event => {
        event.preventDefault();
        const role = document.getElementById("regRole").value;
        const username = document.getElementById("regUsername").value.trim();
        const fullName = document.getElementById("regFullname").value.trim();
        const email = document.getElementById("regEmail").value.trim();
        const program = document.getElementById("regProgram").value.trim();
        const yearLevel = document.getElementById("regYearLevel").value;
        const password = document.getElementById("regPassword").value;
        const repeatPassword = document.getElementById("regRepeatPassword")?.value ?? "";
        if (password !== repeatPassword) {
            showMessage("Passwords do not match.");
            return;
        }
        if (role === "Student" && !/^\d{8}$/.test(username)) {
            showMessage("Student ID must be exactly 8 digits.");
            return;
        }
        if (username.toLowerCase() === "admin") {
            showMessage("This username is reserved.");
            return;
        }
        const { error } = await supabaseClient.auth.signUp({
            email,
            password,
            options: {
                emailRedirectTo: `${window.location.origin}/index.html`,
                data: { username, full_name: fullName, role, program, year_level: yearLevel }
            }
        });
        if (error) {
            showMessage(error.message, "Registration failed");
            return;
        }
        showMessage(`Account created. Check ${email} for the confirmation link, then return here to log in.`, "Confirm your email");
        event.target.reset();
    });

    document.getElementById("forgotPasswordLink")?.addEventListener("click", async event => {
        event.preventDefault();
        const identifier = window.prompt("Enter your username or email:");
        if (!identifier) return;
        let email = identifier.includes("@") ? identifier : null;
        if (!email) {
            const { data } = await supabaseClient.rpc("lookup_password_reset_email", { p_identifier: identifier });
            email = data;
        }
        if (!email) {
            showMessage("Account not found.");
            return;
        }
        if (!identifier.includes("@")) {
            await supabaseClient.rpc("submit_password_reset_request", { p_identifier: identifier });
        }
        const { error } = await supabaseClient.auth.resetPasswordForEmail(email, {
            redirectTo: `${window.location.origin}/index.html`
        });
        if (error) showMessage(error.message);
        else showMessage("Password reset instructions were sent to your email.");
    });
}

async function loadProfilePage(state) {
    const profile = state.profile;
    if (!profile) return;
    document.getElementById("profileFullName").value = profile.full_name || "";
    document.getElementById("profileUsername").value = profile.username || "";
    document.getElementById("profileProgram").value = profile.program || "";
    document.getElementById("profileYearLevel").value = profile.year_level || "N/A";
    document.getElementById("profileProgramLabel").textContent =
        profile.role === "Student" ? "Program" : "Designation";
    const avatar = document.getElementById("profileAvatarDisplay");
    if (profile.avatar_path) {
        const { data } = supabaseClient.storage.from("avatars").getPublicUrl(profile.avatar_path);
        avatar.innerHTML = `<img src="${escapeHtml(data.publicUrl)}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:50%">`;
    }
}

async function loadPosts(state) {
    const container = document.getElementById("itemsContainer");
    if (!container) return;
    const filter = document.querySelector(".filter-pill.active")?.dataset.filter || "ALL";
    let query = supabaseClient
        .from("lost_found_posts")
        .select("*, owner:profiles(id,username,full_name,avatar_path), comments:post_comments(*), photos:post_photos(*)")
        .order("created_at", { ascending: false });
    if (filter !== "ALL") query = query.eq("status", filter);
    const { data: posts, error } = await query;
    if (error) {
        container.innerHTML = `<p>${escapeHtml(error.message)}</p>`;
        return;
    }
    const search = document.getElementById("searchInput")?.value.trim().toLowerCase() || "";
    const shown = posts.filter(post =>
        !search || [post.name, post.location, post.description, post.post_type]
            .some(value => String(value || "").toLowerCase().includes(search))
    );
    container.innerHTML = shown.length ? shown.map(post => {
        const ownerId = post.owner_id;
        const photo = post.photos?.sort((a,b) => a.sort_order-b.sort_order)[0];
        let photoUrl = "";
        if (photo) {
            const { data } = supabaseClient.storage.from("post-photos").getPublicUrl(photo.storage_path);
            photoUrl = data.publicUrl;
        }
        return `
        <article class="item-card" data-post-id="${post.id}">
          <div class="item-card-top-header">
            <div><h4>${escapeHtml(post.owner?.full_name || post.owner?.username)}</h4>
              <span class="post-date-meta">${escapeHtml(new Date(post.created_at).toLocaleString())}</span></div>
            <span class="status-badge ${post.status === "RESOLVED" ? "badge-resolved" : "badge-active"}">${post.status}</span>
          </div>
          <h3><strong>${escapeHtml(post.post_type)}:</strong> ${escapeHtml(post.name)}</h3>
          ${post.location ? `<p><strong>Location:</strong> ${escapeHtml(post.location)}</p>` : ""}
          ${post.event_date ? `<p><strong>Date lost/found:</strong> ${escapeHtml(post.event_date)}</p>` : ""}
          ${post.description ? `<p><strong>Description:</strong> ${escapeHtml(post.description)}</p>` : ""}
          ${photoUrl ? `<img src="${escapeHtml(photoUrl)}" alt="" style="max-width:100%;max-height:300px;border-radius:12px">` : ""}
          <div class="item-card-actions">
            ${ownerId === state.session.user.id ? `
              ${post.edit_count < 1 ? `<button class="icon-action-btn" data-action="edit-post">Edit</button>` : ""}
              <button class="icon-action-btn" data-action="toggle-post">${post.status === "ACTIVE" ? "Resolve" : "Reopen"}</button>
              <button class="icon-action-btn" data-action="delete-post">Delete</button>` :
              `<button class="icon-action-btn" data-action="report-post">Report</button>`}
          </div>
          <div class="comments-section-container">
            ${(post.comments || []).filter(comment => !comment.parent_comment_id).map(comment => `
              <div class="comment-item-card" data-comment-id="${comment.id}">
                <p>${escapeHtml(comment.text)}</p>
                ${comment.author_id === state.session.user.id ? `<button data-action="delete-comment">Delete</button>` : `<button data-action="report-comment">Report</button>`}
              </div>`).join("")}
            <div class="comment-input-box">
              <input type="text" data-comment-input placeholder="Write a comment..." class="profile-input-field">
              <button class="primary-button" data-action="add-comment">Send</button>
            </div>
          </div>
        </article>`}).join("") :
        `<div class="no-items"><p>No posts found under this filter.</p></div>`;
}

async function loadNotifications(state) {
    const badge = document.getElementById("notifBadge");
    const { data, error } = await supabaseClient
        .from("notifications")
        .select("*")
        .eq("recipient_id", state.session.user.id)
        .is("read_at", null)
        .order("created_at", { ascending: false });
    if (error) return;
    if (badge) {
        badge.textContent = data.length;
        badge.style.display = data.length ? "inline-flex" : "none";
    }
}

async function initDashboard() {
    const state = await requireAuth("dashboard");
    if (!state) return;
    await loadProfilePage(state);
    await loadPosts(state);
    await loadNotifications(state);

    document.getElementById("logoutButton")?.addEventListener("click", logout);
    document.querySelectorAll(".filter-pill").forEach(button => button.addEventListener("click", async () => {
        document.querySelectorAll(".filter-pill").forEach(item => item.classList.remove("active"));
        button.classList.add("active");
        await loadPosts(state);
    }));
    document.getElementById("searchInput")?.addEventListener("input", () => loadPosts(state));

    document.getElementById("saveGeneralProfileBtn")?.addEventListener("click", async () => {
        const updates = {
            full_name: document.getElementById("profileFullName").value.trim(),
            program: document.getElementById("profileProgram").value.trim(),
            year_level: document.getElementById("profileYearLevel").value
        };
        const { error } = await supabaseClient.from("profiles").update(updates).eq("id", state.session.user.id);
        showMessage(error ? error.message : "Profile updated successfully!", error ? "Error" : "Success");
    });

    document.getElementById("changePasswordForm")?.addEventListener("submit", async event => {
        event.preventDefault();
        const oldPassword = document.getElementById("oldPassword").value;
        const newPassword = document.getElementById("newPassword").value;
        const email = state.session.user.email;
        const verification = await supabaseClient.auth.signInWithPassword({ email, password: oldPassword });
        if (verification.error) {
            showMessage("Current password incorrect.");
            return;
        }
        const { error } = await supabaseClient.auth.updateUser({ password: newPassword });
        showMessage(error ? error.message : "Password updated successfully!", error ? "Error" : "Success");
        if (!error) event.target.reset();
    });

    document.getElementById("requestUsernameBtn")?.addEventListener("click", async () => {
        const requested = document.getElementById("profileUsername").value.trim();
        if (!requested || requested.toLowerCase() === state.profile.username.toLowerCase()) {
            showMessage("Enter a new valid username.");
            return;
        }
        const { error } = await supabaseClient.from("username_change_requests").insert({
            user_id: state.session.user.id,
            current_username: state.profile.username,
            requested_username: requested
        });
        showMessage(error ? error.message : "Username change request submitted.");
    });

    document.getElementById("profilePicUpload")?.addEventListener("change", async event => {
        const file = event.target.files[0];
        if (!file) return;
        const path = `${state.session.user.id}/avatar-${Date.now()}-${file.name}`;
        const { error: uploadError } = await supabaseClient.storage.from("avatars").upload(path, file, { upsert: true });
        if (uploadError) {
            showMessage(uploadError.message);
            return;
        }
        const { error } = await supabaseClient.from("profiles")
            .update({ avatar_path: path }).eq("id", state.session.user.id);
        showMessage(error ? error.message : "Profile picture updated!");
        if (!error) await loadProfilePage({ ...state, profile: { ...state.profile, avatar_path: path } });
    });

    document.getElementById("itemForm")?.addEventListener("submit", async event => {
        event.preventEvent?.();
        event.preventDefault();
        const postType = document.getElementById("itemType").value;
        const name = document.getElementById("itemName").value.trim();
        if (!postType || !name) {
            showMessage("Select a post type and enter an item name.");
            return;
        }
        const { data: post, error } = await supabaseClient.from("lost_found_posts").insert({
            owner_id: state.session.user.id,
            post_type: postType,
            name,
            location: document.getElementById("location").value.trim(),
            event_date: document.getElementById("date").value || null,
            description: document.getElementById("description").value.trim()
        }).select().single();
        if (error) {
            showMessage(error.message);
            return;
        }
        const file = document.getElementById("itemPhoto").files[0];
        if (file) {
            const path = `${state.session.user.id}/${post.id}-${file.name}`;
            const { error: uploadError } = await supabaseClient.storage.from("post-photos").upload(path, file);
            if (!uploadError) {
                await supabaseClient.from("post_photos").insert({ post_id: post.id, storage_path: path, sort_order: 0 });
            }
        }
        document.getElementById("postModal").style.display = "none";
        event.target.reset();
        await loadPosts(state);
    });

    document.getElementById("openPostModalBtn")?.addEventListener("click", () => {
        document.getElementById("postModal").style.display = "flex";
    });
    document.getElementById("closePostModalBtn")?.addEventListener("click", () => {
        document.getElementById("postModal").style.display = "none";
    });

    document.getElementById("itemsContainer")?.addEventListener("click", async event => {
        const actionButton = event.target.closest("[data-action]");
        if (!actionButton) return;
        const card = actionButton.closest(".item-card");
        const postId = card.dataset.postId;
        const action = actionButton.dataset.action;
        if (action === "edit-post") {
            const { data: post } = await supabaseClient
                .from("lost_found_posts")
                .select("post_type,name,location,event_date,description")
                .eq("id", postId)
                .single();
            const name = window.prompt("Item name:", post.name);
            if (name === null) return;
            const location = window.prompt("Location:", post.location || "");
            if (location === null) return;
            const description = window.prompt("Description:", post.description || "");
            if (description === null) return;
            const { error } = await supabaseClient.from("lost_found_posts").update({
                name: name.trim(),
                location: location.trim(),
                description: description.trim()
            }).eq("id", postId);
            if (error) showMessage(error.message);
        }
        if (action === "delete-post") {
            if (!confirm("Delete this post?")) return;
            await supabaseClient.from("lost_found_posts").delete().eq("id", postId);
        }
        if (action === "toggle-post") {
            const { data: post } = await supabaseClient.from("lost_found_posts").select("status").eq("id", postId).single();
            await supabaseClient.from("lost_found_posts").update({
                status: post.status === "ACTIVE" ? "RESOLVED" : "ACTIVE"
            }).eq("id", postId);
        }
        if (action === "report-post") {
            const reason = window.prompt("Why are you reporting this post?");
            if (!reason) return;
            const { data: post } = await supabaseClient.from("lost_found_posts").select("name").eq("id", postId).single();
            await supabaseClient.from("reports").insert({
                reporter_id: state.session.user.id,
                target_type: "POST",
                post_id: postId,
                post_name_snapshot: post.name,
                reason: reason.trim()
            });
        }
        if (action === "add-comment") {
            const input = card.querySelector("[data-comment-input]");
            if (!input.value.trim()) return;
            await supabaseClient.from("post_comments").insert({
                post_id: postId,
                author_id: state.session.user.id,
                text: input.value.trim()
            });
        }
        if (action === "report-comment") {
            const commentId = actionButton.closest("[data-comment-id]").dataset.commentId;
            const reason = window.prompt("Why are you reporting this comment?");
            if (!reason) return;
            const { data: comment } = await supabaseClient.from("post_comments").select("text,author_id").eq("id", commentId).single();
            await supabaseClient.from("reports").insert({
                reporter_id: state.session.user.id,
                target_type: "COMMENT",
                post_id: postId,
                comment_id: commentId,
                reported_content_snapshot: comment.text,
                reported_user_id: comment.author_id,
                reason: reason.trim()
            });
        }
        if (action === "delete-comment") {
            const commentId = actionButton.closest("[data-comment-id]").dataset.commentId;
            if (!confirm("Delete this comment?")) return;
            await supabaseClient.from("post_comments").delete().eq("id", commentId);
        }
        await loadPosts(state);
    });

    document.getElementById("notifNavButton")?.addEventListener("click", async () => {
        const modal = document.getElementById("notificationsModal");
        const list = document.getElementById("notificationsList");
        const { data } = await supabaseClient.from("notifications")
            .select("*").eq("recipient_id", state.session.user.id)
            .order("created_at", { ascending: false });
        list.innerHTML = data?.length ? data.map(notification =>
            `<article class="notification-entry${notification.read_at ? "" : " notification-entry-unread"}">
               <p>${escapeHtml(notification.message)}</p>
               <time>${escapeHtml(new Date(notification.created_at).toLocaleString())}</time>
             </article>`).join("") :
            `<p class="notifications-empty">You have no notifications yet.</p>`;
        modal.style.display = "flex";
        await supabaseClient.from("notifications").update({ read_at: new Date().toISOString() })
            .eq("recipient_id", state.session.user.id).is("read_at", null);
        await loadNotifications(state);
    });
    document.getElementById("closeNotificationsBtn")?.addEventListener("click", () => {
        document.getElementById("notificationsModal").style.display = "none";
    });
}

async function initAdmin() {
    const state = await requireAuth("admin");
    if (!state) return;
    document.getElementById("adminLogoutButton")?.addEventListener("click", logout);

    async function loadAccounts() {
        const container = document.getElementById("adminAccountsContainer");
        const { data: profiles, error } = await supabaseClient.from("profiles").select("*").order("created_at");
        if (error) {
            container.innerHTML = `<p>${escapeHtml(error.message)}</p>`;
            return;
        }
        container.innerHTML = profiles.map(profile => `
            <article class="item-card" data-user-id="${profile.id}" data-disabled="${profile.is_disabled ? "true" : "false"}">
                <span class="status-badge">${escapeHtml(profile.role)}${profile.is_disabled ? " Â· Disabled" : ""}</span>
                <h3>${escapeHtml(profile.full_name || profile.username)}</h3>
                <p><strong>Username / ID:</strong> ${escapeHtml(profile.username)}</p>
                <p><strong>Email:</strong> ${escapeHtml(profile.email || "")}</p>
                <div class="admin-actions">
                  <button class="primary-button" data-admin-action="reset-password">Reset Password</button>
                  <button class="delete-button" data-admin-action="disable-user">${profile.is_disabled ? "Enable" : "Disable"}</button>
                  <button class="delete-button" data-admin-action="delete-user">Delete Account</button>
                </div>
            </article>`).join("");
    }

    async function loadUsernameRequests() {
        const container = document.getElementById("usernameRequestsContainer");
        const { data } = await supabaseClient
            .from("username_change_requests")
            .select("*, user:profiles(full_name,username)")
            .eq("status", "PENDING")
            .order("requested_at");
        container.innerHTML = data?.length ? data.map(request => `
            <article class="item-card" data-request-id="${request.id}">
                <h3>${escapeHtml(request.user?.full_name || request.current_username)}</h3>
                <p><strong>Current:</strong> ${escapeHtml(request.current_username)}</p>
                <p><strong>Requested:</strong> ${escapeHtml(request.requested_username)}</p>
                <div class="admin-actions">
                  <button class="primary-button" data-request-action="approve">Approve</button>
                  <button class="delete-button" data-request-action="deny">Deny</button>
                </div>
            </article>`).join("") :
            `<div class="no-items"><p>No pending username change requests.</p></div>`;
    }

    async function loadPasswordRequests() {
        const container = document.getElementById("adminAccountsContainer");
        const { data } = await supabaseClient
            .from("password_reset_requests")
            .select("*, user:profiles(id,username,full_name)")
            .eq("status", "PENDING")
            .order("requested_at");
        if (data?.length) {
            container.insertAdjacentHTML("afterbegin", data.map(request => `
              <article class="item-card" data-reset-user-id="${request.user_id}">
                <h3>Password reset: ${escapeHtml(request.user?.username || "")}</h3>
                <button class="primary-button" data-admin-action="reset-password">Provide Temporary Password</button>
                <button class="delete-button" data-admin-action="dismiss-reset">Dismiss</button>
              </article>`).join(""));
        }
    }

    async function loadReports() {
        const container = document.getElementById("reportsContainer");
        const { data, error } = await supabaseClient
            .from("reports")
            .select("*")
            .eq("status", "PENDING")
            .order("created_at", { ascending: false });
        if (error) {
            container.innerHTML = `<p>${escapeHtml(error.message)}</p>`;
            return;
        }
        container.innerHTML = data?.length ? data.map(report => `
            <article class="item-card" data-report-id="${report.id}" data-post-id="${report.post_id || ""}" data-comment-id="${report.comment_id || ""}">
                <span class="item-type">Reported ${escapeHtml(report.target_type)}</span>
                <h3>${escapeHtml(report.post_name_snapshot || "Reported content")}</h3>
                ${report.reported_content_snapshot ? `<p>${escapeHtml(report.reported_content_snapshot)}</p>` : ""}
                <p><strong>Reason:</strong> ${escapeHtml(report.reason)}</p>
                <div class="admin-actions">
                  <button class="dismiss-button" data-report-action="dismiss">Dismiss</button>
                  <button class="delete-button" data-report-action="delete">Delete Content</button>
                </div>
            </article>`).join("") :
            `<div class="no-items"><p>No reported content at the moment.</p></div>`;
    }

    await loadAccounts();
    await loadPasswordRequests();
    await loadUsernameRequests();
    await loadReports();

    document.getElementById("adminAccountsContainer")?.addEventListener("click", async event => {
        const button = event.target.closest("[data-admin-action]");
        if (!button) return;
        const card = button.closest("[data-user-id],[data-reset-user-id]");
        const userId = card.dataset.userId || card.dataset.resetUserId;
        const action = button.dataset.adminAction;
        if (action === "reset-password") {
            const password = window.prompt("Enter a temporary password (minimum 8 characters):");
            if (!password) return;
            const { data, error } = await supabaseClient.functions.invoke("admin-users", {
                body: { action: "reset_password", userId, password }
            });
            showMessage(error ? error.message : "Temporary password assigned.");
        }
        if (action === "disable-user") {
            const currentlyDisabled = card.dataset.disabled === "true";
            const { data, error } = await supabaseClient.functions.invoke("admin-users", {
                body: { action: "disable_user", userId, disabled: !currentlyDisabled }
            });
            showMessage(error ? error.message : "Account status updated.");
        }
        if (action === "delete-user") {
            if (!confirm("Delete this account permanently?")) return;
            const { data, error } = await supabaseClient.functions.invoke("admin-users", {
                body: { action: "delete_user", userId }
            });
            showMessage(error ? error.message : "Account deleted.");
        }
        if (action === "dismiss-reset") {
            await supabaseClient.from("password_reset_requests").update({
                status: "DISMISSED", reviewed_at: new Date().toISOString(), reviewed_by: state.session.user.id
            }).eq("user_id", userId).eq("status", "PENDING");
        }
        await loadAccounts();
        await loadPasswordRequests();
    });

    document.getElementById("usernameRequestsContainer")?.addEventListener("click", async event => {
        const button = event.target.closest("[data-request-action]");
        if (!button) return;
        const requestId = button.closest("[data-request-id]").dataset.requestId;
        const rpc = button.dataset.requestAction === "approve"
            ? "approve_username_change"
            : "deny_username_change";
        const { error } = await supabaseClient.rpc(rpc, { p_request_id: requestId });
        if (error) showMessage(error.message);
        await loadUsernameRequests();
    });

    document.getElementById("reportsContainer")?.addEventListener("click", async event => {
        const button = event.target.closest("[data-report-action]");
        if (!button) return;
        const card = button.closest("[data-report-id]");
        const reportId = card.dataset.reportId;
        if (button.dataset.reportAction === "dismiss") {
            await supabaseClient.from("reports").update({
                status: "DISMISSED",
                reviewed_at: new Date().toISOString(),
                reviewed_by: state.session.user.id
            }).eq("id", reportId);
        } else {
            if (!confirm("Delete the reported content?")) return;
            if (card.dataset.commentId) {
                await supabaseClient.from("post_comments").delete().eq("id", card.dataset.commentId);
            } else if (card.dataset.postId) {
                await supabaseClient.from("lost_found_posts").delete().eq("id", card.dataset.postId);
            }
            await supabaseClient.from("reports").update({
                status: "RESOLVED",
                reviewed_at: new Date().toISOString(),
                reviewed_by: state.session.user.id
            }).eq("id", reportId);
        }
        await loadReports();
    });
}

if (window.location.pathname.endsWith("/dashboard.html")) initDashboard();
if (window.location.pathname.endsWith("/admin.html")) initAdmin();
