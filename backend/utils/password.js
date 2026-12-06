const bcrypt = require("bcrypt");

// Hash Password
const hashPassword = async (password) => {

    const hashedPassword = await bcrypt.hash(password, 10);

    return hashedPassword;

};

// Compare Password
const comparePassword = async (password, hashedPassword) => {

    const isMatch = await bcrypt.compare(password, hashedPassword);

    return isMatch;

};

module.exports = {
    hashPassword,
    comparePassword
};