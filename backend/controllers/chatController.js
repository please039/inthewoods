const mongoose = require("mongoose");

const Room = require("../models/Room");
const ChatMessage = require("../models/ChatMessage");

// ตรวจว่าห้องมีอยู่และผู้ใช้เป็นสมาชิกของห้อง
const getMemberRoom = async (roomId, userId) => {
    if (!mongoose.isValidObjectId(roomId)) {
        return { error: "Invalid Room ID", status: 400 };
    }

    const room = await Room.findById(roomId).select("members");

    if (!room) {
        return { error: "Room not found", status: 404 };
    }

    const isMember = room.members.some(
        (member) => member.toString() === userId.toString()
    );

    if (!isMember) {
        return { error: "You are not a member of this room", status: 403 };
    }

    return { room };
};

// ดึงข้อความล่าสุดของห้อง
const getMessages = async (req, res) => {
    try {
        const result = await getMemberRoom(
            req.params.roomId,
            req.session.userId
        );

        if (result.error) {
            return res.status(result.status).json({
                message: result.error
            });
        }

        const messages = await ChatMessage.find({
            room: result.room._id
        })
            .sort({ createdAt: -1 })
            .limit(100)
            .populate("sender", "username displayName profileImage")
            .lean();

        messages.reverse();

        res.status(200).json({ messages });
    } catch (error) {
        console.error("Get Chat Messages Error:", error);

        res.status(500).json({
            message: "Failed to get chat messages"
        });
    }
};

// ส่งข้อความใหม่
const sendMessage = async (req, res) => {
    try {
        const result = await getMemberRoom(
            req.params.roomId,
            req.session.userId
        );

        if (result.error) {
            return res.status(result.status).json({
                message: result.error
            });
        }

        const { content } = req.body;

        if (typeof content !== "string" || !content.trim()) {
            return res.status(400).json({
                message: "Message cannot be empty"
            });
        }

        const cleanContent = content.trim();

        if (cleanContent.length > 1000) {
            return res.status(400).json({
                message: "Message must not exceed 1000 characters"
            });
        }

        const message = await ChatMessage.create({
            room: result.room._id,
            sender: req.session.userId,
            content: cleanContent
        });

        const populatedMessage = await ChatMessage.findById(message._id)
            .populate("sender", "username displayName profileImage")
            .lean();

        res.status(201).json({
            message: populatedMessage
        });
    } catch (error) {
        console.error("Send Chat Message Error:", error);

        res.status(500).json({
            message: "Failed to send chat message"
        });
    }
};

module.exports = {
    getMessages,
    sendMessage
};