const mongoose = require("mongoose");

const Room = require("../models/Room");
const User = require("../models/User");
const Message = require("../models/Message");

// เก็บหมายเลขรอบการอัปเดตล่าสุดของแต่ละห้อง
const roomMemberUpdateVersions = new Map();

// เก็บสมาชิกที่ Socket หลุดชั่วคราว
// key รูปแบบ: roomId:userId
const pendingMembers = new Map();

// ระยะเวลารอให้สมาชิกเชื่อมต่อกลับมา
const RECONNECT_GRACE_PERIOD = 60 * 1000;

// สร้าง key สำหรับสมาชิกในห้อง
const getPendingMemberKey = (roomId, userId) => {
    return `${roomId}:${userId.toString()}`;
};

// ยกเลิกเวลารอของสมาชิกที่กลับมาเชื่อมต่อแล้ว
const clearPendingMember = (roomId, userId) => {
    const key = getPendingMemberKey(roomId, userId);
    const pendingMember = pendingMembers.get(key);

    if (pendingMember) {
        clearTimeout(pendingMember.timer);
        pendingMembers.delete(key);
    }
};

// Update Online Members
const updateRoomMembers = async (io, roomId) => {
    try {
        // เพิ่มหมายเลขรอบทุกครั้งที่มีการขออัปเดตรายชื่อ
        const updateVersion =
            (roomMemberUpdateVersions.get(roomId) || 0) + 1;

        roomMemberUpdateVersions.set(roomId, updateVersion);

        // ดึง Socket ที่เชื่อมต่ออยู่ในห้อง
        const sockets = await io.in(roomId).fetchSockets();

        // รวม userId ที่ไม่ซ้ำกัน
        const userIds = [
            ...new Set(
                sockets
                    .map((socket) => socket.data.userId)
                    .filter(Boolean)
                    .map((userId) => userId.toString())
            )
        ];

        // ดึงข้อมูลผู้ใช้ที่เชื่อมต่ออยู่
        const users = userIds.length
            ? await User.find({
                _id: { $in: userIds }
            })
                .select("_id displayName profileImage")
                .lean()
            : [];

        // ถ้ามีรอบใหม่เริ่มทำงานแล้ว ให้ทิ้งผลของรอบเก่า
        if (roomMemberUpdateVersions.get(roomId) !== updateVersion) {
            return;
        }

        // เก็บสมาชิกที่เชื่อมต่ออยู่แล้ว
        const membersMap = new Map();

        users.forEach((user) => {
            membersMap.set(user._id.toString(), {
                userId: user._id.toString(),
                displayName: user.displayName,
                profileImage: user.profileImage || ""
            });
        });

        // เพิ่มสมาชิกที่หลุดชั่วคราว แต่ยังอยู่ในช่วงรอ reconnect
        for (const [key, pendingMember] of pendingMembers.entries()) {
            if (pendingMember.roomId !== roomId) {
                continue;
            }

            const pendingUserId = pendingMember.userId.toString();

            // ถ้าสมาชิกกลับมาเชื่อมต่อแล้ว ไม่ต้องใช้ข้อมูล pending
            if (membersMap.has(pendingUserId)) {
                continue;
            }

            membersMap.set(pendingUserId, pendingMember.member);
        }

        const members = Array.from(membersMap.values());

        // ส่งรายชื่อสมาชิกให้ทุกคนในห้อง
        io.to(roomId).emit("roomMembers", {
            roomId: roomId,
            members: members,
            memberCount: members.length
        });

        console.log("Online Members Updated:", roomId, members.length);
    } catch (error) {
        console.error("Update Room Members Error:", error);
    }
};

