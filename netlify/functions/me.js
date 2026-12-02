
const jwt = require("jsonwebtoken");
const { ObjectId } = require("mongodb");

const {
    getDatabase,
    response,
    getCookie
} = require("./utils");

exports.handler = async event => {
    if (event.httpMethod !== "GET") {
        return response(405, {
            success: false,
            message: "Method not allowed"
        });
    }

    try {
        const token = getCookie(event, "buildledger_token");

        if (!token) {
            return response(401, {
                success: false,
                message: "Not authenticated"
            });
        }

        const decoded = jwt.verify(
            token,
            process.env.JWT_SECRET,
            {
                issuer: "buildledger"
            }
        );

        if (!ObjectId.isValid(decoded.userId)) {
            return response(401, {
                success: false,
                message: "Invalid session"
            });
        }

        const db = await getDatabase();

        const user = await db.collection("users").findOne({
            _id: new ObjectId(decoded.userId),
            isActive: true
        });

        if (!user) {
            return response(401, {
                success: false,
                message: "User not found or inactive"
            });
        }

        return response(200, {
            success: true,
            user: {
                id: user._id.toString(),
                name: user.name,
                email: user.email,
                role: user.role
            }
        });

    } catch (error) {
        return response(401, {
            success: false,
            message: "Session expired"
        });
    }
};
