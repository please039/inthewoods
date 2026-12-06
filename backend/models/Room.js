const mongoose = require("mongoose");

const roomSchema = new mongoose.Schema({

    // Room Name
    roomName: {
        type: String,
        required: true,
        trim: true
    },

    // Room Description
    description: {
        type: String,
        default: "",
        trim: true
    },

    // Room Owner
    owner: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true
    },

    // Room Members
    members: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: "User"
    }],

    // Room Lock Status
    isLocked: {
        type: Boolean,
        default: false
    },

    // Room Password Hash
    passwordHash: {
        type: String,
        default: null,
        select: false
    },

   // Maximum Members
maxMembers: {
    type: Number,
    min: 2,
    max: 8,
    default: 8
}

}, { timestamps: true });

module.exports = mongoose.model("Room", roomSchema);