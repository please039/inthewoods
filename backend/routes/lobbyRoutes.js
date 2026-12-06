const express = require("express");
const path = require("path");

const router = express.Router();

// Import Controllers
const lobbyController = require("../controllers/lobbyController");
const chatController = require("../controllers/chatController");

// Import Middleware
const authMiddleware = require("../middleware/authMiddleware");

// Protect all Lobby and Room routes
router.use(authMiddleware);

// Lobby Page
router.get("/lobby", (req, res) => {
    res.sendFile(path.join(__dirname, "../../frontend/lobby.html"));
});

// Create Lobby Page
router.get("/lobby/create", (req, res) => {
    res.sendFile(path.join(__dirname, "../../frontend/create-lobby.html"));
});

// Join Lobby Page
router.get("/lobby/join", (req, res) => {
    res.sendFile(path.join(__dirname, "../../frontend/joinlobby.html"));
});

// Room Page
router.get("/room/:roomId", (req, res) => {
    res.sendFile(path.join(__dirname, "../../frontend/room.html"));
});

// Settings Page
router.get("/settings", (req, res) => {
    res.sendFile(path.join(__dirname, "../../frontend/settings.html"));
});

// Get All Rooms
router.get("/rooms", lobbyController.getAllRooms);

// Create Room
router.post("/rooms", lobbyController.createRoom);

// Join Room
router.post("/rooms/join", lobbyController.joinRoom);

// Get Room Detail
router.get("/rooms/:roomId", lobbyController.getRoomDetail);

// Leave Room
router.post("/rooms/:roomId/leave", lobbyController.leaveRoom);

// Get chat messages
router.get("/rooms/:roomId/messages", chatController.getMessages);

// Send a chat message
router.post("/rooms/:roomId/messages", chatController.sendMessage);

module.exports = router;