// Import Packages
const session = require("express-session");
const MongoStore = require("connect-mongo").MongoStore;
const http = require("http");
const { Server } = require("socket.io");
const express = require("express");
const path = require("path");
require("dotenv").config();

// Import Config
const connectDB = require("./config/db");

// Import Socket
const chatSocket = require("./socket/chatSocket");
const voiceSocket = require("./socket/voiceSocket");

// Create Express App
const app = express();

// Set Port
const PORT = process.env.PORT || 3000;

// Middleware
app.use(express.json());

// Serve Frontend Files
app.use(express.static(path.join(__dirname, "../frontend")));

// Create Session Middleware
const sessionMiddleware = session({
    secret: process.env.SESSION_SECRET,

    resave: false,

    saveUninitialized: false,

    store: MongoStore.create({
        mongoUrl: process.env.MONGODB_URI
    }),

    cookie: {
        httpOnly: true,
        secure: false,
        sameSite: "lax",
        maxAge: 1000 * 60 * 60 * 24
    }
});

// Use Session Middleware with Express
app.use(sessionMiddleware);

// Import Routes
const authRoutes = require("./routes/authRoutes");
const lobbyRoutes = require("./routes/lobbyRoutes");
const profileRoutes = require("./routes/profileRoutes");

// Home Page
app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "../frontend/index.html"));
});

// Create Lobby Page
app.get("/lobby/create", (req, res) => {
    res.sendFile(path.join(__dirname, "../frontend/createlobby.html"));
});

// Profile Page
app.get("/profile", (req, res) => {
    res.sendFile(path.join(__dirname, "../frontend/profile.html"));
});

// Use Routes
app.use(authRoutes);
app.use(lobbyRoutes);
app.use("/profile", profileRoutes);

// Test POST
app.post("/test", (req, res) => {
    const body = req.body;

    if (!body || typeof body !== "object" || Array.isArray(body)) {
        return res.status(400).send("Invalid request body");
    }

    const roomName = body.roomName;

    if (typeof roomName !== "string") {
        return res.status(400).send("Room name must be a string");
    }

    if (roomName.trim() === "") {
        return res.status(400).send("Room name cannot be empty");
    }

    const description = body.description;

    if (description !== undefined && typeof description !== "string") {
        return res.status(400).send("Description must be a string");
    }

    console.log("Room Name:", roomName.trim());
    console.log("Description:", description || "");

    res.status(200).send("POST Request Received");
});

// API Test
app.get("/api/test", (req, res) => {
    res.status(200).json({
        message: "API is working",
        project: "inthewoods"
    });
});

// Create HTTP Server
const httpServer = http.createServer(app);

// Create Socket.IO Server
const io = new Server(httpServer);

// Share Session with Socket.IO
io.engine.use(sessionMiddleware);

// Socket Authentication
io.use((socket, next) => {
    const session = socket.request.session;

    if (!session || !session.userId) {
        return next(new Error("Unauthorized"));
    }

    next();
});

// Initialize Chat Socket
chatSocket(io);

// Initialize Voice Socket
voiceSocket(io);

// Start Server
const startServer = async () => {
    try {
        await connectDB();

        httpServer.listen(PORT, () => {
            console.log(`Server is running on port ${PORT}`);
        });
    } catch (error) {
        console.error("Server Startup Error:", error);
    }
};

startServer();