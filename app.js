/* BuildLedger - MongoDB-backed expense dashboard */

const $ = id => document.getElementById(id);
let expenses = [];
let monthlyChart = null;
let typeChart = null;
let loadingExpenses = false;
let editingExpenseId = null;

const money = value =>
    "₹" + Math.round(Number(value) || 0).toLocaleString("en-IN");

const safe = value =>
    String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[char]));

function toDateString(value) {
    if (!value) return "";
    if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
}

function dateText(value) {
    const date = toDateString(value);
    return date
        ? new Date(`${date}T00:00:00`).toLocaleDateString("en-IN", {
            day: "2-digit", month: "short", year: "numeric"
        })
        : "—";
}

function toast(message) {
    const node = $("toast");
    node.textContent = message;
    node.classList.add("show");
    clearTimeout(window.buildLedgerToastTimer);
    window.buildLedgerToastTimer = setTimeout(() => node.classList.remove("show"), 2800);
}

async function apiRequest(url, options = {}) {
    const response = await fetch(url, {
        credentials: "same-origin",
        cache: "no-store",
        ...options,
        headers: {
            ...(options.headers || {}),
            ...(options.body ? { "Content-Type": "application/json" } : {})
        }
    });

    const data = await response.json().catch(() => ({}));
    if (response.status === 401) {
        $("appShell").hidden = true;
        $("loginScreen").hidden = false;
        throw new Error("Your session has expired. Please sign in again.");
    }
    if (!response.ok || !data.success) {
        throw new Error(data.message || "Request failed.");
    }
    return data;
}

async function loadExpenses() {
    if (loadingExpenses) return;
    loadingExpenses = true;
    try {
        const data = await apiRequest("/.netlify/functions/expenses");
        expenses = (data.expenses || []).map(expense => ({
            ...expense,
            date: toDateString(expense.date),
            unitCost: Number(expense.unitCost ?? expense.cost) || 0,
            quantity: Number(expense.quantity) || 0,
            amount: Number(expense.amount) || 0
        }));
        renderDashboard();
        renderTransactions();
        const status = document.querySelector(".topbar-right span:nth-child(2)");
        if (status) status.textContent = "Live database";
        const draft = document.querySelector(".draft-pill");
        if (draft) draft.innerHTML = '<span></span> Connected to database';
    } catch (error) {
        console.error(error);
        toast(error.message || "Could not load expenses.");
    } finally {
        loadingExpenses = false;
    }
}
window.loadExpenses = loadExpenses;

function go(page) {
    document.querySelectorAll(".page").forEach(section => {
        section.classList.toggle("active", section.id === "page-" + page);
    });
    document.querySelectorAll("[data-page]").forEach(button => {
        button.classList.toggle("active", button.dataset.page === page);
    });
    $("crumb").textContent =
        page === "add" ? "Add Expense" :
        page === "transactions" ? "All Transactions" : "Dashboard";
    $("sidebar").classList.remove("open");
    if (page === "dashboard") renderDashboard();
    if (page === "transactions") renderTransactions();
    window.scrollTo({ top: 0, behavior: "smooth" });
}

document.querySelectorAll("[data-page]").forEach(button =>
    button.addEventListener("click", () => go(button.dataset.page))
);
document.querySelectorAll("[data-go]").forEach(button =>
    button.addEventListener("click", () => go(button.dataset.go))
);
$("menuToggle").addEventListener("click", () => $("sidebar").classList.toggle("open"));

const refreshButton = $("refreshExpensesButton");
if (refreshButton) {
    refreshButton.addEventListener("click", async () => {
        if (loadingExpenses) return;
        refreshButton.disabled = true;
        refreshButton.classList.add("is-loading");
        try {
            await loadExpenses();
            toast("Expenses refreshed successfully.");
        } finally {
            refreshButton.disabled = false;
            refreshButton.classList.remove("is-loading");
        }
    });
}

