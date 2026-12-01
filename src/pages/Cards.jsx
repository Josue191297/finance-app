import { useEffect, useState } from "react"
import { FiCreditCard, FiEdit2 } from "react-icons/fi"
import { addDoc, collection, deleteDoc, doc, onSnapshot, setDoc, updateDoc } from "firebase/firestore"
import { db, saveInBackground } from "../firebase"
import { householdId } from "../household"
import SlideModal from "../components/SlideModal"
import ConfirmModal from "../components/ConfirmModal"
import { CARD_PAYMENT_CATEGORY, cardSummary, dayLabel, formatCurrency, formatMoney, today } from "../money"

// Per-card settings, keyed by the card's last 4 digits: { "7083": { name, limit, cutoffDay, dueDay, startCRC, startUSD } }.
const settingsRef = doc(db, "households", householdId, "settings", "cards")

export default function Cards({ cardCharges = [], expenses = [], categories = [] }) {
  const [settings, setSettings] = useState({})
  const [editing, setEditing] = useState(null)
  const [paying, setPaying] = useState(null)
  const [editingCharge, setEditingCharge] = useState(null)

  useEffect(() => onSnapshot(settingsRef, (snapshot) => setSettings(snapshot.data() || {})), [])

  // A card exists as soon as it has a charge, a payment or settings.
  const cards = [
    ...new Set([
      ...cardCharges.map((c) => c.card),
      ...expenses.map((e) => e.cardPayment?.card),
      ...Object.keys(settings),
    ]),
  ].filter(Boolean).sort()

  return (
    <div style={containerStyle}>
      <h2 style={pageTitle}>Credit cards</h2>

      {cards.length === 0 && (
        <p style={emptyText}>
          No cards yet. A card appears here when the bank email import finds a purchase on a card
          that is not in your debit card list (Settings → Bank import).
        </p>
      )}

      {cards.map((card) => (
        <CardView
          key={card}
          card={card}
          settings={settings[card] || {}}
          charges={cardCharges.filter((c) => c.card === card)}
          expenses={expenses}
          onEdit={() => setEditing(card)}
          onPay={() => setPaying(card)}
          onChargeClick={setEditingCharge}
        />
      ))}

      {editingCharge && (
        <SlideModal onClose={() => setEditingCharge(null)}>
          <ChargeForm charge={editingCharge} categories={categories} onClose={() => setEditingCharge(null)} />
        </SlideModal>
      )}

      {editing && (
        <SlideModal onClose={() => setEditing(null)}>
          <CardSettingsForm card={editing} settings={settings[editing] || {}} onClose={() => setEditing(null)} />
        </SlideModal>
      )}

      {paying && (
        <SlideModal onClose={() => setPaying(null)}>
          <PayForm card={paying} name={cardName(paying, settings[paying])} onClose={() => setPaying(null)} />
        </SlideModal>
      )}
    </div>
  )
}

const cardName = (card, settings) => settings?.name || `Card •• ${card}`

