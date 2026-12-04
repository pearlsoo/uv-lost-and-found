/* =========================================================
   CREDENTIALS & STORAGE INITIALIZATION
========================================================= */
const ADMIN_USERNAME = "Admin";
const ADMIN_PASSWORD = "1234";

let users = JSON.parse(localStorage.getItem("users")) || [];
let items = JSON.parse(localStorage.getItem("items")) || [];
let reports = JSON.parse(localStorage.getItem("reports")) || [];
let usernameRequests = JSON.parse(localStorage.getItem("usernameRequests")) || [];
let passwordRequests = JSON.parse(localStorage.getItem("passwordRequests")) || [];
let notifications = JSON.parse(localStorage.getItem("notifications")) || [];
let currentFeedFilter = "ALL";
let currentFeedSort = "newest";
let currentFeedSearch = "";

/* =========================================================
   LOGIN & REGISTRATION TOGGLE (index.html)
========================================================= */
const loginBoxSection = document.getElementById("loginBoxSection");
const registerBoxSection = document.getElementById("registerBoxSection");
const showRegisterBtn = document.getElementById("showRegisterBtn");
const showLoginBtn = document.getElementById("showLoginBtn");
const regRole = document.getElementById("regRole");
const usernameLabel = document.getElementById("usernameLabel");
const regUsername = document.getElementById("regUsername");
const regProgramLabel = document.getElementById("regProgramLabel");
const regProgram = document.getElementById("regProgram");
const regYearLevel = document.getElementById("regYearLevel");

if (showRegisterBtn && showLoginBtn) {
    showRegisterBtn.addEventListener("click", function(e) {
        e.preventDefault();
        loginBoxSection.style.display = "none";
        registerBoxSection.style.display = "block";
        document.body.classList.add("registration-mode");
    });

    showLoginBtn.addEventListener("click", function(e) {
        e.preventDefault();
        registerBoxSection.style.display = "none";
        loginBoxSection.style.display = "block";
        document.body.classList.remove("registration-mode");
    });
}

// Show username-format feedback separately from missing-field feedback.
const usernameGroup = regUsername ? regUsername.closest('.login-form-group') : null;
let usernameFormatErrorEl = null;
if (usernameGroup) {
    usernameFormatErrorEl = document.createElement("p");
    usernameFormatErrorEl.className = "username-format-error";
    usernameFormatErrorEl.setAttribute("aria-live", "polite");
    usernameGroup.appendChild(usernameFormatErrorEl);
}

// Add Repeat Password Field dynamically right under regPassword if not present
const regPasswordInput = document.getElementById("regPassword");
if (regPasswordInput && !document.getElementById("regRepeatPassword")) {
    const passwordGroup = regPasswordInput.closest('.login-form-group');
    if (passwordGroup) {
        const repeatGroup = document.createElement("div");
        repeatGroup.className = "login-form-group";
        repeatGroup.innerHTML = `
            <label for="regRepeatPassword">Repeat Password</label>
            <div class="input-wrapper">
                <input type="password" id="regRepeatPassword" placeholder="Repeat your password" required>
            </div>
        `;
        passwordGroup.parentNode.insertBefore(repeatGroup, passwordGroup.nextSibling);
    }
}

const registerForm = document.getElementById("registerForm");

function hasRequiredValue(field) {
    if (["regPassword", "regRepeatPassword", "password"].includes(field.id)) return field.value.length > 0;
    return field.value.trim().length > 0;
}

function setRequiredFieldError(field, message) {
    const group = field.closest(".login-form-group");
    if (!group) return;

    let error = group.querySelector(".required-field-error");
    if (!error) {
        error = document.createElement("p");
        error.className = "required-field-error";
        error.id = `${field.id}-required-error`;
        group.appendChild(error);
    }

    error.textContent = message;
    group.classList.add("field-invalid");
    field.setAttribute("aria-invalid", "true");
    field.setAttribute("aria-describedby", error.id);
}

function clearRequiredFieldError(field) {
    const group = field.closest(".login-form-group");
    if (!group) return;

    group.classList.remove("field-invalid");
    field.removeAttribute("aria-invalid");
    field.removeAttribute("aria-describedby");
    const error = group.querySelector(".required-field-error");
    if (error) error.remove();
}

if (registerForm) {
    registerForm.noValidate = true;
    registerForm.dataset.validationAttempted = "false";
    registerForm.querySelectorAll("[required]").forEach(field => {
        const updateError = () => {
            if (hasRequiredValue(field)) {
                clearRequiredFieldError(field);
            } else if (registerForm.dataset.validationAttempted === "true") {
                setRequiredFieldError(
                    field,
                    field.tagName === "SELECT" ? "Please select an option." : "This field is required."
                );
            }
        };
        field.addEventListener("input", updateError);
        field.addEventListener("change", updateError);
    });
}

// Add a small, accessible show/hide control to account password fields.
function addPasswordVisibilityToggle(input) {
    const wrapper = input.closest(".input-wrapper");
    if (!wrapper) return;
    wrapper.classList.add("has-password-visibility-toggle");

    const toggle = wrapper.querySelector(".password-visibility-toggle") || document.createElement("button");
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
    if (toggle.parentNode !== wrapper) wrapper.appendChild(toggle);
}

document.querySelectorAll("input[type='password']").forEach(addPasswordVisibilityToggle);

// Add the profile-picture preview and optional delete control to registration.
const regProfilePicInput = document.getElementById("regProfilePic");
let resetRegistrationPhotoPreview = function() {};
if (regProfilePicInput) {
    const picParent = regProfilePicInput.parentNode;
    regProfilePicInput.style.display = "none"; // Hide standard file chooser
    
    const profileUploadWrapper = document.createElement("div");
    profileUploadWrapper.style.display = "flex";
    profileUploadWrapper.style.flexDirection = "column";
    profileUploadWrapper.style.alignItems = "center";
    profileUploadWrapper.style.gap = "8px";
    profileUploadWrapper.style.marginTop = "8px";
    
    const previewFrame = document.createElement("div");
    previewFrame.className = "registration-photo-frame";

    const circleContainer = document.createElement("div");
    circleContainer.id = "regSquarePreview";
    circleContainer.setAttribute("aria-label", "Profile picture preview");
    circleContainer.style.width = "90px";
    circleContainer.style.height = "90px";
    circleContainer.style.borderRadius = "50%";
    circleContainer.style.background = "#f0f4f1";
    circleContainer.style.color = "#9aa8a0";
    circleContainer.style.display = "flex";
    circleContainer.style.alignItems = "center";
    circleContainer.style.justifyContent = "center";
    circleContainer.style.fontSize = "34px";
    circleContainer.style.overflow = "hidden";
    circleContainer.style.border = "2px dashed #b8c9be";
    circleContainer.style.cursor = "pointer";
    circleContainer.style.opacity = "0.85";
    circleContainer.innerHTML = `<svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path><circle cx="12" cy="13" r="4"></circle></svg>`;
    
    const uploadText = document.createElement("a");
    uploadText.href = "#";
    uploadText.style.fontSize = "13px";
    uploadText.style.color = "#1bb86b";
    uploadText.style.fontWeight = "600";
    uploadText.style.textDecoration = "none";
    uploadText.textContent = "Upload Profile Picture";

    const deletePhotoButton = document.createElement("button");
    deletePhotoButton.type = "button";
    deletePhotoButton.className = "registration-photo-delete";
    deletePhotoButton.setAttribute("aria-label", "Delete uploaded profile picture");
    deletePhotoButton.title = "Delete profile picture";
    deletePhotoButton.hidden = true;
    deletePhotoButton.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"></path><path d="M8 6V4h8v2"></path><path d="M19 6l-1 14H6L5 6"></path><path d="M10 11v5M14 11v5"></path></svg>`;

    resetRegistrationPhotoPreview = function() {
        circleContainer.style.border = "2px dashed #b8c9be";
        circleContainer.style.opacity = "0.85";
        circleContainer.innerHTML = `<svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path><circle cx="12" cy="13" r="4"></circle></svg>`;
        deletePhotoButton.hidden = true;
    };

    circleContainer.addEventListener("click", () => regProfilePicInput.click());
    uploadText.addEventListener("click", (e) => {
        e.preventDefault();
        regProfilePicInput.click();
    });

    deletePhotoButton.addEventListener("click", () => {
        requestActionConfirmation(
            "delete",
            () => {
                regProfilePicInput.value = "";
                resetRegistrationPhotoPreview();
                uploadText.focus();
            },
            "Are you sure you want to delete the uploaded profile picture?",
            "Delete"
        );
    });
    
    regProfilePicInput.addEventListener("change", function(e) {
        const file = e.target.files[0];
        if (file) {
            const reader = new FileReader();
            reader.onload = function(evt) {
                if (typeof evt.target.result !== "string") {
                    showActionMessage("Unable to read the selected profile picture. Please try another image.", "Unable to upload photo");
                    regProfilePicInput.value = "";
                    resetRegistrationPhotoPreview();
                    return;
                }
                circleContainer.style.border = "2px solid #1bb86b";
                circleContainer.style.opacity = "1";
                circleContainer.innerHTML = "";
                const image = document.createElement("img");
                image.src = evt.target.result;
                image.alt = "Uploaded profile picture";
                image.style.width = "100%";
                image.style.height = "100%";
                image.style.objectFit = "cover";
                circleContainer.appendChild(image);
                deletePhotoButton.hidden = false;
            };
            reader.onerror = function() {
                showActionMessage("Unable to read the selected profile picture. Please try again.", "Unable to upload photo");
            };
            reader.readAsDataURL(file);
        }
    });
    
    previewFrame.appendChild(circleContainer);
    previewFrame.appendChild(deletePhotoButton);
    profileUploadWrapper.appendChild(previewFrame);
    profileUploadWrapper.appendChild(uploadText);
    picParent.appendChild(profileUploadWrapper);
}

function updateRoleBasedFields() {
    const isStudent = regRole && regRole.value === "Student";

    if (usernameLabel && regUsername) {
        if (isStudent) {
            usernameLabel.textContent = "Student ID (Exactly 8 digits)";
            regUsername.placeholder = "e.g. 20261234";
        } else {
            usernameLabel.textContent = "Username (up to 15 alphanumeric characters)";
            regUsername.placeholder = "e.g. SirChan26";
        }
    }

    if (regProgramLabel && regProgram) {
        if (isStudent) {
            regProgramLabel.textContent = "Program";
            regProgram.placeholder = "e.g. BSIT";
        } else {
            regProgramLabel.textContent = "Designation";
            regProgram.placeholder = "e.g. Instructor / Office Staff";
        }
    }

    if (regYearLevel) {
        if (isStudent) {
            if (!regYearLevel.value || regYearLevel.value === "N/A") {
                regYearLevel.value = "1st yr";
            }
        } else {
            regYearLevel.value = "N/A";
        }
    }

    if (regUsername) {
        regUsername.value = "";
    }
    if (usernameFormatErrorEl) usernameFormatErrorEl.textContent = "";
}

if (regRole && usernameLabel && regUsername) {
    regRole.addEventListener("change", updateRoleBasedFields);
    updateRoleBasedFields();

    regUsername.addEventListener("input", function() {
        const val = regUsername.value;
        const role = regRole.value;

        if (role === "Student") {
            if (/[^0-9]/.test(val)) {
                usernameFormatErrorEl.textContent = "Error: Please input digits only (numbers).";
            } else if (val.length > 0 && val.length !== 8) {
                usernameFormatErrorEl.textContent = `Student ID must be exactly 8 digits (${val.length}/8).`;
            } else {
                usernameFormatErrorEl.textContent = "";
            }
        } else {
            if (!/^[a-zA-Z0-9]*$/.test(val) || val.length > 15) {
                usernameFormatErrorEl.textContent = "Combination of letters and numbers up to 15 characters only.";
            } else {
                usernameFormatErrorEl.textContent = "";
            }
        }
    });
}

/* =========================================================
   REGISTRATION SUBMISSION WITH VALIDATIONS
========================================================= */
if (registerForm) {
    registerForm.addEventListener("submit", function(e) {
        e.preventDefault();
        registerForm.dataset.validationAttempted = "true";
        const missingFields = Array.from(registerForm.querySelectorAll("[required]"))
            .filter(field => !hasRequiredValue(field));

        missingFields.forEach(field => {
            setRequiredFieldError(
                field,
                field.tagName === "SELECT" ? "Please select an option." : "This field is required."
            );
        });

        if (missingFields.length) {
            missingFields[0].focus();
            return;
        }

        const role = regRole.value;
        const usernameVal = regUsername.value.trim();
        const passwordVal = document.getElementById("regPassword").value;
        const repeatPasswordVal = document.getElementById("regRepeatPassword") ? document.getElementById("regRepeatPassword").value : passwordVal;
        const fullName = document.getElementById("regFullname").value.trim();
        const program = document.getElementById("regProgram").value.trim();
        const yearLevel = document.getElementById("regYearLevel").value;
        const profilePicInput = document.getElementById("regProfilePic");

        if (role === "Student" && !/^\d{8}$/.test(usernameVal)) {
            showActionMessage("Student ID must be exactly 8 digits numbers!", "Invalid student ID");
            return;
        }

        if ((role === "Faculty" || role === "Staff") && (!/^[a-zA-Z0-9]{1,15}$/.test(usernameVal))) {
            showActionMessage("Username must be a combination of letters and numbers up to 15 characters!", "Invalid username");
            return;
        }

        if (passwordVal !== repeatPasswordVal) {
            showActionMessage("Passwords do not match! Please re-enter.", "Passwords do not match");
            return;
        }

        if (usernameVal.toLowerCase() === "admin") {
            showActionMessage("This username is reserved.", "Username unavailable");
            return;
        }

        if (users.some(u => u.username.toLowerCase() === usernameVal.toLowerCase())) {
            showActionMessage("Username / Student ID is already taken.", "Username unavailable");
            return;
        }

        if (profilePicInput.files && profilePicInput.files[0]) {
            const reader = new FileReader();
            reader.onload = function(evt) {
                saveNewUser(usernameVal, passwordVal, fullName, program, yearLevel, role, evt.target.result);
            };
            reader.readAsDataURL(profilePicInput.files[0]);
        } else {
            saveNewUser(usernameVal, passwordVal, fullName, program, yearLevel, role, "");
        }
    });
}

function saveNewUser(username, password, fullName, program, yearLevel, role, profilePic) {
    users.push({ username, password, fullName, program, yearLevel, role, profilePic });
    localStorage.setItem("users", JSON.stringify(users));
    
    showActionMessage("Account Registered Successfully!", "Account registered");
    
    registerForm.reset();
    registerForm.dataset.validationAttempted = "false";
    registerForm.querySelectorAll("[required]").forEach(clearRequiredFieldError);
    resetRegistrationPhotoPreview();
    if (usernameFormatErrorEl) usernameFormatErrorEl.textContent = "";
    registerBoxSection.style.display = "none";
    loginBoxSection.style.display = "block";
    document.body.classList.remove("registration-mode");
}

/* =========================================================
   FORGOT PASSWORD REQUEST
========================================================= */
const forgotPasswordLink = document.getElementById("forgotPasswordLink");
const loginMessageModal = document.getElementById("loginMessageModal");
const loginMessageTitle = document.getElementById("loginMessageTitle");
const loginMessageText = document.getElementById("loginMessageText");
const loginMessageForm = document.getElementById("loginMessageForm");
const loginMessageCancel = document.getElementById("loginMessageCancel");
const loginMessageSubmit = document.getElementById("loginMessageSubmit");
const resetUsernameField = document.getElementById("resetUsernameField");
const resetUsernameInput = document.getElementById("resetUsername");
let loginMessageMode = "notice";
let loginMessageReturnFocus = null;
let resetRequestUsername = "";

function openLoginMessage(title, message, mode, submitLabel, showUsername, showCancel) {
    if (!loginMessageModal || !loginMessageTitle || !loginMessageText || !loginMessageForm ||
        !loginMessageCancel || !loginMessageSubmit || !resetUsernameField || !resetUsernameInput) {
        console.error("Unable to open the login message dialog.");
        return;
    }

    loginMessageMode = mode;
    loginMessageReturnFocus = document.activeElement;
    loginMessageTitle.textContent = title;
    loginMessageText.textContent = message;
    resetUsernameField.style.display = showUsername ? "block" : "none";
    resetUsernameInput.required = showUsername;
    loginMessageCancel.style.display = showCancel ? "" : "none";
    loginMessageSubmit.textContent = submitLabel;
    loginMessageModal.style.display = "flex";

    if (showUsername) {
        resetUsernameInput.value = "";
        resetUsernameInput.focus();
    } else {
        loginMessageSubmit.focus();
    }
}