function typeClass(type) {
    return String(type || "others").toLowerCase().replace(/\s+/g, "-");
}
function chips(expense) {
    return `<span class="floor-chip ${expense.floor === "Top Floor" ? "first" : "ground"}">${safe(expense.floor || "Not specified")}</span>`;
}
function typeChip(expense) {
    return `<span class="type-chip ${typeClass(expense.type)}">${safe(expense.type || "Others")}</span>`;
}
function row(expense, full = false) {
    return `<tr>
        <td>${dateText(expense.date)}</td>
        <td><strong>${safe(expense.item || "—")}</strong></td>
        <td>${chips(expense)}</td>
        <td>${typeChip(expense)}</td>
        ${full ? `<td>${safe(expense.subType || "—")}</td>` : ""}
        <td>${safe(expense.paidTo || "—")}</td>
        <td class="align-right amount-cell">${money(expense.amount)}</td>
        ${full ? `<td class="expense-actions">
            <button class="icon-action edit-action" data-action="edit" data-id="${safe(expense.id)}" aria-label="Edit expense" title="Edit"><i class="fa-solid fa-pen"></i></button>
            <button class="icon-action delete-action" data-action="delete" data-id="${safe(expense.id)}" aria-label="Delete expense" title="Delete"><i class="fa-solid fa-trash"></i></button>
        </td>` : ""}
    </tr>`;
}

function filteredExpenses() {
    const floor = $("dashboardFloor").value;
    const period = $("dashboardPeriod").value;
    return expenses.filter(expense =>
        (floor === "all" || expense.floor === floor) &&
        (period === "all" || expense.date.startsWith(period))
    );
}

function renderDashboard() {
    const list = filteredExpenses();
    const topFloorTotal = expenses
        .filter(expense => expense.floor === "Top Floor")
        .reduce((sum, expense) => sum + expense.amount, 0);
    const otherFloorsTotal = expenses
        .filter(expense => expense.floor !== "Top Floor")
        .reduce((sum, expense) => sum + expense.amount, 0);
    const selectedTotal = list.reduce((sum, expense) => sum + expense.amount, 0);

    $("totalSpend").textContent = money(selectedTotal);
    $("groundSpend").textContent = money($("dashboardFloor").value === "all" || $("dashboardFloor").value === "Top Floor" ? topFloorTotal : 0);
    $("firstSpend").textContent = money($("dashboardFloor").value === "all" ? otherFloorsTotal : 0);
    $("entryCount").textContent = list.length.toLocaleString("en-IN");
    $("averageSpend").textContent = money(list.length ? selectedTotal / list.length : 0);

    const topVisible = $("dashboardFloor").value === "all" || $("dashboardFloor").value === "Top Floor"
        ? list.filter(expense => expense.floor === "Top Floor").reduce((sum, expense) => sum + expense.amount, 0)
        : 0;
    const otherVisible = $("dashboardFloor").value === "all"
        ? list.filter(expense => expense.floor !== "Top Floor").reduce((sum, expense) => sum + expense.amount, 0)
        : 0;
    const denominator = topVisible + otherVisible || 1;
    const topPercent = topVisible / denominator * 100;
    const otherPercent = otherVisible / denominator * 100;

    $("groundPercent").textContent = topPercent.toFixed(1) + "%";
    $("firstPercent").textContent = otherPercent.toFixed(1) + "%";
    $("groundBar").style.width = topPercent + "%";
    $("firstBar").style.width = otherPercent + "%";
    $("groundBarValue").textContent = money(topVisible);
    $("firstBarValue").textContent = money(otherVisible);

    const recent = [...list].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
    $("recentTable").innerHTML = recent.map(expense => row(expense)).join("") ||
        '<tr><td colspan="6">No expenses found.</td></tr>';

    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const monthValues = Array(12).fill(0);
    list.forEach(expense => {
        const date = new Date(`${expense.date}T00:00:00`);
        if (!Number.isNaN(date.getTime())) monthValues[date.getMonth()] += expense.amount;
    });

    if (monthlyChart) monthlyChart.destroy();
    monthlyChart = new Chart($("monthlyChart"), {
        type: "bar",
        data: {
            labels: months,
            datasets: [{
                data: monthValues,
                backgroundColor: "#45b49e",
                hoverBackgroundColor: "#087c6d",
                borderRadius: 5,
                maxBarThickness: 22
            }]
        },
        options: {
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: { callbacks: { label: context => money(context.raw) } }
            },
            scales: {
                x: { grid: { display: false }, ticks: { color: "#849398", font: { size: 10 } } },
                y: {
                    beginAtZero: true,
                    grid: { color: "#edf1f1" },
                    ticks: {
                        color: "#849398",
                        font: { size: 10 },
                        callback: value => value >= 100000 ? (value / 100000).toFixed(0) + "L" : value
                    }
                }
            }
        }
    });

    const categories = ["Material", "Building", "Labor Cost", "Electrical Labour", "Engineer", "Puja", "Others"];
    const colors = ["#087c6d", "#42b7a3", "#78c96b", "#f0b342", "#8d7bd4", "#f5ce59", "#a8b8bd"];
    const typeValues = categories.map(type =>
        list.filter(expense => expense.type === type)
            .reduce((sum, expense) => sum + expense.amount, 0)
    );

    if (typeChart) typeChart.destroy();
    typeChart = new Chart($("typeChart"), {
        type: "doughnut",
        data: { labels: categories, datasets: [{ data: typeValues, backgroundColor: colors, borderWidth: 0, hoverOffset: 4 }] },
        options: {
            cutout: "70%",
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: { callbacks: { label: context => `${context.label}: ${money(context.raw)}` } }
            }
        }
    });

    const center = document.querySelector(".donut-center strong");
    if (center) center.textContent = money(selectedTotal);
    const centerCaption = document.querySelector(".donut-center small");
    if (centerCaption) centerCaption.textContent = "Total spent";

    $("typeLegend").innerHTML = categories.map((type, index) => `
        <div class="legend-item">
            <span class="legend-name"><i class="legend-dot" style="background:${colors[index]}"></i>${type}</span>
            <strong>${money(typeValues[index])}</strong>
        </div>
    `).join("");
}

