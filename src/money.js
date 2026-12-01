// Dates are stored as "YYYY-MM-DD" strings in the user's local time zone.

export const parseLocalDate = (dateStr) => {
  if (!dateStr) return null
  const [y, m, d] = dateStr.split("-").map(Number)
  return new Date(y, m - 1, d)
}

export const toDateInput = (date) => {
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${date.getFullYear()}-${month}-${day}`
}

export const today = () => toDateInput(new Date())

export const formatMoney = (value) => {
  const number = Number(value || 0)
  return `${number < 0 ? "-" : ""}₡${Math.abs(number).toLocaleString("en-US", {
    maximumFractionDigits: 2,
  })}`
}

// "Today", "Yesterday", or "Mon, Oct 12" (with the year when it is not this year).
export const dayLabel = (dateStr, now = new Date()) => {
  const date = parseLocalDate(dateStr)
  if (!date) return "No date"
  const todayStr = toDateInput(now)
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
  if (dateStr === todayStr) return "Today"
  if (dateStr === toDateInput(yesterday)) return "Yesterday"
  return date.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(date.getFullYear() !== now.getFullYear() && { year: "numeric" }),
  })
}

// Splits an already-sorted list into runs that share the same key: [{ key, items }].
export const groupConsecutive = (list, keyOf) => {
  const groups = []
  for (const entry of list) {
    const key = keyOf(entry)
    const last = groups[groups.length - 1]
    if (last && last.key === key) last.items.push(entry)
    else groups.push({ key, items: [entry] })
  }
  return groups
}

// Same day next month, capped at that month's last day (Jan 31 -> Feb 28).
export const addMonth = (dateStr) => {
  const d = parseLocalDate(dateStr)
  if (!d) return null
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 2, 0).getDate()
  return toDateInput(
    new Date(d.getFullYear(), d.getMonth() + 1, Math.min(d.getDate(), lastDay))
  )
}

const isDetailed = (expense) =>
  expense.transactionMode === "detailed" && Array.isArray(expense.items)

const categoryKey = (category) => category || "No category"

export const expenseTotal = (expense) =>
  isDetailed(expense)
    ? expense.items.reduce((sum, item) => sum + Number(item.amount || 0), 0)
    : Number(expense.amount || 0)

// Part of an expense that belongs to a category; receipt lines count toward their own category.
export const amountInCategory = (expense, category) => {
  if (expense.type !== "expense") return 0
  if (isDetailed(expense)) {
    return expense.items
      .filter((item) => categoryKey(item.category) === category)
      .reduce((sum, item) => sum + Number(item.amount || 0), 0)
  }
  return categoryKey(expense.category) === category ? Number(expense.amount || 0) : 0
}

export const totalsByCategory = (expenses) => {
  const names = new Set()
  for (const expense of expenses) {
    if (expense.type !== "expense") continue
    if (isDetailed(expense)) expense.items.forEach((item) => names.add(categoryKey(item.category)))
    else names.add(categoryKey(expense.category))
  }
  return [...names].map((name) => ({
    name,
    value: expenses.reduce((sum, expense) => sum + amountInCategory(expense, name), 0),
  }))
}

// Short description for lists: the category for one item, otherwise the item count.
export const transactionLabel = (expense) => {
  if (!isDetailed(expense)) return expense.category || "No category"
  if (expense.items.length === 1) return expense.items[0].category || "No category"
  return `${expense.items.length} items`
}

export const isSavingsCategory =(category) =>
  category?.trim().toLowerCase() === "savings"

// How much of an expense goes to its linked savings goal: only the receipt lines in "Savings".
export const savingsAmount = (expense) =>
  isDetailed(expense)
    ? expense.items
        .filter((item) => isSavingsCategory(item.category))
        .reduce((sum, item) => sum + Number(item.amount || 0), 0)
    : Number(expense.amount || 0)

// How many transactions of this type use the category (on any receipt line).
export const categoryUseCount = (expenses, name, type) =>
  expenses.filter(
    (expense) =>
      (expense.type || "expense") === type &&
      (isDetailed(expense)
        ? expense.items.some((item) => item.category === name)
        : expense.category === name)
  ).length

export const sumByType = (expenses, type) =>
  expenses
    .filter((expense) => expense.type === type)
    .reduce((sum, expense) => sum + expenseTotal(expense), 0)

/* ---------- CREDIT CARDS ---------- */

// Expenses in this category are card payments. Charges already count as spending, so the
// payments are left out of "spending by category" (they still count in totals and balance).
export const CARD_PAYMENT_CATEGORY = "Tarjeta de crédito"

export const formatCurrency = (value, currency) =>
  currency === "USD"
    ? `${Number(value) < 0 ? "-" : ""}$${Math.abs(Number(value || 0)).toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`
    : formatMoney(value)

// What "spending by category" adds up: expenses without card payments, plus colones card charges.
// shortcut: USD charges are left out (no exchange rate); add a rate if USD spending matters.
export const spendingWithCardCharges = (expenses, charges) => [
  ...expenses
    .filter((e) => e.type === "expense")
    .map((e) =>
      isDetailed(e)
        ? { ...e, items: e.items.filter((item) => item.category !== CARD_PAYMENT_CATEGORY) }
        : e.category === CARD_PAYMENT_CATEGORY ? null : e
    )
    .filter(Boolean),
  ...charges
    .filter((c) => c.currency === "CRC")
    .map((c) => ({
      id: `card-${c.id}`,
      type: "expense",
      name: c.name,
      date: c.date,
      category: c.category || null,
      amount: c.amount,
    })),
]

const dayInMonth = (year, month, day) =>
  toDateInput(new Date(year, month, Math.min(day, new Date(year, month + 1, 0).getDate())))

// Most recent cut-off on or before today ("cut-off day 25" -> the last 25th; capped at month end).
export const lastCutoff = (todayStr, day) => {
  const t = parseLocalDate(todayStr)
  const thisMonth = dayInMonth(t.getFullYear(), t.getMonth(), day)
  return thisMonth <= todayStr ? thisMonth : dayInMonth(t.getFullYear(), t.getMonth() - 1, day)
}

// First due day after the cut-off.
export const nextDue = (cutoffStr, day) => {
  const c = parseLocalDate(cutoffStr)
  const sameMonth = dayInMonth(c.getFullYear(), c.getMonth(), day)
  return sameMonth > cutoffStr ? sameMonth : dayInMonth(c.getFullYear(), c.getMonth() + 1, day)
}

const round2 = (n) => Math.round(n * 100) / 100

// Card state from its settings, charges and payment expenses (expense.cardPayment = { card, currency, amount }).
export const cardSummary = (card, charges, expenses, settings = {}, todayStr = today()) => {
  const mine = charges.filter((c) => c.card === card)
  const payments = expenses
    .filter((e) => e.cardPayment?.card === card)
    .map((e) => ({
      date: e.date,
      currency: e.cardPayment.currency,
      // A colones payment edited later in the transaction form keeps its new amount.
      amount: e.cardPayment.currency === "CRC" ? expenseTotal(e) : Number(e.cardPayment.amount || 0),
    }))
  const total = (currency, until) =>
    round2(
      Number(settings[`start${currency}`] || 0) +
        mine
          .filter((c) => c.currency === currency && (!until || c.date <= until))
          .reduce((s, c) => s + Number(c.amount), 0) -
        payments.filter((p) => p.currency === currency).reduce((s, p) => s + p.amount, 0)
    )

  const balance = { CRC: total("CRC"), USD: total("USD") }
  let cutoff = settings.cutoffDay ? lastCutoff(todayStr, Number(settings.cutoffDay)) : null
  let due = cutoff && settings.dueDay ? nextDue(cutoff, Number(settings.dueDay)) : null
  // Once that payment day has passed, show the cycle in progress: next cut-off and its payment day.
  const upcoming = Boolean(due && due < todayStr)
  if (upcoming) {
    cutoff = nextDue(cutoff, Number(settings.cutoffDay))
    due = nextDue(cutoff, Number(settings.dueDay))
  }
  return {
    balance,
    // To pay by the due date to avoid interest: everything up to the cut-off, minus payments
    // (for a cut-off still to come, what has been charged so far).
    statement: cutoff ? { CRC: total("CRC", cutoff), USD: total("USD", cutoff) } : null,
    cutoff,
    upcoming,
    due,
    daysToDue: due ? Math.round((parseLocalDate(due) - parseLocalDate(todayStr)) / 86400000) : null,
    available: settings.limit ? round2(Number(settings.limit) - balance.CRC) : null,
  }
}