function closeLoginMessage() {
    if (!loginMessageModal) return;
    loginMessageModal.style.display = "none";
    const returnFocus = loginMessageReturnFocus;
    loginMessageReturnFocus = null;
    resetRequestUsername = "";
    if (returnFocus && returnFocus.isConnected) returnFocus.focus();
}

if (forgotPasswordLink) {
    forgotPasswordLink.addEventListener("click", function(e) {
        e.preventDefault();
        openLoginMessage(
            "Request password reset",
            "Enter your username to request a password reset. The request requires admin approval.",
            "forgot-lookup",
            "Continue",
            true,
            true
        );
    });
}

if (loginMessageForm) {
    loginMessageForm.noValidate = true;
    loginMessageForm.addEventListener("submit", function(event) {
        event.preventDefault();

        if (loginMessageMode === "forgot-lookup") {
            const enteredUsername = resetUsernameInput.value.trim();
            if (!enteredUsername) {
                loginMessageText.textContent = "Please enter your username.";
                resetUsernameInput.focus();
                return;
            }
            const storedUsers = JSON.parse(localStorage.getItem("users")) || users;
            const foundUser = storedUsers.find(user =>
                user.username.toLowerCase() === enteredUsername.toLowerCase()
            );

            if (!foundUser) {
                openLoginMessage("Account not found", "This account does not exist.", "notice", "OK", false, false);
                return;
            }

            const existingRequests = JSON.parse(localStorage.getItem("passwordRequests")) || [];
            if (existingRequests.some(request =>
                request.username.toLowerCase() === foundUser.username.toLowerCase()
            )) {
                openLoginMessage(
                    "Password reset pending",
                    `A password reset request for user "${foundUser.username}" is still pending admin approval. Kindly wait for admin feedback.`,
                    "notice",
                    "OK",
                    false,
                    false
                );
                return;
            }

            resetRequestUsername = foundUser.username;
            openLoginMessage(
                "Confirm password reset",
                `Submit a password reset request for ${foundUser.username}? Admin approval is required.`,
                "forgot-submit",
                "Submit Request",
                false,
                true
            );
            return;
        }

        if (loginMessageMode === "forgot-submit") {
            const existingRequests = JSON.parse(localStorage.getItem("passwordRequests")) || [];
            existingRequests.push({
                id: Date.now().toString(),
                username: resetRequestUsername,
                requestedAt: new Date().toLocaleString()
            });
            localStorage.setItem("passwordRequests", JSON.stringify(existingRequests));
            resetRequestUsername = "";
            openLoginMessage(
                "Request submitted",
                "Your password reset request was submitted and is waiting for admin approval.",
                "notice",
                "OK",
                false,
                false
            );
            return;
        }

        closeLoginMessage();
    });
}

if (loginMessageCancel) {
    loginMessageCancel.addEventListener("click", closeLoginMessage);
}
if (loginMessageModal) {
    loginMessageModal.addEventListener("click", event => {
        if (event.target === loginMessageModal) closeLoginMessage();
    });
    document.addEventListener("keydown", event => {
        if (event.key === "Escape" && loginMessageModal.style.display !== "none") {
            closeLoginMessage();
        }
    });
}

/* =========================================================
   LOGIN HANDLER
========================================================= */
const loginForm = document.getElementById("loginForm");
if (loginForm) {
    loginForm.noValidate = true;
    loginForm.addEventListener("submit", function(event) {
        event.preventDefault();
        const usernameInput = document.getElementById("username").value.trim();
        const passwordInput = document.getElementById("password").value;

        if (!usernameInput || !passwordInput) {
            openLoginMessage("Missing login details", "Enter your username and password to continue.", "notice", "OK", false, false);
            return;
        }

        if (usernameInput === ADMIN_USERNAME && passwordInput === ADMIN_PASSWORD) {
            localStorage.setItem("loggedIn", "true");
            localStorage.setItem("username", usernameInput);
            localStorage.setItem("role", "admin");
            window.location.href = "admin.html";
            return;
        }

        let storedUsers = JSON.parse(localStorage.getItem("users")) || users;
        const matchedUser = storedUsers.find(u => u.username === usernameInput && u.password === passwordInput);
        if (matchedUser) {
            localStorage.setItem("loggedIn", "true");
            localStorage.setItem("username", matchedUser.username);
            localStorage.setItem("role", "user");
            window.location.href = "dashboard.html";
            return;
        }

        openLoginMessage("Login failed", "Invalid username or password.", "notice", "OK", false, false);
    });
}

/* =========================================================
   SESSION ROUTING CHECK
========================================================= */
const loggedIn = localStorage.getItem("loggedIn");
const currentUsername = localStorage.getItem("username");
const currentRole = localStorage.getItem("role");

const actionConfirmationModal = document.getElementById("actionConfirmationModal");
const actionConfirmationTitle = document.getElementById("actionConfirmationTitle");
const actionConfirmationMessage = document.getElementById("actionConfirmationMessage");
const actionConfirmationCancel = document.getElementById("actionConfirmationCancel");
const actionConfirmationConfirm = document.getElementById("actionConfirmationConfirm");
const actionConfirmationInputField = document.getElementById("actionConfirmationInputField");
const actionConfirmationInput = document.getElementById("actionConfirmationInput");
const actionConfirmationInputError = document.getElementById("actionConfirmationInputError");
const passwordResetSuccessModal = document.getElementById("passwordResetSuccessModal");
const passwordResetSuccessMessage = document.getElementById("passwordResetSuccessMessage");
const closePasswordResetSuccess = document.getElementById("closePasswordResetSuccess");
const profileUpdatedSuccessModal = document.getElementById("profileUpdatedSuccessModal");
const closeProfileUpdatedSuccess = document.getElementById("closeProfileUpdatedSuccess");
const profileUpdatedSuccessTitle = document.getElementById("profileUpdatedSuccessTitle");
const profileUpdatedSuccessMessage = document.getElementById("profileUpdatedSuccessMessage");
let pendingConfirmationCallback = null;
let confirmationReturnFocus = null;
let pendingConfirmationInputTrimRequired = false;
let profileSaveConfirmationActive = false;

if (actionConfirmationInput) {
    actionConfirmationInput.addEventListener("input", () => {
        if (actionConfirmationInput.value.length > 0) {
            actionConfirmationInput.removeAttribute("aria-invalid");
            if (actionConfirmationInputError) actionConfirmationInputError.textContent = "";
        }
    });
}

function showProfileUpdatedSuccess(message = "Profile updated successfully!", title = "Success") {
    if (!profileUpdatedSuccessModal || !closeProfileUpdatedSuccess) {
        console.error("Unable to open the profile update success dialog.");
        return;
    }

    if (profileUpdatedSuccessTitle) profileUpdatedSuccessTitle.textContent = title;
    if (profileUpdatedSuccessMessage) profileUpdatedSuccessMessage.textContent = message;
    profileUpdatedSuccessModal.style.display = "flex";
    closeProfileUpdatedSuccess.focus();
}

function closeProfileUpdatedSuccessDialog() {
    if (profileUpdatedSuccessModal) profileUpdatedSuccessModal.style.display = "none";
}

if (closeProfileUpdatedSuccess) {
    closeProfileUpdatedSuccess.addEventListener("click", closeProfileUpdatedSuccessDialog);
}
if (profileUpdatedSuccessModal) {
    profileUpdatedSuccessModal.addEventListener("click", event => {
        if (event.target === profileUpdatedSuccessModal) closeProfileUpdatedSuccessDialog();
    });
    document.addEventListener("keydown", event => {
        if (event.key === "Escape" && profileUpdatedSuccessModal.style.display !== "none") {
            closeProfileUpdatedSuccessDialog();
        }
    });
}

function showPasswordResetSuccess(username) {
    if (!passwordResetSuccessModal || !passwordResetSuccessMessage || !closePasswordResetSuccess) {
        console.error("Unable to open the password reset success dialog.");
        return;
    }

    passwordResetSuccessMessage.textContent =
        `Password successfully reset! Temporary password assigned to ${username}.`;
    passwordResetSuccessModal.style.display = "flex";
    closePasswordResetSuccess.focus();
}

function closePasswordResetSuccessDialog() {
    if (passwordResetSuccessModal) passwordResetSuccessModal.style.display = "none";
}

if (closePasswordResetSuccess) {
    closePasswordResetSuccess.addEventListener("click", closePasswordResetSuccessDialog);
}
if (passwordResetSuccessModal) {
    passwordResetSuccessModal.addEventListener("click", event => {
        if (event.target === passwordResetSuccessModal) closePasswordResetSuccessDialog();
    });
    document.addEventListener("keydown", event => {
        if (event.key === "Escape" && passwordResetSuccessModal.style.display !== "none") {
            closePasswordResetSuccessDialog();
        }
    });
}

function requestActionConfirmation(action, callback, message, actionLabel, options = {}) {
    if (!actionConfirmationModal || !actionConfirmationMessage || !actionConfirmationCancel || !actionConfirmationConfirm) {
        console.error("Unable to open the action confirmation dialog.");
        return;
    }
    if (options.inputLabel && (!actionConfirmationInputField || !actionConfirmationInput)) {
        console.error("Unable to open the confirmation input.");
        return;
    }

    pendingConfirmationCallback = callback;
    confirmationReturnFocus = document.activeElement;
    pendingConfirmationInputTrimRequired = Boolean(options.inputTrimRequired);
    if (actionConfirmationTitle) {
        actionConfirmationTitle.textContent = options.title || "Confirm action";
    }
    actionConfirmationMessage.textContent = message || (action === "dismiss"
        ? "Are you sure you want to dismiss this?"
        : "Are you sure you want to delete this?");
    actionConfirmationConfirm.textContent = actionLabel || (action === "dismiss" ? "Dismiss" : "Delete");
    const isDestructive = action === "delete" || action === "deny";
    actionConfirmationConfirm.className = `action-confirmation-confirm ${isDestructive ? "delete-button" : "primary-button"}`;
    actionConfirmationCancel.style.display = options.showCancel === false ? "none" : "";
    if (actionConfirmationInputField && actionConfirmationInput) {
        const showInput = Boolean(options.inputLabel);
        actionConfirmationInputField.style.display = showInput ? "block" : "none";
        actionConfirmationInputField.querySelector("label").textContent = options.inputLabel || "";
        actionConfirmationInput.value = "";
        actionConfirmationInput.required = showInput;
        if (actionConfirmationInputError) actionConfirmationInputError.textContent = "";
    }
    actionConfirmationModal.style.display = "flex";
    if (options.inputLabel && actionConfirmationInput) {
        actionConfirmationInput.focus();
    } else if (options.showCancel === false) {
        actionConfirmationConfirm.focus();
    } else {
        actionConfirmationCancel.focus();
    }
}

function showActionMessage(message, title = "Notice") {
    requestActionConfirmation("submit", null, message, "OK", {
        title,
        showCancel: false
    });
}

function resolveActionConfirmation(confirmed) {
    if (!actionConfirmationModal) return;
    if (confirmed && actionConfirmationInput && actionConfirmationInput.required) {
        const isBlank = pendingConfirmationInputTrimRequired
            ? !actionConfirmationInput.value.trim()
            : actionConfirmationInput.value.length === 0;
        if (isBlank) {
            if (actionConfirmationInputError) {
                actionConfirmationInputError.textContent = pendingConfirmationInputTrimRequired
                    ? "Please enter a reason."
                    : "This field is required.";
            }
            actionConfirmationInput.setAttribute("aria-invalid", "true");
            actionConfirmationInput.focus();
            return;
        }
    }
    const callback = pendingConfirmationCallback;
    const returnFocus = confirmationReturnFocus;
    const inputValue = actionConfirmationInput ? actionConfirmationInput.value : "";
    profileSaveConfirmationActive = false;
    pendingConfirmationCallback = null;
    confirmationReturnFocus = null;
    pendingConfirmationInputTrimRequired = false;
    actionConfirmationModal.style.display = "none";
    if (actionConfirmationInput) {
        actionConfirmationInput.value = "";
        actionConfirmationInput.required = false;
        actionConfirmationInput.removeAttribute("aria-invalid");
    }
    if (actionConfirmationInputError) actionConfirmationInputError.textContent = "";
    if (actionConfirmationInputField) actionConfirmationInputField.style.display = "none";
    actionConfirmationCancel.style.display = "";
    if (returnFocus && returnFocus.isConnected) returnFocus.focus();
    if (confirmed && callback) callback(inputValue);
}

if (actionConfirmationModal) {
    actionConfirmationModal.addEventListener("click", event => {
        if (event.target === actionConfirmationModal) resolveActionConfirmation(false);
    });
    document.addEventListener("keydown", event => {
        if (event.key === "Escape" && actionConfirmationModal.style.display !== "none") {
            resolveActionConfirmation(false);
        }
    });
}
if (actionConfirmationCancel) {
    actionConfirmationCancel.addEventListener("click", () => resolveActionConfirmation(false));
}
if (actionConfirmationConfirm) {
    actionConfirmationConfirm.addEventListener("click", () => resolveActionConfirmation(true));
}

if (window.location.pathname.includes("dashboard.html")) {
    if (loggedIn !== "true" || currentRole !== "user") window.location.href = "index.html";
}
if (window.location.pathname.includes("admin.html")) {
    if (loggedIn !== "true" || currentRole !== "admin") window.location.href = "index.html";
}

/* =========================================================
   USER DASHBOARD PROFILE LOGIC
========================================================= */
const profileNavButton = document.getElementById("profileNavButton");
const backNavButton = document.getElementById("backNavButton");
const profileSection = document.getElementById("profileSection");
const mainDashboardContent = document.getElementById("mainDashboardContent");
const profileUnsavedChangesModal = document.getElementById("profileUnsavedChangesModal");
const closeProfileUnsavedChanges = document.getElementById("closeProfileUnsavedChanges");
const discardProfileChanges = document.getElementById("discardProfileChanges");
const profileTrackedFieldIds = [
    "profileFullName",
    "profileUsername",
    "profileProgram",
    "profileYearLevel",
    "oldPassword",
    "newPassword"
];
let profileBaseline = null;
let profileHasUnsavedChanges = false;
let pendingProfileNavigation = null;
let profileHistoryStateActive = false;

function getProfileFieldValues() {
    return profileTrackedFieldIds.reduce((values, id) => {
        const field = document.getElementById(id);
        if (field) values[id] = field.value;
        return values;
    }, {});
}

function updateProfileDirtyState() {
    if (!profileBaseline) {
        profileHasUnsavedChanges = false;
        return;
    }
    profileHasUnsavedChanges = profileTrackedFieldIds.some(id => {
        const field = document.getElementById(id);
        return field && field.value !== profileBaseline[id];
    });
}

function captureProfileBaseline() {
    profileBaseline = getProfileFieldValues();
    profileHasUnsavedChanges = false;
}

function showProfileUnsavedChanges(onDiscard) {
    if (!profileUnsavedChangesModal) {
        console.error("Unable to open the unsaved changes dialog.");
        return;
    }
    pendingProfileNavigation = onDiscard;
    profileUnsavedChangesModal.style.display = "flex";
    if (discardProfileChanges) discardProfileChanges.focus();
}

function closeProfileUnsavedChangesDialog() {
    if (profileUnsavedChangesModal) profileUnsavedChangesModal.style.display = "none";
    pendingProfileNavigation = null;
}

function discardProfileEdits() {
    if (profileBaseline) {
        profileTrackedFieldIds.forEach(id => {
            const field = document.getElementById(id);
            if (field && Object.prototype.hasOwnProperty.call(profileBaseline, id)) {
                field.value = profileBaseline[id];
            }
        });
    }
    updateProfileDirtyState();
    const proceed = pendingProfileNavigation;
    closeProfileUnsavedChangesDialog();
    if (proceed) proceed();
}

function trackProfileFieldChanges() {
    profileTrackedFieldIds.forEach(id => {
        const field = document.getElementById(id);
        if (field) {
            field.addEventListener("input", updateProfileDirtyState);
            field.addEventListener("change", updateProfileDirtyState);
        }
    });
}

trackProfileFieldChanges();

function showProfileView() {
    if (!profileSection || profileSection.style.display !== "none") return;
    if (!profileHistoryStateActive) {
        window.history.pushState({ profileView: true }, "", window.location.href);
        profileHistoryStateActive = true;
    }
    profileSection.style.display = "block";
    mainDashboardContent.style.display = "none";
    if (backNavButton) backNavButton.style.display = "flex";
    loadProfileData();
}

