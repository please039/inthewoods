const express = require("express");
const path = require("path");
const fs = require("fs");
const multer = require("multer");

const router = express.Router();

// Import Controller
const profileController = require("../controllers/profileController");

// Import Middleware
const authMiddleware = require("../middleware/authMiddleware");

// Create uploads folder if it does not exist
const uploadDirectory = path.join(__dirname, "../../frontend/uploads");

fs.mkdirSync(uploadDirectory, { recursive: true });

// Configure where and how uploaded images are stored
const storage = multer.diskStorage({
    destination: (req, file, callback) => {
        callback(null, uploadDirectory);
    },

    filename: (req, file, callback) => {
        const extension = path.extname(file.originalname).toLowerCase();
        const uniqueName = `${Date.now()}-${Math.round(Math.random() * 1e9)}${extension}`;

        callback(null, uniqueName);
    }
});

// Accept image files only, with a 5 MB limit
const upload = multer({
    storage,
    limits: {
        fileSize: 5 * 1024 * 1024
    },
    fileFilter: (req, file, callback) => {
        if (!file.mimetype.startsWith("image/")) {
            return callback(new Error("Only image files are allowed"));
        }

        callback(null, true);
    }
});

// Protect all profile routes
router.use(authMiddleware);

// Get My Profile
router.get("/me", profileController.getMyProfile);

// Update My Profile
router.put("/me", profileController.updateMyProfile);

// Upload Profile Image
router.put(
    "/me/image",
    upload.single("profileImage"),
    profileController.updateProfileImage
);

module.exports = router;