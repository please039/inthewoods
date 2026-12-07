// นำเข้าแพ็กเกจ
const session = require("express-session");
const MongoStore = require("connect-mongo").MongoStore;
const http = require("http");
const { Server } = require("socket.io");
const express = require("express");
const path = require("path");
require("dotenv").config();

// นำเข้าการตั้งค่า
const connectDB = require("./config/db");

// นำเข้าการเชื่อมต่อซ็อกเก็ต
const chatSocket = require("./socket/chatSocket");
const voiceSocket = require("./socket/voiceSocket");

// สร้างแอป Express
const app = express();

// กำหนดพอร์ต
const PORT = process.env.PORT || 3000;

// มิดเดิลแวร์
app.use(express.json());

// ให้บริการไฟล์ส่วนหน้า
app.use(express.static(path.join(__dirname, "../frontend")));

// สร้างมิดเดิลแวร์เซสชัน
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

// ใช้มิดเดิลแวร์เซสชันกับ Express
app.use(sessionMiddleware);

// นำเข้าเส้นทาง
const authRoutes = require("./routes/authRoutes");
const lobbyRoutes = require("./routes/lobbyRoutes");
const profileRoutes = require("./routes/profileRoutes");

// หน้าแรก
app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "../frontend/index.html"));
});

// หน้าสร้างล็อบบี้
app.get("/lobby/create", (req, res) => {
    res.sendFile(path.join(__dirname, "../frontend/createlobby.html"));
});

// หน้าโปรไฟล์
app.get("/profile", (req, res) => {
    res.sendFile(path.join(__dirname, "../frontend/profile.html"));
});

// ใช้งานเส้นทาง
app.use(authRoutes);
app.use(lobbyRoutes);
app.use("/profile", profileRoutes);

// ทดสอบ POST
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

// ทดสอบ API
app.get("/api/test", (req, res) => {
    res.status(200).json({
        message: "API is working",
        project: "inthewoods"
    });
});

// สร้างเซิร์ฟเวอร์ HTTP
const httpServer = http.createServer(app);

// สร้าง Socket.IO Server
const io = new Server(httpServer);

// แชร์เซสชันกับ Socket.IO
io.engine.use(sessionMiddleware);

// ยืนยันตัวตนของ Socket
io.use((socket, next) => {
    const session = socket.request.session;

    if (!session || !session.userId) {
        return next(new Error("Unauthorized"));
    }

    next();
});

// เริ่มต้นการเชื่อมต่อซ็อกเก็ตแชต
chatSocket(io);

// เริ่มต้นการเชื่อมต่อซ็อกเก็ตเสียง
voiceSocket(io);

// เริ่มเซิร์ฟเวอร์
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