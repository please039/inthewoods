const express = require("express");
const path = require("path");

const router = express.Router();
const authController = require("../controllers/authController");

// Login Page
router.get("/login", (req, res) => {
    res.sendFile(path.join(__dirname, "../../frontend/login.html"));
});

// Register Page
router.get("/register", (req, res) => {
    res.sendFile(path.join(__dirname, "../../frontend/register.html"));
});

// Check Login Status
router.get("/status", authController.getAuthStatus);

// Logout
router.post("/logout", authController.logout);

// Register API
router.post("/register", authController.register);

// Login API
router.post("/login", authController.login);

module.exports = router;