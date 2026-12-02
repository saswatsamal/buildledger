const { ObjectId } = require("mongodb");
const { response } = require("./utils");
const { requireUser } = require("./auth-utils");

function serializeExpense(doc) {
    return {
        id: doc._id.toString(),
        date: doc.date instanceof Date
            ? doc.date.toISOString().slice(0, 10)
            : String(doc.date || "").slice(0, 10),
        item: doc.item || "",
        floor: doc.floor || "",
        type: doc.type || "Others",
        subType: doc.subType || "",
        quantity: Number(doc.quantity) || 0,
        unitCost: Number(doc.unitCost ?? doc.cost) || 0,
        amount: Number(doc.amount) || 0,
        paidTo: doc.paidTo || "",
        remarks: doc.remarks || ""
    };
}

function parseExpense(body) {
    const dateString = String(body.date || "");
    const amount = Number(body.amount);
    const quantity = Number(body.quantity) || 0;
    const unitCost = Number(body.unitCost ?? body.cost) || 0;
    const item = String(body.item || "").trim();

    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateString) ||
        Number.isNaN(new Date(`${dateString}T00:00:00.000Z`).getTime()) ||
        !item || item.length > 200 ||
        !Number.isFinite(amount) || amount <= 0 ||
        !Number.isFinite(quantity) || quantity < 0 ||
        !Number.isFinite(unitCost) || unitCost < 0) {
        return { error: "Please provide a valid date, item and amount." };
    }

    return {
        date: new Date(`${dateString}T00:00:00.000Z`),
        item,
        floor: String(body.floor || "Top Floor").trim(),
        type: String(body.type || "Others").trim(),
        subType: String(body.subType || "").trim(),
        quantity,
        unitCost,
        amount,
        paidTo: String(body.paidTo || "").trim(),
        remarks: String(body.remarks || "").trim()
    };
}

function parseBody(event) {
    try {
        return JSON.parse(event.body || "{}");
    } catch {
        return null;
    }
}

exports.handler = async event => {
    if (!["GET", "POST", "PUT", "DELETE"].includes(event.httpMethod)) {
        return response(405, { success: false, message: "Method not allowed." }, {
            Allow: "GET, POST, PUT, DELETE"
        });
    }

    try {
        const auth = await requireUser(event);
        if (auth.error) return auth.error;

        const collection = auth.db.collection("expenses");

        if (event.httpMethod === "GET") {
            const docs = await collection.find({})
                .sort({ date: -1, _id: -1 })
                .limit(10000)
                .toArray();

            return response(200, {
                success: true,
                expenses: docs.map(serializeExpense)
            });
        }

        const id = String(event.queryStringParameters?.id || "");
        if (event.httpMethod === "PUT" || event.httpMethod === "DELETE") {
            if (!ObjectId.isValid(id)) {
                return response(400, { success: false, message: "A valid expense ID is required." });
            }
            const _id = new ObjectId(id);

            if (event.httpMethod === "DELETE") {
                const result = await collection.deleteOne({ _id });
                if (!result.deletedCount) {
                    return response(404, { success: false, message: "Expense not found." });
                }
                return response(200, { success: true, message: "Expense deleted successfully." });
            }

            const body = parseBody(event);
            if (!body) return response(400, { success: false, message: "Invalid JSON request." });
            const record = parseExpense(body);
            if (record.error) return response(400, { success: false, message: record.error });

            const result = await collection.findOneAndUpdate(
                { _id },
                { $set: { ...record, updatedAt: new Date(), updatedBy: new ObjectId(auth.user._id) } },
                { returnDocument: "after" }
            );

            if (!result) return response(404, { success: false, message: "Expense not found." });
            return response(200, {
                success: true,
                message: "Expense updated successfully.",
                expense: serializeExpense(result)
            });
        }

        const body = parseBody(event);
        if (!body) return response(400, { success: false, message: "Invalid JSON request." });
        const record = parseExpense(body);
        if (record.error) return response(400, { success: false, message: record.error });

        const newRecord = {
            ...record,
            createdAt: new Date(),
            createdBy: new ObjectId(auth.user._id)
        };

        const result = await collection.insertOne(newRecord);
        return response(201, {
            success: true,
            message: "Expense saved successfully.",
            expense: serializeExpense({ ...newRecord, _id: result.insertedId })
        });
    } catch (error) {
        console.error("Expenses API error:", error);
        return response(500, { success: false, message: "Unable to process expenses right now." });
    }
};
