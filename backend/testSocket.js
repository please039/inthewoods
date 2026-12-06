const fs = require("fs");
const readline = require("readline");
const { io } = require("socket.io-client");

// Get Arguments
const cookieFile = process.argv[2];
const roomId = process.argv[3];

// Check Arguments
if (!cookieFile || !roomId) {

    console.log("Usage: node backend/testSocket.js cookies.txt ROOM_ID");

    process.exit(1);

}

// Read Cookie File
const cookieLines = fs.readFileSync(cookieFile, "utf8").split("\n");

// Parse Cookie
const cookies = cookieLines
    .map((line) => line.startsWith("#HttpOnly_")
        ? line.substring("#HttpOnly_".length)
        : line)

    .filter((line) => line.trim() !== "" && !line.startsWith("#"))
    .map((line) => line.split("\t"))
    .filter((fields) => fields.length >= 7)
    .map((fields) => `${fields[5]}=${fields[6]}`)
    .join("; ");

// Connect Socket
const socket = io("http://localhost:3000", {

    extraHeaders: {
        Cookie: cookies
    }

});

// Create Terminal Input
const terminal = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

// Socket Connected
socket.on("connect", () => {

    console.log("Socket Connected:", socket.id);

    // Join Chat Room
    socket.emit("joinRoom", roomId);

    console.log("\nCommands:");
    console.log("leave = Leave Room");
    console.log("exit = Disconnect Socket");
    console.log("Any other text = Send Message\n");

});

// Receive Room Members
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

// Join Room Error
socket.on("joinRoomError", (data) => {

    console.log("Join Room Error:", data);

});

// Join Confirmation
socket.on("joinedRoom", (data) => {

    console.log("Joined Room:", data);

});

// Receive Message History
socket.on("messageHistory", (data) => {

    console.log("Message History Loaded:", data.messages.length);

});

// Receive New Message
socket.on("newMessage", (data) => {

    console.log("\n========== NEW MESSAGE ==========");

    console.log("Display Name:", data.displayName);

    console.log("Message:", data.message);

    console.log("Created At:", data.createdAt);

    console.log("================================\n");

});

// Message Error
socket.on("messageError", (data) => {

    console.log("Message Error:", data);

});

// Leave Confirmation
socket.on("leftRoom", (data) => {

    console.log("Left Room:", data);

});

// Leave Error
socket.on("leaveRoomError", (data) => {

    console.log("Leave Room Error:", data);

});

// Socket Error
socket.on("connect_error", (error) => {

    console.log("Socket Connection Error:", error.message);

});

// Disconnect
socket.on("disconnect", (reason) => {

    console.log("Socket Disconnected:", reason);

});

// Terminal Commands
terminal.on("line", (command) => {

    const input = command.trim();

    // Leave Room
    if (input.toLowerCase() === "leave") {

        socket.emit("leaveRoom", roomId);

    }

    // Disconnect Socket
    else if (input.toLowerCase() === "exit") {

        socket.disconnect();

        terminal.close();

    }

    // Send Message
    else if (input.length > 0) {

        socket.emit("sendMessage", {

            roomId: roomId,

            message: input

        });

    }

});
