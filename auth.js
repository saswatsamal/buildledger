
(() => {
    const $ = id => document.getElementById(id);

    const loginForm = $("loginForm");
    const loginScreen = $("loginScreen");
    const appShell = $("appShell");
    const loginButton = $("loginButton");
    const loginError = $("loginError");
    const loginEmail = $("loginEmail");
    const loginPassword = $("loginPassword");
    const rememberMe = $("rememberMe");

    const savedEmail = localStorage.getItem(
        "buildledger_remembered_email"
    );

    if (savedEmail) {
        loginEmail.value = savedEmail;
        rememberMe.checked = true;
    }

    function showError(message) {
        loginError.textContent = message;
        loginError.classList.add("show");
    }

    function clearError() {
        loginError.textContent = "";
        loginError.classList.remove("show");
    }

    function setLoading(loading) {
        loginButton.disabled = loading;

        loginButton.innerHTML = loading
            ? '<i class="fa-solid fa-spinner fa-spin"></i><span>Signing in...</span>'
            : '<span>Sign In</span><i class="fa-solid fa-arrow-right"></i>';
    }

    // Password visibility
    $("passwordToggle").addEventListener("click", () => {
        const show = loginPassword.type === "password";

        loginPassword.type = show ? "text" : "password";

        $("passwordToggle").innerHTML = show
            ? '<i class="fa-regular fa-eye-slash"></i>'
            : '<i class="fa-regular fa-eye"></i>';
    });

    loginEmail.addEventListener("input", clearError);
    loginPassword.addEventListener("input", clearError);

    // Actual MongoDB-backed login
    loginForm.addEventListener("submit", async event => {
        event.preventDefault();
        clearError();

        const email = loginEmail.value.trim().toLowerCase();
        const password = loginPassword.value;

        if (!email || !password) {
            showError("Please enter your email and password.");
            return;
        }

        if (!loginEmail.validity.valid) {
            showError("Please enter a valid email address.");
            return;
        }

        setLoading(true);

        try {
            const response = await fetch(
                "/.netlify/functions/login",
                {
                    method: "POST",
                    credentials: "same-origin",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({
                        email,
                        password
                    })
                }
            );

            const data = await response.json();

            if (!response.ok || !data.success) {
                throw new Error(data.message || "Login failed.");
            }

            if (rememberMe.checked) {
                localStorage.setItem(
                    "buildledger_remembered_email",
                    email
                );
            } else {
                localStorage.removeItem(
                    "buildledger_remembered_email"
                );
            }

            loginPassword.value = "";

            openApplication(data.user);

        } catch (error) {
            showError(
                error.message === "Failed to fetch"
                    ? "Unable to connect to the server. Please try again."
                    : error.message
            );
        } finally {
            setLoading(false);
        }
    });

    // Forgot password
    $("forgotPassword").addEventListener("click", () => {
        showError(
            "Password reset is not configured yet. Please contact the administrator."
        );
    });

    // Open authenticated application
    function openApplication(user) {
        loginScreen.hidden = true;
        appShell.hidden = false;

        const name = user.name || "User";
        const initials = name.substring(0, 2).toUpperCase();

        $("sidebarUserName").textContent = name;
        $("sidebarUserEmail").textContent = user.email;
        $("sidebarAvatar").textContent = initials;
        $("topAvatar").textContent = initials;
        if ($("menuUserName")) $("menuUserName").textContent = name;
        if ($("menuUserEmail")) $("menuUserEmail").textContent = user.email || "";

        window.currentBuildLedgerUser = user;

        go("dashboard");
        if (typeof window.loadExpenses === "function") {
            window.loadExpenses();
        }
    }

    // Check authentication on every application load
    async function checkSession() {
        loginScreen.hidden = false;
        appShell.hidden = true;

        try {
            const response = await fetch(
                "/.netlify/functions/me",
                {
                    method: "GET",
                    credentials: "same-origin",
                    cache: "no-store"
                }
            );

            if (!response.ok) return;

            const data = await response.json();

            if (data.success && data.user) {
                openApplication(data.user);
            }

        } catch (error) {
            console.error("Session verification failed:", error);
        }
    }

    // Shared logout action for desktop sidebar and mobile profile menu
    async function performLogout() {
        try {
            await fetch(
                "/.netlify/functions/logout",
                {
                    method: "POST",
                    credentials: "same-origin"
                }
            );
        } catch (error) {
            console.error("Logout failed:", error);
        }

        window.currentBuildLedgerUser = null;
        loginPassword.value = "";
        appShell.hidden = true;
        loginScreen.hidden = false;
        if ($("profileDropdown")) $("profileDropdown").hidden = true;
        if ($("profileTrigger")) $("profileTrigger").setAttribute("aria-expanded", "false");
        clearError();
        window.scrollTo(0, 0);
    }

    ["logoutButton", "topLogoutButton"].forEach(id => {
        const button = $(id);
        if (button) button.addEventListener("click", performLogout);
    });

    // Mobile/desktop profile dropdown
    const profileTrigger = $("profileTrigger");
    const profileDropdown = $("profileDropdown");
    if (profileTrigger && profileDropdown) {
        profileTrigger.addEventListener("click", event => {
            event.stopPropagation();
            profileDropdown.hidden = !profileDropdown.hidden;
            profileTrigger.setAttribute("aria-expanded", String(!profileDropdown.hidden));
        });
        document.addEventListener("click", event => {
            if (!profileDropdown.hidden && !profileDropdown.contains(event.target) && !profileTrigger.contains(event.target)) {
                profileDropdown.hidden = true;
                profileTrigger.setAttribute("aria-expanded", "false");
            }
        });
    }

    checkSession();

})();
