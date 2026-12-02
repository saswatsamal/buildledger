
require("dotenv").config();

const { MongoClient } = require("mongodb");

let cachedClient = null;

async function getDatabase() {
    if (!process.env.MONGODB_URI || !process.env.MONGODB_DB) {
        throw new Error("MongoDB environment variables missing.");
    }

    if (!cachedClient) {
        const client = new MongoClient(process.env.MONGODB_URI, {
            maxPoolSize: 5,
            serverSelectionTimeoutMS: 10000
        });

        await client.connect();
        cachedClient = client;
    }

    return cachedClient.db(process.env.MONGODB_DB);
}

function response(statusCode, data, headers = {}) {
    return {
        statusCode,
        headers: {
            "Content-Type": "application/json",
            "Cache-Control": "no-store",
            ...headers
        },
        body: JSON.stringify(data)
    };
}

function getCookie(event, name) {
    const cookieHeader =
        event.headers?.cookie ||
        event.headers?.Cookie ||
        "";

    const cookies = cookieHeader.split(";");

    for (const cookie of cookies) {
        const [key, ...values] = cookie.trim().split("=");

        if (key === name) {
            return decodeURIComponent(values.join("="));
        }
    }

    return null;
}

function createAuthCookie(token) {
    return [
        `buildledger_token=${token}`,
        "HttpOnly",
        "Secure",
        "SameSite=Lax",
        "Path=/",
        "Max-Age=86400"
    ].join("; ");
}

function clearAuthCookie() {
    return [
        "buildledger_token=",
        "HttpOnly",
        "Secure",
        "SameSite=Lax",
        "Path=/",
        "Max-Age=0"
    ].join("; ");
}

module.exports = {
    getDatabase,
    response,
    getCookie,
    createAuthCookie,
    clearAuthCookie
};
