
const User = require("../models/User");
const { hashPassword, comparePassword } = require("../utils/password");

// ลงทะเบียน
const register = async (req, res) => {
    try {
        const { username, displayName, password } = req.body;

        // ตรวจสอบข้อมูลที่รับเข้ามา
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

        // ตรวจสอบชื่อผู้ใช้
        const existingUser = await User.findOne({
            username: cleanUsername
        });

        if (existingUser) {
            return res.status(409).json({
                message: "Username already exists"
            });
        }

        // แฮชรหัสผ่าน
        const hashedPassword = await hashPassword(password);

        // สร้างผู้ใช้
        const newUser = await User.create({
            username: cleanUsername,
            displayName: cleanDisplayName,
            password: hashedPassword
        });

        // ลงทะเบียนสำเร็จ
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

// เข้าสู่ระบบ
const login = async (req, res) => {
    try {
        const { username, password } = req.body;

        // ตรวจสอบข้อมูลที่รับเข้ามา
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

        // ค้นหาผู้ใช้
        const user = await User.findOne({
            username: cleanUsername
        });

        if (!user) {
            return res.status(401).json({
                message: "Invalid username or password"
            });
        }

        // เปรียบเทียบรหัสผ่าน
        const isMatch = await comparePassword(
            password,
            user.password
        );

        if (!isMatch) {
            return res.status(401).json({
                message: "Invalid username or password"
            });
        }

        // สร้าง Session ใหม่
        req.session.regenerate((error) => {
            if (error) {
                console.error("Session Regenerate Error:", error);

                return res.status(500).json({
                    message: "Login failed"
                });
            }

            // สร้าง Session
            req.session.userId = user._id.toString();

            // บันทึก Session
            req.session.save((error) => {
                if (error) {
                    console.error("Session Save Error:", error);

                    return res.status(500).json({
                        message: "Login failed"
                    });
                }

                // เข้าสู่ระบบสำเร็จ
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

// ตรวจสอบสถานะการเข้าสู่ระบบ
const getAuthStatus = async (req, res) => {
    try {

        // ตรวจสอบ Session
        if (!req.session.userId) {
            return res.status(200).json({
                isLoggedIn: false
            });
        }

        // ค้นหาผู้ใช้ปัจจุบัน
        const user = await User.findById(req.session.userId);

        // ตรวจสอบว่ามีผู้ใช้อยู่หรือไม่
        if (!user) {
            return res.status(200).json({
                isLoggedIn: false
            });
        }

        // ส่งข้อมูลผู้ใช้กลับ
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

// ออกจากระบบ
const logout = (req, res) => {

    // ลบ Session
    req.session.destroy((error) => {

        if (error) {
            console.error("Logout Error:", error);

            return res.status(500).json({
                message: "Logout failed"
            });
        }

        // ลบคุกกี้ Session
        res.clearCookie("connect.sid");

        res.status(200).json({
            message: "Logout successful"
        });
    });
};

// ส่งออกตัวควบคุม
module.exports = {
    register,
    login,
    getAuthStatus,
    logout
};