function CardView({ card, settings, charges, expenses, onEdit, onPay, onChargeClick }) {
  const s = cardSummary(card, charges, expenses, settings)
  const both = (pair) =>
    [pair.CRC !== 0 || pair.USD === 0 ? formatCurrency(pair.CRC, "CRC") : null, pair.USD !== 0 ? formatCurrency(pair.USD, "USD") : null]
      .filter(Boolean)
      .join(" + ")

  const activity = [
    ...charges.map((c) => ({ id: c.id, date: c.date, name: c.name, meta: c.category || "No category", amount: c.amount, currency: c.currency, charge: c })),
    ...expenses
      .filter((e) => e.cardPayment?.card === card)
      .map((e) => ({ id: e.id, date: e.date, name: e.name, meta: "Payment", amount: -e.cardPayment.amount, currency: e.cardPayment.currency })),
  ].sort((a, b) => b.date.localeCompare(a.date))

  const missingSetup = !settings.cutoffDay || !settings.dueDay

  return (
    <section style={sectionStyle} aria-label={cardName(card, settings)}>
      <div style={heroCard}>
        <div style={heroTop}>
          <span style={heroName}>
            <FiCreditCard aria-hidden="true" /> {cardName(card, settings)}
          </span>
          <button onClick={onEdit} style={heroIconButton} aria-label={`Edit ${cardName(card, settings)}`} title="Edit card">
            <FiEdit2 />
          </button>
        </div>
        <p style={heroLabel}>Current balance</p>
        <p style={heroAmount}>{both(s.balance)}</p>
        {s.available !== null && <p style={heroHint}>Available: {formatMoney(s.available)} of {formatMoney(settings.limit)} (colones only)</p>}
      </div>

      {missingSetup ? (
        <button onClick={onEdit} style={setupButton}>
          Add the cut-off day and payment day to see what to pay and when →
        </button>
      ) : (
        <div style={tileGrid}>
          <Tile
            label={s.upcoming ? "Charged so far" : "To pay (no interest)"}
            value={both(s.statement)}
            hint={s.upcoming ? `Next cut-off ${dayLabel(s.cutoff)}` : `Cut-off ${dayLabel(s.cutoff)}`}
          />
          <Tile
            label="Payment due"
            value={dayLabel(s.due)}
            hint={s.daysToDue < 0 ? `${-s.daysToDue} days ago` : s.daysToDue === 0 ? "Today" : `In ${s.daysToDue} days`}
            warn={s.daysToDue <= 3}
          />
        </div>
      )}

      <button onClick={onPay} style={payButton}>
        Pay card
      </button>

      <h3 style={sectionTitle}>Activity</h3>
      {activity.length === 0 ? (
        <p style={emptyText}>No charges yet.</p>
      ) : (
        activity.map((row) => {
          const content = (
            <>
              <div style={{ minWidth: 0 }}>
                <div style={listName}>{row.name}</div>
                <div style={listMeta}>
                  {dayLabel(row.date)} · {row.meta}
                </div>
              </div>
              <strong style={{ whiteSpace: "nowrap", color: row.amount < 0 ? "var(--income)" : "var(--text)" }}>
                {formatCurrency(row.amount, row.currency)}
              </strong>
            </>
          )
          // Charges open the editor (category / delete); payments are edited in History like any expense.
          return row.charge ? (
            <button key={row.id} onClick={() => onChargeClick(row.charge)} style={{ ...listRow, ...rowButton }}
              aria-label={`Edit charge ${row.name}`}>
              {content}
            </button>
          ) : (
            <div key={row.id} style={listRow}>{content}</div>
          )
        })
      )}
    </section>
  )
}

function Tile({ label, value, hint, warn }) {
  return (
    <div style={tileStyle}>
      <div style={tileLabel}>{label}</div>
      <div style={{ ...tileValue, color: warn ? "var(--expense)" : "var(--text)" }}>{value}</div>
      <div style={tileHint}>{hint}</div>
    </div>
  )
}

function CardSettingsForm({ card, settings, onClose }) {
  const [form, setForm] = useState({
    name: settings.name || "",
    limit: settings.limit ?? "",
    cutoffDay: settings.cutoffDay ?? "",
    dueDay: settings.dueDay ?? "",
    startCRC: settings.startCRC ?? "",
    startUSD: settings.startUSD ?? "",
  })
  const [error, setError] = useState("")
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value })
  const number = (v) => (v === "" ? null : Number(v))

  const save = (e) => {
    e.preventDefault()
    const days = [form.cutoffDay, form.dueDay].filter((d) => d !== "")
    if (days.some((d) => !Number.isInteger(Number(d)) || d < 1 || d > 31)) return setError("Days must be between 1 and 31.")
    saveInBackground(
      setDoc(
        settingsRef,
        {
          [card]: {
            name: form.name.trim(),
            limit: number(form.limit),
            cutoffDay: number(form.cutoffDay),
            dueDay: number(form.dueDay),
            startCRC: number(form.startCRC) || 0,
            startUSD: number(form.startUSD) || 0,
          },
        },
        { merge: true }
      ),
      "card settings"
    )
    onClose()
  }

  return (
    <form onSubmit={save} style={formStyle} noValidate>
      <h2 style={{ margin: 0 }}>Card •• {card}</h2>
      <label style={fieldLabel}>
        Name
        <input value={form.name} onChange={set("name")} placeholder={`Card •• ${card}`} />
      </label>
      <label style={fieldLabel}>
        Credit limit (₡)
        <input type="number" inputMode="decimal" value={form.limit} onChange={set("limit")} />
      </label>
      <div style={twoColumns}>
        <label style={fieldLabel}>
          Cut-off day (fecha de corte)
          <input type="number" inputMode="numeric" min="1" max="31" value={form.cutoffDay} onChange={set("cutoffDay")} />
        </label>
        <label style={fieldLabel}>
          Payment day (fecha límite)
          <input type="number" inputMode="numeric" min="1" max="31" value={form.dueDay} onChange={set("dueDay")} />
        </label>
      </div>
      <p style={formHint}>
        Balance owed before the first charge recorded here (from your statement), so the balance
        matches the bank app.
      </p>
      <div style={twoColumns}>
        <label style={fieldLabel}>
          Starting balance ₡
          <input type="number" inputMode="decimal" value={form.startCRC} onChange={set("startCRC")} />
        </label>
        <label style={fieldLabel}>
          Starting balance $
          <input type="number" inputMode="decimal" value={form.startUSD} onChange={set("startUSD")} />
        </label>
      </div>
      {error && <p style={errorText} role="alert">{error}</p>}
      <div style={formButtons}>
        <button type="button" onClick={onClose} style={secondaryButton}>Cancel</button>
        <button type="submit" style={payButton}>Save</button>
      </div>
    </form>
  )
}

