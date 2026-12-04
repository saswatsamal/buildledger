/* BuildLedger expense dashboard */

const $ = id => document.getElementById(id);
let expenses = [];
let monthlyChart = null;
let typeChart = null;
let loadingExpenses = false;
let editingExpenseId = null;
let expenseAttachments = [];
let removedExpenseAttachments = [];
let transactionPage = 1;
const selectedExpenseIds = new Set();
const TRANSACTIONS_PER_PAGE = 10;

const money = value =>
    "₹" + Math.round(Number(value) || 0).toLocaleString("en-IN");

const compactMoney = value => {
    const amount = Number(value) || 0;
    if (amount >= 100000) return `₹${(amount / 100000).toFixed(1).replace(/\.0$/, "")}L`;
    if (amount >= 1000) return `₹${(amount / 1000).toFixed(1).replace(/\.0$/, "")}k`;
    return money(amount);
};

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

function emailNotificationText(status) {
    if (status === "sent") return " Admin email sent.";
    if (status === "failed") return " Expense saved, but admin email could not be sent.";
    if (status === "skipped") return " Admin notification could not be sent. Please check the notification settings.";
    return "";
}

function showNoticeModal(title, message) {
    const modal = $("noticeModal");
    if (!modal) return toast(message);
    $("noticeModalTitle").textContent = title;
    $("noticeModalMessage").textContent = message;
    modal.hidden = false;
    document.body.classList.add("modal-open");
    $("noticeModalClose")?.focus();
}

function closeNoticeModal() {
    const modal = $("noticeModal");
    if (!modal) return;
    modal.hidden = true;
    document.body.classList.remove("modal-open");
}

$("noticeModalClose")?.addEventListener("click", closeNoticeModal);
$("noticeModal")?.addEventListener("click", event => {
    if (event.target.id === "noticeModal") closeNoticeModal();
});
document.addEventListener("keydown", event => {
    if (event.key === "Escape" && $("noticeModal") && !$("noticeModal").hidden) closeNoticeModal();
});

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

function setAppLoading(loading, message = "Connecting to your project data...") {
    const overlay = $("appLoadingOverlay");
    if (!overlay) return;
    $("appLoadingMessage").textContent = message;
    overlay.hidden = !loading;
    document.body.classList.toggle("app-is-loading", loading);
}

