
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const {
    getDatabase,
    response,
    createAuthCookie
} = require("./utils");

exports.handler = async event => {
    if (event.httpMethod !== "POST") {
        return response(405, {
            success: false,
            message: "Method not allowed"
        });
    }

    try {
        if (!process.env.JWT_SECRET) {
            throw new Error("JWT_SECRET missing");
        }

        let body;

        try {
            body = JSON.parse(event.body || "{}");
        } catch {
            return response(400, {
                success: false,
                message: "Invalid request"
            });
        }

        const email = String(body.email || "")
            .trim()
            .toLowerCase();

        const password = String(body.password || "");

        if (
            !email ||
            !password ||
            email.length > 254 ||
            password.length > 128 ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
        ) {
            return response(400, {
                success: false,
                message: "Invalid email or password"
            });
        }

        const db = await getDatabase();

        const user = await db.collection("users").findOne({
            email
        });

        if (!user || user.isActive !== true) {
            return response(401, {
                success: false,
                message: "Invalid email or password"
            });
        }

        const valid = await bcrypt.compare(
            password,
            user.passwordHash
        );

        if (!valid) {
            return response(401, {
                success: false,
                message: "Invalid email or password"
            });
        }

        const token = jwt.sign(
            {
                userId: user._id.toString(),
                email: user.email,
                role: user.role
            },
            process.env.JWT_SECRET,
            {
                expiresIn: "1d",
                issuer: "buildledger"
            }
        );

        return response(
            200,
            {
                success: true,
                message: "Login successful",
                user: {
                    id: user._id.toString(),
                    name: user.name,
                    email: user.email,
                    role: user.role
                }
            },
            {
                "Set-Cookie": createAuthCookie(token)
            }
        );

    } catch (error) {
        console.error("Login error:", error.message);

        return response(500, {
            success: false,
            message: "Server error. Please try again."
        });
    }
};