function ChargeForm({ charge, categories, onClose }) {
  const [category, setCategory] = useState(charge.category || "")
  const [confirmDelete, setConfirmDelete] = useState(false)
  const ref = doc(db, "households", householdId, "cardCharges", charge.id)
  const options = categories.filter((c) => (c.type || "expense") === "expense" && c.name !== CARD_PAYMENT_CATEGORY)

  const save = (e) => {
    e.preventDefault()
    saveInBackground(updateDoc(ref, { category }), "charge category")
    onClose()
  }

  return (
    <form onSubmit={save} style={formStyle} noValidate>
      <h2 style={{ margin: 0 }}>{charge.name}</h2>
      <p style={formHint}>
        {dayLabel(charge.date)} · {formatCurrency(charge.amount, charge.currency)}
        {charge.bankDescriptor ? ` · ${charge.bankDescriptor}` : ""}
      </p>
      <label style={fieldLabel}>
        Category
        <select value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">No category</option>
          {/* Keeps the current category visible even if it is not offered any more. */}
          {category && !options.some((c) => c.name === category) && <option value={category}>{category}</option>}
          {options.map((c) => (
            <option key={c.id} value={c.name}>{c.name}</option>
          ))}
        </select>
      </label>
      <p style={formHint}>"{CARD_PAYMENT_CATEGORY}" is only for payments, so it is not offered here.</p>
      <div style={formButtons}>
        <button type="button" onClick={() => setConfirmDelete(true)} style={{ ...secondaryButton, color: "var(--expense)" }}>
          Delete charge
        </button>
        <button type="submit" style={payButton}>Save</button>
      </div>
      {confirmDelete && (
        <ConfirmModal
          title="Delete this charge?"
          message={`${charge.name} (${formatCurrency(charge.amount, charge.currency)}) will be removed from the card.`}
          onConfirm={() => {
            saveInBackground(deleteDoc(ref), "charge delete")
            onClose()
          }}
          onCancel={() => setConfirmDelete(false)}
        />
      )}
    </form>
  )
}

// A card payment is an expense in CARD_PAYMENT_CATEGORY (colones leaving your account) that also
// lowers the card's balance in the currency it paid.
function PayForm({ card, name, onClose }) {
  const [currency, setCurrency] = useState("CRC")
  const [colones, setColones] = useState("")
  const [dollars, setDollars] = useState("")
  const [date, setDate] = useState(today())
  const [error, setError] = useState("")

  const save = (e) => {
    e.preventDefault()
    const crc = Number(colones)
    const usd = Number(dollars)
    if (!(crc > 0) || (currency === "USD" && !(usd > 0)) || !date) return setError("Fill in the amounts and the date.")
    const label = `Pago tarjeta ${card}${currency === "USD" ? ` ($${usd})` : ""}`
    saveInBackground(
      addDoc(collection(db, "households", householdId, "expenses"), {
        transactionMode: "detailed",
        type: "expense",
        name: label,
        date,
        items: [{ name: label, amount: crc, category: CARD_PAYMENT_CATEGORY }],
        amount: crc,
        category: null,
        savingGoalId: null,
        savingGoalName: null,
        needsReview: false,
        cardPayment: { card, currency, amount: currency === "USD" ? usd : crc },
        createdAt: Date.now(),
      }),
      "card payment"
    )
    onClose()
  }

  return (
    <form onSubmit={save} style={formStyle} noValidate>
      <h2 style={{ margin: 0 }}>Pay {name}</h2>
      <div style={toggleRow} role="group" aria-label="Which balance">
        {["CRC", "USD"].map((c) => (
          <button key={c} type="button" onClick={() => setCurrency(c)} aria-pressed={currency === c}
            style={currency === c ? toggleActive : toggleButton}>
            {c === "CRC" ? "Colones balance" : "Dollar balance"}
          </button>
        ))}
      </div>
      {currency === "USD" && (
        <label style={fieldLabel}>
          Dollars paid on the card
          <input type="number" inputMode="decimal" value={dollars} onChange={(e) => setDollars(e.target.value)} />
        </label>
      )}
      <label style={fieldLabel}>
        {currency === "USD" ? "Colones taken from your account" : "Amount paid (₡)"}
        <input type="number" inputMode="decimal" value={colones} onChange={(e) => setColones(e.target.value)} />
      </label>
      <label style={fieldLabel}>
        Date
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      <p style={formHint}>Saved as an expense in "{CARD_PAYMENT_CATEGORY}".</p>
      {error && <p style={errorText} role="alert">{error}</p>}
      <div style={formButtons}>
        <button type="button" onClick={onClose} style={secondaryButton}>Cancel</button>
        <button type="submit" style={payButton}>Save payment</button>
      </div>
    </form>
  )
}

