const mongoose = require("mongoose");

const roomSchema = new mongoose.Schema({

    // ชื่อห้อง
    roomName: {
        type: String,
        required: true,
        trim: true
    },

    // เจ้าของห้อง
    owner: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true
    },

    // สมาชิกในห้อง
    members: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: "User"
    }],

    // สถานะล็อกห้อง
    isLocked: {
        type: Boolean,
        default: false
    },

    // แฮชรหัสผ่านห้อง
    passwordHash: {
        type: String,
        default: null,
        select: false
    },

   // จำนวนสมาชิกสูงสุด
maxMembers: {
    type: Number,
    min: 2,
    max: 8,
    default: 8
}

}, { timestamps: true });

module.exports = mongoose.model("Room", roomSchema);