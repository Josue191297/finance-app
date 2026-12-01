import { useEffect, useState } from "react"
import { FiPlus, FiTrash2 } from "react-icons/fi"
import { arrayRemove, arrayUnion, doc, onSnapshot, setDoc } from "firebase/firestore"
import { db, saveInBackground } from "../firebase"
import { householdId } from "../household"

// The bank email import (bank-email-import/Code.js) reads this list: purchases on these
// cards are expenses, purchases on any other card are credit card charges.
const settingsRef = doc(db, "households", householdId, "settings", "bankImport")

export default function DebitCardsManager() {
  const [cards, setCards] = useState([])
  const [newCard, setNewCard] = useState("")

  useEffect(
    () => onSnapshot(settingsRef, (snapshot) => setCards(snapshot.data()?.debitCards || [])),
    []
  )

  const valid = /^\d{4}$/.test(newCard)

  const save = (change) =>
    saveInBackground(setDoc(settingsRef, { debitCards: change }, { merge: true }), "debit cards")

  const addCard = () => {
    if (!valid) return
    save(arrayUnion(newCard))
    setNewCard("")
  }

  return (
    <div style={containerStyle}>
      <h2 style={{ marginTop: 0, marginBottom: 8 }}>Bank import</h2>
      <p style={descriptionStyle}>
        Last 4 digits of your debit cards. Purchases on these cards are saved as expenses; purchases
        on any other card are saved as credit card charges. Add the new card here when the bank
        replaces yours.
      </p>

      <div style={addRowStyle}>
        <input
          value={newCard}
          onChange={(e) => setNewCard(e.target.value.replace(/\D/g, "").slice(0, 4))}
          onKeyDown={(e) => e.key === "Enter" && addCard()}
          inputMode="numeric"
          placeholder="Last 4 digits, e.g. 1234"
          aria-label="Debit card last 4 digits"
          style={inputStyle}
        />
        <button
          onClick={addCard}
          disabled={!valid}
          style={{ ...addButtonStyle, opacity: valid ? 1 : 0.5 }}
          aria-label="Add debit card"
        >
          <FiPlus />
        </button>
      </div>

      <div style={listStyle}>
        {cards.length === 0 ? (
          <p style={emptyStyle}>
            No debit cards yet. The bank import stops until you add one, so debit purchases are
            never filed as credit card charges.
          </p>
        ) : (
          cards.map((card) => (
            <div key={card} style={rowStyle}>
              <span>Debit card •••• {card}</span>
              <button
                onClick={() => save(arrayRemove(card))}
                style={iconBtn}
                aria-label={`Remove debit card ending in ${card}`}
                title="Remove"
              >
                <FiTrash2 />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  )
}

const containerStyle = { padding: 24, background: "var(--card)", color: "var(--text)", borderRadius: 16 }
const descriptionStyle = { margin: "0 0 18px", color: "var(--text-secondary)", fontSize: 14 }
const addRowStyle = { display: "flex", gap: 10, marginBottom: 16 }
const inputStyle = { padding: "10px 12px", borderRadius: 10, border: "1px solid var(--border)", background: "var(--card)", color: "var(--text)", flex: 1, minWidth: 0 }
const addButtonStyle = { width: 42, height: 42, borderRadius: 10, border: "none", background: "var(--primary)", color: "white", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }
const listStyle = { display: "flex", flexDirection: "column", gap: 8 }
const rowStyle = { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "8px 10px 8px 14px", borderRadius: 12, border: "1px solid var(--border)" }
const iconBtn = { width: 32, height: 32, background: "transparent", border: "none", cursor: "pointer", color: "var(--expense)", display: "flex", alignItems: "center", justifyContent: "center" }
const emptyStyle = { color: "var(--text-secondary)", fontSize: 14, margin: "6px 0" }