/* ---------- STYLES ---------- */

const containerStyle = { padding: "clamp(12px, 4vw, 24px)", width: "100%", maxWidth: 760, margin: "0 auto", color: "var(--text)" }
const pageTitle = { margin: "0 0 16px", fontSize: 24 }
const sectionStyle = { background: "var(--card)", border: "1px solid var(--border)", borderRadius: 16, padding: 16, marginBottom: 20, boxShadow: "var(--shadow)", display: "flex", flexDirection: "column", gap: 12 }
const heroCard = { background: "var(--hero-bg)", color: "white", borderRadius: 14, padding: 18 }
const heroTop = { display: "flex", justifyContent: "space-between", alignItems: "center" }
const heroName = { display: "flex", alignItems: "center", gap: 8, fontWeight: 600 }
const heroIconButton = { width: 36, height: 36, padding: 0, display: "grid", placeItems: "center", border: "none", borderRadius: "50%", background: "rgba(255,255,255,0.18)", color: "white", cursor: "pointer" }
const heroLabel = { margin: "14px 0 2px", fontSize: 13, opacity: 0.85 }
const heroAmount = { margin: 0, fontSize: 28, fontWeight: 700 }
const heroHint = { margin: "6px 0 0", fontSize: 13, opacity: 0.85 }
const tileGrid = { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }
const tileStyle = { border: "1px solid var(--border)", borderRadius: 12, padding: 12 }
const tileLabel = { fontSize: 13, color: "var(--text-secondary)" }
const tileValue = { fontSize: 17, fontWeight: 700, margin: "4px 0 2px" }
const tileHint = { fontSize: 12, color: "var(--text-secondary)" }
const setupButton = { textAlign: "left", padding: 12, borderRadius: 12, border: "1px dashed var(--primary)", background: "var(--primary-soft)", color: "var(--primary)", cursor: "pointer", fontSize: 14 }
const payButton = { padding: "12px 16px", borderRadius: 12, border: "none", background: "var(--primary)", color: "white", fontWeight: 600, fontSize: 15, cursor: "pointer" }
const secondaryButton = { padding: "12px 16px", borderRadius: 12, border: "1px solid var(--border)", background: "transparent", color: "var(--text)", fontSize: 15, cursor: "pointer" }
const sectionTitle = { margin: "8px 0 0", fontSize: 16 }
const rowButton = { width: "100%", background: "none", border: "none", borderBottom: "1px solid var(--border)", borderRadius: 0, color: "inherit", textAlign: "left", font: "inherit", cursor: "pointer" }
const listRow = { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, padding: "10px 0", borderBottom: "1px solid var(--border)" }
const listName = { fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }
const listMeta = { fontSize: 13, color: "var(--text-secondary)" }
const emptyText = { color: "var(--text-secondary)", fontSize: 14, margin: "4px 0" }
const formStyle = { display: "flex", flexDirection: "column", gap: 14, overflowY: "auto", maxHeight: "80vh" }
const fieldLabel = { display: "flex", flexDirection: "column", gap: 6, fontSize: 14, fontWeight: 500 }
const twoColumns = { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }
const formHint = { margin: 0, fontSize: 13, color: "var(--text-secondary)" }
const formButtons = { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }
const errorText = { margin: 0, color: "var(--expense)", fontSize: 14 }
const toggleRow = { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }
const toggleButton = { padding: 10, borderRadius: 10, border: "1px solid var(--border)", background: "var(--card)", color: "var(--text)", cursor: "pointer" }
const toggleActive = { ...toggleButton, border: "1px solid var(--primary)", background: "var(--primary)", color: "white", fontWeight: 600 }