function renderTransactions() {
    let list = [...expenses];
    const query = $("searchInput").value.trim().toLowerCase();
    const floor = $("filterFloor").value;
    const type = $("filterType").value;
    const sort = $("sortOrder").value;

    list = list.filter(expense =>
        (floor === "all" || expense.floor === floor) &&
        (type === "all" || expense.type === type) &&
        [expense.item, expense.paidTo, expense.remarks, expense.subType, expense.floor]
            .join(" ").toLowerCase().includes(query)
    );

    list.sort((a, b) => {
        if (sort === "oldest") return a.date.localeCompare(b.date);
        if (sort === "high") return b.amount - a.amount;
        if (sort === "low") return a.amount - b.amount;
        return b.date.localeCompare(a.date);
    });

    $("transactionsTable").innerHTML = list.map(expense => row(expense, true)).join("");
    const mobileList = $("mobileTransactionList");
    if (mobileList) {
        mobileList.innerHTML = list.map(expense => `
            <article class="mobile-expense-card">
                <div class="mobile-expense-top">
                    <div class="mobile-expense-main">
                        <strong>${safe(expense.item || "Untitled expense")}</strong>
                        <span>${dateText(expense.date)} · ${safe(expense.floor || "No floor")}</span>
                    </div>
                    <strong class="mobile-expense-amount">${money(expense.amount)}</strong>
                </div>
                <div class="mobile-expense-meta">
                    ${typeChip(expense)}
                    ${expense.paidTo ? `<span><i class="fa-regular fa-user"></i> ${safe(expense.paidTo)}</span>` : ""}
                    ${expense.subType ? `<span>${safe(expense.subType)}</span>` : ""}
                </div>
                ${expense.remarks ? `<p class="mobile-expense-remarks">${safe(expense.remarks)}</p>` : ""}
                <div class="mobile-expense-actions">
                    <button class="mobile-edit-btn" data-action="edit" data-id="${safe(expense.id)}"><i class="fa-solid fa-pen"></i> Edit</button>
                    <button class="mobile-delete-btn" data-action="delete" data-id="${safe(expense.id)}"><i class="fa-solid fa-trash"></i> Delete</button>
                </div>
            </article>
        `).join("");
    }
    $("emptyState").hidden = list.length > 0;
    $("transactionCount").textContent =
        `Showing ${list.length} ${list.length === 1 ? "entry" : "entries"} · ${money(list.reduce((sum, expense) => sum + expense.amount, 0))} visible`;
}

["searchInput", "filterFloor", "filterType", "sortOrder"].forEach(id =>
    $(id).addEventListener(id === "searchInput" ? "input" : "change", renderTransactions)
);
$("dashboardPeriod").addEventListener("change", renderDashboard);
$("dashboardFloor").addEventListener("change", renderDashboard);

$("quantity").addEventListener("input", calcAmount);
$("unitCost").addEventListener("input", calcAmount);

function calcAmount() {
    const quantity = parseFloat($("quantity").value);
    const unitCost = parseFloat($("unitCost").value);
    if (Number.isFinite(quantity) && Number.isFinite(unitCost)) {
        $("amount").value = (quantity * unitCost).toFixed(2);
    }
}

$("expenseForm").addEventListener("reset", () => {
    editingExpenseId = null;
    setExpenseFormMode(false);
    setTimeout(() => {
        $("date").value = new Date().toISOString().slice(0, 10);
        $("floor").value = "Top Floor";
    }, 0);
});