function showHomeView() {
    updateProfileDirtyState();
    if (profileHasUnsavedChanges && !profileSaveConfirmationActive) {
        showProfileUnsavedChanges(showHomeView);
        return;
    }
    profileSection.style.display = "none";
    mainDashboardContent.style.display = "block";
    if (backNavButton) backNavButton.style.display = "none";
}

if (profileNavButton) profileNavButton.addEventListener("click", showProfileView);
if (backNavButton) backNavButton.addEventListener("click", showHomeView);
if (closeProfileUnsavedChanges) {
    closeProfileUnsavedChanges.addEventListener("click", closeProfileUnsavedChangesDialog);
}
if (discardProfileChanges) {
    discardProfileChanges.addEventListener("click", discardProfileEdits);
}

window.addEventListener("popstate", () => {
    if (!profileSection || profileSection.style.display === "none") {
        profileHistoryStateActive = false;
        return;
    }
    profileHistoryStateActive = false;
    updateProfileDirtyState();
    if (profileSaveConfirmationActive) {
        window.history.pushState({ profileView: true }, "", window.location.href);
        profileHistoryStateActive = true;
        return;
    }
    if (!profileHasUnsavedChanges) return;

    window.history.pushState({ profileView: true }, "", window.location.href);
    profileHistoryStateActive = true;
    showProfileUnsavedChanges(() => window.history.back());
});

window.addEventListener("beforeunload", event => {
    updateProfileDirtyState();
    if (!profileSection || profileSection.style.display === "none" || !profileHasUnsavedChanges || profileSaveConfirmationActive) return;
    event.preventDefault();
    event.returnValue = "";
});

function updateProfileRoleFieldLabel(user) {
    const programLabel = document.getElementById("profileProgramLabel");
    const yearLevelSelect = document.getElementById("profileYearLevel");
    const isStudent = user && user.role === "Student";

    if (programLabel) {
        programLabel.textContent = isStudent ? "Program" : "Designation";
    }

    if (yearLevelSelect) {
        yearLevelSelect.value = isStudent ? (user.yearLevel || "3rd yr") : "N/A";
    }
}

function loadProfileData() {
    const user = users.find(u => u.username === currentUsername);
    if (!user) return;

    if (document.getElementById("profileFullName")) {
        document.getElementById("profileFullName").value = user.fullName || "";
        document.getElementById("profileUsername").value = user.username || "";
        document.getElementById("profileProgram").value = user.program || "";
        document.getElementById("profileYearLevel").value = user.yearLevel || "3rd yr";
    }

    updateProfileRoleFieldLabel(user);
    document.getElementById("oldPassword").value = "";
    document.getElementById("newPassword").value = "";
    captureProfileBaseline();

    const avatarDisplay = document.getElementById("profileAvatarDisplay");
    const navAvatarContainer = document.getElementById("navAvatarContainer");
    const feedUserAvatar = document.getElementById("feedUserAvatar");

    const avatarImage = user.profilePic
        ? `<img src="${escapeHTML(user.profilePic)}" alt="" style="width:100%; height:100%; object-fit:cover; border-radius:50%;">`
        : "";
    if (avatarDisplay) avatarDisplay.innerHTML = avatarImage;
    if (navAvatarContainer) navAvatarContainer.innerHTML = avatarImage;
    if (feedUserAvatar) feedUserAvatar.innerHTML = avatarImage || "";
    if (deleteProfilePictureOption) deleteProfilePictureOption.disabled = !user.profilePic;
    updateNotificationsBadge();
}

const profilePicUpload = document.getElementById("profilePicUpload");
const profilePictureMenuButton = document.getElementById("profilePictureMenuButton");
const profilePictureMenu = document.getElementById("profilePictureMenu");
const uploadProfilePictureOption = document.getElementById("uploadProfilePictureOption");
const deleteProfilePictureOption = document.getElementById("deleteProfilePictureOption");

function setProfilePictureMenuOpen(isOpen) {
    if (!profilePictureMenu || !profilePictureMenuButton) return;
    profilePictureMenu.hidden = !isOpen;
    profilePictureMenuButton.setAttribute("aria-expanded", isOpen ? "true" : "false");
}

function saveProfilePicture(profilePicture) {
    const user = users.find(u => u.username === currentUsername);
    if (!user) return;
    const previousProfilePicture = user.profilePic;
    if (profilePicture) user.profilePic = profilePicture;
    else delete user.profilePic;

    try {
        localStorage.setItem("users", JSON.stringify(users));
    } catch (error) {
        if (previousProfilePicture) user.profilePic = previousProfilePicture;
        else delete user.profilePic;
        console.error("Unable to save profile picture:", error);
        showActionMessage("Unable to save the profile picture. Please try again.", "Unable to save photo");
        return;
    }

    loadProfileData();
    displayItems();
    showActionMessage(profilePicture ? "Profile picture updated!" : "Profile picture deleted.", "Profile picture");
}

if (profilePictureMenuButton && profilePictureMenu) {
    profilePictureMenuButton.addEventListener("click", () => {
        setProfilePictureMenuOpen(profilePictureMenu.hidden);
    });
    document.addEventListener("click", event => {
        if (!profilePictureMenu.contains(event.target) && !profilePictureMenuButton.contains(event.target)) {
            setProfilePictureMenuOpen(false);
        }
    });
    document.addEventListener("keydown", event => {
        if (event.key === "Escape" && !profilePictureMenu.hidden) {
            setProfilePictureMenuOpen(false);
            profilePictureMenuButton.focus();
        }
    });
}

if (uploadProfilePictureOption && profilePicUpload) {
    uploadProfilePictureOption.addEventListener("click", () => {
        setProfilePictureMenuOpen(false);
        profilePicUpload.click();
    });
}

if (deleteProfilePictureOption) {
    deleteProfilePictureOption.addEventListener("click", () => {
        if (!users.find(user => user.username === currentUsername && user.profilePic)) return;
        setProfilePictureMenuOpen(false);
        requestActionConfirmation("delete", () => saveProfilePicture(""), "Are you sure you want to delete your profile picture?", "Delete");
    });
}

if (profilePicUpload) {
    profilePicUpload.addEventListener("change", function(e) {
        const file = e.target.files[0];
        if (file) {
            const reader = new FileReader();
            reader.onload = function(evt) {
                if (typeof evt.target.result !== "string") {
                    console.error("Unable to read the selected profile picture.");
                    showActionMessage("Unable to read the selected profile picture. Please try another image.", "Unable to upload photo");
                    return;
                }
                requestActionConfirmation("save", () => saveProfilePicture(evt.target.result), "Are you sure you want to use this as your new profile picture?", "Upload Picture");
            };
            reader.onerror = function() {
                console.error("Unable to read profile picture:", reader.error);
                showActionMessage("Unable to read the selected profile picture. Please try again.", "Unable to upload photo");
            };
            reader.readAsDataURL(file);
        }
        profilePicUpload.value = "";
    });
}

const saveGeneralProfileBtn = document.getElementById("saveGeneralProfileBtn");
if (saveGeneralProfileBtn) {
    saveGeneralProfileBtn.addEventListener("click", function() {
        const user = users.find(u => u.username === currentUsername);
        if (!user) return;
        profileSaveConfirmationActive = true;
        requestActionConfirmation("save", () => {
            user.fullName = document.getElementById("profileFullName").value.trim();
            user.program = document.getElementById("profileProgram").value.trim();
            user.yearLevel = document.getElementById("profileYearLevel").value;
            localStorage.setItem("users", JSON.stringify(users));
            document.getElementById("profileFullName").value = user.fullName;
            document.getElementById("profileProgram").value = user.program;
            profileBaseline.profileFullName = user.fullName;
            profileBaseline.profileProgram = user.program;
            profileBaseline.profileYearLevel = user.yearLevel;
            updateProfileDirtyState();
            showProfileUpdatedSuccess();
        }, "Are you sure you want to save these profile changes?", "Save Changes");
    });
}

const requestUsernameBtn = document.getElementById("requestUsernameBtn");
if (requestUsernameBtn) {
    requestUsernameBtn.addEventListener("click", function() {
        const newDesired = document.getElementById("profileUsername").value.trim();
        if (!newDesired || newDesired === currentUsername) {
            showActionMessage("Enter a new valid username.", "Invalid username");
            return;
        }

        const storedUsernameRequests = JSON.parse(localStorage.getItem("usernameRequests")) || [];
        const pendingRequest = storedUsernameRequests.find(request =>
            (request.currentUsername || "").toLowerCase() === currentUsername.toLowerCase()
        );
        if (pendingRequest) {
            showProfileUpdatedSuccess(
                `Your username change request to "${pendingRequest.requestedUsername}" is still pending admin approval. Kindly wait for admin feedback.`,
                "Username change pending"
            );
            return;
        }

        requestActionConfirmation("submit", () => {
            usernameRequests.push({
                id: Date.now().toString(),
                currentUsername: currentUsername,
                requestedUsername: newDesired,
                requestedAt: new Date().toLocaleString()
            });
            localStorage.setItem("usernameRequests", JSON.stringify(usernameRequests));
            profileBaseline.profileUsername = newDesired;
            document.getElementById("profileUsername").value = newDesired;
            updateProfileDirtyState();
            showProfileUpdatedSuccess(
                "Username change request submitted to admin.",
                "Request submitted"
            );
        }, `Are you sure you want to request the username "${newDesired}"?`, "Submit Request");
    });
}

const changePasswordForm = document.getElementById("changePasswordForm");
if (changePasswordForm) {
    changePasswordForm.noValidate = true;
    changePasswordForm.addEventListener("submit", function(e) {
        e.preventDefault();
        const oldPass = document.getElementById("oldPassword").value;
        const newPass = document.getElementById("newPassword").value;

        if (!oldPass || !newPass) {
            showActionMessage("Enter both your current and new password.", "Missing password");
            return;
        }
        
        let storedUsers = JSON.parse(localStorage.getItem("users")) || users;
        const user = storedUsers.find(u => u.username === currentUsername);
        
        if (!user || user.password !== oldPass) {
            showActionMessage("Current password incorrect. Please enter your correct current password.", "Incorrect password");
            return;
        }
        requestActionConfirmation("save", () => {
            user.password = newPass;
            localStorage.setItem("users", JSON.stringify(storedUsers));
            users = storedUsers;
            changePasswordForm.reset();
            updateProfileDirtyState();
            showProfileUpdatedSuccess("Password updated successfully!", "Success");
        }, "Are you sure you want to change your password?", "Change Password");
    });
}

/* =========================================================
   POST MODAL & ITEMS MANAGEMENT
========================================================= */
const postModal = document.getElementById("postModal");
const openPostModalBtn = document.getElementById("openPostModalBtn");
const closePostModalBtn = document.getElementById("closePostModalBtn");
const postModalTitle = document.getElementById("postModalTitle");
const editPostDisclaimer = document.getElementById("editPostDisclaimer");
const currentPostPhotoPreview = document.getElementById("currentPostPhotoPreview");
const postPhotoUploadCard = document.getElementById("postPhotoUploadCard");
const postPhotoPreviewImage = document.getElementById("postPhotoPreviewImage");
const removePostPhotoButton = document.getElementById("removePostPhotoButton");
let editingItemId = null;
let editingPhotoRemoved = false;
let selectedPhotoPreviewUrl = "";

function showPostPhotoPreview(photoUrl, isObjectUrl = false) {
    if (!currentPostPhotoPreview || !postPhotoPreviewImage || !postPhotoUploadCard) return;
    if (selectedPhotoPreviewUrl && selectedPhotoPreviewUrl !== photoUrl) {
        URL.revokeObjectURL(selectedPhotoPreviewUrl);
    }
    selectedPhotoPreviewUrl = isObjectUrl ? photoUrl : "";
    postPhotoPreviewImage.src = photoUrl;
    currentPostPhotoPreview.hidden = false;
    postPhotoUploadCard.hidden = true;
}

function clearPostPhotoPreview() {
    if (selectedPhotoPreviewUrl) URL.revokeObjectURL(selectedPhotoPreviewUrl);
    selectedPhotoPreviewUrl = "";
    if (postPhotoPreviewImage) postPhotoPreviewImage.removeAttribute("src");
    if (currentPostPhotoPreview) currentPostPhotoPreview.hidden = true;
    if (postPhotoUploadCard) postPhotoUploadCard.hidden = false;
}

function resetPostModal() {
    if (itemForm) itemForm.reset();
    editingItemId = null;
    editingPhotoRemoved = false;
    if (postModalTitle) postModalTitle.textContent = "Create Lost / Found Post";
    if (editPostDisclaimer) editPostDisclaimer.hidden = true;
    clearPostPhotoPreview();
    const publishPostButtonText = document.getElementById("publishPostButtonText");
    if (publishPostButtonText) publishPostButtonText.textContent = "Publish Post";
}

if (openPostModalBtn && postModal) {
    openPostModalBtn.addEventListener("click", () => {
        resetPostModal();
        postModal.style.display = "flex";
    });
}
if (closePostModalBtn && postModal) {
    closePostModalBtn.addEventListener("click", () => {
        postModal.style.display = "none";
        resetPostModal();
    });
}

const itemForm = document.getElementById("itemForm");
if (itemForm) {
    const photoInput = document.getElementById("itemPhoto");
    const publishPostButton = document.getElementById("publishPostButton");
    const publishPostButtonText = document.getElementById("publishPostButtonText");
    const maxPostPhotos = 1;
    let postCompletionTimer = null;
    let isSubmittingPost = false;

    if (photoInput) {
        photoInput.addEventListener("change", function() {
            if (photoInput.files.length > maxPostPhotos) {
                showActionMessage(`You can attach up to ${maxPostPhotos} photos per post.`, "Photo limit reached");
                photoInput.value = "";
            }
        });
    }

    if (photoInput) {
        photoInput.addEventListener("change", () => {
            const selectedPhoto = photoInput.files[0];
            if (selectedPhoto) {
                editingPhotoRemoved = false;
                showPostPhotoPreview(URL.createObjectURL(selectedPhoto), true);
            }
        });
    }

    if (removePostPhotoButton && photoInput) {
        removePostPhotoButton.addEventListener("click", () => {
        requestActionConfirmation("delete", () => {
                photoInput.value = "";
                editingPhotoRemoved = Boolean(editingItemId);
                clearPostPhotoPreview();
        }, "Are you sure you want to delete this photo?", "Delete");
        });
    }

    itemForm.addEventListener("submit", function(e) {
        e.preventDefault();
        if (isSubmittingPost) return;

        const selectedFiles = photoInput ? Array.from(photoInput.files) : [];
        if (selectedFiles.length > maxPostPhotos) {
            showActionMessage(`You can attach up to ${maxPostPhotos} photos per post.`, "Photo limit reached");
            return;
        }

        const postType = document.getElementById("itemType").value.trim();
        const itemName = document.getElementById("itemName").value.trim();
        const location = document.getElementById("location").value.trim();
        const date = document.getElementById("date").value;
        const description = document.getElementById("description").value.trim();
        const editingItem = editingItemId
            ? items.find(item => String(item.id) === String(editingItemId))
            : null;
        if (editingItemId && (!editingItem || editingItem.postedBy !== currentUsername || (editingItem.editCount || 0) >= 1)) {
            showActionMessage("This post can no longer be edited.", "Unable to edit post");
            postModal.style.display = "none";
            resetPostModal();
            return;
        }
        const currentPhotos = editingItem && !editingPhotoRemoved ? getItemPhotos(editingItem) : [];
        if (!postType && !itemName && !location && !date && !description && selectedFiles.length === 0 && currentPhotos.length === 0) {
            showActionMessage("Add some post details or attach a photo before publishing.", "Post is empty");
            return;
        }

        const isEditing = Boolean(editingItem);
        const actionName = itemName || "this post";
        requestActionConfirmation(isEditing ? "save" : "publish", () => {
            const defaultButtonText = isEditing ? "Save Changes" : "Publish Post";
            const setPublishButtonState = (text, disabled) => {
                if (publishPostButtonText) publishPostButtonText.textContent = text;
                if (publishPostButton) publishPostButton.disabled = disabled;
            };
            const restorePublishButton = () => {
                isSubmittingPost = false;
                setPublishButtonState(defaultButtonText, false);
            };
            if (postCompletionTimer) clearTimeout(postCompletionTimer);
            isSubmittingPost = true;
            setPublishButtonState(isEditing ? "Updating..." : "Posting...", true);

            const createItem = (photos = []) => {
                let newItem = null;
                let previousValues = null;
                if (isEditing) {
                    newItem = editingItem;
                    previousValues = {
                        type: newItem.type,
                        name: newItem.name,
                        location: newItem.location,
                        date: newItem.date,
                        description: newItem.description,
                        photos: newItem.photos,
                        photo: newItem.photo,
                        editCount: newItem.editCount,
                        editedAt: newItem.editedAt
                    };
                    newItem.type = postType;
                    newItem.name = itemName;
                    newItem.location = location;
                    newItem.date = date;
                    newItem.description = description;
                    if (selectedFiles.length) {
                        newItem.photos = photos;
                        delete newItem.photo;
                    } else if (editingPhotoRemoved) {
                        newItem.photos = [];
                        delete newItem.photo;
                    }
                    newItem.editCount = 1;
                    newItem.editedAt = new Date().toISOString();
                } else {
                    newItem = {
                        id: Date.now().toString(),
                        postedAt: new Date().toISOString(),
                        type: postType,
                        name: itemName,
                        location,
                        date,
                        description,
                        photos,
                        status: "ACTIVE",
                        postedBy: currentUsername,
                        comments: []
                    };
                    items.push(newItem);
                }
                try {
                    localStorage.setItem("items", JSON.stringify(items));
                } catch (error) {
                    if (isEditing) {
                        Object.assign(newItem, previousValues);
                    } else {
                        items.pop();
                    }
                    console.error("Unable to save post:", error);
                    showActionMessage(`Unable to ${isEditing ? "update" : "save"} this post. The selected photos may exceed the available browser storage. Try fewer or smaller photos.`, "Unable to save post");
                    restorePublishButton();
                    return;
                }
                displayItems();
                setPublishButtonState(isEditing ? "Updated!" : "Posted!", true);
                postCompletionTimer = setTimeout(() => {
                    postModal.style.display = "none";
                    restorePublishButton();
                    resetPostModal();
                }, 3000);
            };

            const readPhoto = file => new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => {
                    if (typeof reader.result === "string") {
                        resolve(reader.result);
                    } else {
                        reject(new Error("The selected photo could not be read."));
                    }
                };
                reader.onerror = () => reject(reader.error || new Error("The selected photo could not be read."));
                reader.readAsDataURL(file);
            });

            const photoReadPromise = Promise.all(selectedFiles.map(readPhoto));
            const visibleLoadingDelay = new Promise(resolve => setTimeout(resolve, 250));

            Promise.all([photoReadPromise, visibleLoadingDelay])
                .then(([photos]) => createItem(photos))
                .catch(error => {
                    console.error("Unable to read selected post photos:", error);
                    showActionMessage("Unable to read one or more selected photos. Please try again.", "Unable to read photos");
                    restorePublishButton();
                });
        }, isEditing
            ? `Are you sure you want to save changes to ${actionName}?`
            : `Are you sure you want to publish ${actionName}?`,
        isEditing ? "Save Changes" : "Publish Post");
    });
}

