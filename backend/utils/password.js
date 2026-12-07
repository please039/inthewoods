const bcrypt = require("bcrypt");

// แฮชรหัสผ่าน
const hashPassword = async (password) => {

    const hashedPassword = await bcrypt.hash(password, 10);

    return hashedPassword;

};

// เปรียบเทียบรหัสผ่าน
const comparePassword = async (password, hashedPassword) => {

    const isMatch = await bcrypt.compare(password, hashedPassword);

    return isMatch;

};

module.exports = {
    hashPassword,
    comparePassword
};