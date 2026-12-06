const authMiddleware = (req, res, next) => {

    // Check Login Session
    if (!req.session.userId) {
        return res.status(401).json({
            message: "Please login first"
        });
    }

    // Allow Request
    next();
};

module.exports = authMiddleware;