function setExpenseFormMode(isEditing) {
    const title = document.querySelector("#page-add .page-heading h1");
    const subtitle = document.querySelector("#page-add .page-heading .subheading");
    const formTitle = document.querySelector("#page-add .form-title h2");
    const submit = $("expenseForm").querySelector('button[type="submit"]');
    const reset = $("expenseForm").querySelector('button[type="reset"]');

    title.textContent = isEditing ? "Edit Expense" : "Add Expense";
    subtitle.textContent = isEditing ? "Update the details of this construction expense." : "Enter the details of a construction expense.";
    formTitle.textContent = isEditing ? "Update Expense Details" : "Expense Details";
    submit.innerHTML = isEditing
        ? '<i class="fa-solid fa-floppy-disk"></i> Update Expense'
        : '<i class="fa-solid fa-floppy-disk"></i> Save Expense';
    reset.innerHTML = '<i class="fa-solid fa-rotate-left"></i> Clear Form';
}

function editExpense(id) {
    const expense = expenses.find(item => String(item.id) === String(id));
    if (!expense) return toast("Expense not found. Please refresh and try again.");

    editingExpenseId = String(expense.id);
    $("date").value = toDateString(expense.date);
    $("floor").value = expense.floor || "";
    $("item").value = expense.item || "";
    $("type").value = expense.type || "Others";
    $("subType").value = expense.subType || "";
    $("quantity").value = expense.quantity ?? "";
    $("unitCost").value = expense.unitCost ?? "";
    $("amount").value = expense.amount ?? "";
    $("paidTo").value = expense.paidTo || "";
    $("remarks").value = expense.remarks || "";
    setExpenseFormMode(true);
    go("add");
}

async function deleteExpense(id) {
    const expense = expenses.find(item => String(item.id) === String(id));
    if (!expense) return toast("Expense not found. Please refresh and try again.");

    const confirmed = window.confirm(
        `Delete "${expense.item}" (${money(expense.amount)})? This cannot be undone.`
    );
    if (!confirmed) return;

    try {
        await apiRequest(`/.netlify/functions/expenses?id=${encodeURIComponent(id)}`, {
            method: "DELETE"
        });
        expenses = expenses.filter(item => String(item.id) !== String(id));
        renderDashboard();
        renderTransactions();
        toast("Expense deleted successfully.");
    } catch (error) {
        toast(error.message || "Could not delete expense.");
    }
}

document.addEventListener("click", event => {
    const button = event.target.closest("[data-action][data-id]");
    if (!button) return;
    const { action, id } = button.dataset;
    if (action === "edit") editExpense(id);
    if (action === "delete") deleteExpense(id);
});

$("expenseForm").addEventListener("submit", async event => {
    event.preventDefault();

    const amount = Number($("amount").value);
    if (!amount || amount <= 0) {
        toast("Please enter a valid total amount.");
        return;
    }

    const record = {
        date: $("date").value,
        item: $("item").value.trim(),
        floor: $("floor").value || "Top Floor",
        type: $("type").value,
        subType: $("subType").value.trim(),
        quantity: Number($("quantity").value) || 0,
        unitCost: Number($("unitCost").value) || 0,
        amount,
        paidTo: $("paidTo").value.trim(),
        remarks: $("remarks").value.trim()
    };

    const submitButton = event.submitter;
    if (submitButton) {
        submitButton.disabled = true;
        submitButton.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving...';
    }

    try {
        const isEditing = Boolean(editingExpenseId);
        const endpoint = isEditing
            ? `/.netlify/functions/expenses?id=${encodeURIComponent(editingExpenseId)}`
            : "/.netlify/functions/expenses";
        const result = await apiRequest(endpoint, {
            method: isEditing ? "PUT" : "POST",
            body: JSON.stringify(record)
        });

        if (isEditing) {
            expenses = expenses.map(item =>
                String(item.id) === String(editingExpenseId) ? result.expense : item
            );
            toast("Expense updated successfully.");
        } else {
            expenses.unshift(result.expense);
            toast("Expense saved to MongoDB.");
        }

        editingExpenseId = null;
        event.target.reset();
        setExpenseFormMode(false);
        renderDashboard();
        renderTransactions();
        go("transactions");
    } catch (error) {
        toast(error.message || "Could not save expense.");
    } finally {
        if (submitButton) {
            submitButton.disabled = false;
            submitButton.innerHTML = '<i class="fa-solid fa-circle-plus"></i> Save Expense';
        }
    }
});

$("date").value = new Date().toISOString().slice(0, 10);
if ($("floor")) $("floor").value = "Top Floor";
