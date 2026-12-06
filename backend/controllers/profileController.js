const User = require("../models/User");
const fs = require("fs");
const path = require("path");

// Get My Profile
const getMyProfile = async (req, res) => {
    try {
        const user = await User.findById(req.session.userId);

        if (!user) {
            return res.status(404).json({
                message: "User not found"
            });
        }

        res.status(200).json({
            message: "Profile retrieved successfully",
            user: {
                id: user._id,
                username: user.username,
                displayName: user.displayName,
                profileImage: user.profileImage
            }
        });
    } catch (error) {
        console.error("Get Profile Error:", error);

        res.status(500).json({
            message: "Failed to retrieve profile"
        });
    }
};

// Update My Profile
const updateMyProfile = async (req, res) => {
    try {
        const { displayName } = req.body;

        if (typeof displayName !== "string") {
            return res.status(400).json({
                message: "Display name must be a string"
            });
        }

        const cleanDisplayName = displayName.trim();

        if (!cleanDisplayName) {
            return res.status(400).json({
                message: "Display name cannot be empty"
            });
        }

        if (cleanDisplayName.length > 30) {
            return res.status(400).json({
                message: "Display name must not exceed 30 characters"
            });
        }

        const user = await User.findByIdAndUpdate(
            req.session.userId,
            {
                displayName: cleanDisplayName
            },
            {
                returnDocument: "after",
                runValidators: true
            }
        );

        if (!user) {
            return res.status(404).json({
                message: "User not found"
            });
        }

        res.status(200).json({
            message: "Profile updated successfully",
            user: {
                id: user._id,
                username: user.username,
                displayName: user.displayName,
                profileImage: user.profileImage
            }
        });
    } catch (error) {
        console.error("Update Profile Error:", error);

        res.status(500).json({
            message: "Failed to update profile"
        });
    }
};

// Upload Profile Image
const updateProfileImage = async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({
                message: "Please select an image file"
            });
        }

        const profileImage = `/uploads/${req.file.filename}`;

        const user = await User.findByIdAndUpdate(
            req.session.userId,
            {
                profileImage
            },
            {
                returnDocument: "after",
                runValidators: true
            }
        );

        if (!user) {
            // Remove the uploaded file if the account was not found
            fs.unlink(req.file.path, (error) => {
                if (error) {
                    console.error("Uploaded File Cleanup Error:", error);
                }
            });

            return res.status(404).json({
                message: "User not found"
            });
        }

        res.status(200).json({
            message: "Profile image updated successfully",
            user: {
                id: user._id,
                username: user.username,
                displayName: user.displayName,
                profileImage: user.profileImage
            }
        });
    } catch (error) {
        console.error("Update Profile Image Error:", error);

        res.status(500).json({
            message: "Failed to update profile image"
        });
    }
};

module.exports = {
    getMyProfile,
    updateMyProfile,
    updateProfileImage
};