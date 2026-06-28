# AutoServis Pro — Web-Based Workshop Management System

> **Bachelor's Thesis Project**  
> Kerem Mert Orhan | Student No: 97337  
> WSB Merito University · Software Development  
> Supervisor: dr Przemysław Żarnecki

---

## 📋 Project Overview

AutoServis Pro is a web-based management system designed for small automotive service workshops. The system digitalizes core business operations including customer management, vehicle tracking, service order handling, and invoice generation — replacing manual, paper-based workflows with a centralized digital platform.

This project is developed as part of a Bachelor's thesis titled:  
**"Design and Implementation of a Web-Based Management System for a Small Business"**

---

## ✨ Features

- 🔐 **Authentication** — Role-based login system (Administrator / Staff)
- 📊 **Dashboard** — Real-time overview of daily operations and revenue statistics
- 👤 **Customer Management** — Register and manage customer profiles with search functionality
- 🚗 **Vehicle Management** — Track vehicles linked to customers with full service history
- 🔧 **Service Orders** — Create and track repair/maintenance jobs with status updates (Waiting → In Progress → Completed)
- 💰 **Invoice Management** — Generate and manage service invoices with payment status tracking

---

## 🛠️ Technology Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 16 (React), TypeScript |
| Styling | Tailwind CSS, Custom CSS |
| Backend | Next.js API Routes |
| Icons | Lucide React |
| Runtime | Node.js |

---

## 🚀 Getting Started

### Prerequisites
- [Node.js](https://nodejs.org/) (version 18 or higher)
- npm (comes with Node.js)

### Installation & Running

```bash
# 1. Clone the repository
git clone https://github.com/YOUR_USERNAME/auto-servis.git

# 2. Navigate to the project folder
cd auto-servis

# 3. Install dependencies
npm install

# 4. Start the development server
npm run dev

# 5. Open in browser
# http://localhost:3000
```

### Demo Login Credentials

| Role | Username | Password |
|---|---|---|
| Administrator | `admin` | `admin123` |
| Staff | `staff` | `staff123` |

---

## 📁 Project Structure

```
src/
├── app/
│   ├── (dashboard)/
│   │   ├── dashboard/     # Main dashboard page
│   │   ├── customers/     # Customer management
│   │   ├── vehicles/      # Vehicle management
│   │   ├── services/      # Service orders
│   │   └── invoices/      # Invoice management
│   ├── globals.css        # Global styles
│   ├── layout.tsx         # Root layout
│   └── page.tsx           # Login page
├── components/
│   └── Sidebar.tsx        # Navigation sidebar
└── lib/
    └── mockData.ts        # Application data layer
```

---

## 📌 Current Status

This is a **rough draft / first version** submitted for the first semester thesis evaluation.

**Implemented:**
- ✅ UI layout and navigation
- ✅ Dashboard with statistics
- ✅ Customer list with search
- ✅ Vehicle list with search and filtering
- ✅ Service orders with status filtering
- ✅ Invoice overview

**Planned for next semester:**
- [ ] Real database integration (PostgreSQL)
- [ ] Functional forms (add/edit/delete operations)
- [ ] Service status update workflow
- [ ] Invoice PDF generation
- [ ] User management panel
- [ ] Deployment to production

---

## 📄 Thesis Documentation

The first chapter of the thesis (Introduction, Problem Statement, Objectives, Scope) is included in the `/docs` folder.

---

*Last updated: June 2026*