function getItemPhotos(item) {
    if (Array.isArray(item.photos)) {
        return item.photos.filter(photo => typeof photo === "string" && photo);
    }
    return item.photo ? [item.photo] : [];
}

function renderPostPhotoGallery(item, clickable = true) {
    const photos = getItemPhotos(item);
    if (photos.length === 0) return "";

    const photoTiles = photos.slice(0, 3).map((photo, index) => {
        const tileContent = `
            <img src="${photo}" alt="Photo ${index + 1} of ${photos.length}">
        `;

        return clickable
            ? `<button type="button" class="post-photo-preview" data-photo-index="${index}" aria-label="View photo ${index + 1} of ${photos.length}">${tileContent}</button>`
            : `<div class="post-photo-preview">${tileContent}</div>`;
    }).join("");

    return `<div class="post-photo-gallery">${photoTiles}</div>`;
}

function displayItems() {
    const itemsContainer = document.getElementById("itemsContainer");
    if (!itemsContainer) return;

    itemsContainer.innerHTML = "";
    const query = currentFeedSearch;
    let filtered = items.filter(item => {
        const matchesStatus = currentFeedFilter === "ALL" || item.status === currentFeedFilter;
        const searchableText = [item.name, item.location, item.description, item.type]
            .filter(value => typeof value === "string")
            .join(" ")
            .toLowerCase();
        return matchesStatus && (!query || searchableText.includes(query));
    });
    const getPublishedTimestamp = item => {
        const postedAt = item.postedAt ? new Date(item.postedAt).getTime() : NaN;
        if (!Number.isNaN(postedAt)) return postedAt;
        const idTimestamp = Number(item.id);
        return Number.isFinite(idTimestamp) ? idTimestamp : 0;
    };
    filtered.sort((itemA, itemB) => {
        const discussionDiff = getPostCommentCount(itemA) - getPostCommentCount(itemB);
        if (currentFeedSort === "most" && discussionDiff !== 0) return -discussionDiff;
        if (currentFeedSort === "least" && discussionDiff !== 0) return discussionDiff;
        if (currentFeedSort === "oldest") return getPublishedTimestamp(itemA) - getPublishedTimestamp(itemB);
        return getPublishedTimestamp(itemB) - getPublishedTimestamp(itemA);
    });

    if (filtered.length === 0) {
        itemsContainer.innerHTML = `<div class="no-items"><p>No posts found under this filter.</p></div>`;
        return;
    }

    filtered.forEach(function(item) {
        const card = document.createElement("div");
        card.className = "item-card";
        card.dataset.itemId = item.id;
        const isOwner = item.postedBy === currentUsername;
        const authorObj = users.find(u => u.username === item.postedBy);
        const authorName = authorObj ? authorObj.fullName : item.postedBy;
        const authorPic = authorObj && authorObj.profilePic ? `<img src="${authorObj.profilePic}" style="width:100%; height:100%; object-fit:cover; border-radius:50%;">` : "👤";

        const statusClass = item.status === "RESOLVED" ? "badge-resolved" : "badge-active";
        const statusClick = isOwner ? `onclick="toggleItemStatus('${item.id}')" title="Click to toggle status"` : "";
        const statusCursor = isOwner ? "cursor:pointer;" : "";

        const editBtn = isOwner && (item.editCount || 0) < 1 ? `
            <button type="button" class="icon-action-btn edit-icon-btn" onclick="editItem('${item.id}')" title="Edit Post" aria-label="Edit post">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"></path><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"></path></svg>
            </button>` : "";
        let deleteBtn = isOwner ? `
            <button class="icon-action-btn delete-icon-btn" onclick="deleteItem('${item.id}')" title="Delete Post">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>
            </button>` : "";

        let reportBtn = !isOwner ? `
            <button class="icon-action-btn report-icon-btn" onclick="reportItem('${item.id}')" title="Report Post">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"></path><line x1="4" y1="22" x2="4" y2="15"></line></svg>
            </button>` : "";

        card.innerHTML = `
            <div class="item-card-top-header">
                <div class="item-author-area">
                    <div class="feed-author-avatar">${authorPic}</div>
                    <div>
                        <h4 style="font-size:13px; color:#173b29;">${authorName}</h4>
                        <span class="post-date-meta" style="font-size:10px; color:#7a877f;">
                            Posted on ${escapeHTML(getPostPublishedDate(item))}
                            ${item.editedAt ? `<span class="post-edited-label">edited ${escapeHTML(formatLocalDate(item.editedAt))}</span>` : ""}
                        </span>
                    </div>
                </div>
                <span class="status-badge ${statusClass}" style="${statusCursor}" ${statusClick}>${item.status}</span>
            </div>

            <h3 style="margin-top:10px; font-size:17px;">${item.type ? `<strong>${item.type.toUpperCase()}:</strong> ` : ""}${item.name || "Lost & Found Post"}</h3>
            ${item.location ? `<p><strong>Location:</strong> ${item.location}</p>` : ""}
            ${item.date ? `<p><strong>Date lost/found:</strong> ${escapeHTML(item.date)}</p>` : ""}
            ${item.description ? `<p><strong>Description:</strong> ${item.description}</p>` : ""}

            ${renderPostPhotoGallery(item)}

            <div class="item-card-actions">
                <button class="icon-action-btn comment-icon-btn" onclick="toggleCommentSection('${item.id}')">💬 (${getPostCommentCount(item)})</button>
                ${reportBtn}
                ${editBtn}
                ${deleteBtn}
            </div>

            <div id="commentsSection_${item.id}" class="comments-section-container" style="display:none;">
                <div class="comments-list" id="commentsList_${item.id}"></div>
                <div class="comment-input-box">
                    <input type="text" id="commentInput_${item.id}" placeholder="Write a comment..." class="profile-input-field" style="height:38px;">
                    <button class="primary-button" style="width:auto; padding:0 16px; height:38px;" onclick="addComment('${item.id}')">Send</button>
                </div>
            </div>
        `;
        itemsContainer.appendChild(card);
        renderCommentsForPost(item);
    });
}

function editItem(itemId) {
    const item = items.find(post => String(post.id) === String(itemId));
    if (!item || item.postedBy !== currentUsername || (item.editCount || 0) >= 1) return;
    if (!postModal || !itemForm) return;

    resetPostModal();
    editingItemId = item.id;
    document.getElementById("itemType").value = item.type || "";
    document.getElementById("itemName").value = item.name || "";
    document.getElementById("location").value = item.location || "";
    document.getElementById("date").value = item.date || "";
    document.getElementById("description").value = item.description || "";
    if (postModalTitle) postModalTitle.textContent = "Edit Post";
    if (editPostDisclaimer) editPostDisclaimer.hidden = false;

    const publishPostButtonText = document.getElementById("publishPostButtonText");
    if (publishPostButtonText) publishPostButtonText.textContent = "Save Changes";

    const currentPhotos = getItemPhotos(item);
    editingPhotoRemoved = false;
    if (currentPhotos.length) showPostPhotoPreview(currentPhotos[0]);
    postModal.style.display = "flex";
}

const photoViewer = document.getElementById("photoViewer");
const photoViewerImage = document.getElementById("photoViewerImage");
const closePhotoViewerBtn = document.getElementById("closePhotoViewerBtn");
const previousPhotoBtn = document.getElementById("previousPhotoBtn");
const nextPhotoBtn = document.getElementById("nextPhotoBtn");
const itemsContainer = document.getElementById("itemsContainer");
let photoViewerTrigger = null;
let photoViewerPhotos = [];
let photoViewerIndex = 0;

function showPhotoViewerImage() {
    if (!photoViewerImage || photoViewerPhotos.length === 0) return;
    photoViewerImage.src = photoViewerPhotos[photoViewerIndex];
    photoViewerImage.alt = `Photo ${photoViewerIndex + 1} of ${photoViewerPhotos.length}`;
    if (previousPhotoBtn) previousPhotoBtn.hidden = photoViewerPhotos.length <= 1;
    if (nextPhotoBtn) nextPhotoBtn.hidden = photoViewerPhotos.length <= 1;
}

function navigatePhotoViewer(direction) {
    if (photoViewerPhotos.length <= 1) return;
    photoViewerIndex = (photoViewerIndex + direction + photoViewerPhotos.length) % photoViewerPhotos.length;
    showPhotoViewerImage();
}

function closePhotoViewer() {
    if (!photoViewer || !photoViewerImage) return;
    photoViewer.style.display = "none";
    photoViewerImage.removeAttribute("src");
    photoViewerPhotos = [];
    photoViewerIndex = 0;
    if (photoViewerTrigger) photoViewerTrigger.focus();
    photoViewerTrigger = null;
}

if (itemsContainer && photoViewer && photoViewerImage && closePhotoViewerBtn) {
    itemsContainer.addEventListener("click", function(event) {
        const previewButton = event.target.closest("button.post-photo-preview");
        if (!previewButton) return;

        const previewImage = previewButton.querySelector("img");
        if (!previewImage) return;

        photoViewerTrigger = previewButton;
        const postCard = previewButton.closest(".item-card");
        const item = postCard ? items.find(post => String(post.id) === postCard.dataset.itemId) : null;
        photoViewerPhotos = item ? getItemPhotos(item) : [previewImage.src];
        photoViewerIndex = Number(previewButton.dataset.photoIndex) || 0;
        showPhotoViewerImage();
        photoViewer.style.display = "flex";
        closePhotoViewerBtn.focus();
    });

    closePhotoViewerBtn.addEventListener("click", closePhotoViewer);
    if (previousPhotoBtn) previousPhotoBtn.addEventListener("click", () => navigatePhotoViewer(-1));
    if (nextPhotoBtn) nextPhotoBtn.addEventListener("click", () => navigatePhotoViewer(1));
    photoViewer.addEventListener("click", function(event) {
        if (event.target === photoViewer) closePhotoViewer();
    });
    document.addEventListener("keydown", function(event) {
        if (event.key === "Escape" && photoViewer.style.display !== "none") {
            closePhotoViewer();
        } else if (photoViewer.style.display !== "none" && event.key === "ArrowLeft") {
            navigatePhotoViewer(-1);
        } else if (photoViewer.style.display !== "none" && event.key === "ArrowRight") {
            navigatePhotoViewer(1);
        }
    });
}

function toggleItemStatus(itemId) {
    const item = items.find(i => i.id === itemId);
    if (!item || item.postedBy !== currentUsername) return;
    const willResolve = item.status === "ACTIVE";
    requestActionConfirmation("save", () => {
        item.status = willResolve ? "RESOLVED" : "ACTIVE";
        localStorage.setItem("items", JSON.stringify(items));
        displayItems();
    }, willResolve
        ? "Are you sure you want to mark this post as resolved?"
        : "Are you sure you want to reopen this post?",
    willResolve ? "Mark Resolved" : "Reopen Post");
}

function deleteItem(itemId) {
    requestActionConfirmation("delete", () => {
        removeNotificationsForDeletedTarget(itemId);
        items = items.filter(i => String(i.id) !== String(itemId));
        reports = reports.filter(r => String(r.itemId) !== String(itemId));
        localStorage.setItem("items", JSON.stringify(items));
        localStorage.setItem("reports", JSON.stringify(reports));
        displayItems();
        updateNotificationsBadge();
    }, "Are you sure you want to delete this post?", "Delete");
}

function reportItem(itemId) {
    const item = items.find(i => i.id === itemId);
    if (!item || item.postedBy === currentUsername) return;

    requestActionConfirmation("submit", inputValue => {
        const reason = inputValue.trim();
        reports.push({
            id: Date.now().toString(),
            targetType: "post",
            itemId: itemId,
            itemName: item.name,
            reason,
            reportedBy: currentUsername,
            reportedAt: new Date().toLocaleString()
        });
        localStorage.setItem("reports", JSON.stringify(reports));
        showActionMessage("Report submitted successfully.", "Report submitted");
    }, "Are you sure you want to submit a report for this post?", "Submit Report", {
        inputLabel: "Why are you reporting this post?",
        inputTrimRequired: true
    });
}

/* =========================================================
   COMMENTS & REPLIES
========================================================= */
function toggleCommentSection(itemId) {
    const sec = document.getElementById(`commentsSection_${itemId}`);
    if (sec) sec.style.display = sec.style.display === "none" ? "block" : "none";
}

const pendingCommentIds = new Set();

function escapeHTML(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        "\"": "&quot;",
        "'": "&#39;"
    })[character]);
}

function formatLocalDate(dateValue) {
    const date = new Date(dateValue);
    if (Number.isNaN(date.getTime())) return "";
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
}

function getPostPublishedDate(item) {
    if (item.postedAt) return formatLocalDate(item.postedAt);
    const idTimestamp = Number(item.id);
    return Number.isFinite(idTimestamp) && idTimestamp > 0
        ? formatLocalDate(idTimestamp)
        : "Date not specified";
}

function getCommentCreatedAt(comment) {
    const storedDate = comment.createdAt ? new Date(comment.createdAt).getTime() : NaN;
    if (!Number.isNaN(storedDate)) return storedDate;
    const idTimestamp = String(comment.id || "").match(/^(\d{10,13})(?:-|$)/);
    return idTimestamp ? Number(idTimestamp[1]) : null;
}

