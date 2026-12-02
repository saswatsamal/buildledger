const jwt = require("jsonwebtoken");
const { ObjectId } = require("mongodb");
const { getCookie, getDatabase, response } = require("./utils");

async function requireUser(event) {
    const token = getCookie(event, "buildledger_token");
    if (!token) {
        return { error: response(401, { success: false, message: "Please sign in again." }) };
    }

    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET, { issuer: "buildledger" });
        if (!ObjectId.isValid(decoded.userId)) {
            return { error: response(401, { success: false, message: "Invalid session." }) };
        }

        const db = await getDatabase();
        const user = await db.collection("users").findOne({
            _id: new ObjectId(decoded.userId),
            isActive: true
        }, { projection: { passwordHash: 0 } });

        if (!user) {
            return { error: response(401, { success: false, message: "User not found or inactive." }) };
        }

        return { user, db };
    } catch (error) {
        return { error: response(401, { success: false, message: "Session expired. Please sign in again." }) };
    }
}

module.exports = { requireUser };
