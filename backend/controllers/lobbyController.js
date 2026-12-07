const mongoose = require("mongoose");
const Room = require("../models/Room");
const { hashPassword, comparePassword } = require("../utils/password");

// Escape special characters before using a string in a regular expression
const escapeRegex = (value) => {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
};

// Get Lobby Page
const getLobbyPage = (req, res) => {
    res.send("Lobby Page");
};

// Get All Rooms
const getAllRooms = async (req, res) => {
    try {
        const search =
            typeof req.query.search === "string"
                ? req.query.search.trim()
                : "";

        const query = {};

        if (search) {
            query.roomName = {
                $regex: escapeRegex(search),
                $options: "i"
            };
        }

        const rooms = await Room.find(query)
            .select("-passwordHash")
            .populate("owner", "displayName profileImage")
            .sort({ createdAt: -1 })
            .limit(50);

        res.status(200).json({
            count: rooms.length,
            rooms: rooms.map((room) => ({
                id: room._id,
                roomName: room.roomName,
                description: room.description,
                owner: room.owner
                    ? {
                        displayName: room.owner.displayName,
                        profileImage: room.owner.profileImage
                    }
                    : {
                        displayName: "Unknown User",
                        profileImage: ""
                    },
                memberCount: room.members.length,
                maxMembers: room.maxMembers,
                isLocked: room.isLocked,
                createdAt: room.createdAt
            }))
        });
    } catch (error) {
        console.error("Get All Rooms Error:", error);

        res.status(500).json({
            message: "Failed to get rooms"
        });
    }
};

// Create Room
const createRoom = async (req, res) => {
    try {
        const {
            roomName,
            description,
            isLocked,
            password,
            maxMembers
        } = req.body;

        if (typeof roomName !== "string" || !roomName.trim()) {
            return res.status(400).json({
                message: "Room name is required"
            });
        }

        const cleanRoomName = roomName.trim();

        if (cleanRoomName.length > 50) {
            return res.status(400).json({
                message: "Room name must not exceed 50 characters"
            });
        }

        // Prevent duplicate room names, ignoring letter case
        const existingRoom = await Room.findOne({
            roomName: {
                $regex: `^${escapeRegex(cleanRoomName)}$`,
                $options: "i"
            }
        });

        if (existingRoom) {
            return res.status(409).json({
                message: "This room name is already taken"
            });
        }

        if (
            description !== undefined &&
            typeof description !== "string"
        ) {
            return res.status(400).json({
                message: "Description must be a string"
            });
        }

        if (description && description.length > 500) {
            return res.status(400).json({
                message: "Description must not exceed 500 characters"
            });
        }

        if (
            isLocked !== undefined &&
            typeof isLocked !== "boolean"
        ) {
            return res.status(400).json({
                message: "isLocked must be a boolean"
            });
        }

    const roomCapacity = maxMembers === undefined ? 8 : maxMembers;

if (
    !Number.isInteger(roomCapacity) ||
    roomCapacity < 2 ||
    roomCapacity > 8
) {
    return res.status(400).json({
        message: "Max members must be between 2 and 8"
    });
}

        if (isLocked === true) {
            if (
                typeof password !== "string" ||
                password.length === 0
            ) {
                return res.status(400).json({
                    message: "Room password is required"
                });
            }

            if (password.length > 72) {
                return res.status(400).json({
                    message: "Room password is too long"
                });
            }
        }

        let passwordHash = null;

        if (isLocked === true) {
            passwordHash = await hashPassword(password);
        }

        const room = await Room.create({
            roomName: cleanRoomName,
            description: description ? description.trim() : "",
            owner: req.session.userId,
            members: [req.session.userId],
            isLocked: isLocked === true,
            passwordHash,
            maxMembers: roomCapacity
        });

        res.status(201).json({
            message: "Room created successfully",
            room: {
                id: room._id,
                roomName: room.roomName,
                description: room.description,
                owner: room.owner,
                members: room.members,
                isLocked: room.isLocked,
                maxMembers: room.maxMembers,
                createdAt: room.createdAt
            }
        });
    } catch (error) {
        console.error("Create Room Error:", error);

        res.status(500).json({
            message: "Failed to create room"
        });
    }
};

