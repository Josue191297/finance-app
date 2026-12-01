import { test } from "node:test"
import assert from "node:assert/strict"
import {
  addMonth,
  toDateInput,
  totalsByCategory,
  expenseTotal,
  sumByType,
  savingsAmount,
  dayLabel,
  groupConsecutive,
  categoryUseCount,
  spendingWithCardCharges,
  cardSummary,
  lastCutoff,
  nextDue,
  CARD_PAYMENT_CATEGORY,
} from "./money.js"

test("spending by category drops card payments and adds colones card charges", () => {
  const expenses = [
    { type: "expense", transactionMode: "detailed", items: [{ category: CARD_PAYMENT_CATEGORY, amount: 500 }] },
    { type: "expense", transactionMode: "detailed", items: [{ category: "Food", amount: 100 }] },
    { type: "income", transactionMode: "detailed", items: [{ category: "Pay", amount: 900 }] },
  ]
  const charges = [
    { id: "a", currency: "CRC", amount: 200, category: "Food", date: "2026-11-02", name: "Shop" },
    { id: "b", currency: "USD", amount: 9, category: "Food", date: "2026-11-02", name: "App" },
  ]
  assert.deepEqual(totalsByCategory(spendingWithCardCharges(expenses, charges)), [{ name: "Food", value: 300 }])
})

test("cut-off and due dates roll over months and cap at month end", () => {
  assert.equal(lastCutoff("2026-11-30", 25), "2026-11-25")
  assert.equal(lastCutoff("2026-11-10", 25), "2026-10-25")
  assert.equal(lastCutoff("2026-03-01", 31), "2026-02-28")
  assert.equal(nextDue("2026-11-25", 10), "2026-12-10")
  assert.equal(nextDue("2026-11-05", 20), "2026-11-20")
})

test("card balance per currency: start + charges - payments; statement stops at the cut-off", () => {
  const charges = [
    { card: "7083", currency: "CRC", amount: 1000, date: "2026-11-20" },
    { card: "7083", currency: "CRC", amount: 300, date: "2026-11-27" },
    { card: "7083", currency: "USD", amount: 10.1, date: "2026-11-21" },
    { card: "9999", currency: "CRC", amount: 5000, date: "2026-11-21" },
  ]
  const expenses = [
    { date: "2026-11-28", transactionMode: "detailed", items: [{ amount: 400 }], cardPayment: { card: "7083", currency: "CRC", amount: 400 } },
    { date: "2026-11-28", transactionMode: "detailed", items: [{ amount: 2600 }], cardPayment: { card: "7083", currency: "USD", amount: 5 } },
  ]
  const s = cardSummary("7083", charges, expenses, { startCRC: 200, cutoffDay: 25, dueDay: 10, limit: 10000 }, "2026-11-30")
  assert.deepEqual(s.balance, { CRC: 1100, USD: 5.1 })
  assert.deepEqual(s.statement, { CRC: 800, USD: 5.1 })
  assert.equal(s.due, "2026-12-10")
  assert.equal(s.daysToDue, 10)
  assert.equal(s.available, 8900)
})

test("after the payment day passes, the card moves to the next cut-off and payment day", () => {
  const s = cardSummary("7083", [], [], { cutoffDay: 3, dueDay: 21 }, "2026-11-30")
  assert.equal(s.cutoff, "2026-12-03")
  assert.equal(s.due, "2026-12-21")
  assert.equal(s.daysToDue, 21)
  assert.equal(s.upcoming, true)
  // On the payment day itself it still shows that payment.
  const onDay = cardSummary("7083", [], [], { cutoffDay: 3, dueDay: 21 }, "2026-11-21")
  assert.equal(onDay.due, "2026-11-21")
  assert.equal(onDay.upcoming, false)
})

test("dayLabel names today and yesterday, including across a month boundary", () => {
  const now = new Date(2026, 10, 1, 9, 0) // Nov 1
  assert.equal(dayLabel("2026-11-01", now), "Today")
  assert.equal(dayLabel("2026-10-31", now), "Yesterday")
  assert.equal(dayLabel("2026-10-12", now), "Mon, Oct 12")
  assert.equal(dayLabel("2025-10-12", now), "Sun, Oct 12, 2025")
  assert.equal(dayLabel("", now), "No date")
})

test("groupConsecutive keeps order and groups runs", () => {
  const groups = groupConsecutive(["a1", "a2", "b1", "a3"], (s) => s[0])
  assert.deepEqual(groups, [
    { key: "a", items: ["a1", "a2"] },
    { key: "b", items: ["b1"] },
    { key: "a", items: ["a3"] },
  ])
})

test("categoryUseCount counts transactions of the same type using a category", () => {
  const expenses = [
    { type: "expense", transactionMode: "simple", category: "Food", amount: 1 },
    {
      type: "expense",
      transactionMode: "detailed",
      items: [
        { category: "Food", amount: 1 },
        { category: "Food", amount: 2 },
      ],
    },
    { type: "income", transactionMode: "simple", category: "Food", amount: 5 },
    { type: "expense", transactionMode: "simple", category: "Rent", amount: 9 },
  ]
  assert.equal(categoryUseCount(expenses, "Food", "expense"), 2)
  assert.equal(categoryUseCount(expenses, "Food", "income"), 1)
  assert.equal(categoryUseCount(expenses, "Gym", "expense"), 0)
})

test("savingsAmount counts only the Savings lines of a receipt", () => {
  const receipt = {
    type: "expense",
    transactionMode: "detailed",
    items: [
      { name: "Transfer", amount: "50000", category: " savings " },
      { name: "Fee", amount: "500", category: "Bank" },
    ],
  }
  assert.equal(savingsAmount(receipt), 50000)
  assert.equal(savingsAmount({ type: "expense", transactionMode: "simple", amount: 7000 }), 7000)
})

test("addMonth keeps the day and caps it at month end", () => {
  assert.equal(addMonth("2026-01-15"), "2026-02-15")
  assert.equal(addMonth("2026-01-31"), "2026-02-28")
  assert.equal(addMonth("2028-01-31"), "2028-02-29")
  assert.equal(addMonth("2026-12-31"), "2027-01-31")
  assert.equal(addMonth(""), null)
})

test("toDateInput uses the local date, also late in the evening", () => {
  assert.equal(toDateInput(new Date(2026, 9, 11, 23, 30)), "2026-10-11")
})

test("receipt lines count toward their own categories", () => {
  const expenses = [
    { type: "expense", transactionMode: "simple", category: "Food", amount: 1000 },
    {
      type: "expense",
      transactionMode: "detailed",
      amount: 5000,
      items: [
        { name: "Rice", amount: "3000", category: "Food" },
        { name: "Soap", amount: "2000", category: "Cleaning" },
      ],
    },
    { type: "income", category: "Salary", amount: 9000 },
  ]
  assert.deepEqual(totalsByCategory(expenses), [
    { name: "Food", value: 4000 },
    { name: "Cleaning", value: 2000 },
  ])
  assert.equal(expenseTotal(expenses[1]), 5000)
  assert.equal(sumByType(expenses, "expense"), 6000)
  assert.equal(sumByType(expenses, "income"), 9000)
})
