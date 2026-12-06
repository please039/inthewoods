const mongoose = require("mongoose");

// Create Message Schema
const messageSchema = new mongoose.Schema({

    room: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Room",
        required: true
    },

    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true
    },

    displayName: {
        type: String,
        required: true
    },

    message: {
        type: String,
        required: true,
        maxlength: 1000
    }

}, {

    timestamps: true

});

// Index Messages by Room and Time
messageSchema.index({
    room: 1,
    createdAt: 1
});

module.exports = mongoose.model("Message", messageSchema);