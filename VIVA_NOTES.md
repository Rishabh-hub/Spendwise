# SpendWise — Viva Voce Notes (BTech 2nd-Year CSE)

This guide explains every technical decision in **SpendWise** in clear, beginner-friendly terms so you can confidently explain the project during your college viva.

---

## 1. Project Explanation (30-Second Elevator Pitch)
> "SpendWise is a student-focused personal finance and expense management web application built with HTML5, CSS3, Vanilla ES6+ JavaScript, Chart.js, and Firebase. It helps college students track daily pocket-money expenses in Indian Rupees, control monthly budgets with 50%/80%/100% warnings, visualize spending trends using Chart.js, monitor a 100-point Budget Health Score, manage savings goals and recurring bills, and export CSV/PDF reports."

## 2. Why This Project Was Selected
- **Real student problem:** College students manage fixed allowances across fragmented daily expenses (canteen, hostel, recharge, travel) and often overspend mid-month.
- **Strong software engineering concepts:** Demonstrates authentication, database design, atomic transactions, CRUD operations, client-side state management, data visualization, and security rules without hiding behind heavy frameworks.

## 3. Frontend Explanation
- **HTML5:** Semantic structure across three pages: `index.html` (landing), `login.html` (authentication), and `dashboard.html` (multi-view workspace).
- **CSS3:** Organized into `style.css` (design tokens/CSS variables, dark navy/teal/yellow theme), `dashboard.css` (sidebar, cards, charts, print media queries), and `responsive.css` (media queries for mobile/tablet/desktop).
- **Vanilla ES6+ JavaScript Modules:** Code is split by responsibility (`expenses.js`, `budget.js`, `analytics.js`, `goals.js`, `recurring.js`, `reminders.js`, `reports.js`, `assistant.js`, `profile.js`, `storage.js`, `auth.js`, `username.js`).
- **XSS Safety:** All user-entered strings are escaped with `escapeHTML()` before rendering into HTML.

## 4. Authentication Explanation
- Uses **Firebase Authentication (Email & Password)** in Cloud Mode, and a clearly labelled **Local Demo Mode** using `localStorage` (with SHA-256 hashed passwords via Web Crypto API) when Firebase is not configured.
- **Protected Routes:** `dashboard.html` calls `requireAuth()` on startup. If no user is signed in, `window.location.replace('login.html')` redirects immediately.
- **Forgot Password:** Uses Firebase's `sendPasswordResetEmail()`.

## 5. Firestore Explanation
Cloud Firestore is a NoSQL document database organized into **collections** and **documents**:
- `users/{uid}` stores root user profile metadata (`name`, `username`, `normalizedUsername`, `email`, `college`, `course`).
- `users/{uid}/data/{slice}` stores modular slices (`expenses`, `budget`, `goals`, `recurring`, `profile`, `settings`) so each user's data is cleanly separated.
- **Security Rules (`firestore.rules`):** Ensure `request.auth.uid == uid` so one student can never read or modify another student's financial records.

## 6. Unique Username Implementation (Key Viva Question!)
- **Validation:** Must be 3–20 characters, containing only letters, numbers, and underscores (`^[a-zA-Z0-9_]{3,20}$`).
- **Case-insensitivity:** Before checking or storing, usernames are normalized to lowercase (`trim().toLowerCase()`), so `Aarav_01` and `aarav_01` map to the exact same key `aarav_01`.
- **Why a separate `usernames/{normalizedUsername}` collection?** In Firestore, querying `users` for a username would require exposing read access to other users' private documents. Instead, `usernames/{normalizedUsername}` holds only `{ uid, createdAt }`, allowing safe `get` availability checks without leaking emails or expenses (`allow list: if false;` also prevents scraping all usernames).
- **Atomic Reservation (`runTransaction`):** During signup, `reserveUsernameTransaction()` runs inside a Firestore transaction:
  1. Reads `usernames/{normalizedUsername}`
  2. Fails immediately if it already exists
  3. Writes both `usernames/{normalizedUsername}` and `users/{uid}` atomically.
  - **Rollback/Cleanup:** If Firebase Auth succeeds in creating the account, but the Firestore username transaction fails (e.g., race condition where two users clicked Sign Up at the exact same millisecond), the `catch` block calls `deleteUser()` on the newly created Auth user so no broken account is left behind.

