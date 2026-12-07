const Room = require("../models/Room");

// ดึงสมาชิกคนอื่นในห้องเสียง
const getVoicePeers = async (io, roomId, excludeSocketId) => {
    const sockets = await io.in(roomId).fetchSockets();

    return sockets
        .filter((peer) =>
            peer.id !== excludeSocketId &&
            peer.data.voiceRoomId === roomId &&
            peer.data.voiceActive === true
        )
        .map((peer) => ({
            socketId: peer.id,
            userId: peer.data.userId.toString(),
            muted: peer.data.voiceMuted === true
        }));
};

// แจ้งสมาชิกในห้องเสียง
const notifyVoiceMembers = async (io, roomId, event, data) => {
    const peers = await getVoicePeers(io, roomId, null);

    peers.forEach((peer) => {
        io.to(peer.socketId).emit(event, data);
    });
};

// เริ่มต้นการเชื่อมต่อซ็อกเก็ตเสียง
const voiceSocket = (io) => {
    io.on("connection", (socket) => {

        // เข้าร่วมห้องเสียง
        socket.on("voiceJoin", async () => {
            try {
                const roomId = socket.data.activeRoomId;
                const userId = socket.data.userId;

                if (!roomId) {
                    return socket.emit("voiceError", {
                        message: "You have not joined a chat room"
                    });
                }

                const room = await Room.findById(roomId);

                if (!room) {
                    return socket.emit("voiceError", {
                        message: "Room not found"
                    });
                }

                const isMember = room.members.some(
                    member => member.toString() === userId.toString()
                );

                if (!isMember) {
                    return socket.emit("voiceError", {
                        message: "You are not a member of this room"
                    });
                }

                if (socket.data.voiceActive) {
                    return socket.emit("voiceJoined", {
                        message: "Already joined voice chat",
                        roomId
                    });
                }

                socket.data.voiceActive = true;
                socket.data.voiceRoomId = roomId;

                // ค่าเริ่มต้นของสถานะไมค์คือเปิด
                if (typeof socket.data.voiceMuted !== "boolean") {
                    socket.data.voiceMuted = false;
                }

                const peers = await getVoicePeers(io, roomId, socket.id);

                socket.emit("voicePeers", {
                    roomId,
                    peers
                });

                peers.forEach((peer) => {
                    io.to(peer.socketId).emit("voiceUserJoined", {
                        socketId: socket.id,
                        userId: userId.toString(),
                        muted: socket.data.voiceMuted
                    });
                });

                socket.emit("voiceJoined", {
                    message: "Joined voice chat successfully",
                    roomId
                });

                console.log("Voice Joined:", socket.id);
            } catch (error) {
                console.error("Voice Join Error:", error);

                socket.emit("voiceError", {
                    message: "Failed to join voice chat"
                });
            }
        });

        // อัปเดตสถานะปิดเสียงไมโครโฟน
        socket.on("voiceMute", async (data) => {
            try {
                    console.log("VOICE MUTE RECEIVED:", data);

                const roomId = socket.data.voiceRoomId;

                if (
                    !roomId ||
                    !socket.data.voiceActive ||
                    socket.data.activeRoomId !== roomId
                ) {
                    return socket.emit("voiceError", {
                        message: "You have not joined voice chat"
                    });
                }

                if (!data || typeof data.muted !== "boolean") {
                    return socket.emit("voiceError", {
                        message: "Invalid microphone status"
                    });
                }

                // บันทึกสถานะไมค์ไว้กับ socket นี้
                socket.data.voiceMuted = data.muted;

                // แจ้งสมาชิกคนอื่นในห้องเสียง
                await notifyVoiceMembers(
                    io,
                    roomId,
                    "voiceUserMicState",
                    {
                        socketId: socket.id,
                        userId: socket.data.userId.toString(),
                        muted: socket.data.voiceMuted
                    }
                );
            } catch (error) {
                console.error("Voice Mute Error:", error);

                socket.emit("voiceError", {
                    message: "Failed to update microphone status"
                });
            }
        });

        // ออกจากห้องเสียง
        const leaveVoice = async () => {
            try {
                const roomId = socket.data.voiceRoomId;

                if (!roomId || !socket.data.voiceActive) {
                    return;
                }

                socket.data.voiceActive = false;
                socket.data.voiceRoomId = null;
                socket.data.voiceMuted = false;

                await notifyVoiceMembers(
                    io,
                    roomId,
                    "voiceUserLeft",
                    {
                        socketId: socket.id,
                        userId: socket.data.userId.toString()
                    }
                );

                console.log("Voice Left:", socket.id);
            } catch (error) {
                console.error("Voice Leave Error:", error);
            }
        };

        socket.on("voiceLeave", leaveVoice);

        // ส่งสัญญาณ WebRTC
        socket.on("voiceSignal", async (data) => {
            try {
                const roomId = socket.data.voiceRoomId;

                if (
                    !roomId ||
                    !socket.data.voiceActive ||
                    socket.data.activeRoomId !== roomId
                ) {
                    return socket.emit("voiceError", {
                        message: "You have not joined voice chat"
                    });
                }

                if (
                    !data ||
                    typeof data.targetSocketId !== "string" ||
                    typeof data.type !== "string" ||
                    !data.signal ||
                    typeof data.signal !== "object" ||
                    Array.isArray(data.signal)
                ) {
                    return socket.emit("voiceError", {
                        message: "Invalid voice signal data"
                    });
                }

                const allowedTypes = [
                    "offer",
                    "answer",
                    "ice-candidate"
                ];

                if (!allowedTypes.includes(data.type)) {
                    return socket.emit("voiceError", {
                        message: "Invalid voice signal type"
                    });
                }

                const targetSocket = io.sockets.sockets.get(
                    data.targetSocketId
                );

                if (
                    !targetSocket ||
                    targetSocket.data.activeRoomId !== roomId ||
                    targetSocket.data.voiceRoomId !== roomId ||
                    !targetSocket.data.voiceActive
                ) {
                    return socket.emit("voiceError", {
                        message: "Target user is not in voice chat"
                    });
                }

                io.to(targetSocket.id).emit("voiceSignal", {
                    fromSocketId: socket.id,
                    type: data.type,
                    signal: data.signal
                });
            } catch (error) {
                console.error("Voice Signal Error:", error);

                socket.emit("voiceError", {
                    message: "Failed to send voice signal"
                });
            }
        });

        socket.on("leaveRoom", leaveVoice);
        socket.on("disconnect", leaveVoice);
    });
};

module.exports = voiceSocket;