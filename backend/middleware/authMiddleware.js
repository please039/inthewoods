const authMiddleware = (req, res, next) => {

    // ตรวจสอบ Session การเข้าสู่ระบบ
    if (!req.session.userId) {
        return res.status(401).json({
            message: "Please login first"
        });
    }

    // อนุญาตคำขอ
    next();
};

module.exports = authMiddleware;