// Join Room Using Room Name
const joinRoom = async (req, res) => {
    try {
        const { roomName, password } = req.body;

        if (typeof roomName !== "string" || !roomName.trim()) {
            return res.status(400).json({
                message: "Room name is required"
            });
        }

        const cleanRoomName = roomName.trim();

        // Find an exact room name, ignoring letter case
        const room = await Room.findOne({
            roomName: {
                $regex: `^${escapeRegex(cleanRoomName)}$`,
                $options: "i"
            }
        }).select("+passwordHash");

        if (!room) {
            return res.status(404).json({
                message: "Room not found"
            });
        }

        const userId = req.session.userId;

        const alreadyJoined = room.members.some(
            (member) => member.toString() === userId.toString()
        );

        if (alreadyJoined) {
            return res.status(200).json({
                message: "You are already in this room",
                roomId: room._id
            });
        }

        if (room.members.length >= Math.min(room.maxMembers, 8)) {
    return res.status(400).json({
        message: "Room is full"
    });
}
        if (room.isLocked) {
            if (typeof password !== "string" || !password) {
                return res.status(403).json({
                    message: "Room password is required"
                });
            }

            const isMatch = await comparePassword(
                password,
                room.passwordHash
            );

            if (!isMatch) {
                return res.status(403).json({
                    message: "Incorrect room password"
                });
            }
        }

        room.members.push(userId);
        await room.save();

        res.status(200).json({
            message: "Joined room successfully",
            roomId: room._id,
            memberCount: room.members.length
        });
    } catch (error) {
        console.error("Join Room Error:", error);

        res.status(500).json({
            message: "Failed to join room"
        });
    }
};

// Get Room Detail
const getRoomDetail = async (req, res) => {
    try {
        const roomId = req.params.roomId;

        if (!mongoose.isValidObjectId(roomId)) {
            return res.status(400).json({
                message: "Invalid Room ID"
            });
        }
        // Read room list from MongoDB
        
        const room = await Room.findById(roomId)
            .select("-passwordHash")
            .populate("owner", "displayName profileImage")
            .populate("members", "username displayName profileImage");

        if (!room) {
            return res.status(404).json({
                message: "Room not found"
            });
        }

        const userId = req.session.userId;

        const isMember = room.members.some(
            (member) => member._id.toString() === userId.toString()
        );

        if (!isMember) {
            return res.status(403).json({
                message: "You are not a member of this room"
            });
        }

        res.status(200).json({
            id: room._id,
            roomName: room.roomName,
            description: room.description,
            owner: room.owner,
            members: room.members,
            memberCount: room.members.length,
            isLocked: room.isLocked,
            maxMembers: room.maxMembers,
            currentUserId: userId.toString(),
            createdAt: room.createdAt,
            updatedAt: room.updatedAt
        });
    } catch (error) {
        console.error("Get Room Detail Error:", error);

        res.status(500).json({
            message: "Failed to get room detail"
        });
    }
};

// Leave Room
const leaveRoom = async (req, res) => {
    try {
        const roomId = req.params.roomId;

        if (!mongoose.isValidObjectId(roomId)) {
            return res.status(400).json({
                message: "Invalid Room ID"
            });
        }

        const room = await Room.findById(roomId);

        if (!room) {
            return res.status(404).json({
                message: "Room not found"
            });
        }

        const userId = req.session.userId;

        const isMember = room.members.some(
            (member) => member.toString() === userId.toString()
        );

        if (!isMember) {
            return res.status(403).json({
                message: "You are not a member of this room"
            });
        }

        const isOwner = room.owner.toString() === userId.toString();

        room.members = room.members.filter(
            (member) => member.toString() !== userId.toString()
        );

        if (room.members.length === 0) {
            await Room.findByIdAndDelete(roomId);

            return res.status(200).json({
                message: "Left room successfully. Room deleted."
            });
        }

        if (isOwner) {
            room.owner = room.members[0];
        }

        await room.save();

        res.status(200).json({
            message: "Left room successfully",
            memberCount: room.members.length,
            newOwner: room.owner
        });
    } catch (error) {
        console.error("Leave Room Error:", error);

        res.status(500).json({
            message: "Failed to leave room"
        });
    }
};

// Export Controller
module.exports = {
    getLobbyPage,
    getAllRooms,
    createRoom,
    joinRoom,
    getRoomDetail,
    leaveRoom
};