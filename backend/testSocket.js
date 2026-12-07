const fs = require("fs");
const readline = require("readline");
const { io } = require("socket.io-client");

// อ่านอาร์กิวเมนต์
const cookieFile = process.argv[2];
const roomId = process.argv[3];

// ตรวจสอบอาร์กิวเมนต์
if (!cookieFile || !roomId) {

    console.log("Usage: node backend/testSocket.js cookies.txt ROOM_ID");

    process.exit(1);

}

// อ่านไฟล์คุกกี้
const cookieLines = fs.readFileSync(cookieFile, "utf8").split("\n");

// แยกวิเคราะห์คุกกี้
const cookies = cookieLines
    .map((line) => line.startsWith("#HttpOnly_")
        ? line.substring("#HttpOnly_".length)
        : line)

    .filter((line) => line.trim() !== "" && !line.startsWith("#"))
    .map((line) => line.split("\t"))
    .filter((fields) => fields.length >= 7)
    .map((fields) => `${fields[5]}=${fields[6]}`)
    .join("; ");

// เชื่อมต่อซ็อกเก็ต
const socket = io("http://localhost:3000", {

    extraHeaders: {
        Cookie: cookies
    }

});

// สร้างช่องรับข้อมูลจากเทอร์มินัล
const terminal = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

// เชื่อมต่อซ็อกเก็ตแล้ว
socket.on("connect", () => {

    console.log("Socket Connected:", socket.id);

    // เข้าร่วมห้องแชต
    socket.emit("joinRoom", roomId);

    console.log("\nCommands:");
    console.log("leave = Leave Room");
    console.log("exit = Disconnect Socket");
    console.log("Any other text = Send Message\n");

});

// รับรายชื่อสมาชิกในห้อง
socket.on("roomMembers", (data) => {

    console.log("\n========== ONLINE MEMBERS ==========");

    console.log("Room ID:", data.roomId);

    console.log("Member Count:", data.memberCount);

    console.log("Members:");

    data.members.forEach((member, index) => {

        console.log(`${index + 1}. ${member.displayName}`);

        console.log("   User ID:", member.userId);

        console.log("   Profile Image:", member.profileImage || "No Image");

    });

    console.log("===================================\n");

});

// ข้อผิดพลาดในการเข้าร่วมห้อง
socket.on("joinRoomError", (data) => {

    console.log("Join Room Error:", data);

});

// ยืนยันการเข้าร่วมห้อง
socket.on("joinedRoom", (data) => {

    console.log("Joined Room:", data);

});

// รับประวัติข้อความ
socket.on("messageHistory", (data) => {

    console.log("Message History Loaded:", data.messages.length);

});

// รับข้อความใหม่
socket.on("newMessage", (data) => {

    console.log("\n========== NEW MESSAGE ==========");

    console.log("Display Name:", data.displayName);

    console.log("Message:", data.message);

    console.log("Created At:", data.createdAt);

    console.log("================================\n");

});

// ข้อผิดพลาดของข้อความ
socket.on("messageError", (data) => {

    console.log("Message Error:", data);

});

// ยืนยันการออกจากห้อง
socket.on("leftRoom", (data) => {

    console.log("Left Room:", data);

});

// ข้อผิดพลาดในการออกจากห้อง
socket.on("leaveRoomError", (data) => {

    console.log("Leave Room Error:", data);

});

// ข้อผิดพลาดของซ็อกเก็ต
socket.on("connect_error", (error) => {

    console.log("Socket Connection Error:", error.message);

});

// ตัดการเชื่อมต่อ
socket.on("disconnect", (reason) => {

    console.log("Socket Disconnected:", reason);

});

// คำสั่งเทอร์มินัล
terminal.on("line", (command) => {

    const input = command.trim();

    // ออกจากห้อง
    if (input.toLowerCase() === "leave") {

        socket.emit("leaveRoom", roomId);

    }

    // ตัดการเชื่อมต่อซ็อกเก็ต
    else if (input.toLowerCase() === "exit") {

        socket.disconnect();

        terminal.close();

    }

    // ส่งข้อความ
    else if (input.length > 0) {

        socket.emit("sendMessage", {

            roomId: roomId,

            message: input

        });

    }

});
