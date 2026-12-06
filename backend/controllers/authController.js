
const User = require("../models/User");
const { hashPassword, comparePassword } = require("../utils/password");

// Register
const register = async (req, res) => {
    try {
        const { username, displayName, password } = req.body;

        // Validate input
        if (!username || !displayName || !password) {
            return res.status(400).json({
                message: "All fields are required"
            });
        }

        if (
            typeof username !== "string" ||
            typeof displayName !== "string" ||
            typeof password !== "string"
        ) {
            return res.status(400).json({
                message: "Invalid input type"
            });
        }

        const cleanUsername = username.trim();
        const cleanDisplayName = displayName.trim();

        if (!cleanUsername || !cleanDisplayName) {
            return res.status(400).json({
                message: "Username and display name cannot be empty"
            });
        }

        if (password.length < 8) {
            return res.status(400).json({
                message: "Password must be at least 8 characters"
            });
        }

        // Check username
        const existingUser = await User.findOne({
            username: cleanUsername
        });

        if (existingUser) {
            return res.status(409).json({
                message: "Username already exists"
            });
        }

        // Hash password
        const hashedPassword = await hashPassword(password);

        // Create User
        const newUser = await User.create({
            username: cleanUsername,
            displayName: cleanDisplayName,
            password: hashedPassword
        });

        // Register Successful
        res.status(201).json({
            message: "Register successful",
            user: {
                id: newUser._id,
                username: newUser.username,
                displayName: newUser.displayName,
                profileImage: newUser.profileImage
            }
        });

    } catch (error) {

        if (error.code === 11000) {
            return res.status(409).json({
                message: "Username already exists"
            });
        }

        console.error("Register Error:", error);

        res.status(500).json({
            message: "Register failed"
        });
    }
};

// Login
const login = async (req, res) => {
    try {
        const { username, password } = req.body;

        // Validate input
        if (!username || !password) {
            return res.status(400).json({
                message: "Username and password are required"
            });
        }

        if (
            typeof username !== "string" ||
            typeof password !== "string"
        ) {
            return res.status(400).json({
                message: "Invalid input type"
            });
        }

        const cleanUsername = username.trim();

        if (!cleanUsername) {
            return res.status(400).json({
                message: "Username and password are required"
            });
        }

        // Find User
        const user = await User.findOne({
            username: cleanUsername
        });

        if (!user) {
            return res.status(401).json({
                message: "Invalid username or password"
            });
        }

        // Compare Password
        const isMatch = await comparePassword(
            password,
            user.password
        );

        if (!isMatch) {
            return res.status(401).json({
                message: "Invalid username or password"
            });
        }

        // Regenerate Session
        req.session.regenerate((error) => {
            if (error) {
                console.error("Session Regenerate Error:", error);

                return res.status(500).json({
                    message: "Login failed"
                });
            }

            // Create Session
            req.session.userId = user._id.toString();

            // Save Session
            req.session.save((error) => {
                if (error) {
                    console.error("Session Save Error:", error);

                    return res.status(500).json({
                        message: "Login failed"
                    });
                }

                // Login Successful
                res.status(200).json({
                    message: "Login successful",
                    user: {
                        id: user._id,
                        username: user.username,
                        displayName: user.displayName,
                        profileImage: user.profileImage
                    }
                });
            });
        });

    } catch (error) {

        console.error("Login Error:", error);

        res.status(500).json({
            message: "Login failed"
        });
    }
};

// Check Login Status
const getAuthStatus = async (req, res) => {
    try {

        // Check Session
        if (!req.session.userId) {
            return res.status(200).json({
                isLoggedIn: false
            });
        }

        // Find Current User
        const user = await User.findById(req.session.userId);

        // Check User Exists
        if (!user) {
            return res.status(200).json({
                isLoggedIn: false
            });
        }

        // Return User Information
        res.status(200).json({
            isLoggedIn: true,
            user: {
                id: user._id,
                username: user.username,
                displayName: user.displayName,
                profileImage: user.profileImage
            }
        });

    } catch (error) {

        console.error("Auth Status Error:", error);

        res.status(500).json({
            message: "Failed to check login status"
        });
    }
};

// Logout
const logout = (req, res) => {

    // Destroy Session
    req.session.destroy((error) => {

        if (error) {
            console.error("Logout Error:", error);

            return res.status(500).json({
                message: "Logout failed"
            });
        }

        // Clear Session Cookie
        res.clearCookie("connect.sid");

        res.status(200).json({
            message: "Logout successful"
        });
    });
};

// Export Controllers
module.exports = {
    register,
    login,
    getAuthStatus,
    logout
};
