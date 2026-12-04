const { money, escapeHtml } = (() => {
    const escapeHtml = value => String(value ?? "").replace(/[&<>\"']/g, char => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
    }[char]));
    const money = value => "₹" + Math.round(Number(value) || 0).toLocaleString("en-IN");
    return { money, escapeHtml };
})();

function dateLabel(value) {
    const date = value instanceof Date ? value : new Date(value);
    return Number.isNaN(date.getTime()) ? String(value || "—") : date.toLocaleDateString("en-IN", {
        day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata"
    });
}

function detailRow(label, value) {
    return `<tr><td style="padding:10px 12px;color:#64748b;border-bottom:1px solid #e2e8f0;width:38%">${escapeHtml(label)}</td><td style="padding:10px 12px;color:#0f172a;font-weight:600;border-bottom:1px solid #e2e8f0">${escapeHtml(value || "—")}</td></tr>`;
}

async function notifyAdmins({ db, action, expense, previousExpense, actor }) {
    if (!process.env.RESEND_API_KEY || !process.env.RESEND_FROM_EMAIL) {
        console.warn("Admin email notification skipped: RESEND_API_KEY or RESEND_FROM_EMAIL is not configured.");
        return "skipped";
    }

    const admins = await db.collection("users").find({
        isActive: true,
        role: { $regex: /^admin$/i }
    }, { projection: { email: 1 } }).toArray();

    const recipients = [...new Set(admins.map(user => String(user.email || "").trim().toLowerCase()).filter(email => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)))];
    if (!recipients.length) {
        console.warn("Admin email notification skipped: no active users with role 'admin' and a valid email were found.");
        return "skipped";
    }

    const titles = {
        created: "New expense added",
        updated: "Expense updated",
        deleted: "Expense deleted"
    };
    const title = titles[action] || "Expense activity";
    const subject = `BuildLedger: ${title} – ${expense.item || "Construction expense"} (${money(expense.amount)})`;
    const actorName = actor?.name || actor?.email || "A BuildLedger user";
    const fields = [
        ["Date", dateLabel(expense.date)],
        ["Item", expense.item],
        ["Floor", expense.floor],
        ["Type", expense.type],
        ["Sub type", expense.subType],
        ["Quantity", expense.quantity ? String(expense.quantity) : "—"],
        ["Unit cost", expense.unitCost ? money(expense.unitCost) : "—"],
        ["Paid to", expense.paidTo],
        ["Amount", money(expense.amount)],
        ["Remarks", expense.remarks],
        ["Bills attached", `${Array.isArray(expense.attachments) ? expense.attachments.length : 0}`]
    ];
    if (previousExpense && action === "updated") {
        fields.push(["Previous amount", money(previousExpense.amount)]);
    }

    const html = `<!doctype html><html><body style="margin:0;background:#f1f5f9;font-family:Arial,sans-serif;color:#0f172a;padding:24px">
      <div style="max-width:620px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0">
        <div style="background:#0f766e;padding:22px 26px;color:#ffffff"><div style="font-size:13px;opacity:.85">BUILDLEDGER NOTIFICATION</div><h1 style="font-size:22px;margin:8px 0 0">${escapeHtml(title)}</h1></div>
        <div style="padding:24px 26px"><p style="margin:0 0 8px;color:#475569">${escapeHtml(actorName)} ${action === "created" ? "added an expense." : action === "updated" ? "updated an expense." : "deleted an expense."}</p>
          <div style="font-size:28px;font-weight:700;color:#0f766e;margin:8px 0 18px">${escapeHtml(money(expense.amount))}</div>
          <table role="presentation" style="width:100%;border-collapse:collapse;font-size:14px">${fields.map(([label, value]) => detailRow(label, value)).join("")}</table>
          <p style="font-size:12px;color:#64748b;margin:20px 0 0">This is an automated notification from BuildLedger.</p>
        </div>
      </div></body></html>`;
    const text = [
        `BuildLedger – ${title}`,
        `${actorName} ${action === "created" ? "added" : action === "updated" ? "updated" : "deleted"} an expense.`,
        "",
        ...fields.map(([label, value]) => `${label}: ${value || "—"}`),
        "",
        "This is an automated notification from BuildLedger."
    ].join("\n");

    try {
        const response = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
                Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                from: process.env.RESEND_FROM_EMAIL,
                to: recipients,
                subject,
                html,
                text
            })
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) {
            console.error("Resend email error:", response.status, result);
            return "failed";
        }
        return "sent";
    } catch (error) {
        console.error("Resend request failed:", error.message);
        return "failed";
    }
}

module.exports = { notifyAdmins };
