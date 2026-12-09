# SpendWise — Smart Money Management for Students

**SpendWise** is a student-focused personal finance and expense-management web application built with **HTML5, CSS3, ES6+ JavaScript, Chart.js, Firebase Authentication, and Cloud Firestore**. It helps college students track daily pocket money, manage monthly budgets, visualize spending habits, set savings goals, automate recurring expenses, and export clean financial reports.

---

## 1. Problem Statement

College students often receive fixed monthly pocket money or allowances and spend across many small daily categories—canteen food, metro/auto travel, stationery, mobile recharge, and hostel essentials. Without structured tracking, students frequently lose visibility into their cash flow and run short on funds before month-end.

## 2. Objectives

- Provide an intuitive, fast expense tracker tailored to Indian college students (`₹` currency and Indian `en-IN` number formatting).
- Enforce per-user data isolation and globally unique `@username` handles using Firebase Auth and Firestore transactions.
- Offer visual spending analytics (Chart.js), budget warnings (50% / 80% / 100% / over-budget), and a transparent 100-point Budget Health Score.
- Support both **Firebase Cloud Mode** and an immediately usable **Local Demo Mode** (`localStorage`) without requiring cloud keys on first run.

## 3. Technology Stack

- **Frontend:** HTML5, CSS3 (custom dark-navy/charcoal + teal & yellow fintech theme), Vanilla JavaScript (ES6+ Modules)
- **Visualizations & Icons:** Chart.js 4, Lucide Icons
- **Backend & Database:** Firebase Authentication, Cloud Firestore, Firestore Security Rules
- **Offline / Demo Persistence:** Browser `localStorage` (partitioned per user ID)

## 4. Key Features

1. **Landing Page (`index.html`):** Value proposition, dashboard preview, feature highlights, student benefits, and workflow overview.
2. **Authentication & Unique Usernames (`login.html`):**
   - Email/password signup and login, forgot password, and protected dashboard routes.
   - Normalized lowercase `@username` (3–20 alphanumeric + underscore characters) reserved atomically via Firestore transactions (`usernames/{normalizedUsername}`) with rollback cleanup if reservation fails.
   - Local Demo Mode with separate local profiles (`@aarav_demo`, plus user-created local profiles).
3. **Dashboard Overview (`dashboard.html`):** Live KPI cards (Available Balance, Monthly Budget, Total Spent, Remaining Budget, Total Expenses), progress bar & threshold warnings, recent transactions, category breakdown, Budget Health Score, and rule-based Smart Spending Tips.
4. **Full Expense CRUD:** Add, edit, delete (with confirmation dialog), search, filter by category/month/exact date, and sort by date or amount.
5. **Monthly Budget & Chart.js Analytics:** Per-month budgets, Doughnut chart (by category), 6-month Bar comparison, Daily Line trend, and empty states.
6. **Budget Health Score (100 pts):** Spending pace (50) + Budget left (20) + Category balance (15) + Savings habit (15).
7. **Savings Goals & Recurring Expenses:** Goal progress tracking with quick contributions; weekly/monthly recurring rules with duplicate-safe `occurrenceKey` processing.
8. **Reminders & Browser Notifications:** Alerts for 80%/100% budget, upcoming recurring rules, goal deadlines, and missing daily logs, plus optional `Notification` API support.
9. **Monthly Reports & Exports:** Monthly comparison, top expenses, CSV export (UTF-8 BOM for Excel `₹`), JSON export, and Print / Save as PDF.
10. **SpendWise Assistant:** Modular rule-based financial Q&A grounded strictly in the logged-in user's actual numbers.
11. **Profile & Settings:** Edit profile, safe username change (reserves new username before releasing old), sample data toggle, JSON export, and account deletion.

## 5. Architecture & Project Structure