function formatRelativeTime(timestamp) {
    if (timestamp == null) return "";
    const seconds = Math.max(1, Math.floor((Date.now() - timestamp) / 1000));
    if (seconds < 60) return `${seconds}s`;
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}m`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `${days}d`;
    const weeks = Math.floor(days / 7);
    if (days < 365) return `${weeks}w`;
    return `${Math.floor(days / 365)}y`;
}

function renderCommentAuthorMeta(comment) {
    const timestamp = getCommentCreatedAt(comment);
    const relativeTime = formatRelativeTime(timestamp);
    const timeLabel = relativeTime
        ? `<time class="comment-time-label" datetime="${new Date(timestamp).toISOString()}">${relativeTime}</time>`
        : "";
    return `<div class="comment-author-meta"><span class="comment-author-name">${escapeHTML(getCommentAuthorName(comment.user))}</span>${timeLabel}</div>`;
}

function getPostCommentCount(item) {
    return (item.comments || []).reduce((count, comment) => count + 1 + (comment.replies || []).length, 0);
}

function getCommentAuthor(username) {
    return users.find(user => user.username === username);
}

function getCommentAuthorName(username) {
    const author = getCommentAuthor(username);
    return author && author.fullName ? author.fullName : "Community Member";
}

function renderCommentAvatar(username) {
    const author = getCommentAuthor(username);
    if (author && author.profilePic) {
        return `<img src="${escapeHTML(author.profilePic)}" alt="" class="comment-avatar-image">`;
    }
    return `<span class="comment-avatar-fallback" aria-hidden="true">👤</span>`;
}

function renderCommentActions(itemId, commentId, replyId, username) {
    const targetReplyId = replyId || "";
    if (username === currentUsername) {
        return `<button type="button" class="icon-action-btn delete-icon-btn comment-action-btn" onclick="deleteComment('${itemId}', '${commentId}', '${targetReplyId}')" aria-label="Delete comment" title="Delete comment">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>
        </button>`;
    }
    return `<button type="button" class="icon-action-btn report-icon-btn comment-action-btn" onclick="reportComment('${itemId}', '${commentId}', '${targetReplyId}')" aria-label="Report comment" title="Report comment">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5 2-8 2-4-1-4 1z"></path><line x1="4" y1="22" x2="4" y2="15"></line></svg>
    </button>`;
}

function renderCommentEntry(item, comment, isReply = false, parentCommentId = "") {
    const commentId = isReply ? parentCommentId : comment.id;
    const replyId = isReply ? comment.id : "";
    const status = pendingCommentIds.has(comment.id) ? `<span class="comment-sending-status">sending...</span>` : "";
    const replyFormId = `replyForm_${commentId}_${replyId || "root"}`;
    const replyInputId = `replyInput_${commentId}_${replyId || "root"}`;
    const replyButton = `<button type="button" class="comment-reply-button" onclick="toggleReplyForm('${item.id}', '${commentId}', '${replyId}')">Reply</button>`;
    const replyForm = `
        <div id="${replyFormId}" class="comment-reply-form" style="display:none;">
            <input type="text" id="${replyInputId}" placeholder="Write a reply..." class="profile-input-field">
            <button type="button" class="primary-button" onclick="addReply('${item.id}', '${commentId}', '${replyId}')">Reply</button>
        </div>
    `;
    const replyList = !isReply && Array.isArray(comment.replies) ? comment.replies : [];
    const replyStateKey = `${item.id}:${comment.id}`;
    const visibleReplyCount = visibleReplyCounts.get(replyStateKey) || 0;
    const shownReplies = replyList.slice(0, visibleReplyCount);
    const replies = shownReplies.length
        ? `<div class="comment-replies">${shownReplies.map(reply => renderCommentEntry(item, reply, true, comment.id)).join("")}</div>`
        : "";
    const repliesToggle = replyList.length
        ? `<div class="comment-replies-controls">
            ${visibleReplyCount === 0
                ? `<button type="button" class="comment-replies-toggle" aria-expanded="false" onclick="toggleVisibleReplies('${item.id}', '${comment.id}', ${replyList.length}, 'open')">View replies</button>`
                : `
                    ${visibleReplyCount < replyList.length
                        ? `<button type="button" class="comment-replies-toggle" onclick="toggleVisibleReplies('${item.id}', '${comment.id}', ${replyList.length}, 'more')">See more</button>`
                        : ""}
                    ${visibleReplyCount > 3
                        ? `<button type="button" class="comment-replies-toggle" onclick="toggleVisibleReplies('${item.id}', '${comment.id}', ${replyList.length}, 'less')">See less</button>`
                        : ""}
                    <button type="button" class="comment-replies-toggle" aria-expanded="true" onclick="toggleVisibleReplies('${item.id}', '${comment.id}', ${replyList.length}, 'hide')">Hide replies</button>
                `}
        </div>`
        : "";
    const replyParent = isReply ? item.comments.find(parent => parent.id === parentCommentId) : null;
    const replyTarget = replyParent && comment.replyTo
        ? (replyParent.replies || []).find(reply => reply.id === comment.replyTo)
        : null;
    const replyContext = replyTarget
        ? `<span class="comment-reply-context">Replying to ${escapeHTML(getCommentAuthorName(replyTarget.user))}</span>`
        : "";

    return `
        <div class="comment-item-card comment-thread-item${isReply ? " comment-reply-card" : ""}" data-comment-id="${escapeHTML(String(commentId))}"${isReply ? ` data-reply-id="${escapeHTML(String(replyId))}"` : ""}>
            <div class="comment-author-avatar">${renderCommentAvatar(comment.user)}</div>
            <div class="comment-content">
                <div class="comment-heading">
                    ${renderCommentAuthorMeta(comment)}
                    <div class="comment-actions">
                        ${replyButton}
                        ${renderCommentActions(item.id, commentId, replyId, comment.user)}
                    </div>
                </div>
                ${replyContext}
                <p class="comment-text">${escapeHTML(comment.text)}</p>
                ${status}
                ${replyForm}
                ${replies}
                ${repliesToggle}
            </div>
        </div>
    `;
}

function renderCommentsForPost(item) {
    const list = document.getElementById(`commentsList_${item.id}`);
    if (!list) return;
    if (!item.comments || item.comments.length === 0) {
        list.innerHTML = `<p style="font-size:11px; color:#89958d; text-align:center; padding:8px;">There are no comments yet.</p>`;
        return;
    }
    const totalComments = item.comments.length;
    if (totalComments <= 3) visibleCommentCounts.set(String(item.id), 3);
    const visibleCount = Math.min(totalComments, visibleCommentCounts.get(String(item.id)) || 3);
    const visibleComments = item.comments.slice(0, visibleCount);
    const commentsToggle = totalComments > 3
        ? `<button type="button" class="comments-more-toggle" onclick="toggleVisibleComments('${item.id}', ${totalComments})">${visibleCount < totalComments ? "See more" : "See less"}</button>`
        : "";
    list.innerHTML = `${visibleComments.map(comment => renderCommentEntry(item, comment)).join("")}${commentsToggle}`;
}

const visibleCommentCounts = new Map();
const visibleReplyCounts = new Map();



function toggleVisibleComments(itemId, totalComments) {
    const postKey = String(itemId);
    const currentCount = Math.min(totalComments, visibleCommentCounts.get(postKey) || 3);
    visibleCommentCounts.set(postKey, currentCount < totalComments ? Math.min(currentCount + 3, totalComments) : 3);
    const item = items.find(post => String(post.id) === postKey);
    if (item) renderCommentsForPost(item);
}

function toggleVisibleReplies(itemId, commentId, totalReplies, action) {
    const replyStateKey = `${itemId}:${commentId}`;
    const visibleCount = visibleReplyCounts.get(replyStateKey) || 0;
    if (action === "open" && visibleCount === 0) {
        visibleReplyCounts.set(replyStateKey, Math.min(3, totalReplies));
    } else if (action === "more" && visibleCount < totalReplies) {
        visibleReplyCounts.set(replyStateKey, Math.min(visibleCount + 3, totalReplies));
    } else if (action === "less" && visibleCount > 3) {
        visibleReplyCounts.set(replyStateKey, 3);
    } else if (action === "hide") {
        visibleReplyCounts.delete(replyStateKey);
    }

    const item = items.find(post => String(post.id) === String(itemId));
    if (item) renderCommentsForPost(item);
}

function toggleReplyForm(itemId, commentId, replyId = "") {
    const form = document.getElementById(`replyForm_${commentId}_${replyId || "root"}`);
    if (form) form.style.display = form.style.display === "none" ? "flex" : "none";
}

function addComment(itemId) {
    const input = document.getElementById(`commentInput_${itemId}`);
    if (!input || !input.value.trim()) return;
    requestActionConfirmation("submit", () => sendComment(itemId, input, null), "Are you sure you want to post this comment?", "Post Comment");
}

function addReply(itemId, commentId, replyId = "") {
    const input = document.getElementById(`replyInput_${commentId}_${replyId || "root"}`);
    if (!input || !input.value.trim()) return;
    requestActionConfirmation("submit", () => sendComment(itemId, input, commentId, replyId), "Are you sure you want to post this reply?", "Post Reply");
}

function sendComment(itemId, input, parentCommentId, replyToReplyId = "") {
    const item = items.find(i => i.id === itemId);
    if (!item) return;
    const commentText = input.value.trim();
    if (!commentText) return;

    if (!item.comments) item.comments = [];
    const parentComment = parentCommentId
        ? item.comments.find(comment => comment.id === parentCommentId)
        : null;
    if (parentCommentId && !parentComment) return;
    if (parentComment && !Array.isArray(parentComment.replies)) parentComment.replies = [];

    const newComment = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        user: currentUsername,
        text: commentText,
        createdAt: new Date().toISOString(),
        replies: []
    };
    if (parentComment) {
        if (replyToReplyId && parentComment.replies.some(reply => reply.id === replyToReplyId)) {
            newComment.replyTo = replyToReplyId;
        }
        parentComment.replies.push(newComment);
        const replyStateKey = `${item.id}:${parentComment.id}`;
        visibleReplyCounts.set(replyStateKey, Math.ceil(parentComment.replies.length / 3) * 3);
    } else {
        item.comments.push(newComment);
        const postKey = String(item.id);
        const currentVisibleCount = visibleCommentCounts.get(postKey) || 3;
        if (item.comments.length > currentVisibleCount) {
            visibleCommentCounts.set(postKey, Math.ceil(item.comments.length / 3) * 3);
        }
    }
    pendingCommentIds.add(newComment.id);
    input.value = "";
    displayItems();
    const commentsSection = document.getElementById(`commentsSection_${itemId}`);
    if (commentsSection) commentsSection.style.display = "block";

    setTimeout(() => {
        pendingCommentIds.delete(newComment.id);
        try {
            localStorage.setItem("items", JSON.stringify(items));
        } catch (error) {
            if (parentComment) {
                parentComment.replies = parentComment.replies.filter(reply => reply.id !== newComment.id);
            } else {
                item.comments = item.comments.filter(comment => comment.id !== newComment.id);
            }
            console.error("Unable to save comment:", error);
            showActionMessage("Unable to save your comment. Please try again.", "Unable to save comment");
            displayItems();
            const retryInputId = parentCommentId
                ? `replyInput_${parentCommentId}_${replyToReplyId || "root"}`
                : `commentInput_${itemId}`;
            const retryInput = document.getElementById(retryInputId);
            if (retryInput) retryInput.value = commentText;
            const section = document.getElementById(`commentsSection_${itemId}`);
            if (section) section.style.display = "block";
            return;
        }

        const commenterName = getCommentAuthorName(currentUsername);
        const notificationRecipients = new Map();
        if (item.postedBy !== currentUsername) {
            notificationRecipients.set(
                item.postedBy,
                `${commenterName} ${parentComment ? "replied to a comment on" : "commented on"} your post "${item.name}".`
            );
        }
        if (parentComment && parentComment.user !== currentUsername) {
            notificationRecipients.set(
                parentComment.user,
                `${commenterName} replied to your comment on "${item.name}".`
            );
        }
        const repliedToComment = parentComment && replyToReplyId
            ? (parentComment.replies || []).find(reply => reply.id === replyToReplyId)
            : null;
        if (repliedToComment && repliedToComment.user !== currentUsername) {
            notificationRecipients.set(
                repliedToComment.user,
                `${commenterName} replied to your reply on "${item.name}".`
            );
        }

        if (notificationRecipients.size > 0) {
            const notificationTime = new Date();
            notificationRecipients.forEach((text, recipient) => {
                notifications.push({
                    id: `${notificationTime.getTime()}-${Math.random().toString(36).slice(2, 8)}`,
                    user: recipient,
                    actorUsername: currentUsername,
                    actorName: commenterName,
                    text,
                    time: notificationTime.toLocaleString(),
                    createdAt: notificationTime.toISOString(),
                    itemId: item.id,
                    commentId: parentComment ? parentComment.id : newComment.id,
                    replyId: parentComment ? newComment.id : ""
                });
            });
            try {
                localStorage.setItem("notifications", JSON.stringify(notifications));
            } catch (error) {
                notifications.splice(notifications.length - notificationRecipients.size, notificationRecipients.size);
                console.error("Unable to save comment notification:", error);
            }
            updateNotificationsBadge();
        }

        displayItems();
        const section = document.getElementById(`commentsSection_${itemId}`);
        if (section) section.style.display = "block";
    }, 250);
}

function deleteComment(itemId, commentId, replyId = "") {
    const item = items.find(post => String(post.id) === String(itemId));
    if (!item || !item.comments) return;
    const parentComment = item.comments.find(comment => String(comment.id) === String(commentId));
    if (!parentComment) return;
    const target = replyId
        ? (parentComment.replies || []).find(reply => String(reply.id) === String(replyId))
        : parentComment;
    if (!target || target.user !== currentUsername) return;
    requestActionConfirmation("delete", () => {
        removeNotificationsForDeletedTarget(itemId, commentId, replyId);
        if (replyId) {
            parentComment.replies = parentComment.replies.filter(reply => String(reply.id) !== String(replyId));
        } else {
            item.comments = item.comments.filter(comment => String(comment.id) !== String(commentId));
        }
        reports = reports.filter(report => {
            if (String(report.itemId) !== String(itemId) || !report.targetType) return true;
            return replyId
                ? !(String(report.commentId) === String(commentId) && String(report.replyId) === String(replyId))
                : String(report.commentId) !== String(commentId);
        });
        localStorage.setItem("items", JSON.stringify(items));
        localStorage.setItem("reports", JSON.stringify(reports));
        displayItems();
        updateNotificationsBadge();
        const section = document.getElementById(`commentsSection_${itemId}`);
        if (section) section.style.display = "block";
    }, replyId ? "Are you sure you want to delete this reply?" : "Are you sure you want to delete this comment?", "Delete");
}

function reportComment(itemId, commentId, replyId = "") {
    const item = items.find(post => post.id === itemId);
    const parentComment = item && (item.comments || []).find(comment => String(comment.id) === String(commentId));
    const target = replyId
        ? parentComment && (parentComment.replies || []).find(reply => reply.id === replyId)
        : parentComment;
    if (!item || !target || target.user === currentUsername) return;

    requestActionConfirmation("submit", inputValue => {
        const report = {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            targetType: replyId ? "reply" : "comment",
            itemId,
            itemName: item.name,
            commentId,
            replyId: replyId || "",
            reportedContent: target.text,
            reportedUser: target.user,
            reason: inputValue.trim(),
            reportedBy: currentUsername,
            reportedAt: new Date().toLocaleString()
        };
        reports.push(report);
        try {
            localStorage.setItem("reports", JSON.stringify(reports));
        } catch (error) {
            reports.pop();
            console.error("Unable to save comment report:", error);
            showActionMessage("Unable to submit the report. Please try again.", "Unable to submit report");
            return;
        }
        showActionMessage("Comment report submitted successfully.", "Report submitted");
    }, `Are you sure you want to report this ${replyId ? "reply" : "comment"}?`, "Submit Report", {
        inputLabel: `Why are you reporting this ${replyId ? "reply" : "comment"}?`,
        inputTrimRequired: true
    });
}

/* =========================================================
   NOTIFICATIONS BADGE
========================================================= */
const notifNavButton = document.getElementById("notifNavButton");
const notificationsModal = document.getElementById("notificationsModal");
const notificationsList = document.getElementById("notificationsList");
const closeNotificationsBtn = document.getElementById("closeNotificationsBtn");

function getNotificationTimestamp(notification) {
    const createdAt = notification.createdAt ? new Date(notification.createdAt).getTime() : NaN;
    if (!Number.isNaN(createdAt)) return createdAt;
    const idTimestamp = String(notification.id || "").match(/^\d{10,13}/);
    if (idTimestamp) return Number(idTimestamp[0]);
    const legacyTime = Date.parse(notification.time || "");
    return Number.isNaN(legacyTime) ? 0 : legacyTime;
}

function getNotificationActorUsername(notification, ignoreStoredUsername = false) {
    if (!ignoreStoredUsername && notification.actorUsername) return notification.actorUsername;

    const text = String(notification.text || "");
    const possibleActors = [];
    users.forEach(user => {
        [user.username, user.fullName, notification.actorName].forEach(name => {
            if (name && user.username && text.startsWith(`${name} `)) {
                possibleActors.push({ username: user.username, nameLength: name.length });
            }
        });
    });
    possibleActors.sort((actorA, actorB) => actorB.nameLength - actorA.nameLength);
    return possibleActors.length ? possibleActors[0].username : null;
}

function isCommentNotification(notification) {
    return /(?:commented on your post|replied to (?:a comment on your post|your (?:comment|reply) on))/.test(String(notification.text || ""));
}

function getNotificationCommentTarget(notification) {
    if (notification.itemId != null && notification.commentId != null) {
        const item = items.find(post => String(post.id) === String(notification.itemId));
        const comment = item && (item.comments || []).find(entry => String(entry.id) === String(notification.commentId));
        if (!item || !comment) return null;

        const reply = notification.replyId
            ? (comment.replies || []).find(entry => String(entry.id) === String(notification.replyId))
            : null;
        if (notification.replyId && !reply) return null;
        return { item, comment, reply };
    }

    if (!isCommentNotification(notification)) return null;
    const text = String(notification.text || "");
    const titleMatch = text.match(/on your post ["“](.*?)["”]/);
    const ownerItems = items.filter(item => String(item.postedBy) === String(notification.user));
    const titleItems = titleMatch
        ? ownerItems.filter(item => String(item.name) === titleMatch[1])
        : ownerItems;
    const titleMatchesPost = titleItems.length > 0;
    const isReply = text.includes("replied to a comment on your post");
    const notificationTime = getNotificationTimestamp(notification);
    const findCandidates = (candidateItems, actorUsername) => {
        const foundCandidates = [];
        candidateItems.forEach(item => {
            (item.comments || []).forEach(comment => {
                if (isReply) {
                    (comment.replies || []).forEach(reply => {
                        if (!actorUsername || reply.user === actorUsername) {
                            foundCandidates.push({ item, comment, reply, timestamp: getCommentCreatedAt(reply) });
                        }
                    });
                } else if (!actorUsername || comment.user === actorUsername) {
                    foundCandidates.push({ item, comment, reply: null, timestamp: getCommentCreatedAt(comment) });
                }
            });
        });
        return foundCandidates;
    };
    const candidateItems = titleMatchesPost ? titleItems : ownerItems;
    const actorUsernames = [
        getNotificationActorUsername(notification),
        getNotificationActorUsername(notification, true),
        null
    ].filter((username, index, usernames) => usernames.indexOf(username) === index);
    let candidates = [];
    for (const actorUsername of actorUsernames) {
        candidates = findCandidates(candidateItems, actorUsername);
        if (candidates.length) break;
    }

    const datedCandidates = candidates.filter(candidate => candidate.timestamp != null);
    if (datedCandidates.length) {
        datedCandidates.sort((candidateA, candidateB) =>
            Math.abs(candidateA.timestamp - notificationTime) - Math.abs(candidateB.timestamp - notificationTime)
        );
        if (notificationTime && Math.abs(datedCandidates[0].timestamp - notificationTime) > 5 * 60 * 1000) {
            return null;
        }
        if (!notificationTime && datedCandidates.length > 1) {
            return null;
        }
        return datedCandidates[0];
    }
    return candidates.length === 1 ? candidates[0] : null;
}

function removeNotificationsForDeletedTarget(itemId, commentId = null, replyId = "") {
    const updatedNotifications = notifications.filter(notification => {
        const target = getNotificationCommentTarget(notification);
        const targetItemId = notification.itemId != null
            ? notification.itemId
            : target && target.item.id;
        if (targetItemId == null || String(targetItemId) !== String(itemId)) return true;
        if (commentId == null) return false;

        const targetCommentId = notification.commentId != null
            ? notification.commentId
            : target && target.comment.id;
        if (targetCommentId == null || String(targetCommentId) !== String(commentId)) return true;
        if (!replyId) return false;

        const targetReplyId = notification.replyId || (target && target.reply && target.reply.id) || "";
        return String(targetReplyId) !== String(replyId);
    });
    if (updatedNotifications.length === notifications.length) return;

    try {
        localStorage.setItem("notifications", JSON.stringify(updatedNotifications));
        notifications = updatedNotifications;
    } catch (error) {
        console.error("Unable to remove notifications for deleted content:", error);
        return;
    }
    updateNotificationsBadge();
    if (notificationsModal && notificationsModal.style.display !== "none") renderNotifications();
}

function migrateLegacyNotificationTargets() {
    let changed = false;
    const updatedNotifications = notifications.map(notification => {
        if (!isCommentNotification(notification) || (notification.itemId != null && notification.commentId != null)) {
            return notification;
        }
        const target = getNotificationCommentTarget(notification);
        if (!target) return notification;
        changed = true;
        return {
            ...notification,
            itemId: target.item.id,
            commentId: target.comment.id,
            replyId: target.reply ? target.reply.id : ""
        };
    });
    if (!changed) return;

    try {
        localStorage.setItem("notifications", JSON.stringify(updatedNotifications));
        notifications = updatedNotifications;
    } catch (error) {
        console.error("Unable to update legacy notification targets:", error);
    }
}

function renderNotifications() {
    if (!notificationsList) return;
    migrateLegacyNotificationTargets();
    const userNotifications = notifications
        .filter(notification =>
            notification.user === currentUsername &&
            (!isCommentNotification(notification) || getNotificationCommentTarget(notification))
        )
        .sort((notificationA, notificationB) => {
            if (Boolean(notificationA.readAt) !== Boolean(notificationB.readAt)) {
                return notificationA.readAt ? 1 : -1;
            }
            return getNotificationTimestamp(notificationB) - getNotificationTimestamp(notificationA);
        });
    const unreadCount = userNotifications.filter(notification => !notification.readAt).length;

    notificationsList.innerHTML = userNotifications.length
        ? `${userNotifications.map((notification, index) => {
            const timestamp = getNotificationTimestamp(notification);
            const age = timestamp ? formatRelativeTime(timestamp) : "";
            const datetime = timestamp ? new Date(timestamp).toISOString() : "";
            const actor = getCommentAuthor(getNotificationActorUsername(notification));
            const actorName = notification.actorName || (actor && actor.fullName) || "";
            const actorPrefixEnd = notification.text.search(/ (?:commented on your post|replied to a comment on your post)/);
            const actorPrefix = actorPrefixEnd === -1 ? "" : notification.text.slice(0, actorPrefixEnd);
            const displayText = actorName && actorPrefix && actorPrefix !== actorName
                ? `${actorName}${notification.text.slice(actorPrefix.length)}`
                : notification.text;
            const targetAttributes = getNotificationCommentTarget(notification)
                ? `data-notification-id="${escapeHTML(String(notification.id))}" role="button" tabindex="0" aria-label="Open notification: ${escapeHTML(displayText)}"`
                : "";
            return `
                ${index === unreadCount && unreadCount > 0 ? `<div class="notification-unread-divider" role="separator"><span>Unread</span></div>` : ""}
                <article class="notification-entry${notification.readAt ? "" : " notification-entry-unread"}"${targetAttributes}>
                    <span class="notification-entry-icon" aria-hidden="true">
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"></path><path d="M10 21h4"></path></svg>
                    </span>
                    <div class="notification-entry-content">
                        <p>${escapeHTML(displayText)}</p>
                        <span class="notification-entry-date">${escapeHTML(notification.time || "")}</span>
                    </div>
                    ${age ? `<time class="notification-entry-age" datetime="${datetime}">${age}</time>` : ""}
                </article>
            `;
        }).join("")}${unreadCount === userNotifications.length && unreadCount > 0
            ? `<div class="notification-unread-divider" role="separator"><span>Unread</span></div>`
            : ""}`
        : `<p class="notifications-empty">You have no notifications yet.</p>`;
}

function openNotifications() {
    if (!notificationsModal) return;
    renderNotifications();
    notificationsModal.style.display = "flex";
    markNotificationsAsRead();
    if (closeNotificationsBtn) closeNotificationsBtn.focus();
}

function markNotificationsAsRead() {
    const unreadNotifications = notifications.filter(notification =>
        notification.user === currentUsername && !notification.readAt
    );
    if (!unreadNotifications.length) return;

    const readAt = new Date().toISOString();
    const updatedNotifications = notifications.map(notification =>
        notification.user === currentUsername && !notification.readAt
            ? { ...notification, readAt }
            : notification
    );

    try {
        localStorage.setItem("notifications", JSON.stringify(updatedNotifications));
        notifications = updatedNotifications;
    } catch (error) {
        console.error("Unable to mark notifications as read:", error);
        return;
    }
    updateNotificationsBadge();
}

function closeNotifications() {
    if (notificationsModal) notificationsModal.style.display = "none";
}

if (notifNavButton) notifNavButton.addEventListener("click", openNotifications);
if (closeNotificationsBtn) closeNotificationsBtn.addEventListener("click", closeNotifications);
function openNotificationTarget(notificationId) {
    const notification = notifications.find(entry =>
        entry.user === currentUsername && String(entry.id) === String(notificationId)
    );
    const target = notification && getNotificationCommentTarget(notification);
    if (!target) return;

    closeNotifications();
    if (profileSection && profileSection.style.display !== "none") showHomeView();
    currentFeedFilter = "ALL";
    currentFeedSearch = "";
    document.querySelectorAll(".filter-pill").forEach(pill => {
        pill.classList.toggle("active", pill.getAttribute("data-filter") === "ALL");
    });
    if (searchInput) searchInput.value = "";
    displayItems();

    const itemKey = String(target.item.id);
    const commentIndex = target.item.comments.findIndex(comment => String(comment.id) === String(target.comment.id));
    visibleCommentCounts.set(itemKey, Math.max(3, commentIndex + 1));
    if (target.reply) {
        const replyIndex = (target.comment.replies || []).findIndex(reply => String(reply.id) === String(target.reply.id));
        visibleReplyCounts.set(`${target.item.id}:${target.comment.id}`, Math.max(3, replyIndex + 1));
    }
    const commentsSection = document.getElementById(`commentsSection_${target.item.id}`);
    if (commentsSection) commentsSection.style.display = "block";
    renderCommentsForPost(target.item);

    const itemsContainer = document.getElementById("itemsContainer");
    const postCard = itemsContainer
        ? Array.from(itemsContainer.querySelectorAll(".item-card[data-item-id]"))
            .find(card => card.dataset.itemId === itemKey)
        : null;
    const targetElement = postCard
        ? Array.from(postCard.querySelectorAll(".comment-item-card")).find(commentElement =>
            commentElement.dataset.commentId === String(target.comment.id) &&
            (target.reply
                ? commentElement.dataset.replyId === String(target.reply.id)
                : !commentElement.dataset.replyId)
        ) || postCard
        : null;
    if (targetElement) {
        targetElement.classList.add("notification-target-highlight");
        targetElement.scrollIntoView({ behavior: "smooth", block: "center" });
        setTimeout(() => targetElement.classList.remove("notification-target-highlight"), 2500);
    }
}

if (notificationsList) {
    notificationsList.addEventListener("click", event => {
        const entry = event.target.closest(".notification-entry[data-notification-id]");
        if (entry) openNotificationTarget(entry.dataset.notificationId);
    });
    notificationsList.addEventListener("keydown", event => {
        if (event.key !== "Enter" && event.key !== " ") return;
        const entry = event.target.closest(".notification-entry[data-notification-id]");
        if (!entry) return;
        event.preventDefault();
        openNotificationTarget(entry.dataset.notificationId);
    });
}
if (notificationsModal) {
    notificationsModal.addEventListener("click", event => {
        if (event.target === notificationsModal) closeNotifications();
    });
    document.addEventListener("keydown", event => {
        if (event.key === "Escape" && notificationsModal.style.display !== "none") {
            closeNotifications();
            if (notifNavButton) notifNavButton.focus();
        }
    });
}

function updateNotificationsBadge() {
    const badge = document.getElementById("notifBadge");
    if (!badge) return;
    const unreadCount = notifications.filter(n =>
        n.user === currentUsername && !n.readAt &&
        (!isCommentNotification(n) || getNotificationCommentTarget(n))
    ).length;
    if (unreadCount > 0) {
        badge.textContent = unreadCount;
        badge.style.display = "inline-block";
    } else {
        badge.style.display = "none";
    }
}

updateNotificationsBadge();

window.addEventListener("storage", event => {
    if (event.key === "items") {
        items = event.newValue ? JSON.parse(event.newValue) : [];
        updateNotificationsBadge();
        if (notificationsModal && notificationsModal.style.display !== "none") renderNotifications();
        return;
    }
    if (event.key !== "notifications") return;
    notifications = event.newValue ? JSON.parse(event.newValue) : [];
    updateNotificationsBadge();
    if (notificationsModal && notificationsModal.style.display !== "none") {
        renderNotifications();
    }
});

/* =========================================================
   FILTER PILLS & SEARCH
========================================================= */
document.querySelectorAll(".filter-pill").forEach(pill => {
    pill.addEventListener("click", function() {
        document.querySelectorAll(".filter-pill").forEach(p => p.classList.remove("active"));
        this.classList.add("active");
        currentFeedFilter = this.getAttribute("data-filter");
        displayItems();
    });
});

const searchInput = document.getElementById("searchInput");
if (searchInput) {
    searchInput.addEventListener("input", function() {
        currentFeedSearch = searchInput.value.toLowerCase().trim();
        displayItems();
    });
}

const feedSortButton = document.getElementById("feedSortButton");
const feedSortMenu = document.getElementById("feedSortMenu");
const feedSortOptions = feedSortMenu ? Array.from(feedSortMenu.querySelectorAll("[data-feed-sort]")) : [];
if (feedSortButton && feedSortMenu) {
    feedSortButton.addEventListener("click", () => {
        const expanded = feedSortButton.getAttribute("aria-expanded") === "true";
        feedSortButton.setAttribute("aria-expanded", expanded ? "false" : "true");
        feedSortMenu.hidden = expanded;
    });
    feedSortOptions.forEach(option => {
        option.addEventListener("click", () => {
            currentFeedSort = option.dataset.feedSort;
            feedSortOptions.forEach(sortOption => {
                sortOption.setAttribute("aria-checked", sortOption === option ? "true" : "false");
            });
            feedSortButton.setAttribute("aria-expanded", "false");
            feedSortMenu.hidden = true;
            displayItems();
        });
    });
    document.addEventListener("click", event => {
        if (!feedSortMenu.contains(event.target) && !feedSortButton.contains(event.target)) {
            feedSortButton.setAttribute("aria-expanded", "false");
            feedSortMenu.hidden = true;
        }
    });
    document.addEventListener("keydown", event => {
        if (event.key === "Escape" && !feedSortMenu.hidden) {
            feedSortButton.setAttribute("aria-expanded", "false");
            feedSortMenu.hidden = true;
            feedSortButton.focus();
        }
    });
}

/* =========================================================
   ADMIN PANEL LOGIC (ACCOUNTS, USERNAME REQUESTS, & REPORTS)
========================================================= */
const adminTabBtns = document.querySelectorAll(".admin-tab-btn");
const adminGroupPanels = document.querySelectorAll(".admin-group-panel");
if (adminTabBtns.length > 0) {
    adminTabBtns.forEach(btn => {
        btn.addEventListener("click", function() {
            adminTabBtns.forEach(b => b.classList.remove("active"));
            adminGroupPanels.forEach(p => p.style.display = "none");
            this.classList.add("active");
            document.getElementById(this.getAttribute("data-target")).style.display = "block";
        });
    });
}

let adminAccountSearch = "";
let adminPasswordRequestSearch = "";

// Tiny search bar (magnifying glass + horizontal bar) used in account management headers
function miniSearchHTML(id, placeholder) {
    return `
        <div style="position:relative; width:200px; max-width:100%;">
            <span style="position:absolute; left:10px; top:50%; transform:translateY(-50%); color:#389565; display:flex;">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
            </span>
            <input type="text" id="${id}" placeholder="${placeholder}" style="width:100%; height:32px; padding:0 12px 0 30px; border:1px solid #cfe0d6; border-radius:50px; background:#edf5f0; color:#173b29; font-size:12px; outline:none;">
        </div>`;
}

function displayAdminAccounts() {
    const container = document.getElementById("adminAccountsContainer");
    if (!container) return;
    
    let storedUsers = JSON.parse(localStorage.getItem("users")) || users;
    let storedPassRequests = JSON.parse(localStorage.getItem("passwordRequests")) || [];
    
    container.innerHTML = "";

    if (storedUsers.length === 0 && storedPassRequests.length === 0) {
        container.innerHTML = `<div class="no-items"><p>No user accounts or password requests found.</p></div>`;
        return;
    }

    // Render Password Reset Requests first if any
    if (storedPassRequests.length > 0) {
        const requestQuery = adminPasswordRequestSearch.toLowerCase().trim();
        const filteredPassRequests = storedPassRequests.filter(req =>
            [req.username, req.requestedAt]
                .map(value => (value || "").toString().toLowerCase())
                .some(value => value.includes(requestQuery))
        );
        const reqHeader = document.createElement("div");
        reqHeader.style.cssText = "display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; margin-bottom:12px;";
        reqHeader.innerHTML = `
            <h3 style="font-size:14px; color:#173b29; margin:0;">Pending Password Reset Requests (${storedPassRequests.length})</h3>
            ${miniSearchHTML("adminPasswordRequestSearch", "Search requests...")}
        `;
        container.appendChild(reqHeader);

        const requestSearchInput = reqHeader.querySelector("#adminPasswordRequestSearch");
        requestSearchInput.value = adminPasswordRequestSearch;
        requestSearchInput.setAttribute("aria-label", "Search pending password reset requests");
        requestSearchInput.addEventListener("input", function() {
            adminPasswordRequestSearch = requestSearchInput.value;
            displayAdminAccounts();
            const refreshed = document.getElementById("adminPasswordRequestSearch");
            if (refreshed) {
                refreshed.focus();
                refreshed.setSelectionRange(refreshed.value.length, refreshed.value.length);
            }
        });

        if (filteredPassRequests.length === 0) {
            const empty = document.createElement("div");
            empty.className = "no-items";
            empty.innerHTML = `<p>No password reset requests match your search.</p>`;
            container.appendChild(empty);
        }

        filteredPassRequests.forEach(req => {
            const card = document.createElement("div");
            card.className = "item-card";
            card.style.borderLeft = "4px solid #f59e0b";
            card.innerHTML = `
                <span class="status-badge badge-active" style="background:#fef3c7; color:#92400e; border-color:#fde68a;">RESET REQUEST</span>
                <h3 style="margin-top:10px;">User: ${req.username}</h3>
                <p><strong>Requested At:</strong> ${req.requestedAt}</p>
                <div class="admin-actions" style="margin-top:12px; display:flex; align-items:center; justify-content:flex-start; flex-wrap:wrap; gap:10px;">
                    <button class="primary-button" style="height:36px; width:auto; padding:0 18px; font-size:12px; white-space:nowrap;" onclick="adminApprovePasswordReset('${req.username}')">Provide Temporary Password</button>
                    <button class="delete-button" style="height:36px; width:auto; padding:0 14px; border-radius:12px; background:#fff5f5; border:1px solid #ead1d1; color:#b34f4f; font-weight:bold; cursor:pointer; white-space:nowrap;" onclick="adminDismissPasswordRequest('${req.id}')">Dismiss</button>
                </div>
            `;
            container.appendChild(card);
        });
    }

    // Render All Registered Accounts (header line with tiny search bar beside the count)
    const q = adminAccountSearch.toLowerCase().trim();
    const filteredUsers = storedUsers.filter(u => {
        if (!q) return true;
        return [u.username, u.fullName, u.program, u.yearLevel, u.role]
            .map(v => (v || "").toString().toLowerCase())
            .some(v => v.includes(q));
    });

    const accHeader = document.createElement("div");
    accHeader.style.cssText = "display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; margin: 20px 0 12px;";
    accHeader.innerHTML = `
        <h3 style="font-size:14px; color:#173b29; margin:0;">Registered Accounts (${storedUsers.length})</h3>
        ${miniSearchHTML("adminAccountSearch", "Search accounts...")}
    `;
    container.appendChild(accHeader);

    const accSearchInput = accHeader.querySelector("#adminAccountSearch");
    accSearchInput.value = adminAccountSearch;
    accSearchInput.addEventListener("input", function() {
        adminAccountSearch = accSearchInput.value;
        displayAdminAccounts();
        const refreshed = document.getElementById("adminAccountSearch");
        if (refreshed) {
            refreshed.focus();
            refreshed.setSelectionRange(refreshed.value.length, refreshed.value.length);
        }
    });

    if (filteredUsers.length === 0) {
        const empty = document.createElement("div");
        empty.className = "no-items";
        empty.innerHTML = `<p>No accounts match your search.</p>`;
        container.appendChild(empty);
        return;
    }

    filteredUsers.forEach(u => {
        const card = document.createElement("div");
        card.className = "item-card";
        card.style.borderLeft = "4px solid #1bb86b";
        const roleName = (u.role || "").toString().trim();
        const isStudent = roleName.toLowerCase() === "student";
        const accountDetails = isStudent
            ? `<p><strong>Program / Level:</strong> ${u.program || 'N/A'} (${u.yearLevel || 'N/A'})</p>`
            : `<p><strong>Designation:</strong> ${u.program || 'N/A'}</p>`;
        card.innerHTML = `
            <span class="status-badge badge-active">${roleName}</span>
            <h3 style="margin-top:10px;">${u.fullName || u.username}</h3>
            <p><strong>Username / ID:</strong> ${u.username}</p>
            ${accountDetails}
            <div class="admin-actions" style="margin-top:12px; display:flex; gap:10px;">
                <button class="primary-button" style="height:36px; font-size:12px; width:auto; padding:0 18px; white-space:nowrap;" onclick="adminResetUserPasswordDirect('${u.username}')">Reset Password</button>
                <button class="delete-button" style="height:36px; padding:0 14px; border-radius:12px; background:#fff5f5; border:1px solid #ead1d1; color:#b34f4f; font-weight:bold; cursor:pointer; white-space:nowrap;" onclick="adminDeleteUser('${u.username}')">🗑 Delete Account</button>
            </div>
        `;
        container.appendChild(card);
    });
}

function adminApprovePasswordReset(username, actionLabel = "Provide Temporary Password") {
    requestActionConfirmation("reset", inputValue => {
        const tempPass = inputValue.trim();
        let storedUsers = JSON.parse(localStorage.getItem("users")) || users;
        const targetUser = storedUsers.find(u => u.username.toLowerCase() === username.toLowerCase());
        if (!targetUser) {
            showActionMessage("User not found in storage.", "User not found");
            return;
        }

        targetUser.password = tempPass.trim();
        localStorage.setItem("users", JSON.stringify(storedUsers));
        users = storedUsers;

        // Remove request from pending list
        let storedPassRequests = JSON.parse(localStorage.getItem("passwordRequests")) || [];
        storedPassRequests = storedPassRequests.filter(r => r.username.toLowerCase() !== username.toLowerCase());
        localStorage.setItem("passwordRequests", JSON.stringify(storedPassRequests));

        displayAdminAccounts();
        showPasswordResetSuccess(username);
    }, `Enter a temporary password for user "${username}":`, "Confirm", {
        title: actionLabel,
        inputLabel: "Temporary password"
    });
}

function adminResetUserPasswordDirect(username) {
    adminApprovePasswordReset(username, "Reset Password");
}

function adminDismissPasswordRequest(reqId) {
    requestActionConfirmation("dismiss", () => {
        let storedPassRequests = JSON.parse(localStorage.getItem("passwordRequests")) || [];
        storedPassRequests = storedPassRequests.filter(r => r.id !== reqId);
        localStorage.setItem("passwordRequests", JSON.stringify(storedPassRequests));
        displayAdminAccounts();
    }, "Are you sure you want to dismiss this password reset request?", "Dismiss");
}

function adminDeleteUser(username) {
    requestActionConfirmation("delete", () => {
        let storedUsers = JSON.parse(localStorage.getItem("users")) || users;
        storedUsers = storedUsers.filter(u => u.username !== username);
        localStorage.setItem("users", JSON.stringify(storedUsers));
        users = storedUsers;
        displayAdminAccounts();
    }, `Are you sure you want to delete the account for "${username}"?`, "Delete Account");
}

/* =========================================================
   ADMIN: USERNAME CHANGE REQUESTS
========================================================= */
function displayUsernameRequests() {
    const container = document.getElementById("usernameRequestsContainer");
    const count = document.getElementById("usernameReqCount");
    if (!container) return;

    const storedRequests = JSON.parse(localStorage.getItem("usernameRequests")) || [];
    const storedUsers = JSON.parse(localStorage.getItem("users")) || [];
    usernameRequests = storedRequests;

    if (count) count.innerHTML = `<span></span> Requests (${storedRequests.length})`;

    const searchEl = document.getElementById("adminRequestSearch");
    const q = searchEl ? searchEl.value.toLowerCase().trim() : "";

    container.innerHTML = "";

    if (storedRequests.length === 0) {
        container.innerHTML = `<div class="no-items"><p>No pending username change requests.</p></div>`;
        return;
    }

    const filtered = storedRequests.filter(r => {
        if (!q) return true;
        const owner = storedUsers.find(u => u.username === r.currentUsername);
        return [r.currentUsername, r.requestedUsername, r.requestedAt, owner ? owner.fullName : ""]
            .map(v => (v || "").toString().toLowerCase())
            .some(v => v.includes(q));
    });

    if (filtered.length === 0) {
        container.innerHTML = `<div class="no-items"><p>No requests match your search.</p></div>`;
        return;
    }

    filtered.forEach(r => {
        const owner = storedUsers.find(u => u.username === r.currentUsername);
        const card = document.createElement("div");
        card.className = "item-card";
        card.style.borderLeft = "4px solid #1bb86b";
        card.innerHTML = `
            <span class="status-badge badge-active">USERNAME REQUEST</span>
            <h3 style="margin-top:10px;">${owner ? owner.fullName : r.currentUsername}</h3>
            <p><strong>Current Username / ID:</strong> ${r.currentUsername}</p>
            <p><strong>Requested Username / ID:</strong> ${r.requestedUsername}</p>
            <p><strong>Requested At:</strong> ${r.requestedAt}</p>
            <div class="admin-actions" style="margin-top:12px; display:flex; gap:10px;">
                <button class="primary-button" style="height:36px; font-size:12px; width:auto; padding:0 18px;" onclick="adminApproveUsernameRequest('${r.id}')">✓ Approve</button>
                <button class="delete-button" style="height:36px; padding:0 14px; border-radius:12px; background:#fff5f5; border:1px solid #ead1d1; color:#b34f4f; font-weight:bold; cursor:pointer;" onclick="adminDenyUsernameRequest('${r.id}')">✕ Deny</button>
            </div>
        `;
        container.appendChild(card);
    });
}

function adminApproveUsernameRequest(reqId) {
    let storedRequests = JSON.parse(localStorage.getItem("usernameRequests")) || [];
    const req = storedRequests.find(r => r.id === reqId);
    if (!req) return;

    let storedUsers = JSON.parse(localStorage.getItem("users")) || [];
    const targetUser = storedUsers.find(u => u.username === req.currentUsername);
    if (!targetUser) {
        showActionMessage("The user account for this request no longer exists. The request will be removed.", "Account not found");
        storedRequests = storedRequests.filter(r => r.id !== reqId);
        localStorage.setItem("usernameRequests", JSON.stringify(storedRequests));
        displayUsernameRequests();
        return;
    }

    const newName = req.requestedUsername;
    if (newName.toLowerCase() === ADMIN_USERNAME.toLowerCase() ||
        storedUsers.some(u => u.username.toLowerCase() === newName.toLowerCase())) {
        showActionMessage(`The username "${newName}" is already taken or reserved. You may deny this request.`, "Username unavailable");
        return;
    }

    requestActionConfirmation("approve", () => {
        const oldName = req.currentUsername;
        targetUser.username = newName;
        localStorage.setItem("users", JSON.stringify(storedUsers));
        users = storedUsers;

        // Carry the new username over to the user's posts, comments, reports and notifications
        let storedItems = JSON.parse(localStorage.getItem("items")) || [];
        storedItems.forEach(it => {
            if (it.postedBy === oldName) it.postedBy = newName;
            if (it.comments) it.comments.forEach(c => {
                if (c.user === oldName) c.user = newName;
                if (c.replies) c.replies.forEach(reply => { if (reply.user === oldName) reply.user = newName; });
            });
        });
        localStorage.setItem("items", JSON.stringify(storedItems));
        items = storedItems;

        let storedReports = JSON.parse(localStorage.getItem("reports")) || [];
        storedReports.forEach(rep => {
            if (rep.reportedBy === oldName) rep.reportedBy = newName;
            if (rep.reportedUser === oldName) rep.reportedUser = newName;
        });
        localStorage.setItem("reports", JSON.stringify(storedReports));
        reports = storedReports;

        let storedNotifs = JSON.parse(localStorage.getItem("notifications")) || [];
        storedNotifs.forEach(n => { if (n.user === oldName) n.user = newName; });
        storedNotifs.push({
            id: Date.now().toString(),
            user: newName,
            text: `Your username change request was approved. Your new username is "${newName}".`,
            time: new Date().toLocaleString()
        });
        localStorage.setItem("notifications", JSON.stringify(storedNotifs));
        notifications = storedNotifs;
        updateNotificationsBadge();

        // Remove this request and any other pending requests from the same user
        storedRequests = storedRequests.filter(r => r.currentUsername !== oldName);
        localStorage.setItem("usernameRequests", JSON.stringify(storedRequests));
        usernameRequests = storedRequests;

        showActionMessage(`Username changed from "${oldName}" to "${newName}".`, "Username changed");
        displayUsernameRequests();
        displayAdminAccounts();
        displayReports();
    }, `Are you sure you want to approve changing "${req.currentUsername}" to "${newName}"?`, "Approve");
}

function adminDenyUsernameRequest(reqId) {
    let storedRequests = JSON.parse(localStorage.getItem("usernameRequests")) || [];
    const req = storedRequests.find(r => r.id === reqId);
    if (!req) return;
    requestActionConfirmation("deny", () => {
        let storedNotifs = JSON.parse(localStorage.getItem("notifications")) || [];
        storedNotifs.push({
            id: Date.now().toString(),
            user: req.currentUsername,
            text: `Your username change request to "${req.requestedUsername}" was denied by the admin.`,
            time: new Date().toLocaleString()
        });
        localStorage.setItem("notifications", JSON.stringify(storedNotifs));
        notifications = storedNotifs;
        updateNotificationsBadge();

        storedRequests = storedRequests.filter(r => r.id !== reqId);
        localStorage.setItem("usernameRequests", JSON.stringify(storedRequests));
        usernameRequests = storedRequests;

        displayUsernameRequests();
    }, `Are you sure you want to deny the username change request for "${req.currentUsername}"?`, "Deny");
}

const adminRequestSearch = document.getElementById("adminRequestSearch");
if (adminRequestSearch) adminRequestSearch.addEventListener("input", displayUsernameRequests);

/* =========================================================
   ADMIN: MODERATION REPORTS
========================================================= */
let activeReportFilter = "post";
let activeReportSort = "newest";

function setReportFilter(filter) {
    activeReportFilter = filter;
    const postsTab = document.getElementById("reportedPostsTab");
    const commentsTab = document.getElementById("reportedCommentsTab");
    if (postsTab) {
        postsTab.classList.toggle("active", filter === "post");
        postsTab.setAttribute("aria-selected", filter === "post" ? "true" : "false");
    }
    if (commentsTab) {
        commentsTab.classList.toggle("active", filter === "comment");
        commentsTab.setAttribute("aria-selected", filter === "comment" ? "true" : "false");
    }
    const searchInput = document.getElementById("adminSearchInput");
    if (searchInput) {
        searchInput.placeholder = filter === "post" ? "Search reported posts..." : "Search reported comments...";
    }
    displayReports();
}

const reportedPostsTab = document.getElementById("reportedPostsTab");
const reportedCommentsTab = document.getElementById("reportedCommentsTab");
if (reportedPostsTab) reportedPostsTab.addEventListener("click", () => setReportFilter("post"));
if (reportedCommentsTab) reportedCommentsTab.addEventListener("click", () => setReportFilter("comment"));

function getReportTimestamp(report) {
    const idTimestamp = String(report.id || "").match(/^\d+/);
    if (idTimestamp) return Number(idTimestamp[0]);
    const parsedTimestamp = Date.parse(report.reportedAt || "");
    return Number.isNaN(parsedTimestamp) ? 0 : parsedTimestamp;
}

const reportSortButton = document.getElementById("reportSortButton");
const reportSortMenu = document.getElementById("reportSortMenu");
const reportSortOptions = reportSortMenu ? Array.from(reportSortMenu.querySelectorAll("[data-report-sort]")) : [];
if (reportSortButton && reportSortMenu) {
    reportSortButton.addEventListener("click", () => {
        const isExpanded = reportSortButton.getAttribute("aria-expanded") === "true";
        reportSortButton.setAttribute("aria-expanded", isExpanded ? "false" : "true");
        reportSortMenu.hidden = isExpanded;
    });
    reportSortOptions.forEach(option => {
        option.addEventListener("click", () => {
            activeReportSort = option.dataset.reportSort;
            reportSortOptions.forEach(sortOption => {
                sortOption.setAttribute("aria-checked", sortOption === option ? "true" : "false");
            });
            reportSortButton.setAttribute("aria-expanded", "false");
            reportSortMenu.hidden = true;
            displayReports();
        });
    });
    document.addEventListener("click", event => {
        if (!reportSortMenu.contains(event.target) && !reportSortButton.contains(event.target)) {
            reportSortButton.setAttribute("aria-expanded", "false");
            reportSortMenu.hidden = true;
        }
    });
    document.addEventListener("keydown", event => {
        if (event.key === "Escape" && !reportSortMenu.hidden) {
            reportSortButton.setAttribute("aria-expanded", "false");
            reportSortMenu.hidden = true;
            reportSortButton.focus();
        }
    });
}

function displayReports() {
    const rc = document.getElementById("reportsContainer");
    if (!rc) return;

    reports = JSON.parse(localStorage.getItem("reports")) || [];
    items = JSON.parse(localStorage.getItem("items")) || [];
    users = JSON.parse(localStorage.getItem("users")) || users;

    const groups = {};
    reports.forEach(r => {
        const groupKey = r.targetType === "comment" || r.targetType === "reply"
            ? `${r.targetType}:${r.itemId}:${r.commentId}:${r.replyId || ""}`
            : `post:${r.itemId}`;
        if (!groups[groupKey]) groups[groupKey] = [];
        groups[groupKey].push(r);
    });
    const allGroupKeys = Object.keys(groups);
    const postGroupCount = allGroupKeys.filter(key => key.startsWith("post:")).length;
    const commentGroupCount = allGroupKeys.length - postGroupCount;

    if (reportedPostsTab) reportedPostsTab.textContent = `Reported Posts (${postGroupCount})`;
    if (reportedCommentsTab) reportedCommentsTab.textContent = `All Comments (${commentGroupCount})`;

    rc.innerHTML = "";

    const groupKeys = allGroupKeys.filter(key => activeReportFilter === "post"
        ? key.startsWith("post:")
        : !key.startsWith("post:"));
    groupKeys.sort((keyA, keyB) => {
        const reportsA = groups[keyA];
        const reportsB = groups[keyB];
        const reportCountDiff = reportsA.length - reportsB.length;
        const newestA = Math.max(...reportsA.map(getReportTimestamp));
        const newestB = Math.max(...reportsB.map(getReportTimestamp));
        if (activeReportSort === "most" && reportCountDiff !== 0) return -reportCountDiff;
        if (activeReportSort === "least" && reportCountDiff !== 0) return reportCountDiff;
        if (activeReportSort === "oldest") return Math.min(...reportsA.map(getReportTimestamp)) - Math.min(...reportsB.map(getReportTimestamp));
        return newestB - newestA;
    });

    if (groupKeys.length === 0) {
        rc.innerHTML = `<div class="no-items"><p>${activeReportFilter === "post" ? "No reported posts at the moment." : "No reported comments at the moment."}</p></div>`;
        return;
    }

    const searchEl = document.getElementById("adminSearchInput");
    const q = searchEl ? searchEl.value.toLowerCase().trim() : "";
    let shown = 0;

    groupKeys.forEach(groupKey => {
        const contentReports = groups[groupKey];
        const firstReport = contentReports[0];
        const targetType = firstReport.targetType || "post";
        const itemId = String(firstReport.itemId);
        const itm = items.find(item => String(item.id) === itemId);
        const postName = itm ? (itm.name || "Lost & Found Post") : (firstReport.itemName || "Removed post");
        const commentId = firstReport.commentId;
        const replyId = firstReport.replyId || "";
        const parentComment = targetType !== "post" && itm
            ? (itm.comments || []).find(comment => comment.id === commentId)
            : null;
        const reportedComment = targetType === "reply" && parentComment
            ? (parentComment.replies || []).find(reply => reply.id === replyId)
            : parentComment;
        const reportedAuthorName = reportedComment
            ? getCommentAuthorName(reportedComment.user)
            : firstReport.reportedUser || "";
        const contentDescription = targetType === "post"
            ? `${postName} ${itm ? `${itm.description || ""} ${itm.location || ""} ${itm.type || ""} ${itm.postedBy || ""}` : ""}`
            : `${targetType} on ${postName} ${reportedComment ? `${reportedComment.text} ${reportedAuthorName}` : `${firstReport.reportedContent || ""} ${reportedAuthorName}`}`;
        const haystack = `${contentDescription} ${contentReports.map(report => `${report.reason} ${report.reportedBy}`).join(" ")}`.toLowerCase();

        if (q && !haystack.includes(q)) return;
        shown++;

        const author = itm ? users.find(user => user.username === itm.postedBy) : null;
        const authorName = itm ? (author && author.fullName ? author.fullName : itm.postedBy) : "";
        const postDetails = targetType === "post"
            ? (itm ? `
                ${itm.type ? `<p><strong>Type:</strong> ${escapeHTML(itm.type)}</p>` : ""}
                ${itm.location ? `<p><strong>Location:</strong> ${escapeHTML(itm.location)}</p>` : ""}
                ${itm.date ? `<p><strong>Date lost/found:</strong> ${escapeHTML(itm.date)}</p>` : ""}
                ${itm.description ? `<p><strong>Description:</strong> ${escapeHTML(itm.description)}</p>` : ""}
                <p><strong>Posted by:</strong> ${escapeHTML(authorName)}</p>
                ${renderPostPhotoGallery(itm, false)}
            ` : `<p style="font-style:italic;">This post is no longer available.</p>`)
            : `
                ${reportedComment
                    ? `<div class="reported-comment-quote"><strong>${escapeHTML(reportedAuthorName)}</strong><p>${escapeHTML(reportedComment.text)}</p></div>`
                    : `<p style="font-style:italic;">This comment or reply is no longer available.</p>`}
            `;

        const reportList = contentReports.map((report, index) => {
            const reporterName = getCommentAuthorName(report.reportedBy);
            return `
            <div class="reported-reason-row${index >= 2 ? " reported-reason-extra" : ""}"${index >= 2 ? " hidden" : ""}>
                <span class="reported-reason-text"><strong>Reason:</strong> ${escapeHTML(report.reason)}</span>
                <span class="reported-reporter-meta">${escapeHTML(reporterName)} · ${escapeHTML(report.reportedAt || "")}</span>
            </div>
            `;
        }).join("");
        const reasonToggle = contentReports.length > 2
            ? `<button type="button" class="reported-reasons-toggle" aria-expanded="false" onclick="toggleReportedReasons(this)">See more</button>`
            : "";
        const reportIds = contentReports.map(report => report.id).join(",");
        const contentLabel = targetType === "post" ? "Post" : targetType === "reply" ? "Reply" : "Comment";
        const contentTitle = targetType === "post" ? escapeHTML(postName) : "";
        const deleteButton = targetType === "post"
            ? (itm ? `<button class="delete-button" onclick="adminDeleteItem('${itm.id}')">Delete Post</button>` : "")
            : (reportedComment ? `<button class="delete-button" onclick="adminDeleteComment('${itm.id}', '${commentId}', '${replyId}')">Delete ${contentLabel}</button>` : "");
        const viewPostButton = targetType !== "post" && itm
            ? `<button class="view-reported-post-button" onclick="viewReportedPost('${itm.id}', '${commentId}', '${replyId}')">View Post</button>`
            : "";

        const div = document.createElement("div");
        div.className = `item-card admin-report-card ${targetType === "post" ? "admin-report-post" : "admin-report-comment"}`;
        div.innerHTML = `
            <span class="item-type">Reported ${contentLabel} · ${contentReports.length}</span>
            ${contentTitle ? `<h3>${contentTitle}</h3>` : ""}
            ${postDetails}
            <div class="reported-reasons">${reportList}${reasonToggle}</div>
            <div class="admin-actions" style="margin-top:10px;">
                <button class="dismiss-button" onclick="dismissContentReports('${reportIds}')">Dismiss</button>
                ${viewPostButton}
                ${deleteButton}
            </div>
        `;
        rc.appendChild(div);
    });

    if (shown === 0) {
        rc.innerHTML = `<div class="no-items"><p>No reported ${activeReportFilter === "post" ? "posts" : "comments"} match your search.</p></div>`;
    }
}

function toggleReportedReasons(button) {
    const expanded = button.getAttribute("aria-expanded") === "true";
    const reasons = button.closest(".reported-reasons");
    if (!reasons) return;
    reasons.querySelectorAll(".reported-reason-extra").forEach(reason => {
        reason.hidden = expanded;
    });
    button.setAttribute("aria-expanded", expanded ? "false" : "true");
    button.textContent = expanded ? "See more" : "See less";
}

function viewReportedPost(itemId, commentId, replyId = "") {
    const item = items.find(post => String(post.id) === String(itemId));
    const modal = document.getElementById("reportedPostPreviewModal");
    const modalBody = document.getElementById("reportedPostPreviewBody");
    const modalTitle = document.getElementById("reportedPostPreviewTitle");
    if (!item || !modal || !modalBody || !modalTitle) return;

    const author = users.find(user => user.username === item.postedBy);
    const authorName = author && author.fullName ? author.fullName : item.postedBy;
    const parentComment = (item.comments || []).find(comment => String(comment.id) === String(commentId));
    const selectedReply = replyId && parentComment
        ? (parentComment.replies || []).find(reply => String(reply.id) === String(replyId))
        : null;
    const allComments = item.comments || [];
    const threadHTML = allComments.map(comment => {
        const commentClass = !replyId && String(comment.id) === String(commentId) ? "reported-context-highlight" : "";
        const repliesHTML = (comment.replies || []).map(reply => `
            <div class="comment-item-card comment-thread-item comment-reply-card reported-context-entry reported-context-reply${selectedReply && String(comment.id) === String(parentComment.id) && String(reply.id) === String(selectedReply.id) ? " reported-context-highlight" : ""}">
                <div class="comment-author-avatar">${renderCommentAvatar(reply.user)}</div>
                <div class="reported-context-entry-content">
                    ${renderCommentAuthorMeta(reply)}
                    <p>${escapeHTML(reply.text)}</p>
                </div>
            </div>
        `).join("");
        return `
            <div class="reported-context-thread-group">
                <div class="comment-item-card comment-thread-item reported-context-entry reported-context-comment ${commentClass}">
                    <div class="comment-author-avatar">${renderCommentAvatar(comment.user)}</div>
                    <div class="reported-context-entry-content">
                        ${renderCommentAuthorMeta(comment)}
                        <p>${escapeHTML(comment.text)}</p>
                    </div>
                </div>
                ${repliesHTML ? `<div class="reported-context-replies">${repliesHTML}</div>` : ""}
            </div>
        `;
    }).join("");

    modalTitle.textContent = item.name ? `Post: ${item.name}` : "Post Preview";
    modalBody.innerHTML = `
        <article class="item-card reported-post-context">
            <div class="item-card-top-header">
                <div class="item-author-area">
                    <div class="feed-author-avatar">${renderCommentAvatar(item.postedBy)}</div>
                    <div>
                        <h4>${escapeHTML(authorName)}</h4>
                        <span class="post-date-meta">Posted on ${escapeHTML(getPostPublishedDate(item))}${item.editedAt ? `<span class="post-edited-label">edited ${escapeHTML(formatLocalDate(item.editedAt))}</span>` : ""}</span>
                    </div>
                </div>
                <span class="status-badge ${item.status === "RESOLVED" ? "badge-resolved" : "badge-active"}">${escapeHTML(item.status || "ACTIVE")}</span>
            </div>
            <h3>${item.type ? `<strong>${escapeHTML(item.type.toUpperCase())}:</strong> ` : ""}${escapeHTML(item.name || "Lost & Found Post")}</h3>
            ${item.location ? `<p><strong>Location:</strong> ${escapeHTML(item.location)}</p>` : ""}
            ${item.date ? `<p><strong>Date lost/found:</strong> ${escapeHTML(item.date)}</p>` : ""}
            ${item.description ? `<p><strong>Description:</strong> ${escapeHTML(item.description)}</p>` : ""}
            ${renderPostPhotoGallery(item, false)}
            <div class="reported-preview-comment-count">Comments (${getPostCommentCount(item)})</div>
            <div class="reported-context-thread">
                <h4>Comments</h4>
                ${threadHTML || `<p class="reported-context-empty">There are no comments on this post.</p>`}
            </div>
        </article>
    `;
    modal.style.display = "flex";
    const closeButton = document.getElementById("closeReportedPostPreview");
    if (closeButton) closeButton.focus();
}

const reportedPostPreviewModal = document.getElementById("reportedPostPreviewModal");
const closeReportedPostPreview = document.getElementById("closeReportedPostPreview");
if (closeReportedPostPreview && reportedPostPreviewModal) {
    closeReportedPostPreview.addEventListener("click", () => {
        reportedPostPreviewModal.style.display = "none";
    });
    reportedPostPreviewModal.addEventListener("click", event => {
        if (event.target === reportedPostPreviewModal) reportedPostPreviewModal.style.display = "none";
    });
    document.addEventListener("keydown", event => {
        if (event.key === "Escape" && reportedPostPreviewModal.style.display !== "none") {
            reportedPostPreviewModal.style.display = "none";
        }
    });
}

function adminDeleteItem(itemId) {
    requestActionConfirmation("delete", () => {
        removeNotificationsForDeletedTarget(itemId);
        items = items.filter(i => String(i.id) !== String(itemId));
        reports = reports.filter(r => String(r.itemId) !== String(itemId));
        localStorage.setItem("items", JSON.stringify(items));
        localStorage.setItem("reports", JSON.stringify(reports));
        displayReports();
        updateNotificationsBadge();
    }, "Are you sure you want to delete this reported post?", "Delete");
}

function adminDeleteComment(itemId, commentId, replyId = "") {
    const item = items.find(post => String(post.id) === String(itemId));
    const parentComment = item && (item.comments || []).find(comment => String(comment.id) === String(commentId));
    if (!item || !parentComment) return;

    requestActionConfirmation("delete", () => {
        removeNotificationsForDeletedTarget(itemId, commentId, replyId);
        if (replyId) {
            parentComment.replies = (parentComment.replies || []).filter(reply => String(reply.id) !== String(replyId));
            reports = reports.filter(report => !(String(report.itemId) === String(itemId) && String(report.commentId) === String(commentId) && String(report.replyId) === String(replyId)));
        } else {
            item.comments = item.comments.filter(comment => String(comment.id) !== String(commentId));
            reports = reports.filter(report => !(String(report.itemId) === String(itemId) && String(report.commentId) === String(commentId)));
        }
        localStorage.setItem("items", JSON.stringify(items));
        localStorage.setItem("reports", JSON.stringify(reports));
        displayReports();
        updateNotificationsBadge();
    }, replyId ? "Are you sure you want to delete this reported reply?" : "Are you sure you want to delete this reported comment?", "Delete");
}

function dismissContentReports(reportIds) {
    requestActionConfirmation("dismiss", () => {
        const dismissedIds = new Set(reportIds.split(","));
        reports = reports.filter(report => !dismissedIds.has(String(report.id)));
        localStorage.setItem("reports", JSON.stringify(reports));
        displayReports();
    }, "Are you sure you want to dismiss the selected reports?", "Dismiss");
}

const adminSearchInput = document.getElementById("adminSearchInput");
if (adminSearchInput) adminSearchInput.addEventListener("input", displayReports);

/* =========================================================
   LOGOUT
========================================================= */
const logoutButton = document.getElementById("logoutButton");
const adminLogoutButton = document.getElementById("adminLogoutButton");
if (logoutButton) logoutButton.addEventListener("click", logoutUser);
if (adminLogoutButton) adminLogoutButton.addEventListener("click", logoutUser);

function logoutUser() {
    if (profileSection && profileSection.style.display !== "none") {
        updateProfileDirtyState();
        if (profileHasUnsavedChanges && !profileSaveConfirmationActive) {
            showProfileUnsavedChanges(logoutUser);
            return;
        }
    }
    localStorage.removeItem("loggedIn");
    localStorage.removeItem("username");
    localStorage.removeItem("role");
    window.location.href = "index.html";
}

/* =========================================================
   INIT
========================================================= */
displayItems();
displayReports();
displayAdminAccounts();
displayUsernameRequests();
loadProfileData();