// ดึงแบบฟอร์มเข้าสู่ระบบ
const loginForm = document.getElementById("loginForm");

// ดึงแบบฟอร์มลงทะเบียน
const registerForm = document.getElementById("registerForm");

// เข้าสู่ระบบ
if (loginForm) {
    loginForm.addEventListener("submit", async (event) => {
        event.preventDefault();

        const username = document.getElementById("loginUsername").value;
        const password = document.getElementById("loginPassword").value;
        const message = document.getElementById("loginMessage");

        message.textContent = "Logging in...";
        message.className = "form-message";

        try {
            const response = await fetch("/login", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                credentials: "same-origin",
                body: JSON.stringify({
                    username,
                    password
                })
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.message || "Login failed");
            }

            // เข้าสู่ระบบสำเร็จ: ไปยังล็อบบี้
            window.location.href = "/lobby.html";

        } catch (error) {
            message.textContent = error.message;
            message.className = "form-message error";
        }
    });
}

// ลงทะเบียน
if (registerForm) {
    registerForm.addEventListener("submit", async (event) => {
        event.preventDefault();

        const username = document.getElementById("registerUsername").value;
        const displayName = document.getElementById("registerDisplayName").value;
        const password = document.getElementById("registerPassword").value;
        const message = document.getElementById("registerMessage");

        message.textContent = "Creating account...";
        message.className = "form-message";

        try {
            const response = await fetch("/register", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                credentials: "same-origin",
                body: JSON.stringify({
                    username,
                    displayName,
                    password
                })
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.message || "Registration failed");
            }

            message.textContent = "Account created. Redirecting to login...";
            message.className = "form-message success";

            window.location.href = "/login";

        } catch (error) {
            message.textContent = error.message;
            message.className = "form-message error";
        }
    });
}