```text
SpendWise/
├── index.html              # Public landing page
├── login.html              # Login, Signup & Local Demo switcher
├── dashboard.html          # Protected single-page dashboard workspace
├── firestore.rules         # Cloud Firestore security rules
├── README.md               # Project documentation
├── VIVA_NOTES.md           # BTech CSE viva preparation notes
├── .gitignore
├── assets/
│   ├── icons/logo.svg      # SpendWise vector logo & favicon
│   └── images/
├── css/
│   ├── style.css           # Core design system, landing & auth styles
│   ├── dashboard.css       # Dashboard layout, tables, charts, print CSS
│   └── responsive.css      # Tablet & mobile breakpoints
└── js/
    ├── firebase-config.js  # Firebase Web App config placeholders
    ├── firebase-init.js    # Lazy Firebase v10 modular SDK loader
    ├── utils.js            # ₹ formatting, dates, modals, toasts, XSS escaping
    ├── username.js         # Username validation & Firestore transaction reservation
    ├── storage.js          # Dual storage abstraction (Firestore + localStorage)
    ├── auth.js             # Auth flows, route guard, demo profiles & cleanup
    ├── expenses.js         # Expense CRUD, search, filter & sort
    ├── budget.js           # Monthly budget calculations & threshold warnings
    ├── analytics.js        # Chart.js charts, Health Score & Smart Tips
    ├── goals.js            # Savings goals CRUD
    ├── recurring.js        # Weekly/monthly recurring processor (duplicate-safe)
    ├── reminders.js        # Alert evaluation & browser Notifications
    ├── reports.js          # Monthly reports, CSV/JSON export & print
    ├── assistant.js        # Modular rule-based SpendWise Assistant
    ├── profile.js          # Profile management & safe username change
    └── app.js              # Main dashboard router & event controller
```

## 6. Firestore Database Structure

```text
users/{uid}
  ├── name
  ├── username
  ├── normalizedUsername
  ├── email
  ├── college
  ├── course
  ├── createdAt
  └── data/ (subcollection)
      ├── expenses   -> { items: [...] }
      ├── budget     -> { defaultMonthlyLimit, monthlyBudgets: { "YYYY-MM": number }, pocketMoneyBalance }
      ├── goals      -> { items: [...] }
      ├── recurring  -> { items: [...] }
      ├── profile    -> { ... }
      └── settings   -> { reminders: { ... } }

usernames/{normalizedUsername}
  ├── uid
  └── createdAt
```

## 7. How to Run Locally (Local Demo Mode)

ES6 modules require an HTTP server (do not open via `file://`). Run any of the following inside the `SpendWise/` folder:

**Using Python 3:**
```bash
python -m http.server 8080
```
**Using Node.js:**
```bash
npx serve -l 8080
```
**Using VS Code:** Install the **Live Server** extension, right-click `index.html`, and click **Open with Live Server**.

Then open `http://localhost:8080` in your browser.

## 8. How to Configure Firebase Cloud Mode

1. Go to [Firebase Console](https://console.firebase.google.com/) and create a new project.
2. Enable **Authentication → Sign-in method → Email/Password**.
3. Create a **Cloud Firestore** database.
4. Register a **Web App** in Project Settings and copy the `firebaseConfig` object into `js/firebase-config.js` (replacing the `YOUR_*` placeholders).
5. Deploy or paste the rules from `firestore.rules` into **Firestore Database → Rules** and publish them.
6. Reload the app on `http://localhost:8080` — the mode badge automatically switches from **Local Demo Mode** to **Firebase Cloud Mode**.

> **Security Note:** Never store Firebase Admin SDK service-account private keys in frontend files. Client config keys are public identifiers protected by `firestore.rules`.

## 9. Screenshots

*(Add screenshots of your running app here before final submission: Landing Page, Login/Signup, Dashboard Overview, Analytics Charts, and Monthly Report Print View.)*

## 10. Testing Checklist

- Landing page loads with responsive navigation and preview.
- Signup rejects invalid usernames, mismatched passwords, and duplicate usernames (case-insensitive).
- Dashboard redirects to `login.html` when not authenticated.
- Adding, editing, and deleting expenses updates KPI cards, progress bar, Health Score, and charts immediately.
- Refreshing the browser preserves persisted data.
- Monthly picker isolates budgets and expenses per month.
- Recurring rules auto-log once per due date without duplicates.
- CSV export, JSON export, and Print/PDF work cleanly.

## 11. Future Scope

- Optional Gemini / LLM backend proxy for conversational insights inside `js/assistant.js`.
- Receipt OCR upload using Firebase Storage + Cloud Functions.
- Shared hostel / roommate split-expense groups.
- UPI SMS / bank statement CSV import parser.
