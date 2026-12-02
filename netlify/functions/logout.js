
const {
    response,
    clearAuthCookie
} = require("./utils");

exports.handler = async event => {
    if (event.httpMethod !== "POST") {
        return response(405, {
            success: false,
            message: "Method not allowed"
        });
    }

    return response(
        200,
        {
            success: true,
            message: "Logged out successfully"
        },
        {
            "Set-Cookie": clearAuthCookie()
        }
    );
};