async function loadExpenses() {
    if (loadingExpenses) return;
    loadingExpenses = true;
    setAppLoading(true, "Loading expenses and dashboard insights...");
    try {
        const data = await apiRequest("/.netlify/functions/expenses");
        expenses = (data.expenses || []).map(expense => ({
            ...expense,
            date: toDateString(expense.date),
            unitCost: Number(expense.unitCost ?? expense.cost) || 0,
            quantity: Number(expense.quantity) || 0,
            amount: Number(expense.amount) || 0
        }));
        updatePaidToSuggestions();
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
        setAppLoading(false);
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
function subTypeLabel(expense) {
    return expense.subType
        ? `<span class="subtype-meta"><i class="fa-solid fa-tag" aria-hidden="true"></i>${safe(expense.subType)}</span>`
        : "";
}
function attachmentIndicator(expense) {
    const count = Array.isArray(expense.attachments) ? expense.attachments.length : 0;
    return count
        ? `<span class="transaction-attachment-indicator" title="${count} bill${count === 1 ? "" : "s"} attached" aria-label="${count} bill${count === 1 ? "" : "s"} attached"><i class="fa-solid fa-paperclip" aria-hidden="true"></i><span>${count}</span></span>`
        : "";
}
function row(expense, full = false) {
    const checked = selectedExpenseIds.has(String(expense.id)) ? "checked" : "";
    return `<tr>
        ${full ? `<td class="select-column"><input type="checkbox" class="expense-select" data-select-expense="${safe(expense.id)}" aria-label="Select ${safe(expense.item || "expense")}" ${checked}></td>` : ""}
        <td>${dateText(expense.date)}</td>
        <td><strong>${safe(expense.item || "—")}</strong> ${attachmentIndicator(expense)}</td>
        <td>${chips(expense)}</td>
        <td>${typeChip(expense)}</td>
        ${full ? `<td>${subTypeLabel(expense) || "—"}</td>` : ""}
        <td>${expense.paidTo ? `<span class="paid-to-meta"><i class="fa-solid fa-store" aria-hidden="true"></i>${safe(expense.paidTo)}</span>` : "—"}</td>
        <td class="align-right amount-cell">${money(expense.amount)}</td>
        ${full ? `<td class="expense-actions">
            <button class="show-more-btn" data-action="view" data-id="${safe(expense.id)}" type="button"><i class="fa-regular fa-eye"></i> Show more</button>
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
    if ($("averageSpend")) $("averageSpend").textContent = money(list.length ? selectedTotal / list.length : 0);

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
    if ($("mobileTopSpend")) $("mobileTopSpend").textContent = compactMoney(topVisible);
    if ($("mobileOtherSpend")) $("mobileOtherSpend").textContent = compactMoney(otherVisible);
    if ($("mobileAvgSpend")) $("mobileAvgSpend").textContent = compactMoney(list.length ? selectedTotal / list.length : 0);

    const recent = [...list].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
    $("recentTable").innerHTML = recent.map(expense => row(expense)).join("") ||
        '<tr><td colspan="6">No expenses found.</td></tr>';
    const mobileRecentList = $("mobileRecentList");
    if (mobileRecentList) {
        mobileRecentList.innerHTML = recent.map(expense => `
            <button type="button" class="mobile-recent-card" data-action="view" data-id="${safe(expense.id)}">
                <span class="mobile-recent-icon"><i class="fa-solid fa-receipt"></i></span>
                <span class="mobile-recent-copy">
                    <strong>${safe(expense.item || "Untitled expense")} ${attachmentIndicator(expense)}</strong>
                    <small>${dateText(expense.date)} · ${safe(expense.floor || "No floor")}</small>
                </span>
                <span class="mobile-recent-value">
                    <strong>${money(expense.amount)}</strong>
                    <small>${safe(expense.type || "Other")}</small>
                </span>
            </button>
        `).join("") || '<p class="mobile-recent-empty">No expenses recorded for this selection.</p>';
    }

    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const monthValues = Array(12).fill(0);
    list.forEach(expense => {
        const date = new Date(`${expense.date}T00:00:00`);
        if (!Number.isNaN(date.getTime())) monthValues[date.getMonth()] += expense.amount;
    });

    const isMobileDashboard = window.matchMedia("(max-width: 760px)").matches;
    if (monthlyChart) monthlyChart.destroy();
    monthlyChart = new Chart($("monthlyChart"), {
        type: isMobileDashboard ? "line" : "bar",
        data: {
            labels: months,
            datasets: [{
                data: monthValues,
                ...(isMobileDashboard ? {
                    borderColor: "#087c6d",
                    backgroundColor: "rgba(8,124,109,.12)",
                    fill: true,
                    tension: .38,
                    borderWidth: 2.5,
                    pointRadius: 2.5,
                    pointHoverRadius: 5,
                    pointBackgroundColor: "#087c6d",
                    pointBorderColor: "#ffffff",
                    pointBorderWidth: 1.5
                } : {
                    backgroundColor: "#45b49e",
                    hoverBackgroundColor: "#087c6d",
                    borderRadius: 5,
                    maxBarThickness: 22
                })
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { intersect: false, mode: "index" },
            plugins: {
                legend: { display: false },
                tooltip: { callbacks: { label: context => money(context.raw) } }
            },
            scales: {
                x: {
                    grid: { display: false },
                    border: { display: false },
                    ticks: { color: "#849398", font: { size: isMobileDashboard ? 9 : 10 }, maxRotation: 0 }
                },
                y: {
                    beginAtZero: true,
                    grid: { color: isMobileDashboard ? "rgba(232,240,237,.75)" : "#edf1f1" },
                    border: { display: false },
                    ticks: {
                        display: !isMobileDashboard,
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

    const maxTypeValue = Math.max(...typeValues, 1);
    $("typeLegend").innerHTML = categories.map((type, index) => `
        <div class="legend-item">
            <span class="legend-name"><i class="legend-dot" style="background:${colors[index]}"></i>${type}</span>
            <strong>${money(typeValues[index])}</strong>
            <span class="category-progress-track"><span style="width:${Math.max(0, typeValues[index] / maxTypeValue * 100)}%;background:${colors[index]}"></span></span>
        </div>
    `).join("");
}

function getFilteredSortedExpenses() {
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
    return list;
}

function getAllSortedExpenses() {
    const list = [...expenses];
    const sort = $("sortOrder").value;
    list.sort((a, b) => {
        if (sort === "oldest") return a.date.localeCompare(b.date);
        if (sort === "high") return b.amount - a.amount;
        if (sort === "low") return a.amount - b.amount;
        return b.date.localeCompare(a.date);
    });
    return list;
}

function renderTransactions() {
    let list = getFilteredSortedExpenses();

    const total = list.length;
    const totalPages = Math.max(1, Math.ceil(total / TRANSACTIONS_PER_PAGE));
    transactionPage = Math.min(Math.max(1, transactionPage), totalPages);
    const startIndex = (transactionPage - 1) * TRANSACTIONS_PER_PAGE;
    const pageItems = list.slice(startIndex, startIndex + TRANSACTIONS_PER_PAGE);

    $("transactionsTable").innerHTML = pageItems.map(expense => row(expense, true)).join("");
    const mobileList = $("mobileTransactionList");
    if (mobileList) {
        mobileList.innerHTML = pageItems.map(expense => `
            <article class="mobile-expense-card">
                <label class="mobile-expense-select"><input type="checkbox" class="expense-select" data-select-expense="${safe(expense.id)}" ${selectedExpenseIds.has(String(expense.id)) ? "checked" : ""}> Select</label>
                <div class="mobile-expense-top">
                    <div class="mobile-expense-main">
                        <strong>${safe(expense.item || "Untitled expense")} ${attachmentIndicator(expense)}</strong>
                        <span>${dateText(expense.date)} · ${safe(expense.floor || "No floor")}</span>
                    </div>
                    <strong class="mobile-expense-amount">${money(expense.amount)}</strong>
                </div>
                <div class="mobile-expense-meta">
                    ${typeChip(expense)}
                    ${expense.paidTo ? `<span class="paid-to-meta"><i class="fa-solid fa-store" aria-hidden="true"></i>${safe(expense.paidTo)}</span>` : ""}
                    ${subTypeLabel(expense)}
                </div>
                ${expense.remarks ? `<p class="mobile-expense-remarks">${safe(expense.remarks)}</p>` : ""}
                <div class="mobile-expense-actions">
                    <button class="mobile-view-btn" data-action="view" data-id="${safe(expense.id)}"><i class="fa-regular fa-eye"></i> View details</button>
                    <button class="mobile-edit-btn" data-action="edit" data-id="${safe(expense.id)}"><i class="fa-solid fa-pen"></i> Edit</button>
                    <button class="mobile-delete-btn" data-action="delete" data-id="${safe(expense.id)}"><i class="fa-solid fa-trash"></i> Delete</button>
                </div>
            </article>
        `).join("");
    }
    $("emptyState").hidden = total > 0;
    $("transactionCount").textContent =
        `Showing ${total} ${total === 1 ? "entry" : "entries"} · ${money(list.reduce((sum, expense) => sum + expense.amount, 0))} visible`;

    const pagination = $("transactionPagination");
    if (pagination) {
        const from = total ? startIndex + 1 : 0;
        const to = Math.min(startIndex + TRANSACTIONS_PER_PAGE, total);
        $("paginationInfo").textContent = `Showing ${from}–${to} of ${total}`;
        $("previousPage").disabled = transactionPage <= 1;
        $("nextPage").disabled = transactionPage >= totalPages;
        pagination.hidden = total <= TRANSACTIONS_PER_PAGE;
    }
    const selectPage = $("selectCurrentPage");
    if (selectPage) {
        selectPage.checked = pageItems.length > 0 && pageItems.every(item => selectedExpenseIds.has(String(item.id)));
        selectPage.indeterminate = pageItems.some(item => selectedExpenseIds.has(String(item.id))) && !selectPage.checked;
    }
    updateExportSelectionCount();
}

function updatePaidToSuggestions() {
    const datalist = $("paidToSuggestions");
    if (!datalist) return;
    const names = [...new Set(expenses.map(expense => String(expense.paidTo || "").trim()).filter(Boolean))]
        .sort((a, b) => a.localeCompare(b));
    datalist.innerHTML = names.map(name => `<option value="${safe(name)}"></option>`).join("");
}

function openExportModal() {
    updateExportSelectionCount();
    $("exportModal").hidden = false;
    document.body.classList.add("modal-open");
    $("exportModalClose").focus();
}
function closeExportModal() {
    $("exportModal").hidden = true;
    if ($("billPreviewModal")?.hidden !== false && $("expenseDetailsModal")?.hidden !== false && $("noticeModal")?.hidden !== false) document.body.classList.remove("modal-open");
}
function updateExportSelectionCount() {
    const count = selectedExpenseIds.size;
    const label = $("exportSelectedCount");
    if (label) label.textContent = `${count} transaction${count === 1 ? "" : "s"} selected across pages`;
    const selectedOption = document.querySelector('input[name="exportScope"][value="selected"]');
    if (selectedOption) selectedOption.disabled = count === 0;
}
function exportTransactions() {
    if (!window.XLSX) {
        toast("Excel export library could not load. Please refresh and try again.");
        return;
    }
    const scope = document.querySelector('input[name="exportScope"]:checked')?.value || "all";
    let list;
    if (scope === "selected") {
        list = getAllSortedExpenses().filter(item => selectedExpenseIds.has(String(item.id)));
        if (!list.length) return toast("Please select at least one transaction to export.");
    } else if (scope === "filtered") {
        list = getFilteredSortedExpenses();
        if (!list.length) return toast("There are no filtered transactions to export.");
    } else {
        list = getAllSortedExpenses();
        if (!list.length) return toast("There are no transactions to export.");
    }
    const rows = list.map(expense => ({
        "Date": dateText(expense.date),
        "Item Name": expense.item || "",
        "Floor": expense.floor || "",
        "Type": expense.type || "",
        "Sub Type": expense.subType || "",
        "Quantity": Number(expense.quantity) || 0,
        "Unit Cost (INR)": Number(expense.unitCost) || 0,
        "Paid To": expense.paidTo || "",
        "Amount (INR)": Number(expense.amount) || 0,
        "Remarks": expense.remarks || "",
        "Bills Attached": Array.isArray(expense.attachments) ? expense.attachments.length : 0
    }));
    const sheet = XLSX.utils.json_to_sheet(rows);
    sheet["!cols"] = [{wch:14},{wch:28},{wch:18},{wch:20},{wch:20},{wch:12},{wch:16},{wch:26},{wch:16},{wch:40},{wch:14}];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, "Expenses");
    const summary = XLSX.utils.aoa_to_sheet([
        ["BuildLedger – Expense Export"],
        ["Exported on", new Date().toLocaleString("en-IN")],
        ["Export scope", scope === "all" ? "All transactions" : scope === "filtered" ? "Filtered and sorted transactions" : "Selected transactions"],
        ["Number of transactions", rows.length],
        ["Total amount (INR)", rows.reduce((sum, row) => sum + row["Amount (INR)"], 0)]
    ]);
    XLSX.utils.book_append_sheet(workbook, summary, "Summary");
    const stamp = new Date().toISOString().slice(0,10);
    XLSX.writeFile(workbook, `BuildLedger_Expenses_${scope}_${stamp}.xlsx`);
    closeExportModal();
    toast(`${rows.length} transaction${rows.length === 1 ? "" : "s"} exported to Excel.`);
}

$("exportExcelButton")?.addEventListener("click", openExportModal);
$("exportModalClose")?.addEventListener("click", closeExportModal);
$("exportCancelButton")?.addEventListener("click", closeExportModal);
$("exportModal")?.addEventListener("click", event => { if (event.target.id === "exportModal") closeExportModal(); });
$("confirmExportButton")?.addEventListener("click", exportTransactions);
$("selectCurrentPage")?.addEventListener("change", event => {
    const pageItems = getFilteredSortedExpenses().slice((transactionPage - 1) * TRANSACTIONS_PER_PAGE, transactionPage * TRANSACTIONS_PER_PAGE);
    pageItems.forEach(item => event.target.checked ? selectedExpenseIds.add(String(item.id)) : selectedExpenseIds.delete(String(item.id)));
    renderTransactions();
});
document.addEventListener("change", event => {
    const checkbox = event.target.closest("[data-select-expense]");
    if (!checkbox) return;
    if (checkbox.checked) selectedExpenseIds.add(String(checkbox.dataset.selectExpense));
    else selectedExpenseIds.delete(String(checkbox.dataset.selectExpense));
    renderTransactions();
});

["searchInput", "filterFloor", "filterType", "sortOrder"].forEach(id =>
    $(id).addEventListener(id === "searchInput" ? "input" : "change", () => { transactionPage = 1; renderTransactions(); })
);
$("previousPage")?.addEventListener("click", () => { if (transactionPage > 1) { transactionPage--; renderTransactions(); } });
$("nextPage")?.addEventListener("click", () => { transactionPage++; renderTransactions(); });
$("dashboardPeriod").addEventListener("change", renderDashboard);
$("dashboardFloor").addEventListener("change", renderDashboard);
let lastDashboardBreakpoint = window.matchMedia("(max-width: 760px)").matches;
window.addEventListener("resize", () => {
    const currentBreakpoint = window.matchMedia("(max-width: 760px)").matches;
    if (currentBreakpoint !== lastDashboardBreakpoint) {
        lastDashboardBreakpoint = currentBreakpoint;
        if ($("page-dashboard").classList.contains("active") && expenses.length) renderDashboard();
    }
});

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
    expenseAttachments = [];
    removedExpenseAttachments = [];
    renderExpenseAttachments();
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
    expenseAttachments = Array.isArray(expense.attachments) ? [...expense.attachments] : [];
    removedExpenseAttachments = [];
    renderExpenseAttachments();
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
        const result = await apiRequest(`/.netlify/functions/expenses?id=${encodeURIComponent(id)}`, {
            method: "DELETE"
        });
        expenses = expenses.filter(item => String(item.id) !== String(id));
        selectedExpenseIds.delete(String(id));
        renderDashboard();
        renderTransactions();
        toast("Expense deleted successfully." + emailNotificationText(result.emailNotification));
    } catch (error) {
        toast(error.message || "Could not delete expense.");
    }
}

function openBillPreview(file) {
    if (!file?.url) return;
    const isPdf = (file.format || "").toLowerCase() === "pdf" || file.resourceType === "raw" || (file.fileName || "").toLowerCase().endsWith(".pdf");
    const modal = $("billPreviewModal");
    const body = $("billPreviewBody");
    $("billPreviewTitle").textContent = file.fileName || "Bill preview";
    body.innerHTML = isPdf
        ? `<iframe class="bill-preview-pdf" src="${safe(file.url)}#toolbar=1&navpanes=0" title="${safe(file.fileName || "PDF bill")}"></iframe>`
        : `<img class="bill-preview-image" src="${safe(file.url)}" alt="${safe(file.fileName || "Bill")}">`;
    modal.hidden = false;
    document.body.classList.add("modal-open");
    $("billPreviewClose").focus();
}
function closeBillPreview() {
    const modal = $("billPreviewModal");
    if (!modal) return;
    modal.hidden = true;
    $("billPreviewBody").innerHTML = "";
    if ($("expenseDetailsModal")?.hidden !== false && $("noticeModal")?.hidden !== false) document.body.classList.remove("modal-open");
}

function closeExpenseDetailsModal() {
    const modal = $("expenseDetailsModal");
    if (!modal) return;
    modal.hidden = true;
    document.body.classList.remove("modal-open");
}

function showExpenseDetails(id) {
    const expense = expenses.find(item => String(item.id) === String(id));
    if (!expense) return;
    const fields = [
        ["Date", dateText(expense.date)], ["Item name", expense.item || "—"],
        ["Floor", expense.floor || "—"], ["Type", expense.type || "—"],
        ["Sub type", expense.subType || "—"], ["Quantity", expense.quantity ?? "—"],
        ["Unit cost", expense.unitCost != null ? money(expense.unitCost) : "—"],
        ["Paid to", expense.paidTo || "—"], ["Total amount", money(expense.amount)]
    ];
    const details = $("expenseDetailsContent");
    details.innerHTML = `<div class="expense-detail-grid">${fields.map(([label, value]) => `<div class="expense-detail-field"><span>${safe(label)}</span><strong>${safe(value)}</strong></div>`).join("")}</div>
        <div class="expense-detail-remarks"><span>Remarks</span><p>${safe(expense.remarks || "No remarks added.")}</p></div>
        <section class="expense-detail-bills"><h3>Bills &amp; Receipts <span>${(expense.attachments || []).length}</span></h3>
        ${(expense.attachments || []).length ? `<div class="expense-detail-bill-grid">${expense.attachments.map(file => {
            const pdf = (file.format || "").toLowerCase() === "pdf" || file.resourceType === "raw";
            return `<button class="expense-detail-bill" type="button" data-bill-preview-url="${safe(file.url)}" data-bill-preview-name="${safe(file.fileName || "Attachment")}" data-bill-preview-type="${pdf ? "pdf" : "image"}">${pdf ? `<span class="expense-detail-pdf"><i class="fa-solid fa-file-pdf"></i></span>` : `<img src="${safe(file.url)}" alt="${safe(file.fileName || "Bill")}">`}<span><strong>${safe(file.fileName || "Attachment")}</strong><small>${pdf ? "PDF document" : "Image"} · View in app</small></span></button>`;
        }).join("")}</div>` : `<p class="no-expense-bills">No bills or receipts attached to this expense.</p>`}</section>`;
    $("expenseDetailsTitle").textContent = expense.item || "Expense details";
    const modal = $("expenseDetailsModal");
    modal.hidden = false;
    document.body.classList.add("modal-open");
    $("expenseDetailsClose").focus();
}

$("billPreviewClose")?.addEventListener("click", closeBillPreview);
$("billPreviewModal")?.addEventListener("click", event => {
    if (event.target.id === "billPreviewModal") closeBillPreview();
});
document.addEventListener("click", event => {
    const preview = event.target.closest("[data-bill-preview-url]");
    if (preview) openBillPreview({ url: preview.dataset.billPreviewUrl, fileName: preview.dataset.billPreviewName, format: preview.dataset.billPreviewType });
});
$("expenseDetailsClose")?.addEventListener("click", closeExpenseDetailsModal);
$("expenseDetailsModal")?.addEventListener("click", event => {
    if (event.target.id === "expenseDetailsModal") closeExpenseDetailsModal();
});
document.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    if ($("billPreviewModal") && !$("billPreviewModal").hidden) closeBillPreview();
    else if ($("expenseDetailsModal") && !$("expenseDetailsModal").hidden) closeExpenseDetailsModal();
});

document.addEventListener("click", event => {
    const button = event.target.closest("[data-action][data-id]");
    if (!button) return;
    const { action, id } = button.dataset;
    if (action === "view") showExpenseDetails(id);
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
        remarks: $("remarks").value.trim(),
        attachments: expenseAttachments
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

        if (removedExpenseAttachments.length) {
            for (const file of removedExpenseAttachments) {
                try {
                    await apiRequest("/.netlify/functions/attachments", {
                        method: "DELETE", body: JSON.stringify({ publicId: file.publicId, resourceType: file.resourceType })
                    });
                } catch (deleteError) { console.warn("Attachment cleanup failed:", deleteError); }
            }
        }

        if (isEditing) {
            expenses = expenses.map(item =>
                String(item.id) === String(editingExpenseId) ? result.expense : item
            );
            toast("Expense updated successfully.");
        } else {
            expenses.unshift(result.expense);
            toast("Expense saved successfully." + emailNotificationText(result.emailNotification));
        }

        editingExpenseId = null;
        expenseAttachments = [];
        removedExpenseAttachments = [];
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


// Bill and receipt attachments
function renderExpenseAttachments() {
    const list = $("attachmentList");
    if (!list) return;
    $("attachmentCount").textContent = `${expenseAttachments.length} file${expenseAttachments.length === 1 ? "" : "s"}`;
    list.innerHTML = expenseAttachments.map((file, index) => {
        const isPdf = (file.format || "").toLowerCase() === "pdf" || (file.fileName || "").toLowerCase().endsWith(".pdf");
        const preview = isPdf
            ? '<span class="attachment-preview"><i class="fa-solid fa-file-pdf"></i></span>'
            : `<img class="attachment-preview" src="${safe(file.url)}" alt="Receipt preview">`;
        return `<div class="attachment-item">${preview}<div class="attachment-info"><strong title="${safe(file.fileName)}">${safe(file.fileName || "Attachment")}</strong><span>${isPdf ? "PDF" : "Image"} · ${formatFileSize(file.bytes)}</span></div><button type="button" class="attachment-open" data-attachment-open="${index}" title="Open"><i class="fa-solid fa-eye"></i></button><button type="button" class="attachment-remove" data-attachment-remove="${index}" title="Remove"><i class="fa-solid fa-trash"></i></button></div>`;
    }).join("");
}

function formatFileSize(bytes) {
    const value = Number(bytes) || 0;
    return value < 1024 * 1024 ? `${Math.max(1, Math.round(value / 1024))} KB` : `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

async function uploadExpenseFile(file) {
    const allowed = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
    if (!allowed.includes(file.type)) throw new Error(`${file.name}: only JPG, PNG, WEBP and PDF are allowed.`);
    if (file.size > 10 * 1024 * 1024) throw new Error(`${file.name}: file size must be 10 MB or less.`);
    const signed = await apiRequest("/.netlify/functions/attachments", { method: "POST", body: JSON.stringify({}) });
    const form = new FormData();
    form.append("file", file);
    form.append("api_key", signed.apiKey);
    form.append("timestamp", String(signed.timestamp));
    form.append("folder", signed.folder);
    form.append("signature", signed.signature);
    const upload = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(signed.cloudName)}/auto/upload`, { method: "POST", body: form });
    const data = await upload.json().catch(() => ({}));
    if (!upload.ok || !data.secure_url) throw new Error(data.error?.message || `Could not upload ${file.name}.`);
    return {
        url: data.secure_url,
        publicId: data.public_id,
        format: data.format || (file.type === "application/pdf" ? "pdf" : "image"),
        resourceType: data.resource_type || "image",
        fileName: file.name,
        bytes: data.bytes || file.size
    };
}

$("expenseFiles")?.addEventListener("change", async event => {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (!files.length) return;
    if (expenseAttachments.length + files.length > 10) return toast("Maximum 10 attachments per expense.");
    const progress = document.createElement("div");
    progress.className = "attachment-progress show";
    progress.id = "attachmentProgress";
    progress.textContent = `Uploading ${files.length} file(s)...`;
    $("attachmentList").before(progress);
    try {
        for (const file of files) {
            const uploaded = await uploadExpenseFile(file);
            expenseAttachments.push(uploaded);
            renderExpenseAttachments();
        }
        showNoticeModal("Bills uploaded successfully", "Your bills are ready. Click Save Expense to attach them to this expense record.");
    } catch (error) {
        toast(error.message || "File upload failed.");
    } finally {
        progress.remove();
    }
});

document.addEventListener("click", event => {
    const openButton = event.target.closest("[data-attachment-open]");
    if (openButton) {
        const file = expenseAttachments[Number(openButton.dataset.attachmentOpen)];
        if (file?.url) openBillPreview(file);
        return;
    }
    const removeButton = event.target.closest("[data-attachment-remove]");
    if (removeButton) {
        const index = Number(removeButton.dataset.attachmentRemove);
        const [removed] = expenseAttachments.splice(index, 1);
        if (removed?.publicId) removedExpenseAttachments.push(removed);
        renderExpenseAttachments();
    }
});
renderExpenseAttachments();
