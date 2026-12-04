const crypto = require("crypto");
const { response } = require("./utils");
const { requireUser } = require("./auth-utils");

function sign(params, apiSecret) {
    const payload = Object.keys(params).sort().map(key => `${key}=${params[key]}`).join("&");
    return crypto.createHash("sha1").update(payload + apiSecret).digest("hex");
}

function parseBody(event) {
    try { return JSON.parse(event.body || "{}"); } catch { return null; }
}

exports.handler = async event => {
    try {
        const auth = await requireUser(event);
        if (auth.error) return auth.error;

        const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
        const apiKey = process.env.CLOUDINARY_API_KEY;
        const apiSecret = process.env.CLOUDINARY_API_SECRET;
        if (!cloudName || !apiKey || !apiSecret) {
            return response(500, { success: false, message: "Cloudinary environment variables are not configured." });
        }

        if (event.httpMethod === "POST") {
            const timestamp = Math.floor(Date.now() / 1000);
            const params = { folder: "buildledger/expenses", timestamp };
            return response(200, {
                success: true,
                cloudName,
                apiKey,
                timestamp,
                folder: params.folder,
                signature: sign(params, apiSecret)
            });
        }

        if (event.httpMethod === "DELETE") {
            const body = parseBody(event);
            if (!body?.publicId || !String(body.publicId).startsWith("buildledger/expenses/")) {
                return response(400, { success: false, message: "Invalid attachment identifier." });
            }
            const resourceType = body.resourceType === "raw" ? "raw" : "image";
            const timestamp = Math.floor(Date.now() / 1000);
            const params = { public_id: String(body.publicId), timestamp };
            const signature = sign(params, apiSecret);
            const form = new URLSearchParams({ ...params, api_key: apiKey, signature });
            const result = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/destroy`, {
                method: "POST",
                headers: { "Content-Type": "application/x-www-form-urlencoded" },
                body: form
            });
            const data = await result.json();
            if (!result.ok || !["ok", "not found"].includes(data.result)) {
                console.error("Cloudinary delete failed:", data);
                return response(502, { success: false, message: "Could not delete the file from Cloudinary." });
            }
            return response(200, { success: true });
        }

        return response(405, { success: false, message: "Method not allowed." }, { Allow: "POST, DELETE" });
    } catch (error) {
        console.error("Cloudinary API error:", error);
        return response(500, { success: false, message: "Unable to process the attachment request." });
    }
};
