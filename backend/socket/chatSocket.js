const mongoose = require("mongoose");

const Room = require("../models/Room");
const User = require("../models/User");
const Message = require("../models/Message");

// เก็บหมายเลขรอบการอัปเดตล่าสุดของแต่ละห้อง
const roomMemberUpdateVersions = new Map();

// อัปเดตรายชื่อสมาชิกออนไลน์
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

// เริ่มต้นการเชื่อมต่อซ็อกเก็ตแชต
const chatSocket = (io) => {
    io.on("connection", (socket) => {
        // จัดเก็บ ID ผู้ใช้
        socket.data.userId = socket.request.session.userId;

        console.log("Socket Connected:", socket.id);

        // เข้าร่วมห้องแชต
        socket.on("joinRoom", async (roomId) => {
            try {
                // ตรวจสอบ ID ห้อง
                if (
                    typeof roomId !== "string" ||
                    !mongoose.isValidObjectId(roomId)
                ) {
                    return socket.emit("joinRoomError", {
                        message: "Invalid Room ID"
                    });
                }

                // ค้นหาห้อง
                const room = await Room.findById(roomId);

                if (!room) {
                    return socket.emit("joinRoomError", {
                        message: "Room not found"
                    });
                }

                // ดึง ID ผู้ใช้
                const userId = socket.data.userId;

                if (!userId) {
                    return socket.emit("joinRoomError", {
                        message: "User not authenticated"
                    });
                }

                // ตรวจสอบการเป็นสมาชิก
                const isMember = room.members.some(
                    (member) => member.toString() === userId.toString()
                );

                if (!isMember) {
                    return socket.emit("joinRoomError", {
                        message: "You are not a member of this room"
                    });
                }

                // ตรวจสอบว่าอยู่ในห้องซ็อกเก็ตนี้แล้วหรือไม่
                if (socket.data.activeRoomId === roomId) {
                    return socket.emit("joinedRoom", {
                        message: "Already joined room",
                        roomId: roomId
                    });
                }

                // ออกจากห้องซ็อกเก็ตก่อนหน้า
                const previousRoomId = socket.data.activeRoomId;

                if (previousRoomId) {
                    socket.leave(previousRoomId);
                    socket.data.activeRoomId = null;

                    await updateRoomMembers(io, previousRoomId);
                }

                // เข้าร่วมห้องซ็อกเก็ต
                await socket.join(roomId);

                // จัดเก็บห้องที่กำลังใช้งาน
                socket.data.activeRoomId = roomId;

                // อัปเดตรายชื่อสมาชิกออนไลน์
                await updateRoomMembers(io, roomId);

                // โหลดประวัติข้อความ
                const messages = await Message.find({
                    room: room._id
                })
                    .sort({ createdAt: -1 })
                    .limit(50)
                    .lean();

                // กลับลำดับข้อความ
                messages.reverse();

                // ส่งประวัติข้อความ
                socket.emit("messageHistory", {
                    roomId: roomId,
                    messages: messages
                });

                // ยืนยันการเข้าร่วมห้อง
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

        // ออกจากห้องแชต
        socket.on("leaveRoom", async (roomId) => {
            try {
                // ตรวจสอบ ID ห้อง
                if (
                    typeof roomId !== "string" ||
                    !mongoose.isValidObjectId(roomId)
                ) {
                    return socket.emit("leaveRoomError", {
                        message: "Invalid Room ID"
                    });
                }

                // ตรวจสอบห้องที่กำลังใช้งาน
                if (socket.data.activeRoomId !== roomId) {
                    return socket.emit("leaveRoomError", {
                        message: "You have not joined this chat room"
                    });
                }

                // ออกจากห้องซ็อกเก็ต
                socket.leave(roomId);

                // ล้างข้อมูลห้องที่กำลังใช้งาน
                socket.data.activeRoomId = null;

                // อัปเดตรายชื่อสมาชิกออนไลน์
                await updateRoomMembers(io, roomId);

                // ยืนยันการออกจากห้อง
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

        // ส่งข้อความ
        socket.on("sendMessage", async (data) => {
            try {
                // ตรวจสอบข้อมูล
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

                // ตัดช่องว่างหัวท้ายของข้อความ
                const message = data.message.trim();

                // ตรวจสอบข้อความ
                if (!message || message.length > 1000) {
                    return socket.emit("messageError", {
                        message: "Message must be between 1 and 1000 characters"
                    });
                }

                // ตรวจสอบห้องที่กำลังใช้งาน
                if (socket.data.activeRoomId !== data.roomId) {
                    return socket.emit("messageError", {
                        message: "You have not joined this chat room"
                    });
                }

                // ค้นหาห้อง
                const room = await Room.findById(data.roomId);

                if (!room) {
                    return socket.emit("messageError", {
                        message: "Room not found"
                    });
                }

                // ดึง ID ผู้ใช้
                const userId = socket.data.userId;

                // ตรวจสอบการเป็นสมาชิก
                const isMember = room.members.some(
                    (member) => member.toString() === userId.toString()
                );

                if (!isMember) {
                    return socket.emit("messageError", {
                        message: "You are not a member of this room"
                    });
                }

                // ค้นหาผู้ใช้
                const user = await User.findById(userId);

                if (!user) {
                    return socket.emit("messageError", {
                        message: "User not found"
                    });
                }

                // บันทึกข้อความ
                const newMessage = await Message.create({
                    room: room._id,
                    user: user._id,
                    displayName: user.displayName,
                    message: message
                });

                // ข้อมูลข้อความ
                const messageData = {
                    _id: newMessage._id,
                    roomId: room._id.toString(),
                    userId: user._id.toString(),
                    displayName: user.displayName,
                    message: newMessage.message,
                    createdAt: newMessage.createdAt
                };

                // กระจายข้อความ
                io.to(data.roomId).emit("newMessage", messageData);

                console.log("Message Sent:", messageData.message);
            } catch (error) {
                console.error("Send Message Error:", error);

                socket.emit("messageError", {
                    message: "Failed to send message"
                });
            }
        });

        // ตัดการเชื่อมต่อ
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
                // อัปเดตรายชื่อทันทีเมื่อสมาชิกตัดการเชื่อมต่อ
                await updateRoomMembers(io, roomId);
            } catch (error) {
                console.error("Disconnect Handler Error:", error);
            }
        });
    });
};

module.exports = chatSocket;