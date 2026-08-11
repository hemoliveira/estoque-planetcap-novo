# Multi-Store Inventory & Financial Management System

A high-performance, serverless multi-store inventory and financial management web application built with **Node.js**, **Express**, **PostgreSQL (Neon)**, and **Vanilla JavaScript**. 

Designed for retail multi-branch environments, this application provides real-time stock control, daily sales logs with multi-payment method tracking, stock audits, defect management, and detailed analytical financial reports.

---

## 🌟 Key Features

### 🏬 Multi-Store & Access Control
- **Granular Permissions**: Role-based access control (`ADMINISTRADOR` and `LOJA`).
- **Store Segregation**: Restrict store operators to specific store branches while allowing administrators global oversight.
- **Access Audit Logging**: Automatic IP and timestamp tracking for login attempts and user sessions.

### 📦 Inventory & Stock Control
- **Product Catalog**: Manage SKU/code, description, cost price, selling price, categories, suppliers, and active status.
- **Multi-Location Stock**: Track inventory levels independently per store.
- **Stock Entries (`entradas`)**: Log incoming inventory batches from suppliers.
- **Damaged & Lost Items (`danificados`)**: Track inventory losses, defects, and damage logs per store.
- **Physical Stock Audits (`contagens`)**: Conduct stock reconciliations and variance reporting.
- **Product Exchanges (`trocas`)**: Record customer item exchanges with incoming and outgoing product links.

### 💰 Financial & Sales Movements (`movimento`)
- **Daily Financial Logs**: Track daily store revenues, expenses, and category subtotals.
- **Multi-Payment Breakdown**: Separate tracking for:
  - Credit & Debit Cards (Visa, Mastercard)
  - PIX / TED Instant Transfers & Bank Boletos
  - Cash Deposits & Cheques
- **Category Sales Subtotals**: Track revenue by department (Plans, Custom Creations, Tailoring/Costuras, Swimwear/Moda Praia).

### 📊 Comprehensive Reports & Analytics
- **Inventory Valuation**: Overall stock summary with total cost vs. potential sales value for admins.
- **Monthly Financial Summaries**: Per-store and consolidated monthly revenue dashboards.
- **Card Payment Reports**: Detailed breakdown of card terminal operations and electronic payments.
- **Web Analytics Integration**: Vercel Web Analytics tracking built-in.

---

## 🛠️ Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Frontend** | Vanilla JavaScript (ES6+), HTML5, Custom Vanilla CSS, Vercel Analytics |
| **Backend** | Node.js, Express.js (Vercel Serverless Functions architecture) |
| **Database** | PostgreSQL hosted on [Neon](https://neon.tech/) via `@neondatabase/serverless` |
| **Authentication** | Custom HMAC SHA-256 session token architecture with bcrypt password hashing |
| **Deployment** | [Vercel](https://vercel.com/) |

---

## 📁 Project Structure

```text
├── api/                   # Express backend API & Vercel Serverless entrypoint
│   ├── index.js           # Main Express router & endpoint handlers
│   └── _lib/              # Business logic modules
│       ├── auth.js        # Authentication & HMAC session token logic
│       ├── db.js          # Neon Database connection proxy
│       ├── movimento.js   # Sales & financial movement logic
│       ├── produto.js     # Product catalog operations
│       ├── relatorios.js  # Analytics & reporting engine
│       └── ...            # Category, Store, Supplier, Audit & helper modules
├── public/                # Frontend static assets & HTML views
│   ├── auth/              # Login & password reset pages
│   ├── produto/           # Product management views (list, edit, new)
│   ├── movimento/         # Financial movement views
│   ├── relatorio/         # Dashboard & report views
│   ├── estoque.css        # Core custom styling system
│   └── index.html         # Main dashboard interface
├── scripts/               # Utility scripts (database backup & schema helpers)
│   └── backup-db.ps1      # PowerShell script for automated pg_dump backups
├── schema.sql             # Full PostgreSQL schema definition
├── schema_update*.sql     # Sequential database update migrations
├── server.js              # Local development server simulating Vercel Serverless environment
├── vercel.json            # Vercel deployment routing & rewrites configuration
└── .env.example           # Environment variables template
```

---

## 🚀 Getting Started

### Prerequisites

- **Node.js** (v18.x or higher)
- **npm** or **yarn**
- **PostgreSQL Database** (recommended: [Neon Serverless PostgreSQL](https://neon.tech/))

---

### Installation & Local Setup

1. **Clone the repository:**
   ```bash
   git clone https://github.com/your-username/estoque-planetcap.git
   cd estoque-planetcap
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Configure Environment Variables:**
   Copy `.env.example` to create `.env` and `.env.local`:
   ```bash
   cp .env.example .env.local
   ```
   Edit `.env.local` with your Neon database connection string:
   ```env
   DATABASE_URL=postgresql://user:password@your-neon-hostname.aws.neon.tech/dbname?sslmode=require
   PORT=3000
   ```

4. **Initialize Database Schema:**
   Run the SQL scripts in your PostgreSQL database (e.g., via Neon SQL Editor or `psql`):
   - Execute `schema.sql` to create all tables, indexes, check constraints, and auto-update triggers.
   - Execute any sequential `schema_update*.sql` files if setting up an updated schema environment.

5. **Start Local Development Server:**
   ```bash
   npm run dev
   ```
   Access the application in your browser at:
   - **Frontend UI**: [http://localhost:3000/index.html](http://localhost:3000/index.html)
   - **API Base**: [http://localhost:3000/api](http://localhost:3000/api)

---

## 💾 Database Backups

The project includes an automated PowerShell backup script using `pg_dump`:

```bash
npm run backup
```
The script reads `DATABASE_URL` from `.env.local` and exports full, timestamped `.sql` database dumps into the `backups/` directory.

*(Note: If `pg_dump` is not in your system PATH, set `$env:PG_BIN_DIR="path/to/postgresql/bin"` before running).*

---

## 🌐 Deployment to Vercel

This application is ready for zero-config deployment on Vercel:

1. **Install Vercel CLI** (optional):
   ```bash
   npm install -g vercel
   ```

2. **Deploy to production:**
   ```bash
   vercel --prod
   ```

3. **Environment Variable Configuration on Vercel:**
   In your Vercel Project Settings, add `DATABASE_URL` under **Environment Variables**.

---

## 📄 License

This project is licensed under the [MIT License](LICENSE).