## 7. CRUD Operations
- **Create:** Add expense, budget, savings goal, or recurring rule with input validation.
- **Read:** Load slices on login, plus search, category/month/date filtering, and sorting.
- **Update:** Edit existing expenses, goals, recurring rules, monthly budgets, and profile fields.
- **Delete:** Delete expenses, goals, recurring rules, or the entire account—always protected by a confirmation dialog modal.

## 8. LocalStorage vs Cloud Firestore
| Aspect | LocalStorage (Demo Mode) | Cloud Firestore (Cloud Mode) |
|---|---|---|
| Where data lives | User's current browser only | Google Cloud servers |
| Cross-device sync | No | Yes, real-time across devices |
| Global username uniqueness | Local browser profiles only | Enforced globally via transactions |
| Setup required | Zero configuration | Firebase project & security rules |

## 9. Chart.js Explanation
SpendWise uses **Chart.js v4** on `<canvas>` elements inside `js/analytics.js`:
1. **Doughnut Chart:** Visualizes percentage share across categories (Food, Transport, Education, etc.).
2. **Bar Chart:** Compares actual spending vs budget across the last 6 months.
3. **Line Chart:** Plots daily spending spikes across the selected month.
Before re-rendering a chart (e.g., after adding an expense), the old `Chart` instance is destroyed via `.destroy()` to prevent canvas memory leaks or overlapping tooltips.

## 10. Budget Health Score Formula (Total = 100 Points)
| Component | Max Points | How It Is Calculated |
|---|---:|---|
| **Spending Pace** | 50 | Compares `% of budget spent` vs `% of month elapsed`. Staying within pace gives 50; spending faster reduces points proportionally. |
| **Budget Left** | 20 | `round((remainingBudget / monthlyBudget) * 20)`, clamped `0–20`. |
| **Category Balance** | 15 | Checks if one category dominates: `<=35%` gets 15, `<=50%` gets 11, `<=70%` gets 7, `>70%` gets 3. |
| **Savings Habit** | 15 | +7 for having at least one savings goal, +5 for having positive saved money, +3 for positive remaining monthly budget. |

- **80–100:** Excellent | **60–79:** Good | **40–59:** Needs Attention | **Below 40:** At Risk.

## 11. Honest Limitations
- No direct bank/UPI API auto-sync (student enters expenses manually or via recurring rules).
- Local Demo Mode cannot enforce global username uniqueness across different devices (requires Firebase Cloud Mode).
- SpendWise Assistant is a deterministic rule-based engine (not a generative LLM), which guarantees zero hallucinated numbers but only understands financial intents and keywords.

## 12. Common Examiner Questions & Answers

**Q1: Why did you choose Vanilla JavaScript instead of React or Angular?**  
*A:* Vanilla ES6+ modules keep the project lightweight with zero build tools (`node_modules` not required), making every line of DOM manipulation, state synchronization, and Firebase integration transparent and easy to debug.

**Q2: How do you prevent two users from taking the same username at the exact same time?**  
*A:* Even if two users pass the frontend availability check simultaneously, `reserveUsernameTransaction()` uses Firestore's `runTransaction()`. Firestore guarantees only one transaction commits `usernames/{normalizedUsername}`; the second fails, and we clean up its Firebase Auth user.

**Q3: How do you prevent duplicate transactions for recurring expenses?**  
*A:* Each generated recurring expense stores a deterministic `occurrenceKey` (`"<ruleId>_<dueDate>"`). Before creating an expense, `processDueRecurringRules()` checks whether that `occurrenceKey` already exists in `expenses`, and advances `nextDueDate`.

**Q4: Is your Smart Spending Tips or Assistant using Machine Learning?**  
*A:* No. Both use transparent, rule-based algorithms (thresholds, ratios, and keyword/regex matching) computed directly from the user's real expenses and budget. This avoids fabricated data and can easily be extended with an AI API later.

**Q5: How do you secure user data in Firebase?**  
*A:* Through `firestore.rules`, which check `request.auth != null && request.auth.uid == uid` on all user documents and subcollections, disallow overwriting existing username docs, and block `list` queries on `/usernames` so private records cannot be enumerated.