// Initialize Chat Socket
const chatSocket = (io) => {
    io.on("connection", (socket) => {
        // Store User ID
        socket.data.userId = socket.request.session.userId;

        console.log("Socket Connected:", socket.id);

        // Join Chat Room
        socket.on("joinRoom", async (roomId) => {
            try {
                // Validate Room ID
                if (
                    typeof roomId !== "string" ||
                    !mongoose.isValidObjectId(roomId)
                ) {
                    return socket.emit("joinRoomError", {
                        message: "Invalid Room ID"
                    });
                }

                // Find Room
                const room = await Room.findById(roomId);

                if (!room) {
                    return socket.emit("joinRoomError", {
                        message: "Room not found"
                    });
                }

                // Get User ID
                const userId = socket.data.userId;

                if (!userId) {
                    return socket.emit("joinRoomError", {
                        message: "User not authenticated"
                    });
                }

                // Check Membership
                const isMember = room.members.some(
                    (member) => member.toString() === userId.toString()
                );

                if (!isMember) {
                    return socket.emit("joinRoomError", {
                        message: "You are not a member of this room"
                    });
                }

                // Check If Already in This Socket Room
                if (socket.data.activeRoomId === roomId) {
                    clearPendingMember(roomId, userId);

                    return socket.emit("joinedRoom", {
                        message: "Already joined room",
                        roomId: roomId
                    });
                }

                // Leave Previous Socket Room
                const previousRoomId = socket.data.activeRoomId;

                if (previousRoomId) {
                    socket.leave(previousRoomId);
                    socket.data.activeRoomId = null;

                    await updateRoomMembers(io, previousRoomId);
                }

                // ยกเลิกสถานะหลุดชั่วคราวเมื่อสมาชิกกลับเข้าห้อง
                clearPendingMember(roomId, userId);

                // Join Socket Room
                await socket.join(roomId);

                // Store Active Room
                socket.data.activeRoomId = roomId;

                // Update Online Members
                await updateRoomMembers(io, roomId);

                // Load Message History
                const messages = await Message.find({
                    room: room._id
                })
                    .sort({ createdAt: -1 })
                    .limit(50)
                    .lean();

                // Reverse Message Order
                messages.reverse();

                // Send Message History
                socket.emit("messageHistory", {
                    roomId: roomId,
                    messages: messages
                });

                // Join Confirmation
                socket.emit("joinedRoom", {
                    message: "Joined room successfully",
                    roomId: roomId
                });

                console.log("Joined Room:", room.roomName);
            } catch (error) {
                console.error("Join Room Error:", error);

                socket.emit("joinRoomError", {
                    message: "Failed to join room"
                });
            }
        });

        // Leave Chat Room
        socket.on("leaveRoom", async (roomId) => {
            try {
                // Validate Room ID
                if (
                    typeof roomId !== "string" ||
                    !mongoose.isValidObjectId(roomId)
                ) {
                    return socket.emit("leaveRoomError", {
                        message: "Invalid Room ID"
                    });
                }

                // Check Active Room
                if (socket.data.activeRoomId !== roomId) {
                    return socket.emit("leaveRoomError", {
                        message: "You have not joined this chat room"
                    });
                }

                const userId = socket.data.userId;

                // ยกเลิกสถานะรอ reconnect เพราะผู้ใช้กดออกเอง
                if (userId) {
                    clearPendingMember(roomId, userId);
                }

                // Leave Socket Room
                socket.leave(roomId);

                // Clear Active Room
                socket.data.activeRoomId = null;

                // Update Online Members
                await updateRoomMembers(io, roomId);

                // Leave Confirmation
                socket.emit("leftRoom", {
                    message: "Left chat room successfully",
                    roomId: roomId
                });

                console.log("Left Room:", roomId);
            } catch (error) {
                console.error("Leave Room Error:", error);

                socket.emit("leaveRoomError", {
                    message: "Failed to leave room"
                });
            }
        });

        // Send Message
        socket.on("sendMessage", async (data) => {
            try {
                // Validate Data
                if (
                    !data ||
                    typeof data.roomId !== "string" ||
                    !mongoose.isValidObjectId(data.roomId) ||
                    typeof data.message !== "string"
                ) {
                    return socket.emit("messageError", {
                        message: "Invalid message data"
                    });
                }

                // Trim Message
                const message = data.message.trim();

                // Validate Message
                if (!message || message.length > 1000) {
                    return socket.emit("messageError", {
                        message: "Message must be between 1 and 1000 characters"
                    });
                }

                // Check Active Room
                if (socket.data.activeRoomId !== data.roomId) {
                    return socket.emit("messageError", {
                        message: "You have not joined this chat room"
                    });
                }

                // Find Room
                const room = await Room.findById(data.roomId);

                if (!room) {
                    return socket.emit("messageError", {
                        message: "Room not found"
                    });
                }

                // Get User ID
                const userId = socket.data.userId;

                // Check Membership
                const isMember = room.members.some(
                    (member) => member.toString() === userId.toString()
                );

                if (!isMember) {
                    return socket.emit("messageError", {
                        message: "You are not a member of this room"
                    });
                }

                // Find User
                const user = await User.findById(userId);

                if (!user) {
                    return socket.emit("messageError", {
                        message: "User not found"
                    });
                }

                // Save Message
                const newMessage = await Message.create({
                    room: room._id,
                    user: user._id,
                    displayName: user.displayName,
                    message: message
                });

                // Message Data
                const messageData = {
                    _id: newMessage._id,
                    roomId: room._id.toString(),
                    userId: user._id.toString(),
                    displayName: user.displayName,
                    message: newMessage.message,
                    createdAt: newMessage.createdAt
                };

                // Broadcast Message
                io.to(data.roomId).emit("newMessage", messageData);

                console.log("Message Sent:", messageData.message);
            } catch (error) {
                console.error("Send Message Error:", error);

                socket.emit("messageError", {
                    message: "Failed to send message"
                });
            }
        });

        // Disconnect
        socket.on("disconnect", async (reason) => {
            const roomId = socket.data.activeRoomId;
            const userId = socket.data.userId;

            console.log("Socket Disconnected:", {
                socketId: socket.id,
                userId: userId?.toString(),
                roomId,
                reason
            });

            if (!roomId || !userId) {
                return;
            }

            try {
                // ตรวจว่าผู้ใช้ยังมี Socket อื่นอยู่ในห้องหรือไม่
                const remainingSockets = await io.in(roomId).fetchSockets();

                const userStillConnected = remainingSockets.some(
                    (otherSocket) =>
                        otherSocket.data.userId?.toString() ===
                        userId.toString()
                );

                // ถ้ายังมี Socket อื่นของผู้ใช้นี้อยู่ ไม่ต้องตั้งเวลารอ
                if (userStillConnected) {
                    await updateRoomMembers(io, roomId);
                    return;
                }

                // ดึงข้อมูลสมาชิกไว้แสดงระหว่างรอ reconnect
                const user = await User.findById(userId)
                    .select("_id displayName profileImage")
                    .lean();

                if (!user) {
                    await updateRoomMembers(io, roomId);
                    return;
                }

                const key = getPendingMemberKey(roomId, userId);

                // ยกเลิกเวลารอเดิม ถ้ามี
                const existingPending = pendingMembers.get(key);

                if (existingPending) {
                    clearTimeout(existingPending.timer);
                }

                // ตั้งเวลารอให้กลับมาเชื่อมต่อ
                const timer = setTimeout(async () => {
                    pendingMembers.delete(key);

                    console.log("Reconnect Grace Period Ended:", {
                        userId: userId.toString(),
                        roomId
                    });

                    await updateRoomMembers(io, roomId);
                }, RECONNECT_GRACE_PERIOD);

                // เก็บสมาชิกไว้ในรายชื่อชั่วคราว
                pendingMembers.set(key, {
                    roomId,
                    userId: userId.toString(),
                    member: {
                        userId: user._id.toString(),
                        displayName: user.displayName,
                        profileImage: user.profileImage || ""
                    },
                    timer
                });

                // อัปเดตรายชื่อ โดยสมาชิกที่หลุดยังอยู่ในช่วงรอ
                await updateRoomMembers(io, roomId);
            } catch (error) {
                console.error("Disconnect Handler Error:", error);
            }
        });
    });
};

module.exports = chatSocket;