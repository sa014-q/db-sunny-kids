# Sunny Kids

Sunny Kids is a web-based kindergarten management system developed as a database course project at AUCA.

The application is designed for a single kindergarten and provides a separate interface for each role: administrator, teacher, nurse, cook, accountant, and methodologist.

## Features

### Administrator
- Manage children, parents, groups, and enrollments.
- Manage employees, shifts, leaves, and payroll.
- Edit reference data: fee plans, services, benefits, dishes, products.
- View reports, the change log, and the archive of past academic years.

### Teacher
- Mark daily attendance and view the monthly sheet for their own group.
- View the group's children, schedule, and menu.

### Nurse
- Manage medical records, allergies, and vaccinations.

### Cook
- See how many children to cook for today.
- Manage the menu and dishes.
- View the weekly purchase plan by product category and delivery date.

### Accountant
- Manage invoices, payments, and debtors.
- View payroll and mark salaries as paid.

### Methodologist
- Manage the annual plan, class schedule, and activities.

The interface is available in Russian and English. Most tables can be exported to CSV.

## Technology Stack

**Frontend**
- HTML5
- CSS3
- JavaScript (Vanilla JS)

**Backend**
- Node.js
- Express
- mysql2

**Database**
- MySQL 8.0

## Project Structure

```text
db-sunny-kids/
├── kindergarten-app/
│   ├── public/
│   │   ├── css/
│   │   ├── fonts/
│   │   ├── js/
│   │   │   └── pages/
│   │   └── *.html
│   ├── .env.example
│   ├── package.json
│   ├── package-lock.json
│   └── server.js
├── kindergarten_db.sql
├── oracle-certificate.pdf
└── README.md
```

## Database

The application uses MySQL. The `kindergarten_db` database contains 42 tables, 35 views, 54 stored procedures, 14 functions, and 118 triggers.

Main tables:

- `children`, `parents`, `child_parent` — children and their parents.
- `kg_groups`, `enrollments`, `group_transfers` — groups, enrollment periods, and transfer history.
- `attendance` — daily attendance of children.
- `schedule`, `activities`, `annual_plan` — class schedule and yearly events.
- `menu`, `dishes`, `products`, `product_categories` — meals and food purchasing.
- `medical_records`, `child_allergies`, `vaccinations` — medical data.
- `fee_plans`, `charges`, `payments`, `extra_services` — fees, invoices, and payments.
- `staff`, `positions`, `staff_roster`, `staff_attendance` — employees and shifts.
- `payroll`, `salary_history` — salary calculation.

Changes to important data are recorded by triggers in a separate schema, `kindergarten_audit`.

## Installation and Setup

### 1. Requirements

- Node.js 18 or newer
- MySQL 8.0.19 or newer (8.0.x)
- MySQL Workbench
- A modern web browser

### 2. Clone the repository

```bash
git clone https://github.com/sa014-q/db-sunny-kids.git
cd db-sunny-kids
```

### 3. Create the database

Open `kindergarten_db.sql` in MySQL Workbench as `root` and run the whole script (Ctrl+Shift+Enter). It creates the schema, sample data, roles, and user accounts.

**Important:** The script recreates the database from scratch. Running it again deletes all existing data.

### 4. Install dependencies

```bash
cd kindergarten-app
npm install
```

### 5. Configure environment variables (optional)

The defaults work for a local MySQL server on port 3306. To change them, copy `.env.example` to `.env`:

```env
PORT=3000
DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=kindergarten_db
```

No database password is needed here: each user signs in with their own MySQL account.

## Running the Application

From the `kindergarten-app` directory:

```bash
npm start
```

The application will be available at:

```text
http://localhost:3000
```

## User Roles

| Role | Login | Password |
|---|---|---|
| Administrator | `kg_admin` | `Admin#2026kg` |
| Teacher | `teacher_nurgul` | `Teacher#2026kg` |
| Nurse | `nurse_olga` | `Nurse#2026kg` |
| Cook | `cook_ruslan` | `Cook#2026kg` |
| Accountant | `accountant_mairam` | `Account#2026kg` |
| Methodologist | `methodist_aigerim` | `Method#2026kg` |

These are demo accounts. They are also available as buttons on the login page.

## Security

- Each user works under a personal MySQL account, so access is enforced by database roles and grants.
- Teachers can access only the children in their own group.
- An account is locked for one day after 5 failed login attempts in a row.
- Attendance, invoices, and payments less than 5 years old cannot be deleted.
- Sessions use HttpOnly cookies, and requests from other sites are blocked.

## Project Information

- **Project:** Sunny Kids
- **Course:** Database Course
- **Institution:** American University of Central Asia (AUCA)

## Oracle Certification

[View the certificate (PDF)](https://github.com/sa014-q/db-sunny-kids/blob/main/oracle-certificate.pdf)
