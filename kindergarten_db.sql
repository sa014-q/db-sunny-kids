SET NAMES utf8mb4;
SET SQL_SAFE_UPDATES = 0;
DROP DATABASE IF EXISTS kindergarten_db;
DROP DATABASE IF EXISTS kindergarten_audit;
CREATE DATABASE kindergarten_db CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE DATABASE kindergarten_audit CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE TABLE kindergarten_audit.audit_log (
  audit_id    BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  happened_at DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  db_user     VARCHAR(80)     NOT NULL,
  action      ENUM('insert','update','delete') NOT NULL,
  table_name  VARCHAR(40)     NOT NULL,
  row_id      VARCHAR(40)     NOT NULL,
  summary     VARCHAR(255)    NULL,
  details     JSON            NULL,
  PRIMARY KEY (audit_id),
  KEY ix_audit_time (happened_at),
  KEY ix_audit_table_row (table_name, row_id)
) ENGINE=InnoDB;

USE kindergarten_db;

CREATE TABLE fee_plans (
  fee_plan_id  INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  name         VARCHAR(60)   NOT NULL,
  monthly_fee  DECIMAL(10,2) NOT NULL,
  description  VARCHAR(255)  NULL,
  day_end      TIME          NOT NULL DEFAULT '18:00:00',
  includes_snack  TINYINT(1) NOT NULL DEFAULT 1,
  includes_dinner TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (fee_plan_id),
  UNIQUE KEY uq_fee_plans_name (name),
  CONSTRAINT ck_fee_plans_fee CHECK (monthly_fee > 0),
  CONSTRAINT ck_fee_plans_day_end CHECK (day_end BETWEEN '09:00:00' AND '18:00:00'),
  CONSTRAINT ck_fee_plans_dinner  CHECK (includes_dinner = 0 OR day_end >= '17:30:00')
) ENGINE=InnoDB;

CREATE TABLE positions (
  position_id  TINYINT UNSIGNED NOT NULL AUTO_INCREMENT,
  title        VARCHAR(50)      NOT NULL,
  is_teaching  TINYINT(1)       NOT NULL DEFAULT 0,
  default_salary DECIMAL(10,2)  NULL,
  PRIMARY KEY (position_id),
  UNIQUE KEY uq_positions_title (title),
  CONSTRAINT ck_positions_salary CHECK (default_salary IS NULL OR default_salary > 0)
) ENGINE=InnoDB;

CREATE TABLE activities (
  activity_id  TINYINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name         VARCHAR(60)      NOT NULL,
  category     ENUM('class','meal','rest','walk','play') NOT NULL,
  PRIMARY KEY (activity_id),
  UNIQUE KEY uq_activities_name (name)
) ENGINE=InnoDB;

CREATE TABLE allergens (
  allergen_id  TINYINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name         VARCHAR(50)      NOT NULL,
  PRIMARY KEY (allergen_id),
  UNIQUE KEY uq_allergens_name (name)
) ENGINE=InnoDB;

CREATE TABLE parents (
  parent_id    INT UNSIGNED NOT NULL AUTO_INCREMENT,
  last_name    VARCHAR(50)  NOT NULL,
  first_name   VARCHAR(50)  NOT NULL,
  middle_name  VARCHAR(50)  NULL,
  phone        VARCHAR(20)  NOT NULL,
  email        VARCHAR(100) NULL,
  address      VARCHAR(200) NULL,
  workplace    VARCHAR(100) NULL,
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (parent_id),
  UNIQUE KEY uq_parents_phone (phone),
  UNIQUE KEY uq_parents_email (email),
  CONSTRAINT ck_parents_phone CHECK (phone REGEXP '^\\+?[0-9]{9,15}$')
) ENGINE=InnoDB;

CREATE TABLE children (
  child_id      INT UNSIGNED NOT NULL AUTO_INCREMENT,
  last_name     VARCHAR(50)  NOT NULL,
  first_name    VARCHAR(50)  NOT NULL,
  middle_name   VARCHAR(50)  NULL,
  birth_date    DATE         NOT NULL,
  gender        ENUM('M','F') NOT NULL,
  address       VARCHAR(200) NULL,
  fee_plan_id   INT UNSIGNED NOT NULL,
  status        ENUM('active','graduated','withdrawn') NOT NULL DEFAULT 'active',
  registered_on DATE         NOT NULL DEFAULT (CURRENT_DATE),
  PRIMARY KEY (child_id),
  KEY ix_children_name (last_name, first_name),
  CONSTRAINT fk_children_fee_plan FOREIGN KEY (fee_plan_id) REFERENCES fee_plans (fee_plan_id)
) ENGINE=InnoDB;

CREATE TABLE child_parent (
  child_id           INT UNSIGNED NOT NULL,
  parent_id          INT UNSIGNED NOT NULL,
  relationship       ENUM('mother','father','guardian','grandmother','grandfather','other') NOT NULL,
  is_primary_contact TINYINT(1)   NOT NULL DEFAULT 0,
  can_pick_up        TINYINT(1)   NOT NULL DEFAULT 1,
  primary_child_key  INT UNSIGNED GENERATED ALWAYS AS (IF(is_primary_contact = 1, child_id, NULL)) STORED,
  PRIMARY KEY (child_id, parent_id),
  UNIQUE KEY uq_child_one_primary (primary_child_key),
  KEY ix_child_parent_parent (parent_id),
  CONSTRAINT fk_cp_child  FOREIGN KEY (child_id)  REFERENCES children (child_id),
  CONSTRAINT fk_cp_parent FOREIGN KEY (parent_id) REFERENCES parents (parent_id)
) ENGINE=InnoDB;

CREATE TABLE staff (
  staff_id     INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  last_name    VARCHAR(50)   NOT NULL,
  first_name   VARCHAR(50)   NOT NULL,
  middle_name  VARCHAR(50)   NULL,
  position_id  TINYINT UNSIGNED NOT NULL,
  phone        VARCHAR(20)   NOT NULL,
  email        VARCHAR(100)  NULL,
  hire_date    DATE          NOT NULL,
  termination_date DATE      NULL,
  is_active    TINYINT(1)    NOT NULL DEFAULT 1,
  db_login     VARCHAR(32)   NULL,
  PRIMARY KEY (staff_id),
  UNIQUE KEY uq_staff_phone (phone),
  UNIQUE KEY uq_staff_db_login (db_login),
  CONSTRAINT ck_staff_phone CHECK (phone REGEXP '^\\+?[0-9]{9,15}$'),
  CONSTRAINT fk_staff_position FOREIGN KEY (position_id) REFERENCES positions (position_id)
) ENGINE=InnoDB;

CREATE TABLE kg_groups (
  group_id       INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name           VARCHAR(50)  NOT NULL,
  min_age_years  TINYINT UNSIGNED NOT NULL,
  max_age_years  TINYINT UNSIGNED NOT NULL,
  capacity       TINYINT UNSIGNED NOT NULL,
  room           VARCHAR(20)  NULL,
  is_active      TINYINT(1)   NOT NULL DEFAULT 1,
  PRIMARY KEY (group_id),
  UNIQUE KEY uq_kg_groups_name (name),
  CONSTRAINT ck_kg_groups_capacity CHECK (capacity BETWEEN 1 AND 40),
  CONSTRAINT ck_kg_groups_ages CHECK (max_age_years >= min_age_years)
) ENGINE=InnoDB;

CREATE TABLE group_teachers (
  assignment_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  group_id      INT UNSIGNED NOT NULL,
  staff_id      INT UNSIGNED NOT NULL,
  role          ENUM('lead','assistant') NOT NULL,
  start_date    DATE NOT NULL,
  end_date      DATE NULL,
  active_pair_key   VARCHAR(25)  GENERATED ALWAYS AS (IF(end_date IS NULL, CONCAT(group_id,'-',staff_id), NULL)) STORED,
  active_lead_group INT UNSIGNED GENERATED ALWAYS AS (IF(role = 'lead' AND end_date IS NULL, group_id, NULL)) STORED,
  active_lead_staff INT UNSIGNED GENERATED ALWAYS AS (IF(role = 'lead' AND end_date IS NULL, staff_id, NULL)) STORED,
  PRIMARY KEY (assignment_id),
  UNIQUE KEY uq_gt_active_pair (active_pair_key),
  UNIQUE KEY uq_gt_one_active_lead (active_lead_group),
  UNIQUE KEY uq_gt_lead_one_group (active_lead_staff),
  KEY ix_gt_staff (staff_id),
  CONSTRAINT ck_gt_dates CHECK (end_date IS NULL OR end_date >= start_date),
  CONSTRAINT fk_gt_group FOREIGN KEY (group_id) REFERENCES kg_groups (group_id),
  CONSTRAINT fk_gt_staff FOREIGN KEY (staff_id) REFERENCES staff (staff_id)
) ENGINE=InnoDB;

CREATE TABLE enrollments (
  enrollment_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  child_id      INT UNSIGNED NOT NULL,
  group_id      INT UNSIGNED NOT NULL,
  start_date    DATE NOT NULL,
  end_date      DATE NULL,
  end_reason    ENUM('transfer','graduated','withdrawn') NULL,
  active_child_key INT UNSIGNED GENERATED ALWAYS AS (IF(end_date IS NULL, child_id, NULL)) STORED,
  PRIMARY KEY (enrollment_id),
  UNIQUE KEY uq_enr_one_active_per_child (active_child_key),
  KEY ix_enr_group_active (group_id, end_date),
  KEY ix_enr_child (child_id, start_date),
  CONSTRAINT ck_enr_dates  CHECK (end_date IS NULL OR end_date >= start_date),
  CONSTRAINT ck_enr_reason CHECK ((end_date IS NULL AND end_reason IS NULL) OR (end_date IS NOT NULL AND end_reason IS NOT NULL)),
  CONSTRAINT fk_enr_child FOREIGN KEY (child_id) REFERENCES children (child_id),
  CONSTRAINT fk_enr_group FOREIGN KEY (group_id) REFERENCES kg_groups (group_id)
) ENGINE=InnoDB;

CREATE TABLE group_transfers (
  transfer_id   INT UNSIGNED NOT NULL AUTO_INCREMENT,
  child_id      INT UNSIGNED NOT NULL,
  from_group_id INT UNSIGNED NOT NULL,
  to_group_id   INT UNSIGNED NOT NULL,
  transfer_date DATE         NOT NULL,
  reason        VARCHAR(255) NULL,
  performed_by  VARCHAR(80)  NOT NULL,
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (transfer_id),
  KEY ix_gtr_child (child_id, transfer_date),
  CONSTRAINT ck_gtr_groups CHECK (from_group_id <> to_group_id),
  CONSTRAINT fk_gtr_child FOREIGN KEY (child_id)      REFERENCES children (child_id),
  CONSTRAINT fk_gtr_from  FOREIGN KEY (from_group_id) REFERENCES kg_groups (group_id),
  CONSTRAINT fk_gtr_to    FOREIGN KEY (to_group_id)   REFERENCES kg_groups (group_id)
) ENGINE=InnoDB;

CREATE TABLE attendance (
  attendance_id   INT UNSIGNED NOT NULL AUTO_INCREMENT,
  enrollment_id   INT UNSIGNED NOT NULL,
  attendance_date DATE         NOT NULL,
  status          ENUM('present','sick','excused','unexcused') NOT NULL,
  arrival_time    TIME NULL,
  departure_time  TIME NULL,
  marked_by       INT UNSIGNED NOT NULL,
  note            VARCHAR(200) NULL,
  marked_at       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (attendance_id),
  UNIQUE KEY uq_att_once_per_day (enrollment_id, attendance_date),
  KEY ix_att_date (attendance_date),
  CONSTRAINT ck_att_times_only_present CHECK (status = 'present' OR (arrival_time IS NULL AND departure_time IS NULL)),
  CONSTRAINT ck_att_times_order CHECK (arrival_time IS NULL OR departure_time IS NULL OR departure_time > arrival_time),
  CONSTRAINT ck_att_hours CHECK ((arrival_time IS NULL OR arrival_time >= '07:30:00')
                                 AND (departure_time IS NULL OR departure_time <= '18:00:00')),
  CONSTRAINT fk_att_enrollment FOREIGN KEY (enrollment_id) REFERENCES enrollments (enrollment_id),
  CONSTRAINT fk_att_staff      FOREIGN KEY (marked_by)     REFERENCES staff (staff_id)
) ENGINE=InnoDB;

CREATE TABLE schedule (
  schedule_id  INT UNSIGNED NOT NULL AUTO_INCREMENT,
  group_id     INT UNSIGNED NOT NULL,
  weekday      TINYINT UNSIGNED NOT NULL,
  start_time   TIME NOT NULL,
  end_time     TIME NOT NULL,
  activity_id  TINYINT UNSIGNED NOT NULL,
  staff_id     INT UNSIGNED NULL,
  PRIMARY KEY (schedule_id),
  UNIQUE KEY uq_schedule_slot (group_id, weekday, start_time),
  KEY ix_schedule_staff (staff_id, weekday),
  CONSTRAINT ck_schedule_weekday CHECK (weekday BETWEEN 1 AND 7),
  CONSTRAINT ck_schedule_time CHECK (end_time > start_time),
  CONSTRAINT fk_schedule_group    FOREIGN KEY (group_id)    REFERENCES kg_groups (group_id),
  CONSTRAINT fk_schedule_activity FOREIGN KEY (activity_id) REFERENCES activities (activity_id),
  CONSTRAINT fk_schedule_staff    FOREIGN KEY (staff_id)    REFERENCES staff (staff_id)
) ENGINE=InnoDB;

CREATE TABLE dishes (
  dish_id       INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name          VARCHAR(100) NOT NULL,
  calories_kcal SMALLINT UNSIGNED NOT NULL,
  portion_g     SMALLINT UNSIGNED NULL,
  PRIMARY KEY (dish_id),
  UNIQUE KEY uq_dishes_name (name)
) ENGINE=InnoDB;

CREATE TABLE dish_allergens (
  dish_id     INT UNSIGNED     NOT NULL,
  allergen_id TINYINT UNSIGNED NOT NULL,
  PRIMARY KEY (dish_id, allergen_id),
  CONSTRAINT fk_da_dish     FOREIGN KEY (dish_id)     REFERENCES dishes (dish_id)       ON DELETE CASCADE,
  CONSTRAINT fk_da_allergen FOREIGN KEY (allergen_id) REFERENCES allergens (allergen_id)
) ENGINE=InnoDB;

CREATE TABLE menu (
  menu_date  DATE NOT NULL,
  meal_type  ENUM('breakfast','lunch','snack','dinner') NOT NULL,
  dish_id    INT UNSIGNED NOT NULL,
  PRIMARY KEY (menu_date, meal_type, dish_id),
  KEY ix_menu_dish (dish_id),
  CONSTRAINT fk_menu_dish FOREIGN KEY (dish_id) REFERENCES dishes (dish_id)
) ENGINE=InnoDB;

CREATE TABLE medical_records (
  child_id           INT UNSIGNED NOT NULL,
  blood_type         ENUM('O+','O-','A+','A-','B+','B-','AB+','AB-') NULL,
  chronic_conditions TEXT NULL,
  regular_medication TEXT NULL,
  special_needs      TEXT NULL,
  doctor_name        VARCHAR(100) NULL,
  doctor_phone       VARCHAR(20)  NULL,
  insurance_number   VARCHAR(30)  NULL,
  last_checkup_date  DATE NULL,
  notes              TEXT NULL,
  updated_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (child_id),
  CONSTRAINT fk_med_child FOREIGN KEY (child_id) REFERENCES children (child_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE child_allergies (
  child_id    INT UNSIGNED     NOT NULL,
  allergen_id TINYINT UNSIGNED NOT NULL,
  severity    ENUM('mild','moderate','severe') NOT NULL,
  reaction    VARCHAR(150) NULL,
  PRIMARY KEY (child_id, allergen_id),
  CONSTRAINT fk_ca_child    FOREIGN KEY (child_id)    REFERENCES children (child_id) ON DELETE CASCADE,
  CONSTRAINT fk_ca_allergen FOREIGN KEY (allergen_id) REFERENCES allergens (allergen_id)
) ENGINE=InnoDB;

CREATE TABLE vaccinations (
  vaccination_id   INT UNSIGNED NOT NULL AUTO_INCREMENT,
  child_id         INT UNSIGNED NOT NULL,
  vaccine_name     VARCHAR(80)  NOT NULL,
  vaccination_date DATE NOT NULL,
  next_due_date    DATE NULL,
  PRIMARY KEY (vaccination_id),
  UNIQUE KEY uq_vacc (child_id, vaccine_name, vaccination_date),
  CONSTRAINT ck_vacc_dates CHECK (next_due_date IS NULL OR next_due_date > vaccination_date),
  CONSTRAINT fk_vacc_child FOREIGN KEY (child_id) REFERENCES children (child_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE charges (
  charge_id    INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  child_id     INT UNSIGNED  NOT NULL,
  period_month DATE          NOT NULL,
  base_amount  DECIMAL(10,2) NOT NULL,
  services_amount DECIMAL(10,2) NOT NULL DEFAULT 0,
  discount_amount DECIMAL(10,2) NOT NULL DEFAULT 0,
  benefit_id   TINYINT UNSIGNED NULL,
  amount       DECIMAL(10,2) NOT NULL,
  due_date     DATE          NOT NULL,
  description  VARCHAR(150)  NULL,
  created_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (charge_id),
  UNIQUE KEY uq_charge_child_month (child_id, period_month),
  KEY ix_charges_due (due_date),
  CONSTRAINT ck_charge_amount CHECK (amount >= 0),
  CONSTRAINT ck_charge_discount CHECK (discount_amount >= 0 AND services_amount >= 0
                                       AND amount = base_amount - discount_amount + services_amount),
  CONSTRAINT ck_charge_month  CHECK (DAYOFMONTH(period_month) = 1),
  CONSTRAINT ck_charge_due    CHECK (due_date >= period_month),
  CONSTRAINT fk_charge_child FOREIGN KEY (child_id) REFERENCES children (child_id)
) ENGINE=InnoDB;

CREATE TABLE payments (
  payment_id    INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  charge_id     INT UNSIGNED  NOT NULL,
  parent_id     INT UNSIGNED  NOT NULL,
  amount        DECIMAL(10,2) NOT NULL,
  payment_date  DATE          NOT NULL,
  method        ENUM('cash','card','bank_transfer','mobile_app') NOT NULL,
  receipt_no    VARCHAR(30)   NOT NULL,
  received_by   INT UNSIGNED  NOT NULL,
  status        ENUM('completed','cancelled') NOT NULL DEFAULT 'completed',
  cancel_reason VARCHAR(200)  NULL,
  created_at    DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (payment_id),
  UNIQUE KEY uq_payments_receipt (receipt_no),
  KEY ix_payments_charge (charge_id),
  KEY ix_payments_parent (parent_id),
  CONSTRAINT ck_payment_amount CHECK (amount > 0),
  CONSTRAINT ck_payment_cancel CHECK (status = 'completed' OR cancel_reason IS NOT NULL),
  CONSTRAINT fk_payment_charge FOREIGN KEY (charge_id)   REFERENCES charges (charge_id),
  CONSTRAINT fk_payment_parent FOREIGN KEY (parent_id)   REFERENCES parents (parent_id),
  CONSTRAINT fk_payment_staff  FOREIGN KEY (received_by) REFERENCES staff (staff_id)
) ENGINE=InnoDB;

CREATE TABLE staff_profiles (
  staff_id                INT UNSIGNED NOT NULL,
  birth_date              DATE         NULL,
  address                 VARCHAR(200) NULL,
  education               ENUM('secondary','vocational','higher','master') NULL,
  institution             VARCHAR(150) NULL,
  specialty               VARCHAR(100) NULL,
  prior_experience_months SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  emergency_contact       VARCHAR(100) NULL,
  emergency_phone         VARCHAR(20)  NULL,
  notes                   VARCHAR(255) NULL,
  PRIMARY KEY (staff_id),
  CONSTRAINT ck_sp_emergency_phone CHECK (emergency_phone IS NULL OR emergency_phone REGEXP '^\\+?[0-9]{9,15}$'),
  CONSTRAINT fk_sp_staff FOREIGN KEY (staff_id) REFERENCES staff (staff_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE salary_history (
  salary_id      INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  staff_id       INT UNSIGNED  NOT NULL,
  effective_from DATE          NOT NULL,
  base_salary    DECIMAL(10,2) NOT NULL,
  reason         VARCHAR(150)  NULL,
  changed_by     VARCHAR(80)   NOT NULL DEFAULT '',
  created_at     DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (salary_id),
  UNIQUE KEY uq_salary_staff_date (staff_id, effective_from),
  CONSTRAINT ck_salary_positive CHECK (base_salary > 0),
  CONSTRAINT fk_salary_staff FOREIGN KEY (staff_id) REFERENCES staff (staff_id)
) ENGINE=InnoDB;

CREATE TABLE staff_leaves (
  leave_id    INT UNSIGNED NOT NULL AUTO_INCREMENT,
  staff_id    INT UNSIGNED NOT NULL,
  leave_type  ENUM('vacation','sick','unpaid','study') NOT NULL,
  start_date  DATE         NOT NULL,
  end_date    DATE         NOT NULL,
  note        VARCHAR(200) NULL,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (leave_id),
  KEY ix_leaves_staff (staff_id, start_date),
  CONSTRAINT ck_leaves_dates CHECK (end_date >= start_date),
  CONSTRAINT fk_leaves_staff FOREIGN KEY (staff_id) REFERENCES staff (staff_id)
) ENGINE=InnoDB;

CREATE TABLE staff_attendance (
  attendance_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  staff_id      INT UNSIGNED NOT NULL,
  work_date     DATE         NOT NULL,
  status        ENUM('present','late','absent') NOT NULL,
  arrival_time  TIME         NULL,
  note          VARCHAR(200) NULL,
  marked_by     VARCHAR(80)  NOT NULL DEFAULT '',
  marked_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (attendance_id),
  UNIQUE KEY uq_staff_att_day (staff_id, work_date),
  KEY ix_staff_att_date (work_date),
  CONSTRAINT ck_staff_att_time CHECK (status <> 'absent' OR arrival_time IS NULL),
  CONSTRAINT fk_staff_att_staff FOREIGN KEY (staff_id) REFERENCES staff (staff_id)
) ENGINE=InnoDB;

CREATE TABLE payroll (
  payroll_id    INT UNSIGNED     NOT NULL AUTO_INCREMENT,
  staff_id      INT UNSIGNED     NOT NULL,
  period_month  DATE             NOT NULL,
  base_salary   DECIMAL(10,2)    NOT NULL,
  norm_days     TINYINT UNSIGNED NOT NULL,
  paid_days     TINYINT UNSIGNED NOT NULL,
  sick_days     TINYINT UNSIGNED NOT NULL DEFAULT 0,
  vacation_days TINYINT UNSIGNED NOT NULL DEFAULT 0,
  absent_days   TINYINT UNSIGNED NOT NULL DEFAULT 0,
  late_days     TINYINT UNSIGNED NOT NULL DEFAULT 0,
  bonus         DECIMAL(10,2)    NOT NULL DEFAULT 0,
  deduction     DECIMAL(10,2)    NOT NULL DEFAULT 0,
  accrued       DECIMAL(10,2) GENERATED ALWAYS AS (ROUND(base_salary * paid_days / norm_days, 2)) STORED,
  gross         DECIMAL(10,2) GENERATED ALWAYS AS (accrued + bonus) STORED,
  social_fund   DECIMAL(10,2) GENERATED ALWAYS AS (ROUND(gross * 0.10, 2)) STORED,
  income_tax    DECIMAL(10,2) GENERATED ALWAYS AS (ROUND((gross - social_fund) * 0.10, 2)) STORED,
  net_pay       DECIMAL(10,2) GENERATED ALWAYS AS (gross - social_fund - income_tax - deduction) STORED,
  status        ENUM('draft','approved','paid') NOT NULL DEFAULT 'draft',
  paid_on       DATE         NULL,
  note          VARCHAR(200) NULL,
  PRIMARY KEY (payroll_id),
  UNIQUE KEY uq_payroll_staff_month (staff_id, period_month),
  KEY ix_payroll_month (period_month, status),
  CONSTRAINT ck_payroll_month CHECK (DAYOFMONTH(period_month) = 1),
  CONSTRAINT ck_payroll_days  CHECK (norm_days > 0 AND paid_days <= norm_days),
  CONSTRAINT ck_payroll_money CHECK (base_salary > 0 AND bonus >= 0 AND deduction >= 0),
  CONSTRAINT ck_payroll_net   CHECK (net_pay >= 0),
  CONSTRAINT ck_payroll_paid  CHECK ((status = 'paid' AND paid_on IS NOT NULL) OR (status <> 'paid' AND paid_on IS NULL)),
  CONSTRAINT fk_payroll_staff FOREIGN KEY (staff_id) REFERENCES staff (staff_id)
) ENGINE=InnoDB;

CREATE TABLE benefits (
  benefit_id   TINYINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name         VARCHAR(80)      NOT NULL,
  kind         ENUM('percent','fixed') NOT NULL,
  value        DECIMAL(10,2)    NOT NULL,
  description  VARCHAR(255)     NULL,
  PRIMARY KEY (benefit_id),
  UNIQUE KEY uq_benefits_name (name),
  CONSTRAINT ck_benefit_value   CHECK (value > 0),
  CONSTRAINT ck_benefit_percent CHECK (kind <> 'percent' OR value <= 100)
) ENGINE=InnoDB;

CREATE TABLE child_benefits (
  child_benefit_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  child_id    INT UNSIGNED     NOT NULL,
  benefit_id  TINYINT UNSIGNED NOT NULL,
  valid_from  DATE             NOT NULL,
  valid_to    DATE             NULL,
  basis       VARCHAR(150)     NULL,
  granted_by  VARCHAR(80)      NOT NULL DEFAULT '',
  created_at  DATETIME         NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (child_benefit_id),
  UNIQUE KEY uq_child_benefit_start (child_id, benefit_id, valid_from),
  KEY ix_child_benefits_benefit (benefit_id),
  CONSTRAINT ck_child_benefit_dates CHECK (valid_to IS NULL OR valid_to >= valid_from),
  CONSTRAINT fk_cb_child   FOREIGN KEY (child_id)   REFERENCES children (child_id),
  CONSTRAINT fk_cb_benefit FOREIGN KEY (benefit_id) REFERENCES benefits (benefit_id)
) ENGINE=InnoDB;

CREATE TABLE document_types (
  doc_type_id TINYINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name        VARCHAR(100)     NOT NULL,
  is_required TINYINT(1)       NOT NULL DEFAULT 1,
  has_expiry  TINYINT(1)       NOT NULL DEFAULT 0,
  applies_to  ENUM('child','staff') NOT NULL DEFAULT 'child',
  code        VARCHAR(20)      NULL,
  note        VARCHAR(200)     NULL,
  PRIMARY KEY (doc_type_id),
  UNIQUE KEY uq_document_types_name (name),
  UNIQUE KEY uq_document_types_code (code)
) ENGINE=InnoDB;

CREATE TABLE child_documents (
  document_id  INT UNSIGNED NOT NULL AUTO_INCREMENT,
  child_id     INT UNSIGNED NOT NULL,
  doc_type_id  TINYINT UNSIGNED NOT NULL,
  doc_number   VARCHAR(50)  NULL,
  issued_on    DATE         NULL,
  valid_until  DATE         NULL,
  file_name    VARCHAR(150) NULL,
  file_size_kb INT UNSIGNED NULL,
  received_on  DATE         NOT NULL DEFAULT (CURRENT_DATE),
  note         VARCHAR(200) NULL,
  uploaded_by  VARCHAR(80)  NOT NULL DEFAULT '',
  PRIMARY KEY (document_id),
  UNIQUE KEY uq_child_doc_type (child_id, doc_type_id),
  KEY ix_child_docs_type (doc_type_id),
  CONSTRAINT ck_cd_dates CHECK (valid_until IS NULL OR issued_on IS NULL OR valid_until >= issued_on),
  CONSTRAINT ck_cd_size  CHECK (file_size_kb IS NULL OR file_size_kb BETWEEN 1 AND 20480),
  CONSTRAINT fk_cd_child FOREIGN KEY (child_id)    REFERENCES children (child_id),
  CONSTRAINT fk_cd_type  FOREIGN KEY (doc_type_id) REFERENCES document_types (doc_type_id)
) ENGINE=InnoDB;

CREATE TABLE work_shifts (
  shift_id   TINYINT UNSIGNED NOT NULL AUTO_INCREMENT,
  code       VARCHAR(3)       NOT NULL,
  name       VARCHAR(40)      NOT NULL,
  start_time TIME             NOT NULL,
  end_time   TIME             NOT NULL,
  PRIMARY KEY (shift_id),
  UNIQUE KEY uq_work_shifts_code (code),
  UNIQUE KEY uq_work_shifts_name (name),
  CONSTRAINT ck_shift_order CHECK (end_time > start_time),
  CONSTRAINT ck_shift_hours CHECK (start_time >= '05:00:00' AND end_time <= '20:00:00')
) ENGINE=InnoDB;

CREATE TABLE staff_roster (
  roster_id  INT UNSIGNED NOT NULL AUTO_INCREMENT,
  staff_id   INT UNSIGNED NOT NULL,
  work_date  DATE         NOT NULL,
  shift_id   TINYINT UNSIGNED NOT NULL,
  group_id   INT UNSIGNED NULL,
  note       VARCHAR(100) NULL,
  PRIMARY KEY (roster_id),
  UNIQUE KEY uq_roster_staff_day (staff_id, work_date),
  KEY ix_roster_day_group (work_date, group_id),
  CONSTRAINT fk_roster_staff FOREIGN KEY (staff_id) REFERENCES staff (staff_id),
  CONSTRAINT fk_roster_shift FOREIGN KEY (shift_id) REFERENCES work_shifts (shift_id),
  CONSTRAINT fk_roster_group FOREIGN KEY (group_id) REFERENCES kg_groups (group_id)
) ENGINE=InnoDB;

CREATE TABLE staffing_plan (
  staffing_id    INT UNSIGNED     NOT NULL AUTO_INCREMENT,
  position_id    TINYINT UNSIGNED NOT NULL,
  effective_from DATE             NOT NULL,
  units          DECIMAL(5,2)     NOT NULL,
  salary         DECIMAL(10,2)    NOT NULL,
  order_no       VARCHAR(40)      NULL,
  PRIMARY KEY (staffing_id),
  UNIQUE KEY uq_staffing_position_date (position_id, effective_from),
  CONSTRAINT ck_staffing_units  CHECK (units >= 0),
  CONSTRAINT ck_staffing_salary CHECK (salary > 0),
  CONSTRAINT fk_staffing_position FOREIGN KEY (position_id) REFERENCES positions (position_id)
) ENGINE=InnoDB;

CREATE TABLE annual_plan (
  plan_item_id   INT UNSIGNED NOT NULL AUTO_INCREMENT,
  start_date     DATE         NOT NULL,
  end_date       DATE         NOT NULL,
  category       ENUM('education','holiday','methodical','parents','health','admin') NOT NULL,
  title          VARCHAR(150) NOT NULL,
  description    VARCHAR(255) NULL,
  group_id       INT UNSIGNED NULL,
  responsible_id INT UNSIGNED NULL,
  status         ENUM('planned','done','cancelled') NOT NULL DEFAULT 'planned',
  result_note    VARCHAR(255) NULL,
  PRIMARY KEY (plan_item_id),
  KEY ix_annual_start (start_date),
  CONSTRAINT ck_annual_dates CHECK (end_date >= start_date),
  CONSTRAINT fk_annual_group       FOREIGN KEY (group_id)       REFERENCES kg_groups (group_id),
  CONSTRAINT fk_annual_responsible FOREIGN KEY (responsible_id) REFERENCES staff (staff_id)
) ENGINE=InnoDB;

CREATE TABLE product_categories (
  category_id         TINYINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name                VARCHAR(60)      NOT NULL,
  deliveries_per_week TINYINT UNSIGNED NOT NULL DEFAULT 1,
  sort_order          TINYINT UNSIGNED NOT NULL DEFAULT 50,
  note                VARCHAR(200)     NULL,
  PRIMARY KEY (category_id),
  UNIQUE KEY uq_product_categories_name (name),
  CONSTRAINT ck_pc_deliveries CHECK (deliveries_per_week BETWEEN 1 AND 5)
) ENGINE=InnoDB;

CREATE TABLE products (
  product_id  SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name        VARCHAR(80)       NOT NULL,
  unit        ENUM('kg','l','pcs') NOT NULL DEFAULT 'kg',
  price       DECIMAL(10,2)     NOT NULL,
  base_per_unit SMALLINT UNSIGNED GENERATED ALWAYS AS (IF(unit = 'pcs', 1, 1000)) STORED,
  category_id TINYINT UNSIGNED NOT NULL DEFAULT 9,
  PRIMARY KEY (product_id),
  UNIQUE KEY uq_products_name (name),
  KEY ix_products_category (category_id),
  CONSTRAINT fk_products_category FOREIGN KEY (category_id) REFERENCES product_categories (category_id),
  CONSTRAINT ck_product_price CHECK (price >= 0)
) ENGINE=InnoDB;

CREATE TABLE dish_ingredients (
  dish_id         INT UNSIGNED      NOT NULL,
  product_id      SMALLINT UNSIGNED NOT NULL,
  qty_per_portion DECIMAL(8,2)      NOT NULL,
  PRIMARY KEY (dish_id, product_id),
  KEY ix_di_product (product_id),
  CONSTRAINT ck_di_qty CHECK (qty_per_portion > 0),
  CONSTRAINT fk_di_dish    FOREIGN KEY (dish_id)    REFERENCES dishes (dish_id) ON DELETE CASCADE,
  CONSTRAINT fk_di_product FOREIGN KEY (product_id) REFERENCES products (product_id)
) ENGINE=InnoDB;

ALTER TABLE charges ADD CONSTRAINT fk_charge_benefit FOREIGN KEY (benefit_id) REFERENCES benefits (benefit_id);

CREATE TABLE extra_services (
  service_id  SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name        VARCHAR(80)   NOT NULL,
  category    ENUM('safety','education','sport','health','care','events') NOT NULL,
  billing     ENUM('monthly','one_time') NOT NULL DEFAULT 'monthly',
  price       DECIMAL(10,2) NOT NULL,
  description VARCHAR(255)  NULL,
  is_active   TINYINT(1)    NOT NULL DEFAULT 1,
  PRIMARY KEY (service_id),
  UNIQUE KEY uq_extra_services_name (name),
  CONSTRAINT ck_service_price CHECK (price > 0)
) ENGINE=InnoDB;

CREATE TABLE child_services (
  child_service_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  child_id    INT UNSIGNED      NOT NULL,
  service_id  SMALLINT UNSIGNED NOT NULL,
  start_date  DATE              NOT NULL,
  end_date    DATE              NULL,
  note        VARCHAR(150)      NULL,
  added_by    VARCHAR(80)       NOT NULL DEFAULT '',
  created_at  DATETIME          NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (child_service_id),
  UNIQUE KEY uq_child_service_start (child_id, service_id, start_date),
  KEY ix_child_services_service (service_id),
  CONSTRAINT ck_child_service_dates CHECK (end_date IS NULL OR end_date >= start_date),
  CONSTRAINT fk_cs_child   FOREIGN KEY (child_id)   REFERENCES children (child_id),
  CONSTRAINT fk_cs_service FOREIGN KEY (service_id) REFERENCES extra_services (service_id)
) ENGINE=InnoDB;

CREATE TABLE charge_services (
  charge_id  INT UNSIGNED      NOT NULL,
  service_id SMALLINT UNSIGNED NOT NULL,
  price      DECIMAL(10,2)     NOT NULL,
  PRIMARY KEY (charge_id, service_id),
  KEY ix_charge_services_service (service_id),
  CONSTRAINT ck_charge_service_price CHECK (price > 0),
  CONSTRAINT fk_chs_charge  FOREIGN KEY (charge_id)  REFERENCES charges (charge_id) ON DELETE CASCADE,
  CONSTRAINT fk_chs_service FOREIGN KEY (service_id) REFERENCES extra_services (service_id)
) ENGINE=InnoDB;

CREATE TABLE staff_documents (
  document_id  INT UNSIGNED NOT NULL AUTO_INCREMENT,
  staff_id     INT UNSIGNED NOT NULL,
  doc_type_id  TINYINT UNSIGNED NOT NULL,
  doc_number   VARCHAR(50)  NULL,
  issued_on    DATE         NULL,
  valid_until  DATE         NULL,
  file_name    VARCHAR(150) NULL,
  file_size_kb INT UNSIGNED NULL,
  received_on  DATE         NOT NULL DEFAULT (CURRENT_DATE),
  note         VARCHAR(200) NULL,
  uploaded_by  VARCHAR(80)  NOT NULL DEFAULT '',
  PRIMARY KEY (document_id),
  UNIQUE KEY uq_staff_doc_type (staff_id, doc_type_id),
  KEY ix_staff_docs_type (doc_type_id),
  CONSTRAINT ck_sd_dates CHECK (valid_until IS NULL OR issued_on IS NULL OR valid_until >= issued_on),
  CONSTRAINT ck_sd_size  CHECK (file_size_kb IS NULL OR file_size_kb BETWEEN 1 AND 20480),
  CONSTRAINT fk_sd_staff FOREIGN KEY (staff_id)    REFERENCES staff (staff_id),
  CONSTRAINT fk_sd_type  FOREIGN KEY (doc_type_id) REFERENCES document_types (doc_type_id)
) ENGINE=InnoDB;

DELIMITER $$

CREATE FUNCTION fn_current_staff_id() RETURNS INT UNSIGNED
READS SQL DATA
BEGIN
  RETURN (SELECT staff_id FROM staff
          WHERE db_login = SUBSTRING_INDEX(USER(), '@', 1) AND is_active = 1
          LIMIT 1);
END$$

CREATE FUNCTION fn_is_group_staff(p_group_id INT UNSIGNED, p_staff_id INT UNSIGNED, p_date DATE) RETURNS TINYINT(1)
READS SQL DATA
BEGIN
  RETURN EXISTS (SELECT 1 FROM group_teachers
                 WHERE group_id = p_group_id AND staff_id = p_staff_id
                   AND start_date <= p_date AND (end_date IS NULL OR end_date >= p_date))
      OR EXISTS (SELECT 1 FROM staff_roster
                 WHERE group_id = p_group_id AND staff_id = p_staff_id AND work_date = p_date);
END$$

CREATE TRIGGER trg_children_bi BEFORE INSERT ON children FOR EACH ROW
BEGIN
  IF NEW.birth_date > CURDATE() - INTERVAL 1 YEAR OR NEW.birth_date < CURDATE() - INTERVAL 8 YEAR THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Child age must be between 1 and 8 years';
  END IF;
END$$

CREATE TRIGGER trg_children_bu BEFORE UPDATE ON children FOR EACH ROW
BEGIN
  IF NEW.birth_date <> OLD.birth_date AND
     (NEW.birth_date > CURDATE() - INTERVAL 1 YEAR OR NEW.birth_date < CURDATE() - INTERVAL 8 YEAR) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Child age must be between 1 and 8 years';
  END IF;
END$$

CREATE TRIGGER trg_kg_groups_bu BEFORE UPDATE ON kg_groups FOR EACH ROW
BEGIN
  DECLARE v_cnt INT;
  IF NEW.capacity < OLD.capacity THEN
    SELECT COUNT(*) INTO v_cnt FROM enrollments WHERE group_id = OLD.group_id AND end_date IS NULL;
    IF v_cnt > NEW.capacity THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'New capacity is smaller than the number of children currently in the group';
    END IF;
  END IF;
END$$

CREATE TRIGGER trg_group_teachers_bi BEFORE INSERT ON group_teachers FOR EACH ROW
BEGIN
  DECLARE v_teaching TINYINT;
  DECLARE v_active   TINYINT;
  SELECT p.is_teaching, s.is_active INTO v_teaching, v_active
    FROM staff s JOIN positions p ON p.position_id = s.position_id
   WHERE s.staff_id = NEW.staff_id;
  IF v_teaching = 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Only teaching staff can be assigned to a group';
  END IF;
  IF v_active = 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Staff member is not active';
  END IF;
END$$

CREATE TRIGGER trg_enrollments_bi BEFORE INSERT ON enrollments FOR EACH ROW
BEGIN
  DECLARE v_status VARCHAR(20);
  DECLARE v_cap    INT;
  DECLARE v_active TINYINT;
  DECLARE v_name   VARCHAR(50);
  DECLARE v_cnt    INT;
  DECLARE v_msg    VARCHAR(200);

  IF NEW.end_date IS NULL THEN
    SELECT capacity, is_active, name INTO v_cap, v_active, v_name
      FROM kg_groups WHERE group_id = NEW.group_id FOR UPDATE;
  END IF;

  SELECT status INTO v_status FROM children WHERE child_id = NEW.child_id;
  IF v_status IS NOT NULL AND v_status <> 'active' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Only active children can be enrolled';
  END IF;

  IF EXISTS (SELECT 1 FROM enrollments
              WHERE child_id = NEW.child_id
                AND start_date <= COALESCE(NEW.end_date, '9999-12-31')
                AND COALESCE(end_date, '9999-12-31') >= NEW.start_date) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Child already has an enrollment that overlaps this period';
  END IF;

  IF NEW.end_date IS NULL THEN
    IF v_active = 0 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Group is not active';
    END IF;
    SELECT COUNT(*) INTO v_cnt FROM enrollments WHERE group_id = NEW.group_id AND end_date IS NULL;
    IF v_cnt >= v_cap THEN
      SET v_msg = CONCAT('Group capacity exceeded: group "', v_name, '" has ', v_cnt, ' of ', v_cap, ' places taken');
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_msg;
    END IF;
  END IF;
END$$

CREATE TRIGGER trg_enrollments_bu BEFORE UPDATE ON enrollments FOR EACH ROW
BEGIN
  IF NEW.child_id <> OLD.child_id OR NEW.group_id <> OLD.group_id OR NEW.start_date <> OLD.start_date THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Child, group and start date of an enrollment are immutable - use sp_transfer_child';
  END IF;
  IF OLD.end_date IS NOT NULL AND NEW.end_date IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A closed enrollment cannot be reopened';
  END IF;
  IF NEW.end_date IS NOT NULL AND
     EXISTS (SELECT 1 FROM attendance WHERE enrollment_id = OLD.enrollment_id AND attendance_date > NEW.end_date) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Attendance is already recorded after the requested end date';
  END IF;
END$$

CREATE TRIGGER trg_enrollments_bd BEFORE DELETE ON enrollments FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Enrollment history cannot be deleted'$$

CREATE TRIGGER trg_group_transfers_bu BEFORE UPDATE ON group_transfers FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Transfer history is read-only'$$
CREATE TRIGGER trg_group_transfers_bd BEFORE DELETE ON group_transfers FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Transfer history is read-only'$$

CREATE PROCEDURE sp_validate_attendance(IN p_enrollment_id INT UNSIGNED, IN p_date DATE)
BEGIN
  DECLARE v_start DATE;
  DECLARE v_end   DATE;
  DECLARE v_found TINYINT DEFAULT 0;
  IF p_date > CURDATE() THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Attendance cannot be recorded for a future date';
  END IF;
  SELECT start_date, end_date, 1 INTO v_start, v_end, v_found FROM enrollments WHERE enrollment_id = p_enrollment_id;
  IF v_found = 1 AND (p_date < v_start OR (v_end IS NOT NULL AND p_date > v_end)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Child was not enrolled in this group on that date';
  END IF;
END$$

CREATE TRIGGER trg_attendance_bi BEFORE INSERT ON attendance FOR EACH ROW
BEGIN
  CALL sp_validate_attendance(NEW.enrollment_id, NEW.attendance_date);
END$$

CREATE TRIGGER trg_attendance_bu BEFORE UPDATE ON attendance FOR EACH ROW
BEGIN
  IF NEW.enrollment_id <> OLD.enrollment_id OR NEW.attendance_date <> OLD.attendance_date THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Attendance record cannot be moved to another child or date';
  END IF;
END$$

CREATE PROCEDURE sp_validate_schedule_slot(IN p_id INT UNSIGNED, IN p_group_id INT UNSIGNED, IN p_weekday TINYINT UNSIGNED,
                                           IN p_start TIME, IN p_end TIME, IN p_staff_id INT UNSIGNED)
BEGIN
  IF p_start < fn_kg_open_time() OR p_end > fn_kg_close_time() THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'The kindergarten works from 07:30 to 18:00';
  END IF;
  IF EXISTS (SELECT 1 FROM schedule s
              WHERE s.group_id = p_group_id AND s.weekday = p_weekday
                AND (p_id IS NULL OR s.schedule_id <> p_id)
                AND s.start_time < p_end AND s.end_time > p_start) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Schedule conflict: the group already has an activity at this time';
  END IF;
  IF p_staff_id IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM staff WHERE staff_id = p_staff_id AND is_active = 0) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Staff member is not active';
    END IF;
    IF EXISTS (SELECT 1 FROM schedule s
                WHERE s.staff_id = p_staff_id AND s.weekday = p_weekday
                  AND (p_id IS NULL OR s.schedule_id <> p_id)
                  AND s.start_time < p_end AND s.end_time > p_start) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Schedule conflict: the teacher is busy at this time';
    END IF;
  END IF;
END$$

CREATE TRIGGER trg_schedule_bi BEFORE INSERT ON schedule FOR EACH ROW
BEGIN
  CALL sp_validate_schedule_slot(NULL, NEW.group_id, NEW.weekday, NEW.start_time, NEW.end_time, NEW.staff_id);
END$$

CREATE TRIGGER trg_schedule_bu BEFORE UPDATE ON schedule FOR EACH ROW
BEGIN
  CALL sp_validate_schedule_slot(OLD.schedule_id, NEW.group_id, NEW.weekday, NEW.start_time, NEW.end_time, NEW.staff_id);
END$$

CREATE TRIGGER trg_charges_bu BEFORE UPDATE ON charges FOR EACH ROW
BEGIN
  DECLARE v_paid DECIMAL(10,2);
  IF NEW.child_id <> OLD.child_id OR NEW.period_month <> OLD.period_month THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Child and month of a charge cannot be changed';
  END IF;
  SELECT COALESCE(SUM(amount), 0) INTO v_paid FROM payments WHERE charge_id = OLD.charge_id AND status = 'completed';
  IF NEW.amount < v_paid THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Charge cannot be lower than the amount already paid';
  END IF;
END$$

CREATE TRIGGER trg_payments_bi BEFORE INSERT ON payments FOR EACH ROW
BEGIN
  DECLARE v_child  INT UNSIGNED;
  DECLARE v_amount DECIMAL(10,2);
  DECLARE v_paid   DECIMAL(10,2);
  DECLARE v_msg    VARCHAR(200);

  IF NEW.status <> 'completed' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A new payment must be completed; use sp_cancel_payment to cancel';
  END IF;
  IF NEW.payment_date > CURDATE() THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Payment date cannot be in the future';
  END IF;

  SELECT child_id, amount INTO v_child, v_amount FROM charges WHERE charge_id = NEW.charge_id FOR UPDATE;
  IF v_child IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM child_parent WHERE child_id = v_child AND parent_id = NEW.parent_id) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Payer is not a registered parent/guardian of this child';
    END IF;
    SELECT COALESCE(SUM(amount), 0) INTO v_paid FROM payments WHERE charge_id = NEW.charge_id AND status = 'completed';
    IF v_paid + NEW.amount > v_amount THEN
      SET v_msg = CONCAT('Overpayment rejected: only ', v_amount - v_paid, ' remains to be paid for this charge');
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_msg;
    END IF;
  END IF;
END$$

CREATE TRIGGER trg_payments_bu BEFORE UPDATE ON payments FOR EACH ROW
BEGIN
  IF NOT (OLD.status = 'completed' AND NEW.status = 'cancelled'
          AND NEW.charge_id = OLD.charge_id AND NEW.parent_id = OLD.parent_id
          AND NEW.amount = OLD.amount AND NEW.payment_date = OLD.payment_date
          AND NEW.method = OLD.method AND NEW.receipt_no = OLD.receipt_no
          AND NEW.received_by = OLD.received_by) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Payments are immutable: the only allowed change is cancellation (sp_cancel_payment)';
  END IF;
END$$

CREATE TRIGGER trg_payments_bd BEFORE DELETE ON payments FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Payments cannot be deleted - cancel the payment instead'$$

CREATE FUNCTION fn_workdays(p_from DATE, p_to DATE) RETURNS INT
DETERMINISTIC NO SQL
BEGIN
  DECLARE v_d DATE;
  DECLARE v_n INT DEFAULT 0;
  IF p_from IS NULL OR p_to IS NULL OR p_to < p_from THEN
    RETURN 0;
  END IF;
  SET v_d = p_from;
  WHILE v_d <= p_to DO
    IF WEEKDAY(v_d) < 5 THEN SET v_n = v_n + 1; END IF;
    SET v_d = v_d + INTERVAL 1 DAY;
  END WHILE;
  RETURN v_n;
END$$

CREATE FUNCTION fn_salary_on(p_staff_id INT UNSIGNED, p_date DATE) RETURNS DECIMAL(10,2)
READS SQL DATA
BEGIN
  RETURN (SELECT base_salary FROM salary_history
           WHERE staff_id = p_staff_id AND effective_from <= p_date
           ORDER BY effective_from DESC LIMIT 1);
END$$

CREATE FUNCTION fn_leave_days(p_staff_id INT UNSIGNED, p_type VARCHAR(10), p_from DATE, p_to DATE) RETURNS INT
READS SQL DATA
BEGIN
  RETURN COALESCE((SELECT SUM(fn_workdays(GREATEST(start_date, p_from), LEAST(end_date, p_to)))
                     FROM staff_leaves
                    WHERE staff_id = p_staff_id AND leave_type = p_type
                      AND start_date <= p_to AND end_date >= p_from), 0);
END$$

CREATE FUNCTION fn_timesheet_days(p_staff_id INT UNSIGNED, p_status VARCHAR(10), p_from DATE, p_to DATE) RETURNS INT
READS SQL DATA
BEGIN
  RETURN (SELECT COUNT(*) FROM staff_attendance
           WHERE staff_id = p_staff_id AND status = p_status
             AND work_date BETWEEN p_from AND p_to AND WEEKDAY(work_date) < 5);
END$$

CREATE TRIGGER trg_staff_bu BEFORE UPDATE ON staff FOR EACH ROW
BEGIN
  IF NEW.termination_date IS NOT NULL AND NEW.termination_date < NEW.hire_date THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Termination date cannot be earlier than the hire date';
  END IF;
END$$

CREATE TRIGGER trg_salary_history_bi BEFORE INSERT ON salary_history FOR EACH ROW
BEGIN
  DECLARE v_hire DATE;
  SET NEW.changed_by = USER();
  SELECT hire_date INTO v_hire FROM staff WHERE staff_id = NEW.staff_id;
  IF NEW.effective_from < v_hire THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Salary cannot take effect before the hire date';
  END IF;
END$$

CREATE TRIGGER trg_salary_history_bu BEFORE UPDATE ON salary_history FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Salary history is read-only: add a new salary change instead'$$

CREATE TRIGGER trg_salary_history_bd BEFORE DELETE ON salary_history FOR EACH ROW
BEGIN
  IF OLD.effective_from <= CURDATE() THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Only a salary change that has not taken effect yet can be deleted';
  END IF;
END$$

CREATE PROCEDURE sp_validate_leave(IN p_id INT UNSIGNED, IN p_staff_id INT UNSIGNED, IN p_from DATE, IN p_to DATE)
BEGIN
  DECLARE v_hire DATE;
  DECLARE v_term DATE;
  SELECT hire_date, termination_date INTO v_hire, v_term FROM staff WHERE staff_id = p_staff_id;
  IF p_from < v_hire OR (v_term IS NOT NULL AND p_to > v_term) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Leave must be within the period of employment';
  END IF;
  IF EXISTS (SELECT 1 FROM staff_leaves
              WHERE staff_id = p_staff_id AND (p_id IS NULL OR leave_id <> p_id)
                AND start_date <= p_to AND end_date >= p_from) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Leave overlaps another leave of this employee';
  END IF;
END$$

CREATE TRIGGER trg_staff_leaves_bi BEFORE INSERT ON staff_leaves FOR EACH ROW
BEGIN
  CALL sp_validate_leave(NULL, NEW.staff_id, NEW.start_date, NEW.end_date);
END$$

CREATE TRIGGER trg_staff_leaves_bu BEFORE UPDATE ON staff_leaves FOR EACH ROW
BEGIN
  CALL sp_validate_leave(OLD.leave_id, NEW.staff_id, NEW.start_date, NEW.end_date);
END$$

CREATE TRIGGER trg_staff_leaves_ai AFTER INSERT ON staff_leaves FOR EACH ROW
BEGIN
  DELETE FROM staff_attendance WHERE staff_id = NEW.staff_id AND work_date BETWEEN NEW.start_date AND NEW.end_date;
  DELETE FROM staff_roster     WHERE staff_id = NEW.staff_id AND work_date BETWEEN NEW.start_date AND NEW.end_date;
END$$
CREATE TRIGGER trg_staff_leaves_au AFTER UPDATE ON staff_leaves FOR EACH ROW
BEGIN
  DELETE FROM staff_attendance WHERE staff_id = NEW.staff_id AND work_date BETWEEN NEW.start_date AND NEW.end_date;
  DELETE FROM staff_roster     WHERE staff_id = NEW.staff_id AND work_date BETWEEN NEW.start_date AND NEW.end_date;
END$$

CREATE PROCEDURE sp_validate_staff_day(IN p_staff_id INT UNSIGNED, IN p_date DATE)
BEGIN
  DECLARE v_hire DATE;
  DECLARE v_term DATE;
  IF p_date > CURDATE() THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Timesheet cannot be filled for a future date';
  END IF;
  SELECT hire_date, termination_date INTO v_hire, v_term FROM staff WHERE staff_id = p_staff_id;
  IF p_date < v_hire OR (v_term IS NOT NULL AND p_date > v_term) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'The employee did not work here on this date';
  END IF;
  IF EXISTS (SELECT 1 FROM staff_leaves WHERE staff_id = p_staff_id AND p_date BETWEEN start_date AND end_date) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'The employee is on leave on this date';
  END IF;
  CALL sp_check_month_open(p_staff_id, p_date);
END$$

CREATE PROCEDURE sp_check_month_open(IN p_staff_id INT UNSIGNED, IN p_date DATE)
BEGIN
  IF EXISTS (SELECT 1 FROM payroll WHERE staff_id = p_staff_id AND status <> 'draft'
                AND period_month = DATE_FORMAT(p_date, '%Y-%m-01')) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Payroll for this month is already approved: the timesheet is closed';
  END IF;
END$$

CREATE TRIGGER trg_staff_att_bi BEFORE INSERT ON staff_attendance FOR EACH ROW
BEGIN
  SET NEW.marked_by = USER();
  CALL sp_validate_staff_day(NEW.staff_id, NEW.work_date);
END$$

CREATE TRIGGER trg_staff_att_bu BEFORE UPDATE ON staff_attendance FOR EACH ROW
BEGIN
  IF NEW.staff_id <> OLD.staff_id OR NEW.work_date <> OLD.work_date THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A timesheet mark cannot be moved to another employee or date';
  END IF;
  SET NEW.marked_by = USER();
  CALL sp_check_month_open(OLD.staff_id, OLD.work_date);
END$$

CREATE TRIGGER trg_staff_att_bd BEFORE DELETE ON staff_attendance FOR EACH ROW
BEGIN
  CALL sp_check_month_open(OLD.staff_id, OLD.work_date);
END$$

CREATE TRIGGER trg_payroll_bi BEFORE INSERT ON payroll FOR EACH ROW
BEGIN
  IF NEW.status <> 'draft' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A new payroll row must be a draft';
  END IF;
END$$

CREATE TRIGGER trg_payroll_bu BEFORE UPDATE ON payroll FOR EACH ROW
BEGIN
  IF NEW.staff_id <> OLD.staff_id OR NEW.period_month <> OLD.period_month THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Employee and month of a payroll row cannot be changed';
  END IF;
  IF OLD.status = 'paid' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Payroll row is already paid and cannot be changed';
  END IF;
  IF OLD.status = 'draft' AND NEW.status = 'paid' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Payroll must be approved before it is paid';
  END IF;
  IF NEW.status = 'paid' AND NEW.paid_on > CURDATE() THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Payment date cannot be in the future';
  END IF;
  IF (OLD.status <> 'draft' OR NEW.status <> 'draft')
     AND (NEW.base_salary <> OLD.base_salary OR NEW.norm_days <> OLD.norm_days OR NEW.paid_days <> OLD.paid_days
          OR NEW.bonus <> OLD.bonus OR NEW.deduction <> OLD.deduction) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Only a draft payroll row can be edited';
  END IF;
END$$

CREATE TRIGGER trg_payroll_bd BEFORE DELETE ON payroll FOR EACH ROW
BEGIN
  IF OLD.status <> 'draft' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Only a draft payroll row can be deleted';
  END IF;
END$$

CREATE FUNCTION fn_kg_open_time() RETURNS TIME
DETERMINISTIC NO SQL
RETURN '07:30:00'$$

CREATE FUNCTION fn_kg_close_time() RETURNS TIME
DETERMINISTIC NO SQL
RETURN '18:00:00'$$

CREATE FUNCTION fn_benefit_discount(p_child_id INT UNSIGNED, p_month DATE, p_fee DECIMAL(10,2)) RETURNS DECIMAL(10,2)
READS SQL DATA
BEGIN
  RETURN COALESCE((
    SELECT MAX(LEAST(p_fee, CASE b.kind WHEN 'percent' THEN ROUND(p_fee * b.value / 100, 2) ELSE b.value END))
      FROM child_benefits cb JOIN benefits b ON b.benefit_id = cb.benefit_id
     WHERE cb.child_id = p_child_id
       AND cb.valid_from <= LAST_DAY(p_month)
       AND COALESCE(cb.valid_to, '9999-12-31') >= DATE_FORMAT(p_month, '%Y-%m-01')), 0);
END$$

CREATE FUNCTION fn_best_benefit(p_child_id INT UNSIGNED, p_month DATE, p_fee DECIMAL(10,2)) RETURNS TINYINT UNSIGNED
READS SQL DATA
BEGIN
  RETURN (
    SELECT b.benefit_id
      FROM child_benefits cb JOIN benefits b ON b.benefit_id = cb.benefit_id
     WHERE cb.child_id = p_child_id
       AND cb.valid_from <= LAST_DAY(p_month)
       AND COALESCE(cb.valid_to, '9999-12-31') >= DATE_FORMAT(p_month, '%Y-%m-01')
     ORDER BY LEAST(p_fee, CASE b.kind WHEN 'percent' THEN ROUND(p_fee * b.value / 100, 2) ELSE b.value END) DESC, b.benefit_id
     LIMIT 1);
END$$

CREATE PROCEDURE sp_validate_child_benefit(IN p_id INT UNSIGNED, IN p_child_id INT UNSIGNED, IN p_benefit_id TINYINT UNSIGNED,
                                           IN p_from DATE, IN p_to DATE)
BEGIN
  IF EXISTS (SELECT 1 FROM child_benefits
              WHERE child_id = p_child_id AND benefit_id = p_benefit_id
                AND (p_id IS NULL OR child_benefit_id <> p_id)
                AND valid_from <= COALESCE(p_to, '9999-12-31') AND COALESCE(valid_to, '9999-12-31') >= p_from) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'This benefit is already granted to the child for an overlapping period';
  END IF;
END$$

CREATE TRIGGER trg_child_benefits_bi BEFORE INSERT ON child_benefits FOR EACH ROW
BEGIN
  SET NEW.granted_by = USER();
  CALL sp_validate_child_benefit(NULL, NEW.child_id, NEW.benefit_id, NEW.valid_from, NEW.valid_to);
END$$

CREATE TRIGGER trg_child_benefits_bu BEFORE UPDATE ON child_benefits FOR EACH ROW
BEGIN
  SET NEW.granted_by = USER();
  CALL sp_validate_child_benefit(OLD.child_benefit_id, NEW.child_id, NEW.benefit_id, NEW.valid_from, NEW.valid_to);
END$$

CREATE TRIGGER trg_child_documents_bi BEFORE INSERT ON child_documents FOR EACH ROW
BEGIN
  CALL sp_validate_doc_type(NEW.doc_type_id, 'child');
  SET NEW.uploaded_by = USER();
END$$
CREATE TRIGGER trg_child_documents_bu BEFORE UPDATE ON child_documents FOR EACH ROW
BEGIN
  IF NEW.child_id <> OLD.child_id OR NEW.doc_type_id <> OLD.doc_type_id THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A document cannot be moved to another child or another type';
  END IF;
  SET NEW.uploaded_by = USER();
END$$

CREATE FUNCTION fn_works_on(p_staff_id INT UNSIGNED, p_date DATE) RETURNS TINYINT(1)
READS SQL DATA
BEGIN
  IF EXISTS (SELECT 1 FROM staff_roster WHERE staff_id = p_staff_id AND work_date = p_date) THEN
    RETURN 1;
  END IF;
  IF EXISTS (SELECT 1 FROM staff_roster
              WHERE staff_id = p_staff_id AND work_date BETWEEN DATE_FORMAT(p_date, '%Y-%m-01') AND LAST_DAY(p_date)) THEN
    RETURN 0;
  END IF;
  RETURN WEEKDAY(p_date) < 5;
END$$

CREATE PROCEDURE sp_validate_roster(IN p_staff_id INT UNSIGNED, IN p_date DATE, IN p_group_id INT UNSIGNED)
BEGIN
  DECLARE v_hire DATE;
  DECLARE v_term DATE;
  DECLARE v_teach TINYINT DEFAULT 0;
  SELECT s.hire_date, s.termination_date, p.is_teaching INTO v_hire, v_term, v_teach
    FROM staff s JOIN positions p ON p.position_id = s.position_id WHERE s.staff_id = p_staff_id;
  IF p_date < v_hire OR (v_term IS NOT NULL AND p_date > v_term) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'The employee did not work here on this date';
  END IF;
  IF EXISTS (SELECT 1 FROM staff_leaves WHERE staff_id = p_staff_id AND p_date BETWEEN start_date AND end_date) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'The employee is on leave on this date';
  END IF;
  IF p_group_id IS NOT NULL THEN
    IF v_teach = 0 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Only teaching staff can be assigned to a group';
    END IF;
    IF EXISTS (SELECT 1 FROM kg_groups WHERE group_id = p_group_id AND is_active = 0) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Group is not active';
    END IF;
  END IF;
END$$

CREATE TRIGGER trg_staff_roster_bi BEFORE INSERT ON staff_roster FOR EACH ROW
  CALL sp_validate_roster(NEW.staff_id, NEW.work_date, NEW.group_id)$$

CREATE TRIGGER trg_staff_roster_bu BEFORE UPDATE ON staff_roster FOR EACH ROW
BEGIN
  IF NEW.staff_id <> OLD.staff_id OR NEW.work_date <> OLD.work_date THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A roster row cannot be moved to another employee or date';
  END IF;
  CALL sp_validate_roster(NEW.staff_id, NEW.work_date, NEW.group_id);
END$$

CREATE FUNCTION fn_services_amount(p_child_id INT UNSIGNED, p_month DATE) RETURNS DECIMAL(10,2)
READS SQL DATA
BEGIN
  RETURN COALESCE((
    SELECT SUM(s.price) FROM extra_services s
     WHERE s.service_id IN (SELECT cs.service_id FROM child_services cs
                             WHERE cs.child_id = p_child_id
                               AND cs.start_date <= LAST_DAY(p_month)
                               AND COALESCE(cs.end_date, '9999-12-31') >= DATE_FORMAT(p_month, '%Y-%m-01'))), 0);
END$$

CREATE PROCEDURE sp_validate_child_service(IN p_id INT UNSIGNED, IN p_child_id INT UNSIGNED, IN p_service_id SMALLINT UNSIGNED,
                                           IN p_from DATE, IN p_to DATE)
BEGIN
  IF EXISTS (SELECT 1 FROM child_services
              WHERE child_id = p_child_id AND service_id = p_service_id
                AND (p_id IS NULL OR child_service_id <> p_id)
                AND start_date <= COALESCE(p_to, '9999-12-31') AND COALESCE(end_date, '9999-12-31') >= p_from) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'This service is already connected to the child for an overlapping period';
  END IF;
END$$

CREATE TRIGGER trg_child_services_bi BEFORE INSERT ON child_services FOR EACH ROW
BEGIN
  DECLARE v_billing VARCHAR(10);
  DECLARE v_active TINYINT;
  SELECT billing, is_active INTO v_billing, v_active FROM extra_services WHERE service_id = NEW.service_id;
  IF v_active = 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'This service is no longer offered';
  END IF;
  IF v_billing = 'one_time' THEN
    SET NEW.end_date = NEW.start_date;
  END IF;
  SET NEW.added_by = USER();
  CALL sp_validate_child_service(NULL, NEW.child_id, NEW.service_id, NEW.start_date, NEW.end_date);
END$$

CREATE TRIGGER trg_child_services_bu BEFORE UPDATE ON child_services FOR EACH ROW
BEGIN
  IF NEW.child_id <> OLD.child_id OR NEW.service_id <> OLD.service_id THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A service row cannot be moved to another child or service';
  END IF;
  IF (SELECT billing FROM extra_services WHERE service_id = NEW.service_id) = 'one_time' THEN
    SET NEW.end_date = NEW.start_date;
  END IF;
  CALL sp_validate_child_service(OLD.child_service_id, NEW.child_id, NEW.service_id, NEW.start_date, NEW.end_date);
END$$

CREATE PROCEDURE sp_validate_doc_type(IN p_doc_type_id TINYINT UNSIGNED, IN p_for VARCHAR(5))
BEGIN
  IF NOT EXISTS (SELECT 1 FROM document_types WHERE doc_type_id = p_doc_type_id AND applies_to = p_for) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'This document type is not meant for this person';
  END IF;
END$$

CREATE TRIGGER trg_staff_documents_bi BEFORE INSERT ON staff_documents FOR EACH ROW
BEGIN
  CALL sp_validate_doc_type(NEW.doc_type_id, 'staff');
  SET NEW.uploaded_by = USER();
END$$

CREATE TRIGGER trg_staff_documents_bu BEFORE UPDATE ON staff_documents FOR EACH ROW
BEGIN
  IF NEW.staff_id <> OLD.staff_id OR NEW.doc_type_id <> OLD.doc_type_id THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A document cannot be moved to another employee or another type';
  END IF;
  SET NEW.uploaded_by = USER();
END$$

CREATE TRIGGER trg_document_types_bu BEFORE UPDATE ON document_types FOR EACH ROW
BEGIN
  IF NEW.applies_to <> OLD.applies_to
     AND (EXISTS (SELECT 1 FROM child_documents WHERE doc_type_id = OLD.doc_type_id)
          OR EXISTS (SELECT 1 FROM staff_documents WHERE doc_type_id = OLD.doc_type_id)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Documents of this type already exist: it cannot change between children and staff';
  END IF;
END$$

CREATE FUNCTION fn_retention_years() RETURNS TINYINT
DETERMINISTIC NO SQL
RETURN 5$$

CREATE FUNCTION fn_must_keep(p_date DATE) RETURNS TINYINT
NOT DETERMINISTIC NO SQL
RETURN p_date >= CURDATE() - INTERVAL fn_retention_years() YEAR$$

CREATE TRIGGER trg_attendance_bd BEFORE DELETE ON attendance FOR EACH ROW
BEGIN
  IF fn_must_keep(OLD.attendance_date) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Archive: attendance is kept for 5 years and cannot be deleted';
  END IF;
END$$
CREATE TRIGGER trg_charges_bd BEFORE DELETE ON charges FOR EACH ROW
BEGIN
  IF fn_must_keep(OLD.period_month) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Archive: invoices are kept for 5 years and cannot be deleted';
  END IF;
END$$
CREATE TRIGGER trg_menu_bd BEFORE DELETE ON menu FOR EACH ROW
BEGIN
  IF OLD.menu_date < CURDATE() AND fn_must_keep(OLD.menu_date) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Archive: the menu of past days is kept for 5 years and cannot be deleted';
  END IF;
END$$
CREATE TRIGGER trg_annual_plan_bd BEFORE DELETE ON annual_plan FOR EACH ROW
BEGIN
  IF OLD.end_date < CURDATE() AND fn_must_keep(OLD.start_date) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Archive: past events of the annual plan are kept for 5 years and cannot be deleted';
  END IF;
END$$
CREATE TRIGGER trg_staff_leaves_bd BEFORE DELETE ON staff_leaves FOR EACH ROW
BEGIN
  IF OLD.end_date < CURDATE() AND fn_must_keep(OLD.start_date) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Archive: past leaves are kept for 5 years and cannot be deleted';
  END IF;
END$$

DELIMITER ;

DELIMITER $$

CREATE PROCEDURE sp_register_child(
  IN  p_last VARCHAR(50), IN p_first VARCHAR(50), IN p_middle VARCHAR(50),
  IN  p_birth DATE, IN p_gender CHAR(1), IN p_address VARCHAR(200), IN p_fee_plan_id INT UNSIGNED,
  IN  p_par_last VARCHAR(50), IN p_par_first VARCHAR(50), IN p_par_middle VARCHAR(50),
  IN  p_par_phone VARCHAR(20), IN p_par_email VARCHAR(100), IN p_relationship VARCHAR(15),
  OUT p_child_id INT UNSIGNED, OUT p_parent_id INT UNSIGNED)
BEGIN
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    SET p_child_id = NULL, p_parent_id = NULL;
    RESIGNAL;
  END;

  START TRANSACTION;
  INSERT INTO children (last_name, first_name, middle_name, birth_date, gender, address, fee_plan_id)
  VALUES (p_last, p_first, p_middle, p_birth, p_gender, p_address, p_fee_plan_id);
  SET p_child_id = LAST_INSERT_ID();

  SET p_parent_id = (SELECT parent_id FROM parents WHERE phone = p_par_phone);
  IF p_parent_id IS NULL THEN
    INSERT INTO parents (last_name, first_name, middle_name, phone, email, address)
    VALUES (p_par_last, p_par_first, p_par_middle, p_par_phone, p_par_email, p_address);
    SET p_parent_id = LAST_INSERT_ID();
  END IF;

  INSERT INTO child_parent (child_id, parent_id, relationship, is_primary_contact)
  VALUES (p_child_id, p_parent_id, p_relationship, 1);
  COMMIT;

  SELECT p_child_id AS child_id, p_parent_id AS parent_id, 'Child and parent registered' AS result;
END$$

CREATE PROCEDURE sp_add_parent(
  IN p_child_id INT UNSIGNED,
  IN p_par_last VARCHAR(50), IN p_par_first VARCHAR(50), IN p_par_middle VARCHAR(50),
  IN p_par_phone VARCHAR(20), IN p_par_email VARCHAR(100), IN p_relationship VARCHAR(15),
  IN p_is_primary TINYINT)
BEGIN
  DECLARE v_parent_id INT UNSIGNED;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  SET v_parent_id = (SELECT parent_id FROM parents WHERE phone = p_par_phone);
  IF v_parent_id IS NULL THEN
    INSERT INTO parents (last_name, first_name, middle_name, phone, email)
    VALUES (p_par_last, p_par_first, p_par_middle, p_par_phone, p_par_email);
    SET v_parent_id = LAST_INSERT_ID();
  END IF;
  IF p_is_primary = 1 THEN
    UPDATE child_parent SET is_primary_contact = 0 WHERE child_id = p_child_id AND is_primary_contact = 1;
  END IF;
  INSERT INTO child_parent (child_id, parent_id, relationship, is_primary_contact)
  VALUES (p_child_id, v_parent_id, p_relationship, p_is_primary);
  COMMIT;

  SELECT v_parent_id AS parent_id, 'Parent linked to child' AS result;
END$$

CREATE PROCEDURE sp_enroll_child(IN p_child_id INT UNSIGNED, IN p_group_id INT UNSIGNED, IN p_start_date DATE)
BEGIN
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  IF p_start_date > CURDATE() THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Enrollment start date cannot be in the future';
  END IF;

  COMMIT;
  SET TRANSACTION ISOLATION LEVEL READ COMMITTED;
  START TRANSACTION;
  INSERT INTO enrollments (child_id, group_id, start_date) VALUES (p_child_id, p_group_id, p_start_date);
  COMMIT;

  SELECT CONCAT('Enrolled. Group "', group_name, '": ', enrolled, ' of ', capacity, ' places taken') AS result
    FROM v_group_overview WHERE group_id = p_group_id;
END$$

CREATE PROCEDURE sp_transfer_child(IN p_child_id INT UNSIGNED, IN p_new_group_id INT UNSIGNED,
                                   IN p_transfer_date DATE, IN p_reason VARCHAR(255))
BEGIN
  DECLARE v_enr_id    INT UNSIGNED;
  DECLARE v_old_group INT UNSIGNED;
  DECLARE v_old_start DATE;
  DECLARE v_locked    INT;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  IF p_transfer_date > CURDATE() THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Transfer date cannot be in the future';
  END IF;

  COMMIT;
  SET TRANSACTION ISOLATION LEVEL READ COMMITTED;
  START TRANSACTION;
  SET v_old_group = (SELECT group_id FROM enrollments WHERE child_id = p_child_id AND end_date IS NULL);
  SELECT COUNT(*) INTO v_locked FROM kg_groups WHERE group_id IN (v_old_group, p_new_group_id) FOR UPDATE;
  SELECT enrollment_id, group_id, start_date INTO v_enr_id, v_old_group, v_old_start
    FROM enrollments WHERE child_id = p_child_id AND end_date IS NULL FOR UPDATE;
  IF v_enr_id IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Child has no current enrollment';
  END IF;
  IF v_old_group = p_new_group_id THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Child is already in this group';
  END IF;
  IF p_transfer_date <= v_old_start THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Transfer date must be later than the start of the current enrollment';
  END IF;

  UPDATE enrollments SET end_date = p_transfer_date - INTERVAL 1 DAY, end_reason = 'transfer'
   WHERE enrollment_id = v_enr_id;
  INSERT INTO enrollments (child_id, group_id, start_date) VALUES (p_child_id, p_new_group_id, p_transfer_date);
  INSERT INTO group_transfers (child_id, from_group_id, to_group_id, transfer_date, reason, performed_by)
  VALUES (p_child_id, v_old_group, p_new_group_id, p_transfer_date, p_reason, USER());
  COMMIT;

  SELECT 'Child transferred' AS result, v_old_group AS from_group_id, p_new_group_id AS to_group_id, p_transfer_date AS transfer_date;
END$$

CREATE PROCEDURE sp_withdraw_child(IN p_child_id INT UNSIGNED, IN p_end_date DATE, IN p_reason VARCHAR(10))
BEGIN
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  IF p_reason NOT IN ('graduated','withdrawn') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Reason must be graduated or withdrawn';
  END IF;
  START TRANSACTION;
  UPDATE enrollments SET end_date = p_end_date, end_reason = p_reason WHERE child_id = p_child_id AND end_date IS NULL;
  UPDATE children SET status = p_reason WHERE child_id = p_child_id;
  COMMIT;
  SELECT CONCAT('Child marked as ', p_reason) AS result;
END$$

CREATE PROCEDURE sp_assign_teacher(IN p_group_id INT UNSIGNED, IN p_staff_id INT UNSIGNED,
                                   IN p_role VARCHAR(10), IN p_start_date DATE)
BEGIN
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  IF EXISTS (SELECT 1 FROM group_teachers WHERE group_id = p_group_id AND staff_id = p_staff_id AND end_date IS NULL) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'This staff member is already assigned to the group';
  END IF;
  IF p_role = 'lead' AND EXISTS (SELECT 1 FROM group_teachers
                                  WHERE staff_id = p_staff_id AND role = 'lead' AND end_date IS NULL AND group_id <> p_group_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'This teacher is already the lead teacher of another group';
  END IF;

  START TRANSACTION;
  IF p_role = 'lead' THEN
    UPDATE group_teachers SET end_date = p_start_date - INTERVAL 1 DAY
     WHERE group_id = p_group_id AND role = 'lead' AND end_date IS NULL;
  END IF;
  INSERT INTO group_teachers (group_id, staff_id, role, start_date) VALUES (p_group_id, p_staff_id, p_role, p_start_date);
  COMMIT;

  SELECT g.name AS group_name, CONCAT(s.last_name, ' ', s.first_name) AS teacher, gt.role, gt.start_date
    FROM group_teachers gt JOIN kg_groups g ON g.group_id = gt.group_id JOIN staff s ON s.staff_id = gt.staff_id
   WHERE gt.group_id = p_group_id AND gt.end_date IS NULL ORDER BY gt.role;
END$$

CREATE PROCEDURE sp_open_attendance_sheet(IN p_group_id INT UNSIGNED, IN p_date DATE, IN p_staff_id INT UNSIGNED)
BEGIN
  DECLARE v_me    INT UNSIGNED;
  DECLARE v_staff INT UNSIGNED;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  SET v_me = fn_current_staff_id();
  SET v_staff = COALESCE(v_me, p_staff_id);
  IF v_staff IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Specify the staff member who records attendance';
  END IF;
  IF v_me IS NOT NULL AND fn_is_group_staff(p_group_id, v_me, p_date) = 0 THEN
    SIGNAL SQLSTATE '42000' SET MESSAGE_TEXT = 'Access denied: you are not assigned to this group';
  END IF;

  START TRANSACTION;
  INSERT INTO attendance (enrollment_id, attendance_date, status, marked_by)
  SELECT e.enrollment_id, p_date, 'present', v_staff
    FROM enrollments e
   WHERE e.group_id = p_group_id AND e.start_date <= p_date AND (e.end_date IS NULL OR e.end_date >= p_date)
     AND NOT EXISTS (SELECT 1 FROM attendance a WHERE a.enrollment_id = e.enrollment_id AND a.attendance_date = p_date);
  COMMIT;

  SELECT a.attendance_id, CONCAT(c.last_name, ' ', c.first_name) AS child_name, a.status, a.arrival_time, a.departure_time, a.note
    FROM attendance a JOIN enrollments e ON e.enrollment_id = a.enrollment_id JOIN children c ON c.child_id = e.child_id
   WHERE e.group_id = p_group_id AND a.attendance_date = p_date
   ORDER BY child_name;
END$$

CREATE PROCEDURE sp_mark_attendance(IN p_child_id INT UNSIGNED, IN p_date DATE, IN p_status VARCHAR(10),
                                    IN p_arrival TIME, IN p_departure TIME, IN p_note VARCHAR(200), IN p_staff_id INT UNSIGNED)
BEGIN
  DECLARE v_me    INT UNSIGNED;
  DECLARE v_staff INT UNSIGNED;
  DECLARE v_enr   INT UNSIGNED;
  DECLARE v_group INT UNSIGNED;
  DECLARE v_att   INT UNSIGNED;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  SET v_me = fn_current_staff_id();
  SET v_staff = COALESCE(v_me, p_staff_id);
  IF v_staff IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Specify the staff member who records attendance';
  END IF;

  SELECT enrollment_id, group_id INTO v_enr, v_group
    FROM enrollments
   WHERE child_id = p_child_id AND start_date <= p_date AND (end_date IS NULL OR end_date >= p_date)
   LIMIT 1;
  IF v_enr IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Child was not enrolled in any group on that date';
  END IF;
  IF v_me IS NOT NULL AND fn_is_group_staff(v_group, v_me, p_date) = 0 THEN
    SIGNAL SQLSTATE '42000' SET MESSAGE_TEXT = 'Access denied: this child is not in your group';
  END IF;

  START TRANSACTION;
  SET v_att = (SELECT attendance_id FROM attendance WHERE enrollment_id = v_enr AND attendance_date = p_date);
  IF v_att IS NULL THEN
    INSERT INTO attendance (enrollment_id, attendance_date, status, arrival_time, departure_time, marked_by, note)
    VALUES (v_enr, p_date, p_status, p_arrival, p_departure, v_staff, p_note);
  ELSE
    UPDATE attendance
       SET status = p_status, arrival_time = p_arrival, departure_time = p_departure, marked_by = v_staff, note = p_note
     WHERE attendance_id = v_att;
  END IF;
  COMMIT;

  SELECT CONCAT(c.last_name, ' ', c.first_name) AS child_name, p_date AS attendance_date, p_status AS status, 'Attendance saved' AS result
    FROM children c WHERE c.child_id = p_child_id;
END$$

CREATE PROCEDURE sp_generate_monthly_charges(IN p_month DATE)
BEGIN
  DECLARE v_period DATE;
  DECLARE v_n INT DEFAULT 0;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  SET v_period = DATE_FORMAT(p_month, '%Y-%m-01');

  START TRANSACTION;
  INSERT INTO charges (child_id, period_month, base_amount, discount_amount, benefit_id, services_amount, amount, due_date, description)
  SELECT t.child_id, v_period, t.fee, t.disc, IF(t.disc > 0, t.bid, NULL), t.svc, t.fee - t.disc + t.svc, v_period + INTERVAL 9 DAY,
         CONCAT('Оплата за ', ELT(MONTH(v_period), 'январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль',
                'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'), ' ', YEAR(v_period))
    FROM (SELECT c.child_id, fp.monthly_fee AS fee,
                 fn_benefit_discount(c.child_id, v_period, fp.monthly_fee) AS disc,
                 fn_best_benefit(c.child_id, v_period, fp.monthly_fee) AS bid,
                 fn_services_amount(c.child_id, v_period) AS svc
            FROM children c
            JOIN fee_plans fp ON fp.fee_plan_id = c.fee_plan_id
           WHERE EXISTS (SELECT 1 FROM enrollments e
                          WHERE e.child_id = c.child_id AND e.start_date <= LAST_DAY(v_period)
                            AND COALESCE(e.end_date, '9999-12-31') >= v_period)
             AND NOT EXISTS (SELECT 1 FROM charges ch WHERE ch.child_id = c.child_id AND ch.period_month = v_period)) t
   ORDER BY t.child_id;
  SET v_n = ROW_COUNT();
  CALL sp_fill_charge_services(v_period);
  COMMIT;

  SELECT v_period AS period_month, v_n AS charges_created;
END$$

CREATE PROCEDURE sp_register_payment(IN p_charge_id INT UNSIGNED, IN p_parent_id INT UNSIGNED, IN p_amount DECIMAL(10,2),
                                     IN p_method VARCHAR(15), IN p_receipt_no VARCHAR(30), IN p_staff_id INT UNSIGNED)
BEGIN
  DECLARE v_staff INT UNSIGNED;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  SET v_staff = COALESCE(fn_current_staff_id(), p_staff_id);
  IF v_staff IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Specify the staff member who received the payment';
  END IF;

  COMMIT;
  SET TRANSACTION ISOLATION LEVEL READ COMMITTED;
  START TRANSACTION;
  INSERT INTO payments (charge_id, parent_id, amount, payment_date, method, receipt_no, received_by)
  VALUES (p_charge_id, p_parent_id, p_amount, CURDATE(), p_method,
          COALESCE(p_receipt_no, CONCAT('RC-', DATE_FORMAT(NOW(6), '%y%m%d%H%i%s%f'), '-', p_charge_id)), v_staff);
  COMMIT;

  SELECT * FROM v_charge_status WHERE charge_id = p_charge_id;
END$$

CREATE PROCEDURE sp_cancel_payment(IN p_payment_id INT UNSIGNED, IN p_reason VARCHAR(200))
BEGIN
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  START TRANSACTION;
  UPDATE payments SET status = 'cancelled', cancel_reason = p_reason
   WHERE payment_id = p_payment_id AND status = 'completed';
  IF ROW_COUNT() = 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Payment not found or already cancelled';
  END IF;
  COMMIT;
  SELECT 'Payment cancelled' AS result;
END$$

CREATE PROCEDURE sp_hire_staff(
  IN p_last VARCHAR(50), IN p_first VARCHAR(50), IN p_middle VARCHAR(50), IN p_position_id TINYINT UNSIGNED,
  IN p_phone VARCHAR(20), IN p_email VARCHAR(100), IN p_hire_date DATE, IN p_salary DECIMAL(10,2),
  OUT p_staff_id INT UNSIGNED)
BEGIN
  DECLARE v_salary DECIMAL(10,2);
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    SET p_staff_id = NULL;
    RESIGNAL;
  END;
  SET v_salary = COALESCE(p_salary, (SELECT default_salary FROM positions WHERE position_id = p_position_id));
  IF v_salary IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Specify the salary: this position has no default salary';
  END IF;

  START TRANSACTION;
  INSERT INTO staff (last_name, first_name, middle_name, position_id, phone, email, hire_date)
  VALUES (p_last, p_first, p_middle, p_position_id, p_phone, p_email, p_hire_date);
  SET p_staff_id = LAST_INSERT_ID();
  INSERT INTO salary_history (staff_id, effective_from, base_salary, reason)
  VALUES (p_staff_id, p_hire_date, v_salary, 'Приём на работу');
  INSERT INTO staff_profiles (staff_id) VALUES (p_staff_id);
  COMMIT;

  SELECT p_staff_id AS staff_id, v_salary AS base_salary, 'Employee hired' AS result;
END$$

CREATE PROCEDURE sp_change_salary(IN p_staff_id INT UNSIGNED, IN p_effective_from DATE,
                                  IN p_salary DECIMAL(10,2), IN p_reason VARCHAR(150))
BEGIN
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  IF NOT EXISTS (SELECT 1 FROM staff WHERE staff_id = p_staff_id AND is_active = 1) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Staff member is not active';
  END IF;
  IF p_effective_from < DATE_FORMAT(CURDATE(), '%Y-%m-01') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A salary change cannot take effect in a past month';
  END IF;
  START TRANSACTION;
  INSERT INTO salary_history (staff_id, effective_from, base_salary, reason)
  VALUES (p_staff_id, p_effective_from, p_salary, p_reason);
  COMMIT;
  SELECT 'Salary changed' AS result, fn_salary_on(p_staff_id, CURDATE()) AS current_salary;
END$$

CREATE PROCEDURE sp_dismiss_staff(IN p_staff_id INT UNSIGNED, IN p_last_day DATE)
BEGIN
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  IF NOT EXISTS (SELECT 1 FROM staff WHERE staff_id = p_staff_id AND is_active = 1) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Staff member is not active';
  END IF;
  IF p_last_day > CURDATE() THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Last working day cannot be in the future';
  END IF;
  START TRANSACTION;
  UPDATE staff SET is_active = 0, termination_date = p_last_day WHERE staff_id = p_staff_id;
  UPDATE group_teachers SET end_date = GREATEST(start_date, p_last_day)
   WHERE staff_id = p_staff_id AND end_date IS NULL;
  UPDATE schedule SET staff_id = NULL WHERE staff_id = p_staff_id;
  DELETE FROM staff_roster WHERE staff_id = p_staff_id AND work_date > p_last_day;
  COMMIT;
  SELECT 'Employee dismissed' AS result;
END$$

CREATE PROCEDURE sp_open_staff_day(IN p_date DATE)
BEGIN
  DECLARE v_n INT DEFAULT 0;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  START TRANSACTION;
  INSERT INTO staff_attendance (staff_id, work_date, status)
  SELECT s.staff_id, p_date, 'present'
    FROM staff s
   WHERE s.hire_date <= p_date AND (s.termination_date IS NULL OR s.termination_date >= p_date)
     AND fn_works_on(s.staff_id, p_date) = 1
     AND NOT EXISTS (SELECT 1 FROM staff_leaves l WHERE l.staff_id = s.staff_id AND p_date BETWEEN l.start_date AND l.end_date)
     AND NOT EXISTS (SELECT 1 FROM staff_attendance a WHERE a.staff_id = s.staff_id AND a.work_date = p_date)
   ORDER BY s.staff_id;
  SET v_n = ROW_COUNT();
  COMMIT;
  SELECT p_date AS work_date, v_n AS marked;
END$$

CREATE PROCEDURE sp_mark_staff(IN p_staff_id INT UNSIGNED, IN p_date DATE, IN p_status VARCHAR(10),
                               IN p_arrival TIME, IN p_note VARCHAR(200))
BEGIN
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  START TRANSACTION;
  INSERT INTO staff_attendance (staff_id, work_date, status, arrival_time, note)
  VALUES (p_staff_id, p_date, p_status, p_arrival, p_note)
  ON DUPLICATE KEY UPDATE status = VALUES(status), arrival_time = VALUES(arrival_time), note = VALUES(note);
  COMMIT;
  SELECT 'Timesheet saved' AS result;
END$$

CREATE PROCEDURE sp_generate_payroll(IN p_month DATE)
BEGIN
  DECLARE v_from DATE;
  DECLARE v_to   DATE;
  DECLARE v_norm INT;
  DECLARE v_n    INT DEFAULT 0;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  SET v_from = DATE_FORMAT(p_month, '%Y-%m-01');
  SET v_to   = LAST_DAY(v_from);
  SET v_norm = fn_workdays(v_from, v_to);
  IF v_from > CURDATE() THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Payroll cannot be calculated for a future month';
  END IF;

  START TRANSACTION;
  INSERT INTO payroll (staff_id, period_month, base_salary, norm_days, paid_days, sick_days, vacation_days, absent_days, late_days)
  SELECT x.staff_id, v_from, x.base, v_norm, GREATEST(x.employed - x.unpaid - x.absent, 0), x.sick, x.vac, x.absent, x.late
    FROM (SELECT s.staff_id,
                 fn_salary_on(s.staff_id, LEAST(v_to, COALESCE(s.termination_date, v_to))) AS base,
                 fn_workdays(GREATEST(s.hire_date, v_from), LEAST(COALESCE(s.termination_date, v_to), v_to)) AS employed,
                 fn_leave_days(s.staff_id, 'unpaid', v_from, v_to) AS unpaid,
                 fn_leave_days(s.staff_id, 'sick',   v_from, v_to) AS sick,
                 fn_leave_days(s.staff_id, 'vacation', v_from, v_to) + fn_leave_days(s.staff_id, 'study', v_from, v_to) AS vac,
                 fn_timesheet_days(s.staff_id, 'absent', v_from, v_to) AS absent,
                 fn_timesheet_days(s.staff_id, 'late',   v_from, v_to) AS late
            FROM staff s
           WHERE s.hire_date <= v_to
             AND (s.termination_date IS NULL OR s.termination_date >= v_from)
             AND NOT EXISTS (SELECT 1 FROM payroll p WHERE p.staff_id = s.staff_id AND p.period_month = v_from)) x
   WHERE x.base IS NOT NULL
   ORDER BY x.staff_id;
  SET v_n = ROW_COUNT();
  COMMIT;

  SELECT v_from AS period_month, v_n AS rows_created;
END$$

CREATE PROCEDURE sp_approve_payroll(IN p_month DATE)
BEGIN
  DECLARE v_n INT;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  START TRANSACTION;
  UPDATE payroll SET status = 'approved'
   WHERE period_month = DATE_FORMAT(p_month, '%Y-%m-01') AND status = 'draft';
  SET v_n = ROW_COUNT();
  COMMIT;
  SELECT v_n AS rows_approved;
END$$

CREATE PROCEDURE sp_pay_payroll(IN p_month DATE, IN p_payroll_id INT UNSIGNED, IN p_paid_on DATE)
BEGIN
  DECLARE v_n INT;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  IF p_payroll_id IS NOT NULL AND
     NOT EXISTS (SELECT 1 FROM payroll WHERE payroll_id = p_payroll_id AND status = 'approved') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Payroll must be approved before it is paid';
  END IF;
  START TRANSACTION;
  UPDATE payroll SET status = 'paid', paid_on = COALESCE(p_paid_on, CURDATE())
   WHERE status = 'approved'
     AND (p_payroll_id IS NULL OR payroll_id = p_payroll_id)
     AND (p_payroll_id IS NOT NULL OR period_month = DATE_FORMAT(p_month, '%Y-%m-01'));
  SET v_n = ROW_COUNT();
  COMMIT;
  SELECT v_n AS rows_paid;
END$$

CREATE PROCEDURE sp_recalculate_charges(IN p_month DATE)
BEGIN
  DECLARE v_period DATE;
  DECLARE v_updated INT DEFAULT 0;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    DROP TEMPORARY TABLE IF EXISTS tmp_recalc;
    RESIGNAL;
  END;
  SET v_period = DATE_FORMAT(p_month, '%Y-%m-01');

  DROP TEMPORARY TABLE IF EXISTS tmp_recalc;
  CREATE TEMPORARY TABLE tmp_recalc AS
  SELECT x.*,
         CASE WHEN x.old_amount > 0 AND x.paid >= x.old_amount                  THEN 'kept_paid'
              WHEN x.fee - x.disc + x.svc < x.paid                               THEN 'conflict'
              WHEN x.fee = x.old_base AND x.disc = x.old_disc AND x.svc = x.old_svc
                   AND COALESCE(x.bid, 0) = COALESCE(x.old_benefit, 0)           THEN 'unchanged'
              ELSE 'updated' END AS action
    FROM (SELECT ch.charge_id, ch.child_id, ch.base_amount AS old_base, ch.discount_amount AS old_disc,
                 ch.services_amount AS old_svc, ch.amount AS old_amount, ch.benefit_id AS old_benefit,
                 fp.monthly_fee AS fee,
                 fn_benefit_discount(ch.child_id, v_period, fp.monthly_fee) AS disc,
                 IF(fn_benefit_discount(ch.child_id, v_period, fp.monthly_fee) > 0,
                    fn_best_benefit(ch.child_id, v_period, fp.monthly_fee), NULL) AS bid,
                 fn_services_amount(ch.child_id, v_period) AS svc,
                 (SELECT COALESCE(SUM(p.amount), 0) FROM payments p
                   WHERE p.charge_id = ch.charge_id AND p.status = 'completed') AS paid
            FROM charges ch
            JOIN children c   ON c.child_id = ch.child_id
            JOIN fee_plans fp ON fp.fee_plan_id = c.fee_plan_id
           WHERE ch.period_month = v_period) x;

  START TRANSACTION;
  UPDATE charges ch JOIN tmp_recalc t ON t.charge_id = ch.charge_id
     SET ch.base_amount = t.fee, ch.discount_amount = t.disc, ch.benefit_id = t.bid,
         ch.services_amount = t.svc, ch.amount = t.fee - t.disc + t.svc
   WHERE t.action = 'updated';
  SET v_updated = ROW_COUNT();
  DELETE FROM charge_services WHERE charge_id IN (SELECT charge_id FROM tmp_recalc WHERE action = 'updated');
  CALL sp_fill_charge_services(v_period);
  COMMIT;

  SELECT v_period AS period_month, v_updated AS updated,
         SUM(action = 'unchanged') AS unchanged, SUM(action = 'kept_paid') AS kept_paid, SUM(action = 'conflict') AS conflicts
    FROM tmp_recalc;

  SELECT t.charge_id, CONCAT(c.last_name, ' ', c.first_name) AS child_name, t.action,
         t.old_amount, t.fee - t.disc + t.svc AS new_amount, t.paid, b.name AS benefit, t.svc AS services
    FROM tmp_recalc t
    JOIN children c ON c.child_id = t.child_id
    LEFT JOIN benefits b ON b.benefit_id = t.bid
   WHERE t.action IN ('updated', 'conflict')
   ORDER BY t.action, child_name;
  DROP TEMPORARY TABLE tmp_recalc;
END$$

CREATE PROCEDURE sp_recalculate_payroll(IN p_month DATE)
BEGIN
  DECLARE v_from DATE;
  DECLARE v_to   DATE;
  DECLARE v_norm INT;
  DECLARE v_reverted INT DEFAULT 0;
  DECLARE v_updated  INT DEFAULT 0;
  DECLARE v_created  INT DEFAULT 0;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  SET v_from = DATE_FORMAT(p_month, '%Y-%m-01');
  SET v_to   = LAST_DAY(v_from);
  SET v_norm = fn_workdays(v_from, v_to);
  IF v_from > CURDATE() THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Payroll cannot be calculated for a future month';
  END IF;

  START TRANSACTION;
  UPDATE payroll SET status = 'draft' WHERE period_month = v_from AND status = 'approved';
  SET v_reverted = ROW_COUNT();

  UPDATE payroll p
    JOIN (SELECT s.staff_id,
                 fn_salary_on(s.staff_id, LEAST(v_to, COALESCE(s.termination_date, v_to))) AS base,
                 fn_workdays(GREATEST(s.hire_date, v_from), LEAST(COALESCE(s.termination_date, v_to), v_to)) AS employed,
                 fn_leave_days(s.staff_id, 'unpaid', v_from, v_to) AS unpaid,
                 fn_leave_days(s.staff_id, 'sick',   v_from, v_to) AS sick,
                 fn_leave_days(s.staff_id, 'vacation', v_from, v_to) + fn_leave_days(s.staff_id, 'study', v_from, v_to) AS vac,
                 fn_timesheet_days(s.staff_id, 'absent', v_from, v_to) AS absent,
                 fn_timesheet_days(s.staff_id, 'late',   v_from, v_to) AS late
            FROM staff s
           WHERE s.hire_date <= v_to AND (s.termination_date IS NULL OR s.termination_date >= v_from)) x
      ON x.staff_id = p.staff_id
     SET p.base_salary = x.base, p.norm_days = v_norm, p.paid_days = GREATEST(x.employed - x.unpaid - x.absent, 0),
         p.sick_days = x.sick, p.vacation_days = x.vac, p.absent_days = x.absent, p.late_days = x.late
   WHERE p.period_month = v_from AND p.status = 'draft' AND x.base IS NOT NULL;
  SET v_updated = ROW_COUNT();

  INSERT INTO payroll (staff_id, period_month, base_salary, norm_days, paid_days, sick_days, vacation_days, absent_days, late_days)
  SELECT x.staff_id, v_from, x.base, v_norm, GREATEST(x.employed - x.unpaid - x.absent, 0), x.sick, x.vac, x.absent, x.late
    FROM (SELECT s.staff_id,
                 fn_salary_on(s.staff_id, LEAST(v_to, COALESCE(s.termination_date, v_to))) AS base,
                 fn_workdays(GREATEST(s.hire_date, v_from), LEAST(COALESCE(s.termination_date, v_to), v_to)) AS employed,
                 fn_leave_days(s.staff_id, 'unpaid', v_from, v_to) AS unpaid,
                 fn_leave_days(s.staff_id, 'sick',   v_from, v_to) AS sick,
                 fn_leave_days(s.staff_id, 'vacation', v_from, v_to) + fn_leave_days(s.staff_id, 'study', v_from, v_to) AS vac,
                 fn_timesheet_days(s.staff_id, 'absent', v_from, v_to) AS absent,
                 fn_timesheet_days(s.staff_id, 'late',   v_from, v_to) AS late
            FROM staff s
           WHERE s.hire_date <= v_to
             AND (s.termination_date IS NULL OR s.termination_date >= v_from)
             AND NOT EXISTS (SELECT 1 FROM payroll p WHERE p.staff_id = s.staff_id AND p.period_month = v_from)) x
   WHERE x.base IS NOT NULL
   ORDER BY x.staff_id;
  SET v_created = ROW_COUNT();
  COMMIT;

  SELECT v_from AS period_month, v_reverted AS reverted_to_draft, v_updated AS rows_recalculated, v_created AS rows_created,
         (SELECT COUNT(*) FROM payroll WHERE period_month = v_from AND status = 'paid') AS kept_paid,
         (SELECT COUNT(*) FROM payroll WHERE period_month = v_from) AS rows_total;
END$$

CREATE PROCEDURE sp_update_child(IN p_child_id INT UNSIGNED, IN p_last VARCHAR(50), IN p_first VARCHAR(50), IN p_middle VARCHAR(50),
                                 IN p_birth DATE, IN p_gender CHAR(1), IN p_address VARCHAR(200), IN p_fee_plan_id INT UNSIGNED,
                                 IN p_status VARCHAR(10), IN p_registered_on DATE)
BEGIN
  DECLARE v_old VARCHAR(10);
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  SELECT status INTO v_old FROM children WHERE child_id = p_child_id;
  IF v_old IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Child not found';
  END IF;
  START TRANSACTION;
  IF p_status <> 'active' THEN
    UPDATE enrollments SET end_date = GREATEST(start_date, CURDATE()), end_reason = p_status
     WHERE child_id = p_child_id AND end_date IS NULL;
  END IF;
  UPDATE children
     SET last_name = p_last, first_name = p_first, middle_name = p_middle, birth_date = p_birth, gender = p_gender,
         address = p_address, fee_plan_id = p_fee_plan_id, status = p_status,
         registered_on = COALESCE(p_registered_on, registered_on)
   WHERE child_id = p_child_id;
  COMMIT;
  SELECT 'Child saved' AS result;
END$$

CREATE PROCEDURE sp_set_child_parent(IN p_child_id INT UNSIGNED, IN p_parent_id INT UNSIGNED, IN p_relationship VARCHAR(12),
                                     IN p_is_primary TINYINT, IN p_can_pick_up TINYINT)
BEGIN
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  IF NOT EXISTS (SELECT 1 FROM child_parent WHERE child_id = p_child_id AND parent_id = p_parent_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'This parent is not linked to the child';
  END IF;
  START TRANSACTION;
  IF p_is_primary = 1 THEN
    UPDATE child_parent SET is_primary_contact = 0 WHERE child_id = p_child_id AND parent_id <> p_parent_id;
  END IF;
  UPDATE child_parent SET relationship = p_relationship, is_primary_contact = p_is_primary, can_pick_up = p_can_pick_up
   WHERE child_id = p_child_id AND parent_id = p_parent_id;
  COMMIT;
  SELECT 'Link saved' AS result;
END$$

CREATE PROCEDURE sp_unlink_parent(IN p_child_id INT UNSIGNED, IN p_parent_id INT UNSIGNED)
BEGIN
  DECLARE v_primary TINYINT;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  SELECT is_primary_contact INTO v_primary FROM child_parent WHERE child_id = p_child_id AND parent_id = p_parent_id;
  IF v_primary IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'This parent is not linked to the child';
  END IF;
  IF (SELECT COUNT(*) FROM child_parent WHERE child_id = p_child_id) = 1 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A child must keep at least one parent or guardian';
  END IF;
  START TRANSACTION;
  DELETE FROM child_parent WHERE child_id = p_child_id AND parent_id = p_parent_id;
  IF v_primary = 1 THEN
    UPDATE child_parent SET is_primary_contact = 1 WHERE child_id = p_child_id ORDER BY parent_id LIMIT 1;
  END IF;
  COMMIT;
  SELECT 'Parent unlinked' AS result;
END$$

CREATE PROCEDURE sp_delete_child(IN p_child_id INT UNSIGNED)
BEGIN
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    DROP TEMPORARY TABLE IF EXISTS tmp_del_parents;
    RESIGNAL;
  END;
  IF EXISTS (SELECT 1 FROM enrollments WHERE child_id = p_child_id) OR EXISTS (SELECT 1 FROM charges WHERE child_id = p_child_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Child has history (groups or invoices): set the status withdrawn instead of deleting';
  END IF;
  DROP TEMPORARY TABLE IF EXISTS tmp_del_parents;
  CREATE TEMPORARY TABLE tmp_del_parents AS SELECT parent_id FROM child_parent WHERE child_id = p_child_id;
  START TRANSACTION;
  DELETE FROM child_documents WHERE child_id = p_child_id;
  DELETE FROM child_benefits  WHERE child_id = p_child_id;
  DELETE FROM child_allergies WHERE child_id = p_child_id;
  DELETE FROM vaccinations    WHERE child_id = p_child_id;
  DELETE FROM medical_records WHERE child_id = p_child_id;
  DELETE FROM child_parent    WHERE child_id = p_child_id;
  DELETE FROM parents
   WHERE parent_id IN (SELECT parent_id FROM tmp_del_parents)
     AND NOT EXISTS (SELECT 1 FROM child_parent cp WHERE cp.parent_id = parents.parent_id)
     AND NOT EXISTS (SELECT 1 FROM payments pm WHERE pm.parent_id = parents.parent_id);
  DELETE FROM children WHERE child_id = p_child_id;
  COMMIT;
  DROP TEMPORARY TABLE tmp_del_parents;
  SELECT 'Child deleted' AS result;
END$$

CREATE PROCEDURE sp_assign_roster(IN p_staff_id INT UNSIGNED, IN p_group_id INT UNSIGNED, IN p_shift_id TINYINT UNSIGNED,
                                  IN p_from DATE, IN p_to DATE, IN p_pattern VARCHAR(10))
BEGIN
  DECLARE v_n INT DEFAULT 0;
  DECLARE v_skipped INT DEFAULT 0;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    DROP TEMPORARY TABLE IF EXISTS tmp_roster_days;
    RESIGNAL;
  END;
  IF p_from IS NULL OR p_to IS NULL OR p_to < p_from THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'The end of the period is before its start';
  END IF;
  IF DATEDIFF(p_to, p_from) > 92 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A roster can be set for at most three months at a time';
  END IF;
  IF p_pattern NOT IN ('weekdays', 'daily', '2x2') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Unknown roster pattern';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM staff WHERE staff_id = p_staff_id AND is_active = 1) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Staff member is not active';
  END IF;

  DROP TEMPORARY TABLE IF EXISTS tmp_roster_days;
  CREATE TEMPORARY TABLE tmp_roster_days (d DATE NOT NULL PRIMARY KEY, ok TINYINT NOT NULL);
  INSERT INTO tmp_roster_days (d, ok)
  WITH RECURSIVE cal (d) AS (
    SELECT p_from
    UNION ALL
    SELECT d + INTERVAL 1 DAY FROM cal WHERE d < p_to
  )
  SELECT cal.d,
         (s.hire_date <= cal.d AND (s.termination_date IS NULL OR s.termination_date >= cal.d)
          AND NOT EXISTS (SELECT 1 FROM staff_leaves l WHERE l.staff_id = s.staff_id AND cal.d BETWEEN l.start_date AND l.end_date))
    FROM cal JOIN staff s ON s.staff_id = p_staff_id
   WHERE CASE p_pattern WHEN 'weekdays' THEN WEEKDAY(cal.d) < 5
                        WHEN 'daily'    THEN 1
                        ELSE MOD(DATEDIFF(cal.d, p_from), 4) < 2 END;
  SELECT COUNT(*) INTO v_skipped FROM tmp_roster_days WHERE ok = 0;

  START TRANSACTION;
  DELETE FROM staff_roster WHERE staff_id = p_staff_id AND work_date BETWEEN p_from AND p_to;
  INSERT INTO staff_roster (staff_id, work_date, shift_id, group_id)
  SELECT p_staff_id, d, p_shift_id, p_group_id FROM tmp_roster_days WHERE ok = 1 ORDER BY d;
  SET v_n = ROW_COUNT();
  COMMIT;
  DROP TEMPORARY TABLE tmp_roster_days;
  SELECT v_n AS days_assigned, v_skipped AS days_skipped;
END$$

CREATE PROCEDURE sp_clear_roster(IN p_staff_id INT UNSIGNED, IN p_from DATE, IN p_to DATE)
BEGIN
  DECLARE v_n INT;
  DELETE FROM staff_roster WHERE staff_id = p_staff_id AND work_date BETWEEN p_from AND p_to;
  SET v_n = ROW_COUNT();
  SELECT v_n AS days_removed;
END$$

CREATE PROCEDURE sp_copy_roster_week(IN p_src DATE, IN p_dst DATE)
BEGIN
  DECLARE v_src DATE;
  DECLARE v_dst DATE;
  DECLARE v_shift INT;
  DECLARE v_n INT DEFAULT 0;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    DROP TEMPORARY TABLE IF EXISTS tmp_roster_copy;
    RESIGNAL;
  END;
  SET v_src = p_src - INTERVAL WEEKDAY(p_src) DAY;
  SET v_dst = p_dst - INTERVAL WEEKDAY(p_dst) DAY;
  SET v_shift = DATEDIFF(v_dst, v_src);
  IF v_shift = 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Choose another week to copy to';
  END IF;
  DROP TEMPORARY TABLE IF EXISTS tmp_roster_copy;
  CREATE TEMPORARY TABLE tmp_roster_copy AS
  SELECT r.staff_id, r.work_date + INTERVAL v_shift DAY AS work_date, r.shift_id, r.group_id, r.note
    FROM staff_roster r JOIN staff s ON s.staff_id = r.staff_id
   WHERE r.work_date BETWEEN v_src AND v_src + INTERVAL 6 DAY;

  START TRANSACTION;
  DELETE r FROM staff_roster r
   WHERE r.work_date BETWEEN v_dst AND v_dst + INTERVAL 6 DAY
     AND r.staff_id IN (SELECT staff_id FROM tmp_roster_copy);
  INSERT INTO staff_roster (staff_id, work_date, shift_id, group_id, note)
  SELECT t.staff_id, t.work_date, t.shift_id, t.group_id, t.note
    FROM tmp_roster_copy t JOIN staff s ON s.staff_id = t.staff_id
   WHERE s.hire_date <= t.work_date AND (s.termination_date IS NULL OR s.termination_date >= t.work_date)
     AND NOT EXISTS (SELECT 1 FROM staff_leaves l WHERE l.staff_id = t.staff_id AND t.work_date BETWEEN l.start_date AND l.end_date)
   ORDER BY t.staff_id, t.work_date;
  SET v_n = ROW_COUNT();
  COMMIT;
  DROP TEMPORARY TABLE tmp_roster_copy;
  SELECT v_dst AS week_start, v_n AS days_copied;
END$$

CREATE PROCEDURE sp_roster_coverage(IN p_date DATE)
BEGIN
  WITH RECURSIVE slots (st) AS (
    SELECT fn_kg_open_time()
    UNION ALL
    SELECT ADDTIME(st, '00:30:00') FROM slots WHERE ADDTIME(st, '00:30:00') < fn_kg_close_time()
  ),
  gs AS (
    SELECT g.group_id, s.st,
           EXISTS (SELECT 1 FROM staff_roster r JOIN work_shifts w ON w.shift_id = r.shift_id
                    WHERE r.group_id = g.group_id AND r.work_date = p_date
                      AND w.start_time <= s.st AND w.end_time >= ADDTIME(s.st, '00:30:00')) AS covered
      FROM kg_groups g CROSS JOIN slots s
     WHERE g.is_active = 1
  )
  SELECT g.group_id, g.name AS group_name,
         (SELECT GROUP_CONCAT(CONCAT(st.last_name, ' ', st.first_name, ' — ', w.name, ' ',
                                     TIME_FORMAT(w.start_time, '%H:%i'), '–', TIME_FORMAT(w.end_time, '%H:%i'))
                              ORDER BY w.start_time SEPARATOR '; ')
            FROM staff_roster r JOIN staff st ON st.staff_id = r.staff_id JOIN work_shifts w ON w.shift_id = r.shift_id
           WHERE r.group_id = g.group_id AND r.work_date = p_date) AS on_duty,
         SUM(gs.covered) AS covered_slots, COUNT(*) AS total_slots,
         MIN(CASE WHEN gs.covered = 0 THEN gs.st END) AS gap_from,
         ADDTIME(MAX(CASE WHEN gs.covered = 0 THEN gs.st END), '00:30:00') AS gap_to
    FROM gs JOIN kg_groups g ON g.group_id = gs.group_id
   GROUP BY g.group_id, g.name
   ORDER BY g.group_id;
END$$

CREATE PROCEDURE sp_report_staffing(IN p_date DATE)
BEGIN
  DECLARE v_date DATE;
  SET v_date = COALESCE(p_date, CURDATE());

  SELECT p.position_id, p.title AS position, p.is_teaching,
         sp.effective_from, sp.order_no,
         COALESCE(sp.units, 0)                                  AS units,
         sp.salary,
         ROUND(COALESCE(sp.units, 0) * COALESCE(sp.salary, 0), 2) AS plan_fund,
         COUNT(s.staff_id)                                      AS filled,
         GREATEST(COALESCE(sp.units, 0) - COUNT(s.staff_id), 0) AS vacant,
         GREATEST(COUNT(s.staff_id) - COALESCE(sp.units, 0), 0) AS over_plan,
         COALESCE(SUM(fn_salary_on(s.staff_id, v_date)), 0)     AS actual_fund
    FROM positions p
    LEFT JOIN staffing_plan sp
           ON sp.position_id = p.position_id
          AND sp.effective_from = (SELECT MAX(x.effective_from) FROM staffing_plan x
                                    WHERE x.position_id = p.position_id AND x.effective_from <= v_date)
    LEFT JOIN staff s
           ON s.position_id = p.position_id AND s.hire_date <= v_date
          AND (s.termination_date IS NULL OR s.termination_date >= v_date)
   GROUP BY p.position_id, p.title, p.is_teaching, sp.effective_from, sp.order_no, sp.units, sp.salary
   ORDER BY p.position_id;

  SELECT p.position_id, p.title AS position, s.staff_id,
         CONCAT(s.last_name, ' ', s.first_name, COALESCE(CONCAT(' ', s.middle_name), '')) AS staff_name,
         s.hire_date, fn_salary_on(s.staff_id, v_date) AS salary
    FROM staff s JOIN positions p ON p.position_id = s.position_id
   WHERE s.hire_date <= v_date AND (s.termination_date IS NULL OR s.termination_date >= v_date)
   ORDER BY p.position_id, s.last_name, s.first_name;

  SELECT v_date AS as_of;
END$$

CREATE PROCEDURE sp_report_annual(IN p_year SMALLINT)
BEGIN
  DECLARE v_from DATE;
  DECLARE v_to   DATE;
  SET v_from = MAKEDATE(p_year, 1) + INTERVAL 8 MONTH;
  SET v_to   = v_from + INTERVAL 1 YEAR - INTERVAL 1 DAY;

  SELECT * FROM v_annual_plan WHERE start_date BETWEEN v_from AND v_to ORDER BY start_date, plan_item_id;

  WITH RECURSIVE m (month_start) AS (
    SELECT v_from
    UNION ALL
    SELECT month_start + INTERVAL 1 MONTH FROM m WHERE month_start + INTERVAL 1 MONTH <= v_to
  )
  SELECT m.month_start,
         (SELECT COUNT(*) FROM annual_plan a WHERE a.start_date BETWEEN m.month_start AND LAST_DAY(m.month_start)) AS events,
         (SELECT COUNT(*) FROM annual_plan a WHERE a.start_date BETWEEN m.month_start AND LAST_DAY(m.month_start)
                                                AND a.status = 'done') AS events_done,
         (SELECT COUNT(*) FROM charges ch WHERE ch.period_month = m.month_start) AS invoices,
         (SELECT COALESCE(SUM(ch.base_amount), 0) FROM charges ch WHERE ch.period_month = m.month_start) AS charged_base,
         (SELECT COALESCE(SUM(ch.discount_amount), 0) FROM charges ch WHERE ch.period_month = m.month_start) AS discounts,
         (SELECT COALESCE(SUM(ch.services_amount), 0) FROM charges ch WHERE ch.period_month = m.month_start) AS services,
         (SELECT COALESCE(SUM(ch.amount), 0) FROM charges ch WHERE ch.period_month = m.month_start) AS charged,
         (SELECT COALESCE(SUM(p.amount), 0) FROM payments p JOIN charges ch ON ch.charge_id = p.charge_id
           WHERE p.status = 'completed' AND ch.period_month = m.month_start) AS collected,
         (SELECT ROUND(COALESCE(SUM(sp.units * sp.salary), 0), 2) FROM staffing_plan sp
           WHERE sp.effective_from = (SELECT MAX(x.effective_from) FROM staffing_plan x
                                       WHERE x.position_id = sp.position_id AND x.effective_from <= LAST_DAY(m.month_start))) AS staffing_fund,
         (SELECT COALESCE(SUM(pr.gross), 0) FROM payroll pr WHERE pr.period_month = m.month_start) AS payroll_gross,
         (SELECT COALESCE(SUM(pr.net_pay), 0) FROM payroll pr WHERE pr.period_month = m.month_start) AS payroll_net
    FROM m ORDER BY m.month_start;
END$$

CREATE PROCEDURE sp_food_weekly_report(IN p_date DATE)
BEGIN
  DECLARE v_from DATE;
  DECLARE v_to   DATE;
  DECLARE v_child_days INT;
  DECLARE v_planned INT;
  SET v_from = p_date - INTERVAL WEEKDAY(p_date) DAY;
  SET v_to   = v_from + INTERVAL 6 DAY;

  DROP TEMPORARY TABLE IF EXISTS tmp_food_eaters;
  DROP TEMPORARY TABLE IF EXISTS tmp_food_days;
  DROP TEMPORARY TABLE IF EXISTS tmp_food_portions;

  CREATE TEMPORARY TABLE tmp_food_eaters AS
  WITH RECURSIVE cal (d) AS (
    SELECT v_from
    UNION ALL
    SELECT d + INTERVAL 1 DAY FROM cal WHERE d < v_to
  )
  SELECT cal.d, e.child_id, fp.includes_snack, fp.includes_dinner,
         EXISTS (SELECT 1 FROM attendance a2 JOIN enrollments e2 ON e2.enrollment_id = a2.enrollment_id
                  WHERE a2.attendance_date = cal.d AND e2.group_id = e.group_id) AS is_fact
    FROM cal
    JOIN enrollments e ON e.start_date <= cal.d AND (e.end_date IS NULL OR e.end_date >= cal.d)
    JOIN children c    ON c.child_id = e.child_id
    JOIN fee_plans fp  ON fp.fee_plan_id = c.fee_plan_id
    LEFT JOIN attendance a ON a.enrollment_id = e.enrollment_id AND a.attendance_date = cal.d
   WHERE WEEKDAY(cal.d) < 5
     AND EXISTS (SELECT 1 FROM menu m WHERE m.menu_date = cal.d)
     AND (a.status = 'present'
          OR (a.attendance_id IS NULL
              AND NOT EXISTS (SELECT 1 FROM attendance a3 JOIN enrollments e3 ON e3.enrollment_id = a3.enrollment_id
                               WHERE a3.attendance_date = cal.d AND e3.group_id = e.group_id)));

  CREATE TEMPORARY TABLE tmp_food_days AS
  SELECT d, COUNT(*) AS eaters, MIN(is_fact) AS is_fact,
         SUM(includes_snack) AS snack_eaters, SUM(includes_dinner) AS dinner_eaters
    FROM tmp_food_eaters GROUP BY d;

  CREATE TEMPORARY TABLE tmp_food_portions (
    d DATE NOT NULL, meal_type VARCHAR(10) NOT NULL, portions INT NOT NULL, cost DECIMAL(12,2) NOT NULL DEFAULT 0,
    PRIMARY KEY (d, meal_type));
  INSERT INTO tmp_food_portions (d, meal_type, portions)
  SELECT fd.d, mt.meal_type,
         CASE mt.meal_type WHEN 'snack' THEN fd.snack_eaters WHEN 'dinner' THEN fd.dinner_eaters ELSE fd.eaters END
    FROM tmp_food_days fd
    JOIN (SELECT DISTINCT menu_date, meal_type FROM menu WHERE menu_date BETWEEN v_from AND v_to) mt ON mt.menu_date = fd.d;

  UPDATE tmp_food_portions fp
     SET fp.cost = ROUND(fp.portions * COALESCE((
           SELECT SUM(di.qty_per_portion / pr.base_per_unit * pr.price)
             FROM menu m JOIN dish_ingredients di ON di.dish_id = m.dish_id JOIN products pr ON pr.product_id = di.product_id
            WHERE m.menu_date = fp.d AND m.meal_type = fp.meal_type), 0), 2);

  SELECT fd.d AS day, fd.eaters, fd.is_fact,
         SUM(CASE WHEN p.meal_type = 'breakfast' THEN p.portions ELSE 0 END) AS breakfast,
         SUM(CASE WHEN p.meal_type = 'lunch'     THEN p.portions ELSE 0 END) AS lunch,
         SUM(CASE WHEN p.meal_type = 'snack'     THEN p.portions ELSE 0 END) AS snack,
         SUM(CASE WHEN p.meal_type = 'dinner'    THEN p.portions ELSE 0 END) AS dinner,
         COALESCE(SUM(p.cost), 0) AS cost
    FROM tmp_food_days fd LEFT JOIN tmp_food_portions p ON p.d = fd.d
   GROUP BY fd.d, fd.eaters, fd.is_fact ORDER BY fd.d;

  SELECT pr.product_id, pr.name AS product, pr.unit,
         ROUND(SUM(fp.portions * di.qty_per_portion) / pr.base_per_unit, 3)            AS quantity,
         pr.price,
         ROUND(SUM(fp.portions * di.qty_per_portion) / pr.base_per_unit * pr.price, 2) AS cost,
         pc.category_id, pc.name AS category, pc.deliveries_per_week AS deliveries
    FROM tmp_food_portions fp
    JOIN menu m             ON m.menu_date = fp.d AND m.meal_type = fp.meal_type
    JOIN dish_ingredients di ON di.dish_id = m.dish_id
    JOIN products pr        ON pr.product_id = di.product_id
    JOIN product_categories pc ON pc.category_id = pr.category_id
   GROUP BY pr.product_id, pr.name, pr.unit, pr.price, pr.base_per_unit, pc.category_id, pc.name, pc.deliveries_per_week, pc.sort_order
   ORDER BY pc.sort_order, pc.name, cost DESC, pr.name;

  SELECT meal_type, SUM(portions) AS portions, SUM(cost) AS cost
    FROM tmp_food_portions GROUP BY meal_type
   ORDER BY FIELD(meal_type, 'breakfast', 'lunch', 'snack', 'dinner');

  SELECT COALESCE(SUM(eaters), 0), COALESCE(SUM(is_fact = 0), 0) INTO v_child_days, v_planned FROM tmp_food_days;
  SELECT v_from AS week_start, v_to AS week_end, v_child_days AS child_days,
         (SELECT COALESCE(SUM(cost), 0) FROM tmp_food_portions) AS total_cost,
         v_planned AS planned_days;

  SELECT DISTINCT d.dish_id, d.name AS dish
    FROM menu m JOIN dishes d ON d.dish_id = m.dish_id
   WHERE m.menu_date BETWEEN v_from AND v_to
     AND NOT EXISTS (SELECT 1 FROM dish_ingredients di WHERE di.dish_id = d.dish_id)
   ORDER BY d.name;

  SELECT pc.category_id, pc.name AS category, pc.deliveries_per_week AS deliveries, pc.note AS category_note,
         x.k + 1                                                                     AS delivery_no,
         v_from + INTERVAL CEIL(x.k * 5 / pc.deliveries_per_week) DAY               AS delivery_date,
         v_from + INTERVAL (CEIL((x.k + 1) * 5 / pc.deliveries_per_week) - 1) DAY   AS covers_to,
         pr.product_id, pr.name AS product, pr.unit, pr.price,
         ROUND(x.qty / pr.base_per_unit, 3)            AS quantity,
         ROUND(x.qty / pr.base_per_unit * pr.price, 2) AS cost
    FROM (SELECT di.product_id, FLOOR(WEEKDAY(fp.d) * pc2.deliveries_per_week / 5) AS k,
                 SUM(fp.portions * di.qty_per_portion) AS qty
            FROM tmp_food_portions fp
            JOIN menu m              ON m.menu_date = fp.d AND m.meal_type = fp.meal_type
            JOIN dish_ingredients di ON di.dish_id = m.dish_id
            JOIN products pr2        ON pr2.product_id = di.product_id
            JOIN product_categories pc2 ON pc2.category_id = pr2.category_id
           GROUP BY di.product_id, k) x
    JOIN products pr ON pr.product_id = x.product_id
    JOIN product_categories pc ON pc.category_id = pr.category_id
   ORDER BY delivery_date, pc.sort_order, pc.name, pr.name;

  DROP TEMPORARY TABLE tmp_food_eaters;
  DROP TEMPORARY TABLE tmp_food_days;
  DROP TEMPORARY TABLE tmp_food_portions;
END$$

CREATE PROCEDURE sp_fill_charge_services(IN p_period DATE)
BEGIN
  INSERT INTO charge_services (charge_id, service_id, price)
  SELECT ch.charge_id, s.service_id, s.price
    FROM charges ch
    JOIN extra_services s
      ON s.service_id IN (SELECT cs.service_id FROM child_services cs
                           WHERE cs.child_id = ch.child_id
                             AND cs.start_date <= LAST_DAY(p_period)
                             AND COALESCE(cs.end_date, '9999-12-31') >= p_period)
   WHERE ch.period_month = p_period AND ch.services_amount > 0
     AND NOT EXISTS (SELECT 1 FROM charge_services x WHERE x.charge_id = ch.charge_id)
   ORDER BY ch.charge_id, s.service_id;
END$$

CREATE PROCEDURE sp_copy_annual_plan(IN p_from_year SMALLINT, IN p_to_year SMALLINT, IN p_replace TINYINT)
BEGIN
  DECLARE v_from DATE;
  DECLARE v_to DATE;
  DECLARE v_years INT;
  DECLARE v_removed INT DEFAULT 0;
  DECLARE v_n INT DEFAULT 0;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  IF p_from_year = p_to_year THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Choose another year to copy to';
  END IF;
  SET v_years = p_to_year - p_from_year;
  SET v_from = MAKEDATE(p_from_year, 1) + INTERVAL 8 MONTH;
  SET v_to   = v_from + INTERVAL 1 YEAR - INTERVAL 1 DAY;

  START TRANSACTION;
  IF p_replace = 1 THEN
    DELETE FROM annual_plan
     WHERE start_date BETWEEN v_from + INTERVAL v_years YEAR AND v_to + INTERVAL v_years YEAR;
    SET v_removed = ROW_COUNT();
  END IF;
  INSERT INTO annual_plan (start_date, end_date, category, title, description, group_id, responsible_id, status, result_note)
  SELECT a.start_date + INTERVAL v_years YEAR, a.end_date + INTERVAL v_years YEAR, a.category, a.title, a.description,
         a.group_id,
         IF(EXISTS (SELECT 1 FROM staff s WHERE s.staff_id = a.responsible_id AND s.is_active = 1), a.responsible_id, NULL),
         'planned', NULL
    FROM annual_plan a
   WHERE a.start_date BETWEEN v_from AND v_to AND a.status <> 'cancelled'
   ORDER BY a.start_date, a.plan_item_id;
  SET v_n = ROW_COUNT();
  COMMIT;
  SELECT v_n AS copied, v_removed AS removed;
END$$

CREATE PROCEDURE sp_copy_menu_week(IN p_src DATE, IN p_dst DATE)
BEGIN
  DECLARE v_src DATE;
  DECLARE v_dst DATE;
  DECLARE v_n INT DEFAULT 0;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  SET v_src = p_src - INTERVAL WEEKDAY(p_src) DAY;
  SET v_dst = p_dst - INTERVAL WEEKDAY(p_dst) DAY;
  IF v_src = v_dst THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Choose another week to copy to';
  END IF;
  START TRANSACTION;
  DELETE FROM menu WHERE menu_date BETWEEN v_dst AND v_dst + INTERVAL 6 DAY;
  INSERT INTO menu (menu_date, meal_type, dish_id)
  SELECT m.menu_date + INTERVAL DATEDIFF(v_dst, v_src) DAY, m.meal_type, m.dish_id
    FROM menu m WHERE m.menu_date BETWEEN v_src AND v_src + INTERVAL 6 DAY
   ORDER BY m.menu_date, m.meal_type, m.dish_id;
  SET v_n = ROW_COUNT();
  COMMIT;
  SELECT v_dst AS week_start, v_n AS rows_copied;
END$$

CREATE PROCEDURE sp_copy_schedule(IN p_from_group INT UNSIGNED, IN p_from_weekday TINYINT,
                                  IN p_to_group INT UNSIGNED, IN p_to_weekday TINYINT)
BEGIN
  DECLARE v_n INT DEFAULT 0;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  IF p_from_group = p_to_group AND (p_from_weekday IS NULL OR p_from_weekday = p_to_weekday) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Choose another group or another day to copy to';
  END IF;
  START TRANSACTION;
  IF p_from_weekday IS NULL THEN
    DELETE FROM schedule WHERE group_id = p_to_group;
    INSERT INTO schedule (group_id, weekday, start_time, end_time, activity_id, staff_id)
    SELECT p_to_group, weekday, start_time, end_time, activity_id, NULL
      FROM schedule WHERE group_id = p_from_group ORDER BY weekday, start_time;
  ELSE
    DELETE FROM schedule WHERE group_id = p_to_group AND weekday = p_to_weekday;
    INSERT INTO schedule (group_id, weekday, start_time, end_time, activity_id, staff_id)
    SELECT p_to_group, p_to_weekday, start_time, end_time, activity_id, NULL
      FROM schedule WHERE group_id = p_from_group AND weekday = p_from_weekday ORDER BY start_time;
  END IF;
  SET v_n = ROW_COUNT();
  COMMIT;
  SELECT v_n AS slots_copied;
END$$

CREATE PROCEDURE sp_archive_years()
BEGIN
  SELECT y.academic_year,
         MAKEDATE(y.academic_year, 1) + INTERVAL 8 MONTH                      AS year_start,
         MAKEDATE(y.academic_year + 1, 1) + INTERVAL 8 MONTH - INTERVAL 1 DAY AS year_end,
         (SELECT COUNT(DISTINCT e.child_id) FROM enrollments e
           WHERE e.start_date <= MAKEDATE(y.academic_year + 1, 1) + INTERVAL 8 MONTH - INTERVAL 1 DAY
             AND COALESCE(e.end_date, '9999-12-31') >= MAKEDATE(y.academic_year, 1) + INTERVAL 8 MONTH) AS children,
         y.academic_year < IF(MONTH(CURDATE()) >= 9, YEAR(CURDATE()), YEAR(CURDATE()) - 1) AS is_closed,
         MAKEDATE(y.academic_year + 1, 1) + INTERVAL 8 MONTH - INTERVAL 1 DAY + INTERVAL fn_retention_years() YEAR AS keep_until
    FROM (SELECT DISTINCT IF(MONTH(d) >= 9, YEAR(d), YEAR(d) - 1) AS academic_year
            FROM (SELECT start_date AS d FROM enrollments
                  UNION SELECT period_month FROM charges
                  UNION SELECT start_date FROM annual_plan WHERE start_date <= CURDATE()
                  UNION SELECT CURDATE()) x) y
   ORDER BY y.academic_year DESC;
END$$

CREATE PROCEDURE sp_archive_year(IN p_year SMALLINT)
BEGIN
  DECLARE v_from DATE;
  DECLARE v_to   DATE;
  SET v_from = MAKEDATE(p_year, 1) + INTERVAL 8 MONTH;
  SET v_to   = v_from + INTERVAL 1 YEAR - INTERVAL 1 DAY;

  SELECT p_year AS academic_year, v_from AS year_start, v_to AS year_end,
         (SELECT COUNT(DISTINCT child_id) FROM enrollments
           WHERE start_date <= v_to AND COALESCE(end_date, '9999-12-31') >= v_from) AS children,
         (SELECT COUNT(*) FROM enrollments WHERE end_reason = 'graduated' AND end_date BETWEEN v_from AND v_to) AS graduated,
         (SELECT COUNT(*) FROM enrollments WHERE end_reason = 'withdrawn' AND end_date BETWEEN v_from AND v_to) AS withdrawn,
         (SELECT COUNT(*) FROM staff WHERE hire_date <= v_to AND COALESCE(termination_date, '9999-12-31') >= v_from) AS staff,
         (SELECT COUNT(*) FROM staff WHERE termination_date BETWEEN v_from AND v_to) AS dismissed,
         (SELECT COUNT(*) FROM attendance WHERE attendance_date BETWEEN v_from AND v_to AND status = 'present') AS child_days,
         (SELECT ROUND(100 * AVG(status = 'present'), 1) FROM attendance WHERE attendance_date BETWEEN v_from AND v_to) AS attendance_pct,
         (SELECT COALESCE(SUM(amount), 0) FROM charges WHERE period_month BETWEEN v_from AND v_to) AS charged,
         (SELECT COALESCE(SUM(p.amount), 0) FROM payments p JOIN charges ch ON ch.charge_id = p.charge_id
           WHERE p.status = 'completed' AND ch.period_month BETWEEN v_from AND v_to) AS collected,
         (SELECT COALESCE(SUM(net_pay), 0) FROM payroll WHERE period_month BETWEEN v_from AND v_to) AS payroll_net,
         (SELECT COUNT(*) FROM annual_plan WHERE start_date BETWEEN v_from AND v_to) AS plan_items,
         (SELECT COUNT(*) FROM annual_plan WHERE start_date BETWEEN v_from AND v_to AND status = 'done') AS plan_done,
         (SELECT COUNT(DISTINCT menu_date) FROM menu WHERE menu_date BETWEEN v_from AND v_to) AS menu_days,
         v_to + INTERVAL fn_retention_years() YEAR AS keep_until;

  SELECT c.child_id, CONCAT(c.last_name, ' ', c.first_name) AS child_name, c.birth_date, c.status,
         GROUP_CONCAT(DISTINCT g.name ORDER BY e.start_date SEPARATOR ' → ') AS `groups`,
         GREATEST(MIN(e.start_date), v_from) AS from_date,
         IF(MAX(COALESCE(e.end_date, '9999-12-31')) > v_to, NULL, MAX(e.end_date)) AS to_date,
         (SELECT e2.end_reason FROM enrollments e2 WHERE e2.child_id = c.child_id AND e2.end_date BETWEEN v_from AND v_to
           ORDER BY e2.end_date DESC LIMIT 1) AS end_reason,
         (SELECT COUNT(*) FROM attendance a JOIN enrollments e3 ON e3.enrollment_id = a.enrollment_id
           WHERE e3.child_id = c.child_id AND a.attendance_date BETWEEN v_from AND v_to AND a.status = 'present') AS days_present,
         (SELECT COUNT(*) FROM attendance a JOIN enrollments e3 ON e3.enrollment_id = a.enrollment_id
           WHERE e3.child_id = c.child_id AND a.attendance_date BETWEEN v_from AND v_to AND a.status <> 'present') AS days_absent,
         (SELECT COALESCE(SUM(ch.amount), 0) FROM charges ch WHERE ch.child_id = c.child_id AND ch.period_month BETWEEN v_from AND v_to) AS charged,
         (SELECT COALESCE(SUM(p.amount), 0) FROM payments p JOIN charges ch ON ch.charge_id = p.charge_id
           WHERE ch.child_id = c.child_id AND ch.period_month BETWEEN v_from AND v_to AND p.status = 'completed') AS paid
    FROM children c
    JOIN enrollments e ON e.child_id = c.child_id AND e.start_date <= v_to AND COALESCE(e.end_date, '9999-12-31') >= v_from
    JOIN kg_groups g   ON g.group_id = e.group_id
   GROUP BY c.child_id, c.last_name, c.first_name, c.birth_date, c.status
   ORDER BY c.last_name, c.first_name;

  SELECT s.staff_id, CONCAT(s.last_name, ' ', s.first_name, COALESCE(CONCAT(' ', s.middle_name), '')) AS staff_name,
         p.title AS position, s.hire_date, s.termination_date, s.is_active,
         (SELECT COUNT(*) FROM staff_attendance sa
           WHERE sa.staff_id = s.staff_id AND sa.work_date BETWEEN v_from AND v_to AND sa.status IN ('present', 'late')) AS days_worked,
         (SELECT COALESCE(SUM(pr.net_pay), 0) FROM payroll pr
           WHERE pr.staff_id = s.staff_id AND pr.period_month BETWEEN v_from AND v_to) AS net_pay,
         (SELECT GROUP_CONCAT(DISTINCT g.name SEPARATOR ', ') FROM group_teachers gt JOIN kg_groups g ON g.group_id = gt.group_id
           WHERE gt.staff_id = s.staff_id AND gt.start_date <= v_to AND COALESCE(gt.end_date, '9999-12-31') >= v_from) AS `groups`
    FROM staff s JOIN positions p ON p.position_id = s.position_id
   WHERE s.hire_date <= v_to AND COALESCE(s.termination_date, '9999-12-31') >= v_from
   ORDER BY s.is_active DESC, p.position_id, s.last_name;

  SELECT DATE_FORMAT(a.attendance_date, '%Y-%m-01') AS month, g.group_id, g.name AS group_name,
         SUM(a.status = 'present') AS present, SUM(a.status = 'sick') AS sick,
         SUM(a.status IN ('excused', 'unexcused')) AS absent,
         ROUND(100 * AVG(a.status = 'present'), 1) AS attendance_pct
    FROM attendance a JOIN enrollments e ON e.enrollment_id = a.enrollment_id JOIN kg_groups g ON g.group_id = e.group_id
   WHERE a.attendance_date BETWEEN v_from AND v_to
   GROUP BY month, g.group_id, g.name
   ORDER BY month, g.group_id;

  WITH RECURSIVE m (month_start) AS (
    SELECT v_from UNION ALL SELECT month_start + INTERVAL 1 MONTH FROM m WHERE month_start < v_to - INTERVAL 1 MONTH
  )
  SELECT m.month_start AS month,
         (SELECT COUNT(*) FROM charges ch WHERE ch.period_month = m.month_start) AS invoices,
         (SELECT COALESCE(SUM(ch.amount), 0) FROM charges ch WHERE ch.period_month = m.month_start) AS charged,
         (SELECT COALESCE(SUM(p.amount), 0) FROM payments p JOIN charges ch ON ch.charge_id = p.charge_id
           WHERE p.status = 'completed' AND ch.period_month = m.month_start) AS collected,
         (SELECT COALESCE(SUM(pr.net_pay), 0) FROM payroll pr WHERE pr.period_month = m.month_start) AS payroll_net
    FROM m
   WHERE m.month_start <= CURDATE()
   ORDER BY m.month_start;

  SELECT plan_item_id, start_date, end_date, category, title, group_name, responsible, status, result_note
    FROM v_annual_plan WHERE start_date BETWEEN v_from AND v_to ORDER BY start_date, plan_item_id;
END$$

DELIMITER ;

CREATE VIEW v_children_basic AS
SELECT c.child_id,
       CONCAT(c.last_name, ' ', c.first_name) AS child_name,
       c.birth_date,
       TIMESTAMPDIFF(YEAR, c.birth_date, CURDATE()) AS age_years,
       c.gender, c.status,
       g.group_id AS current_group_id,
       g.name     AS current_group
  FROM children c
  LEFT JOIN enrollments e ON e.child_id = c.child_id AND e.end_date IS NULL
  LEFT JOIN kg_groups g   ON g.group_id = e.group_id;

CREATE VIEW v_group_overview AS
SELECT g.group_id, g.name AS group_name, g.room,
       CONCAT(g.min_age_years, '-', g.max_age_years) AS age_range,
       g.capacity,
       COUNT(e.enrollment_id)               AS enrolled,
       CAST(g.capacity AS SIGNED) - COUNT(e.enrollment_id) AS free_places,
       ROUND(100 * COUNT(e.enrollment_id) / g.capacity, 1) AS occupancy_pct,
       (SELECT CONCAT(s.last_name, ' ', s.first_name)
          FROM group_teachers gt JOIN staff s ON s.staff_id = gt.staff_id
         WHERE gt.group_id = g.group_id AND gt.role = 'lead' AND gt.end_date IS NULL) AS lead_teacher,
       (SELECT GROUP_CONCAT(CONCAT(s.last_name, ' ', s.first_name) SEPARATOR ', ')
          FROM group_teachers gt JOIN staff s ON s.staff_id = gt.staff_id
         WHERE gt.group_id = g.group_id AND gt.role = 'assistant' AND gt.end_date IS NULL) AS assistants
  FROM kg_groups g
  LEFT JOIN enrollments e ON e.group_id = g.group_id AND e.end_date IS NULL
 GROUP BY g.group_id, g.name, g.room, g.min_age_years, g.max_age_years, g.capacity;

CREATE VIEW v_group_roster AS
SELECT g.group_id, g.name AS group_name, c.child_id,
       CONCAT(c.last_name, ' ', c.first_name) AS child_name,
       c.birth_date, TIMESTAMPDIFF(YEAR, c.birth_date, CURDATE()) AS age_years,
       e.start_date AS in_group_since
  FROM enrollments e
  JOIN kg_groups g ON g.group_id = e.group_id
  JOIN children c  ON c.child_id = e.child_id
 WHERE e.end_date IS NULL;

CREATE VIEW v_charge_status AS
SELECT ch.charge_id, ch.child_id, ch.period_month, ch.base_amount, ch.discount_amount, ch.benefit_id,
       b.name                                      AS benefit,
       ch.services_amount,
       (SELECT GROUP_CONCAT(CONCAT(s.name, ' ', REPLACE(FORMAT(x.price, 0), ',', ' ')) ORDER BY s.name SEPARATOR ', ')
          FROM charge_services x JOIN extra_services s ON s.service_id = x.service_id
         WHERE x.charge_id = ch.charge_id)         AS services,
       ch.amount, ch.due_date,
       COALESCE(SUM(p.amount), 0)                  AS paid_amount,
       ch.amount - COALESCE(SUM(p.amount), 0)      AS balance,
       CASE WHEN ch.amount - COALESCE(SUM(p.amount), 0) = 0 THEN 'paid'
            WHEN COALESCE(SUM(p.amount), 0) > 0 THEN 'partially paid'
            ELSE 'unpaid' END                      AS payment_status,
       (ch.amount - COALESCE(SUM(p.amount), 0) > 0 AND ch.due_date < CURDATE()) AS is_overdue
  FROM charges ch
  LEFT JOIN benefits b ON b.benefit_id = ch.benefit_id
  LEFT JOIN payments p ON p.charge_id = ch.charge_id AND p.status = 'completed'
 GROUP BY ch.charge_id, ch.child_id, ch.period_month, ch.base_amount, ch.discount_amount, ch.benefit_id, b.name,
          ch.services_amount, ch.amount, ch.due_date;

CREATE VIEW v_debtors AS
SELECT c.child_id,
       CONCAT(c.last_name, ' ', c.first_name) AS child_name,
       g.group_id, g.name AS group_name,
       COUNT(*)                                                   AS unpaid_charges,
       SUM(cs.balance)                                            AS total_debt,
       SUM(CASE WHEN cs.is_overdue THEN cs.balance ELSE 0 END)    AS overdue_debt,
       MIN(cs.due_date)                                           AS oldest_due_date,
       p.parent_id                                                AS contact_parent_id,
       CONCAT(p.last_name, ' ', p.first_name)                     AS contact_parent,
       p.phone                                                    AS contact_phone
  FROM v_charge_status cs
  JOIN children c ON c.child_id = cs.child_id
  LEFT JOIN enrollments e   ON e.child_id = c.child_id AND e.end_date IS NULL
  LEFT JOIN kg_groups g     ON g.group_id = e.group_id
  LEFT JOIN child_parent cp ON cp.child_id = c.child_id AND cp.is_primary_contact = 1
  LEFT JOIN parents p       ON p.parent_id = cp.parent_id
 WHERE cs.balance > 0
 GROUP BY c.child_id, c.last_name, c.first_name, g.group_id, g.name, p.parent_id, p.last_name, p.first_name, p.phone;

CREATE VIEW v_child_card AS
SELECT c.child_id,
       CONCAT(c.last_name, ' ', c.first_name) AS child_name,
       c.birth_date, TIMESTAMPDIFF(YEAR, c.birth_date, CURDATE()) AS age_years, c.gender, c.address, c.status,
       g.name AS current_group,
       fp.name AS fee_plan, fp.monthly_fee,
       (SELECT GROUP_CONCAT(CONCAT(p.last_name, ' ', p.first_name, ' (',
                            ELT(FIELD(cp.relationship, 'mother', 'father', 'guardian', 'grandmother', 'grandfather', 'other'),
                                'мама', 'папа', 'опекун', 'бабушка', 'дедушка', 'другое'), ', ', p.phone, ')')
                            ORDER BY cp.is_primary_contact DESC SEPARATOR '; ')
          FROM child_parent cp JOIN parents p ON p.parent_id = cp.parent_id
         WHERE cp.child_id = c.child_id) AS parents,
       (SELECT COALESCE(SUM(cs.balance), 0) FROM v_charge_status cs WHERE cs.child_id = c.child_id) AS balance_due,
       (SELECT GROUP_CONCAT(b.name ORDER BY b.name SEPARATOR ', ')
          FROM child_benefits cb JOIN benefits b ON b.benefit_id = cb.benefit_id
         WHERE cb.child_id = c.child_id AND CURDATE() BETWEEN cb.valid_from AND COALESCE(cb.valid_to, '9999-12-31')) AS benefits,
       (SELECT COUNT(*) FROM document_types dt
         WHERE dt.is_required = 1 AND dt.applies_to = 'child'
           AND NOT EXISTS (SELECT 1 FROM child_documents cd
                            WHERE cd.child_id = c.child_id AND cd.doc_type_id = dt.doc_type_id
                              AND (cd.valid_until IS NULL OR cd.valid_until >= CURDATE()))) AS docs_missing
  FROM children c
  JOIN fee_plans fp       ON fp.fee_plan_id = c.fee_plan_id
  LEFT JOIN enrollments e ON e.child_id = c.child_id AND e.end_date IS NULL
  LEFT JOIN kg_groups g   ON g.group_id = e.group_id;

CREATE VIEW v_attendance_monthly AS
SELECT g.group_id, g.name AS group_name,
       DATE_FORMAT(a.attendance_date, '%Y-%m') AS month,
       COUNT(DISTINCT e.child_id)            AS children,
       COUNT(*)                              AS records,
       SUM(a.status = 'present')             AS present,
       SUM(a.status = 'sick')                AS sick,
       SUM(a.status = 'excused')             AS excused,
       SUM(a.status = 'unexcused')           AS unexcused,
       ROUND(100 * SUM(a.status = 'present') / COUNT(*), 1) AS attendance_pct
  FROM attendance a
  JOIN enrollments e ON e.enrollment_id = a.enrollment_id
  JOIN kg_groups g   ON g.group_id = e.group_id
 GROUP BY g.group_id, g.name, DATE_FORMAT(a.attendance_date, '%Y-%m');

CREATE VIEW v_group_schedule AS
SELECT s.group_id, g.name AS group_name, s.weekday,
       ELT(s.weekday, 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье') AS weekday_name,
       s.start_time, s.end_time, a.name AS activity, a.category,
       CONCAT(st.last_name, ' ', st.first_name) AS teacher
  FROM schedule s
  JOIN kg_groups g  ON g.group_id = s.group_id
  JOIN activities a ON a.activity_id = s.activity_id
  LEFT JOIN staff st ON st.staff_id = s.staff_id;

CREATE VIEW v_today_menu AS
SELECT m.menu_date, m.meal_type, d.name AS dish, d.calories_kcal,
       COALESCE(GROUP_CONCAT(al.name ORDER BY al.name SEPARATOR ', '), '-') AS allergens
  FROM menu m
  JOIN dishes d ON d.dish_id = m.dish_id
  LEFT JOIN dish_allergens da ON da.dish_id = d.dish_id
  LEFT JOIN allergens al      ON al.allergen_id = da.allergen_id
 WHERE m.menu_date = CURDATE()
 GROUP BY m.menu_date, m.meal_type, d.dish_id, d.name, d.calories_kcal;

CREATE VIEW v_allergy_alerts AS
SELECT g.group_id, g.name AS group_name, c.child_id,
       CONCAT(c.last_name, ' ', c.first_name) AS child_name,
       al.name AS allergen, ca.severity, ca.reaction
  FROM child_allergies ca
  JOIN allergens al  ON al.allergen_id = ca.allergen_id
  JOIN children c    ON c.child_id = ca.child_id
  JOIN enrollments e ON e.child_id = c.child_id AND e.end_date IS NULL
  JOIN kg_groups g   ON g.group_id = e.group_id;

CREATE VIEW v_today_menu_conflicts AS
SELECT m.meal_type, d.name AS dish, a.name AS allergen, ca.severity,
       g.name AS group_name, CONCAT(c.last_name, ' ', c.first_name) AS child_name
  FROM menu m
  JOIN dishes d          ON d.dish_id = m.dish_id
  JOIN dish_allergens da ON da.dish_id = m.dish_id
  JOIN allergens a       ON a.allergen_id = da.allergen_id
  JOIN child_allergies ca ON ca.allergen_id = da.allergen_id
  JOIN children c        ON c.child_id = ca.child_id
  JOIN enrollments e     ON e.child_id = c.child_id AND e.end_date IS NULL
  JOIN kg_groups g       ON g.group_id = e.group_id
 WHERE m.menu_date = CURDATE();

CREATE VIEW v_my_groups AS
SELECT g.group_id, g.name AS group_name, g.room, gt.role
  FROM group_teachers gt JOIN kg_groups g ON g.group_id = gt.group_id
 WHERE gt.staff_id = fn_current_staff_id() AND gt.end_date IS NULL
UNION ALL
SELECT g.group_id, g.name, g.room, 'cover'
  FROM staff_roster r JOIN kg_groups g ON g.group_id = r.group_id
 WHERE r.staff_id = fn_current_staff_id() AND r.work_date = CURDATE()
   AND NOT EXISTS (SELECT 1 FROM group_teachers gt
                    WHERE gt.group_id = r.group_id AND gt.staff_id = r.staff_id AND gt.end_date IS NULL);

CREATE VIEW v_my_children AS
SELECT c.child_id, CONCAT(c.last_name, ' ', c.first_name) AS child_name, c.birth_date,
       TIMESTAMPDIFF(YEAR, c.birth_date, CURDATE()) AS age_years, c.gender,
       g.group_id, g.name AS group_name, e.start_date AS enrolled_since
  FROM v_my_groups mg
  JOIN enrollments e ON e.group_id = mg.group_id AND e.end_date IS NULL
  JOIN children c    ON c.child_id = e.child_id
  JOIN kg_groups g   ON g.group_id = e.group_id;

CREATE VIEW v_my_children_parents AS
SELECT mc.group_name, mc.child_id, mc.child_name,
       CONCAT(p.last_name, ' ', p.first_name) AS parent_name,
       cp.relationship, p.phone, cp.can_pick_up, cp.is_primary_contact
  FROM v_my_children mc
  JOIN child_parent cp ON cp.child_id = mc.child_id
  JOIN parents p       ON p.parent_id = cp.parent_id;

CREATE VIEW v_my_allergy_alerts AS
SELECT aa.*
  FROM v_allergy_alerts aa
  JOIN v_my_groups mg ON mg.group_id = aa.group_id;

CREATE VIEW v_my_attendance AS
SELECT e.group_id, g.name AS group_name, a.attendance_date, c.child_id, CONCAT(c.last_name, ' ', c.first_name) AS child_name,
       a.status, a.arrival_time, a.departure_time, a.note
  FROM v_my_groups mg
  JOIN enrollments e ON e.group_id = mg.group_id
  JOIN attendance a  ON a.enrollment_id = e.enrollment_id
  JOIN children c    ON c.child_id = e.child_id
  JOIN kg_groups g   ON g.group_id = e.group_id;

CREATE VIEW v_my_schedule AS
SELECT gs.*
  FROM v_group_schedule gs
  JOIN v_my_groups mg ON mg.group_id = gs.group_id;

CREATE VIEW v_staff_directory AS
SELECT s.staff_id,
       CONCAT(s.last_name, ' ', s.first_name, COALESCE(CONCAT(' ', s.middle_name), '')) AS full_name,
       s.last_name, s.first_name, s.middle_name,
       s.position_id, p.title AS position, p.is_teaching,
       s.phone, s.email, s.hire_date, s.termination_date, s.is_active, s.db_login,
       fn_salary_on(s.staff_id, CURDATE()) AS current_salary,
       TIMESTAMPDIFF(MONTH, s.hire_date, COALESCE(s.termination_date, CURDATE()))
         + COALESCE(pr.prior_experience_months, 0) AS experience_months,
       pr.birth_date, pr.education,
       (SELECT sd.valid_until FROM staff_documents sd JOIN document_types dt ON dt.doc_type_id = sd.doc_type_id
         WHERE sd.staff_id = s.staff_id AND dt.code = 'med_book') AS medical_book_until,
       (SELECT l.leave_type FROM staff_leaves l
         WHERE l.staff_id = s.staff_id AND CURDATE() BETWEEN l.start_date AND l.end_date LIMIT 1) AS leave_today
  FROM staff s
  JOIN positions p ON p.position_id = s.position_id
  LEFT JOIN staff_profiles pr ON pr.staff_id = s.staff_id;

CREATE VIEW v_staff_leaves AS
SELECT l.leave_id, l.staff_id,
       CONCAT(s.last_name, ' ', s.first_name) AS staff_name, p.title AS position,
       l.leave_type, l.start_date, l.end_date,
       DATEDIFF(l.end_date, l.start_date) + 1 AS calendar_days,
       fn_workdays(l.start_date, l.end_date)  AS work_days,
       l.note
  FROM staff_leaves l
  JOIN staff s     ON s.staff_id = l.staff_id
  JOIN positions p ON p.position_id = s.position_id;

CREATE VIEW v_payroll AS
SELECT pr.payroll_id, pr.period_month, pr.staff_id,
       CONCAT(s.last_name, ' ', s.first_name) AS staff_name, p.title AS position,
       pr.base_salary, pr.norm_days, pr.paid_days, pr.sick_days, pr.vacation_days, pr.absent_days, pr.late_days,
       pr.accrued, pr.bonus, pr.gross, pr.social_fund, pr.income_tax, pr.deduction, pr.net_pay,
       pr.status, pr.paid_on, pr.note
  FROM payroll pr
  JOIN staff s     ON s.staff_id = pr.staff_id
  JOIN positions p ON p.position_id = s.position_id;

CREATE VIEW v_staff_timesheet AS
SELECT a.staff_id, CONCAT(s.last_name, ' ', s.first_name) AS staff_name, p.title AS position,
       DATE_FORMAT(a.work_date, '%Y-%m') AS month,
       SUM(a.status = 'present') AS present_days,
       SUM(a.status = 'late')    AS late_days,
       SUM(a.status = 'absent')  AS absent_days
  FROM staff_attendance a
  JOIN staff s     ON s.staff_id = a.staff_id
  JOIN positions p ON p.position_id = s.position_id
 GROUP BY a.staff_id, s.last_name, s.first_name, p.title, DATE_FORMAT(a.work_date, '%Y-%m');

CREATE VIEW v_payroll_summary AS
SELECT period_month,
       COUNT(*)                 AS employees,
       SUM(gross)               AS gross,
       SUM(social_fund)         AS social_fund,
       SUM(income_tax)          AS income_tax,
       SUM(deduction)           AS deduction,
       SUM(net_pay)             AS net_pay,
       SUM(status = 'draft')    AS draft_rows,
       SUM(status = 'approved') AS approved_rows,
       SUM(status = 'paid')     AS paid_rows
  FROM payroll
 GROUP BY period_month;

CREATE VIEW v_me AS
SELECT s.staff_id, s.last_name, s.first_name, s.middle_name, p.title AS position
  FROM staff s JOIN positions p ON p.position_id = s.position_id
 WHERE s.staff_id = fn_current_staff_id();

CREATE VIEW v_child_benefits AS
SELECT cb.child_benefit_id, cb.child_id, CONCAT(c.last_name, ' ', c.first_name) AS child_name,
       cb.benefit_id, b.name AS benefit, b.kind, b.value,
       cb.valid_from, cb.valid_to, cb.basis, cb.granted_by,
       (CURDATE() BETWEEN cb.valid_from AND COALESCE(cb.valid_to, '9999-12-31')) AS is_current
  FROM child_benefits cb
  JOIN benefits b ON b.benefit_id = cb.benefit_id
  JOIN children c ON c.child_id = cb.child_id;

CREATE VIEW v_child_documents AS
SELECT c.child_id, CONCAT(c.last_name, ' ', c.first_name) AS child_name,
       dt.doc_type_id, dt.name AS doc_type, dt.is_required, dt.has_expiry,
       cd.document_id, cd.doc_number, cd.issued_on, cd.valid_until, cd.file_name, cd.file_size_kb,
       cd.received_on, cd.note, cd.uploaded_by,
       CASE WHEN cd.document_id IS NULL THEN IF(dt.is_required = 1, 'missing', 'none')
            WHEN cd.valid_until IS NOT NULL AND cd.valid_until < CURDATE() THEN 'expired'
            WHEN cd.valid_until IS NOT NULL AND cd.valid_until <= CURDATE() + INTERVAL 30 DAY THEN 'expiring'
            ELSE 'ok' END AS doc_status
  FROM children c
  CROSS JOIN document_types dt
  LEFT JOIN child_documents cd ON cd.child_id = c.child_id AND cd.doc_type_id = dt.doc_type_id
 WHERE dt.applies_to = 'child';

CREATE VIEW v_child_documents_summary AS
SELECT d.child_id, d.child_name,
       SUM(d.is_required)                                            AS required_total,
       SUM(d.is_required = 1 AND d.doc_status IN ('ok', 'expiring')) AS required_ok,
       SUM(d.doc_status = 'expired')                                 AS expired,
       SUM(d.doc_status = 'expiring')                                AS expiring,
       GROUP_CONCAT(CASE WHEN d.doc_status IN ('missing', 'expired') THEN d.doc_type END
                    ORDER BY d.doc_type_id SEPARATOR ', ')            AS problems
  FROM v_child_documents d
  JOIN children c ON c.child_id = d.child_id
 WHERE c.status = 'active'
 GROUP BY d.child_id, d.child_name;

CREATE VIEW v_roster AS
SELECT r.roster_id, r.work_date, r.staff_id,
       CONCAT(s.last_name, ' ', s.first_name) AS staff_name, p.title AS position, p.is_teaching,
       r.shift_id, w.code AS shift_code, w.name AS shift_name, w.start_time, w.end_time,
       r.group_id, g.name AS group_name, r.note
  FROM staff_roster r
  JOIN staff s       ON s.staff_id = r.staff_id
  JOIN positions p   ON p.position_id = s.position_id
  JOIN work_shifts w ON w.shift_id = r.shift_id
  LEFT JOIN kg_groups g ON g.group_id = r.group_id;

CREATE VIEW v_my_roster AS
SELECT r.work_date, w.code AS shift_code, w.name AS shift_name, w.start_time, w.end_time, g.name AS group_name
  FROM staff_roster r
  JOIN work_shifts w ON w.shift_id = r.shift_id
  LEFT JOIN kg_groups g ON g.group_id = r.group_id
 WHERE r.staff_id = fn_current_staff_id();

CREATE VIEW v_annual_plan AS
SELECT a.plan_item_id, a.start_date, a.end_date,
       IF(MONTH(a.start_date) >= 9, YEAR(a.start_date), YEAR(a.start_date) - 1) AS academic_year,
       a.category, a.title, a.description, a.group_id, g.name AS group_name,
       a.responsible_id, CONCAT(s.last_name, ' ', s.first_name) AS responsible,
       a.status, a.result_note
  FROM annual_plan a
  LEFT JOIN kg_groups g ON g.group_id = a.group_id
  LEFT JOIN staff s     ON s.staff_id = a.responsible_id;

CREATE VIEW v_child_services AS
SELECT cs.child_service_id, cs.child_id, CONCAT(c.last_name, ' ', c.first_name) AS child_name,
       cs.service_id, s.name AS service, s.category, s.billing, s.price,
       cs.start_date, cs.end_date, cs.note, cs.added_by,
       (CURDATE() BETWEEN cs.start_date AND COALESCE(cs.end_date, '9999-12-31')) AS is_current
  FROM child_services cs
  JOIN extra_services s ON s.service_id = cs.service_id
  JOIN children c       ON c.child_id = cs.child_id;

CREATE VIEW v_staff_documents AS
SELECT s.staff_id, CONCAT(s.last_name, ' ', s.first_name) AS staff_name, p.title AS position,
       dt.doc_type_id, dt.name AS doc_type, dt.is_required, dt.has_expiry, dt.code,
       sd.document_id, sd.doc_number, sd.issued_on, sd.valid_until, sd.file_name, sd.file_size_kb,
       sd.received_on, sd.note, sd.uploaded_by,
       CASE WHEN sd.document_id IS NULL THEN IF(dt.is_required = 1, 'missing', 'none')
            WHEN sd.valid_until IS NOT NULL AND sd.valid_until < CURDATE() THEN 'expired'
            WHEN sd.valid_until IS NOT NULL AND sd.valid_until <= CURDATE() + INTERVAL 30 DAY THEN 'expiring'
            ELSE 'ok' END AS doc_status
  FROM staff s
  JOIN positions p ON p.position_id = s.position_id
  CROSS JOIN document_types dt
  LEFT JOIN staff_documents sd ON sd.staff_id = s.staff_id AND sd.doc_type_id = dt.doc_type_id
 WHERE dt.applies_to = 'staff';

CREATE VIEW v_staff_documents_summary AS
SELECT d.staff_id, d.staff_name, d.position,
       SUM(d.is_required)                                            AS required_total,
       SUM(d.is_required = 1 AND d.doc_status IN ('ok', 'expiring')) AS required_ok,
       SUM(d.doc_status = 'expired')                                 AS expired,
       SUM(d.doc_status = 'expiring')                                AS expiring,
       GROUP_CONCAT(CASE WHEN d.doc_status IN ('missing', 'expired') THEN d.doc_type END
                    ORDER BY d.doc_type_id SEPARATOR ', ')            AS problems
  FROM v_staff_documents d
  JOIN staff s ON s.staff_id = d.staff_id
 WHERE s.is_active = 1
 GROUP BY d.staff_id, d.staff_name, d.position;

CREATE VIEW v_documents_expiring AS
SELECT 'child' AS owner_type, d.child_id AS owner_id, d.child_name AS owner_name, d.doc_type_id, d.doc_type,
       d.doc_number, d.valid_until, DATEDIFF(d.valid_until, CURDATE()) AS days_left
  FROM v_child_documents d JOIN children c ON c.child_id = d.child_id
 WHERE c.status = 'active' AND d.valid_until IS NOT NULL AND d.valid_until <= CURDATE() + INTERVAL 60 DAY
UNION ALL
SELECT 'staff', d.staff_id, d.staff_name, d.doc_type_id, d.doc_type,
       d.doc_number, d.valid_until, DATEDIFF(d.valid_until, CURDATE())
  FROM v_staff_documents d JOIN staff s ON s.staff_id = d.staff_id
 WHERE s.is_active = 1 AND d.valid_until IS NOT NULL AND d.valid_until <= CURDATE() + INTERVAL 60 DAY;

CREATE SQL SECURITY DEFINER VIEW v_kitchen_today AS
SELECT g.group_id, g.name AS group_name, g.capacity,
       COUNT(e.enrollment_id)                                              AS enrolled,
       COUNT(a.attendance_id)                                              AS marked,
       COALESCE(SUM(a.status = 'present'), 0)                              AS present,
       COALESCE(SUM(a.status IN ('sick', 'excused', 'unexcused')), 0)      AS absent,
       COUNT(e.enrollment_id) - COUNT(a.attendance_id)                     AS not_marked,
       COALESCE(SUM(a.status = 'present' OR (e.enrollment_id IS NOT NULL AND a.attendance_id IS NULL)), 0) AS expected,
       COALESCE(SUM(fp.includes_snack  = 1 AND (a.status = 'present' OR (e.enrollment_id IS NOT NULL AND a.attendance_id IS NULL))), 0) AS snack,
       COALESCE(SUM(fp.includes_dinner = 1 AND (a.status = 'present' OR (e.enrollment_id IS NOT NULL AND a.attendance_id IS NULL))), 0) AS dinner,
       (SELECT COUNT(*) FROM attendance a2 JOIN enrollments e2 ON e2.enrollment_id = a2.enrollment_id
         WHERE e2.group_id = g.group_id AND a2.status = 'present'
           AND a2.attendance_date = (SELECT MAX(a3.attendance_date) FROM attendance a3 JOIN enrollments e3 ON e3.enrollment_id = a3.enrollment_id
                                      WHERE e3.group_id = g.group_id AND a3.attendance_date < CURDATE())) AS last_day_present
  FROM kg_groups g
  LEFT JOIN enrollments e ON e.group_id = g.group_id AND e.start_date <= CURDATE() AND (e.end_date IS NULL OR e.end_date >= CURDATE())
  LEFT JOIN children c    ON c.child_id = e.child_id
  LEFT JOIN fee_plans fp  ON fp.fee_plan_id = c.fee_plan_id
  LEFT JOIN attendance a  ON a.enrollment_id = e.enrollment_id AND a.attendance_date = CURDATE()
 WHERE g.is_active = 1
 GROUP BY g.group_id, g.name, g.capacity;

CREATE SQL SECURITY DEFINER VIEW v_teacher_qualification AS
SELECT s.staff_id, CONCAT(s.last_name, ' ', s.first_name, COALESCE(CONCAT(' ', s.middle_name), '')) AS staff_name,
       p.title AS position, sd.doc_number, sd.issued_on, sd.valid_until,
       CASE WHEN sd.document_id IS NULL THEN 'missing'
            WHEN sd.valid_until < CURDATE() THEN 'expired'
            WHEN sd.valid_until <= CURDATE() + INTERVAL 90 DAY THEN 'expiring'
            ELSE 'ok' END AS doc_status
  FROM staff s
  JOIN positions p ON p.position_id = s.position_id AND p.is_teaching = 1
  LEFT JOIN staff_documents sd ON sd.staff_id = s.staff_id
       AND sd.doc_type_id = (SELECT doc_type_id FROM document_types WHERE code = 'qualif')
 WHERE s.is_active = 1;

DELIMITER $$

CREATE PROCEDURE sp_report_group(IN p_group_id INT UNSIGNED)
BEGIN
  SELECT * FROM v_group_overview WHERE group_id = p_group_id;

  SELECT r.child_id, r.child_name, r.age_years, r.birth_date, r.in_group_since
    FROM v_group_roster r WHERE r.group_id = p_group_id ORDER BY r.child_name;

  SELECT CONCAT(s.last_name, ' ', s.first_name) AS teacher, pos.title AS position, gt.role, gt.start_date, gt.end_date
    FROM group_teachers gt
    JOIN staff s      ON s.staff_id = gt.staff_id
    JOIN positions pos ON pos.position_id = s.position_id
   WHERE gt.group_id = p_group_id
   ORDER BY gt.end_date IS NOT NULL, gt.role, gt.start_date;
END$$

CREATE PROCEDURE sp_report_child(IN p_child_id INT UNSIGNED)
BEGIN
  SELECT * FROM v_child_card WHERE child_id = p_child_id;

  SELECT CONCAT(p.last_name, ' ', p.first_name) AS parent_name, cp.relationship, p.phone, p.email,
         cp.is_primary_contact, cp.can_pick_up
    FROM child_parent cp JOIN parents p ON p.parent_id = cp.parent_id
   WHERE cp.child_id = p_child_id ORDER BY cp.is_primary_contact DESC;

  SELECT g.name AS group_name, e.start_date, e.end_date, e.end_reason, gt.reason AS transfer_reason
    FROM enrollments e
    JOIN kg_groups g ON g.group_id = e.group_id
    LEFT JOIN group_transfers gt ON gt.child_id = e.child_id AND gt.to_group_id = e.group_id AND gt.transfer_date = e.start_date
   WHERE e.child_id = p_child_id ORDER BY e.start_date;

  SELECT DATE_FORMAT(a.attendance_date, '%Y-%m') AS month, COUNT(*) AS days_recorded,
         SUM(a.status = 'present') AS present, SUM(a.status = 'sick') AS sick,
         SUM(a.status = 'excused') AS excused, SUM(a.status = 'unexcused') AS unexcused,
         ROUND(100 * SUM(a.status = 'present') / COUNT(*), 1) AS attendance_pct
    FROM attendance a JOIN enrollments e ON e.enrollment_id = a.enrollment_id
   WHERE e.child_id = p_child_id
   GROUP BY DATE_FORMAT(a.attendance_date, '%Y-%m') ORDER BY month;

  SELECT period_month, base_amount, discount_amount, benefit, services_amount, services, amount, paid_amount, balance,
         payment_status, due_date, is_overdue
    FROM v_charge_status WHERE child_id = p_child_id ORDER BY period_month;
END$$

CREATE PROCEDURE sp_report_attendance(IN p_group_id INT UNSIGNED, IN p_from DATE, IN p_to DATE)
BEGIN
  SELECT g.name AS group_name, CONCAT(c.last_name, ' ', c.first_name) AS child_name,
         COUNT(*) AS days_recorded,
         SUM(a.status = 'present')   AS present,
         SUM(a.status = 'sick')      AS sick,
         SUM(a.status = 'excused')   AS excused,
         SUM(a.status = 'unexcused') AS unexcused,
         ROUND(100 * SUM(a.status = 'present') / COUNT(*), 1) AS attendance_pct
    FROM attendance a
    JOIN enrollments e ON e.enrollment_id = a.enrollment_id
    JOIN children c    ON c.child_id = e.child_id
    JOIN kg_groups g   ON g.group_id = e.group_id
   WHERE a.attendance_date BETWEEN p_from AND p_to
     AND (p_group_id IS NULL OR e.group_id = p_group_id)
   GROUP BY g.group_id, g.name, c.child_id, c.last_name, c.first_name
   ORDER BY g.name, attendance_pct, child_name;

  SELECT g.name AS group_name, COUNT(*) AS days_recorded,
         SUM(a.status = 'present') AS present, SUM(a.status <> 'present') AS absent,
         ROUND(100 * SUM(a.status = 'present') / COUNT(*), 1) AS attendance_pct
    FROM attendance a
    JOIN enrollments e ON e.enrollment_id = a.enrollment_id
    JOIN kg_groups g   ON g.group_id = e.group_id
   WHERE a.attendance_date BETWEEN p_from AND p_to
     AND (p_group_id IS NULL OR e.group_id = p_group_id)
   GROUP BY g.group_id, g.name ORDER BY g.name;
END$$

CREATE PROCEDURE sp_report_debtors(IN p_group_id INT UNSIGNED)
BEGIN
  SELECT * FROM v_debtors
   WHERE p_group_id IS NULL OR group_id = p_group_id
   ORDER BY total_debt DESC, child_name;

  SELECT COUNT(*) AS debtors, COALESCE(SUM(total_debt), 0) AS total_debt, COALESCE(SUM(overdue_debt), 0) AS overdue_debt
    FROM v_debtors WHERE p_group_id IS NULL OR group_id = p_group_id;
END$$

CREATE PROCEDURE sp_medical_card(IN p_child_id INT UNSIGNED)
BEGIN
  SELECT c.child_id, CONCAT(c.last_name, ' ', c.first_name) AS child_name, c.birth_date, m.*
    FROM children c LEFT JOIN medical_records m ON m.child_id = c.child_id
   WHERE c.child_id = p_child_id;

  SELECT ca.allergen_id, al.name AS allergen, ca.severity, ca.reaction
    FROM child_allergies ca JOIN allergens al ON al.allergen_id = ca.allergen_id
   WHERE ca.child_id = p_child_id ORDER BY ca.severity DESC;

  SELECT vaccination_id, vaccine_name, vaccination_date, next_due_date
    FROM vaccinations WHERE child_id = p_child_id ORDER BY vaccination_date;
END$$

CREATE PROCEDURE sp_report_payroll(IN p_month DATE)
BEGIN
  DECLARE v_month DATE;
  SET v_month = DATE_FORMAT(p_month, '%Y-%m-01');

  SELECT * FROM v_payroll WHERE period_month = v_month ORDER BY position, staff_name;

  SELECT position, COUNT(*) AS employees, SUM(gross) AS gross, SUM(net_pay) AS net_pay,
         ROUND(AVG(base_salary), 2) AS avg_base_salary
    FROM v_payroll WHERE period_month = v_month
   GROUP BY position ORDER BY gross DESC;

  SELECT * FROM v_payroll_summary WHERE period_month = v_month;
END$$

DELIMITER ;

INSERT INTO fee_plans (fee_plan_id, name, monthly_fee, description) VALUES
 (1, 'Полный день',                  6000.00, '07:30–18:00, 4-разовое питание (с ужином)'),
 (2, 'Неполный день',                4200.00, '07:30–13:00, 2-разовое питание'),
 (3, 'Полный день, второй ребёнок',  5400.00, 'Полный день со скидкой 10% для брата или сестры');
UPDATE fee_plans SET day_end = '13:00', includes_snack = 0, includes_dinner = 0 WHERE fee_plan_id = 2;

INSERT INTO positions (position_id, title, is_teaching, default_salary) VALUES
 (1,'Заведующая',0,55000),(2,'Воспитатель',1,32000),(3,'Помощник воспитателя',1,20000),
 (4,'Музыкальный руководитель',1,24000),(5,'Инструктор по физкультуре',1,24000),
 (6,'Медсестра',0,26000),(7,'Повар',0,22000),(8,'Бухгалтер',0,30000),(9,'Помощник повара',0,17000),
 (10,'Методист',1,30000);

INSERT INTO staff (staff_id, last_name, first_name, middle_name, position_id, phone, email, hire_date, db_login) VALUES
 (1, 'Мамытова', 'Асель', 'Бакытовна', 1, '+996555100001', 'director@sunnykids.kg', '2019-08-15', NULL),
 (2, 'Бекова', 'Нургуль', 'Асановна', 2, '+996555100002', 'nurgul@sunnykids.kg', '2020-09-01', 'teacher_nurgul'),
 (3, 'Садыкова', 'Гульнара', 'Маратовна', 2, '+996555100003', 'gulnara@sunnykids.kg', '2018-09-01', 'teacher_gulnara'),
 (4, 'Токтосунова', 'Айжан', 'Эркиновна', 2, '+996555100004', 'aijan@sunnykids.kg', '2021-09-01', 'teacher_aijan'),
 (5, 'Абдрахманова', 'Жылдыз', 'Кубатовна', 2, '+996555100005', 'zhyldyz@sunnykids.kg', '2017-09-01', 'teacher_zhyldyz'),
 (6, 'Асанова', 'Мээрим', 'Талантовна', 3, '+996555100006', NULL, '2022-09-01', NULL),
 (7, 'Исмаилова', 'Чолпон', 'Нурлановна', 3, '+996555100007', NULL, '2023-01-10', NULL),
 (8, 'Касымова', 'Бермет', 'Улановна', 3, '+996555100008', NULL, '2022-09-01', NULL),
 (9, 'Орозова', 'Динара', 'Маратовна', 3, '+996555100009', NULL, '2024-02-01', NULL),
 (10, 'Юсупов', 'Рустам', 'Ильдарович', 4, '+996555100010', 'music@sunnykids.kg', '2021-01-15', NULL),
 (11, 'Жумабаев', 'Бакыт', 'Сапарович', 5, '+996555100011', 'sport@sunnykids.kg', '2020-03-01', NULL),
 (12, 'Петрова', 'Ольга', 'Викторовна', 6, '+996555100012', 'nurse@sunnykids.kg', '2019-09-01', 'nurse_olga'),
 (13, 'Алымкулов', 'Руслан', 'Токтогулович', 7, '+996555100013', 'kitchen@sunnykids.kg', '2018-05-01', 'cook_ruslan'),
 (14, 'Кубатова', 'Майрам', 'Абдыкеримовна', 8, '+996555100014', 'accounting@sunnykids.kg', '2019-10-01', 'accountant_mairam'),
 (15, 'Сыдыкова', 'Айдай', 'Бактыбековна', 9, '+996555100015', NULL, '2026-10-12', 'cook_aidai'),
 (16, 'Сагынбаева', 'Айгерим', 'Маратовна', 10, '+996555100016', 'method@sunnykids.kg', '2021-09-01', 'methodist_aigerim');

INSERT INTO staff_profiles (staff_id, birth_date, address, education, institution, specialty, prior_experience_months, emergency_contact, emergency_phone) VALUES
 (1, '1978-04-12', 'г. Бишкек, ул. Токтогула 10, кв. 3', 'master', 'КГУ им. И. Арабаева', 'Дошкольная педагогика и психология', 180, 'Мамытов Бакыт (муж)', '+996700400001'),
 (2, '1990-07-23', 'г. Бишкек, пр. Манаса 17, кв. 8', 'higher', 'КГУ им. И. Арабаева', 'Дошкольное образование', 36, 'Беков Азамат (муж)', '+996700400002'),
 (3, '1986-02-05', 'г. Бишкек, ул. Киевская 24, кв. 13', 'higher', 'БГУ им. К. Карасаева', 'Педагогика', 60, 'Садыков Марат (отец)', '+996700400003'),
 (4, '1994-11-30', 'г. Бишкек, мкр. Джал 31, кв. 18', 'higher', 'КГУ им. И. Арабаева', 'Дошкольное образование', 12, 'Токтосунов Эркин (отец)', '+996700400004'),
 (5, '1982-09-14', 'г. Бишкек, ул. Ахунбаева 38, кв. 23', 'higher', 'КГПУ', 'Педагогика и методика начального образования', 96, 'Абдрахманов Кубат (муж)', '+996700400005'),
 (6, '1998-05-02', 'г. Бишкек, мкр. Асанбай 45, кв. 28', 'vocational', 'Бишкекский педагогический колледж', 'Воспитатель детского сада', 0, 'Асанова Гульмира (мать)', '+996700400006'),
 (7, '1996-12-19', 'г. Бишкек, ул. Боконбаева 52, кв. 33', 'vocational', 'Бишкекский педагогический колледж', 'Воспитатель детского сада', 24, 'Исмаилов Нурлан (отец)', '+996700400007'),
 (8, '1999-03-08', 'г. Бишкек, ул. Исанова 59, кв. 38', 'vocational', 'Токмокский педагогический колледж', 'Воспитатель детского сада', 0, 'Касымов Улан (отец)', '+996700400008'),
 (9, '2001-08-27', 'г. Бишкек, мкр. Восток-5 66, кв. 43', 'secondary', NULL, NULL, 0, 'Орозова Айнура (сестра)', '+996700400009'),
 (10, '1985-01-17', 'г. Бишкек, ул. Московская 73, кв. 48', 'higher', 'Кыргызская национальная консерватория', 'Фортепиано', 120, 'Юсупова Лилия (жена)', '+996700400010'),
 (11, '1988-06-06', 'г. Бишкек, ул. Фрунзе 80, кв. 53', 'higher', 'КГАФКиС', 'Физическая культура', 48, 'Жумабаева Айгуль (жена)', '+996700400011'),
 (12, '1980-10-01', 'г. Бишкек, пр. Жибек Жолу 87, кв. 58', 'vocational', 'Бишкекский медицинский колледж', 'Сестринское дело', 144, 'Петров Игорь (муж)', '+996700400012'),
 (13, '1984-12-03', 'г. Бишкек, ул. Горького 94, кв. 63', 'vocational', 'Бишкекский колледж пищевой промышленности', 'Повар-кондитер', 84, 'Алымкулова Назира (жена)', '+996700400013'),
 (14, '1983-04-25', 'г. Бишкек, мкр. Аламедин-1 101, кв. 68', 'higher', 'КЭУ им. М. Рыскулбекова', 'Бухгалтерский учёт и аудит', 96, 'Кубатов Нурбек (муж)', '+996700400014'),
 (15, '2000-02-11', 'г. Бишкек, ул. Ибраимова 108, кв. 73', 'vocational', 'Бишкекский колледж пищевой промышленности', 'Повар', 18, 'Сыдыков Бактыбек (отец)', '+996700400015'),
 (16, '1985-06-19', 'г. Бишкек, ул. Московская 145, кв. 22', 'master', 'КГУ им. И. Арабаева', 'Педагогика и методика дошкольного образования', 108, 'Сагынбаев Марат (отец)', '+996700400016');

INSERT INTO salary_history (staff_id, effective_from, base_salary, reason) VALUES
 (1, '2019-08-15', 44000, 'Приём на работу'),
 (1, '2025-09-01', 49500, 'Ежегодная индексация'),
 (1, '2026-09-01', 55000, 'Новый учебный год'),
 (2, '2020-09-01', 25500, 'Приём на работу'),
 (2, '2025-09-01', 29000, 'Ежегодная индексация'),
 (2, '2026-09-01', 32000, 'Новый учебный год'),
 (3, '2018-09-01', 26500, 'Приём на работу'),
 (3, '2025-09-01', 29500, 'Ежегодная индексация'),
 (3, '2026-09-01', 33000, 'Новый учебный год'),
 (4, '2021-09-01', 25000, 'Приём на работу'),
 (4, '2025-09-01', 28000, 'Ежегодная индексация'),
 (4, '2026-09-01', 31000, 'Новый учебный год'),
 (5, '2017-09-01', 27000, 'Приём на работу'),
 (5, '2025-09-01', 30500, 'Ежегодная индексация'),
 (5, '2026-09-01', 34000, 'Новый учебный год'),
 (6, '2022-09-01', 16000, 'Приём на работу'),
 (6, '2025-09-01', 18000, 'Ежегодная индексация'),
 (6, '2026-09-01', 20000, 'Новый учебный год'),
 (7, '2023-01-10', 16000, 'Приём на работу'),
 (7, '2025-09-01', 18000, 'Ежегодная индексация'),
 (7, '2026-09-01', 20000, 'Новый учебный год'),
 (8, '2022-09-01', 16000, 'Приём на работу'),
 (8, '2025-09-01', 18000, 'Ежегодная индексация'),
 (8, '2026-09-01', 20000, 'Новый учебный год'),
 (9, '2024-02-01', 16000, 'Приём на работу'),
 (9, '2025-09-01', 18000, 'Ежегодная индексация'),
 (9, '2026-09-01', 20000, 'Новый учебный год'),
 (10, '2021-01-15', 19000, 'Приём на работу'),
 (10, '2025-09-01', 21500, 'Ежегодная индексация'),
 (10, '2026-09-01', 24000, 'Новый учебный год'),
 (11, '2020-03-01', 19000, 'Приём на работу'),
 (11, '2025-09-01', 21500, 'Ежегодная индексация'),
 (11, '2026-09-01', 24000, 'Новый учебный год'),
 (12, '2019-09-01', 21000, 'Приём на работу'),
 (12, '2025-09-01', 23500, 'Ежегодная индексация'),
 (12, '2026-09-01', 26000, 'Новый учебный год'),
 (13, '2018-05-01', 17500, 'Приём на работу'),
 (13, '2025-09-01', 20000, 'Ежегодная индексация'),
 (13, '2026-09-01', 22000, 'Новый учебный год'),
 (14, '2019-10-01', 24000, 'Приём на работу'),
 (14, '2025-09-01', 27000, 'Ежегодная индексация'),
 (14, '2026-09-01', 30000, 'Новый учебный год'),
 (15, '2026-10-12', 17000, 'Приём на работу'),
 (16, '2021-09-01', 24000, 'Приём на работу'),
 (16, '2025-09-01', 27500, 'Ежегодная индексация'),
 (16, '2026-09-01', 30000, 'Новый учебный год'),
 (14, '2027-01-01', 33000, 'Повышение квалификации, сертификат 1С');

INSERT INTO staff_leaves (staff_id, leave_type, start_date, end_date, note) VALUES
 (9,  'unpaid',   '2026-09-21', '2026-09-23', 'По семейным обстоятельствам'),
 (2,  'sick',     '2026-10-05', '2026-10-07', 'Больничный лист'),
 (8,  'vacation', '2026-10-19', '2026-10-30', 'Ежегодный отпуск'),
 (10, 'sick',     '2026-11-09', '2026-11-13', 'Больничный лист'),
 (7,  'study',    '2026-11-16', '2026-11-18', 'Курсы повышения квалификации'),
 (11, 'sick',     CURDATE() - INTERVAL 3 DAY, CURDATE() + INTERVAL 4 DAY, 'Больничный лист'),
 (3,  'vacation', '2026-12-21', '2027-01-08', 'Ежегодный отпуск');

INSERT INTO kg_groups (group_id, name, min_age_years, max_age_years, capacity, room) VALUES
 (1, 'Зайчики',   2, 3, 15, '101'),
 (2, 'Солнышко',  3, 4, 15, '102'),
 (3, 'Звёздочки', 4, 5, 15, '201'),
 (4, 'Радуга',    5, 7, 15, '202');

INSERT INTO group_teachers (group_id, staff_id, role, start_date) VALUES
 (1, 2, 'lead',      '2026-09-01'), (1, 6, 'assistant', '2026-09-01'),
 (2, 3, 'lead',      '2026-09-01'), (2, 7, 'assistant', '2026-09-01'),
 (3, 4, 'lead',      '2026-09-01'), (3, 8, 'assistant', '2026-09-01'),
 (4, 5, 'lead',      '2026-09-01'), (4, 9, 'assistant', '2026-09-01');

INSERT INTO children (child_id, last_name, first_name, birth_date, gender, address, fee_plan_id) VALUES
 (1,'Токтогулов','Эмир','2024-02-14','M','г. Бишкек, пр. Манаса 42, кв. 14',1),
 (2,'Асанова','Аруузат','2023-12-20','F','г. Бишкек, ул. Токтогула 79, кв. 27',1),
 (3,'Беков','Тимур','2024-05-03','M','г. Бишкек, ул. Киевская 116, кв. 40',2),
 (4,'Иванова','София','2024-03-11','F','г. Бишкек, ул. Ахунбаева 153',1),
 (5,'Касымов','Адилет','2023-12-05','M','г. Бишкек, пр. Жибек Жолу 190, кв. 66',1),
 (6,'Сыдыкова','Элина','2024-06-30','F','г. Бишкек, ул. Юнусалиева 227, кв. 79',1),
 (7,'Осмонов','Алихан','2023-09-18','M','г. Бишкек, ул. Московская 264, кв. 12',1),
 (8,'Жээнбекова','Айлин','2024-01-25','F','г. Бишкек, ул. Советская 11',1),
 (9,'Кузнецов','Матвей','2023-11-02','M','г. Бишкек, ул. Исанова 48, кв. 38',1),
 (10,'Абдыкадырова','Медина','2024-04-17','F','г. Бишкек, ул. Горького 85, кв. 51',1),
 (11,'Сатыбалдиев','Арсен','2023-10-09','M','г. Бишкек, ул. Абдрахманова 122, кв. 64',1),
 (12,'Морозова','Варвара','2024-07-21','F','г. Бишкек, ул. Фрунзе 159',2),
 (13,'Мамбетов','Нурдин','2023-08-30','M','г. Бишкек, ул. Раззакова 196, кв. 10',1),
 (14,'Эсенова','Сафия','2024-02-28','F','г. Бишкек, ул. Ибраимова 233, кв. 23',1),
 (15,'Тагаев','Бекжан','2024-08-12','M','г. Бишкек, ул. Льва Толстого 270, кв. 36',1),
 (16,'Петров','Даниил','2021-11-10','M','г. Бишкек, ул. Шопокова 17',1),
 (17,'Жумабаева','Мээрим','2022-11-29','F','г. Бишкек, ул. Анкара 54, кв. 62',1),
 (18,'Алымбеков','Тилек','2023-06-22','M','г. Бишкек, ул. Курманжан Датки 91, кв. 75',1),
 (19,'Каримова','Амина','2023-03-14','F','г. Бишкек, ул. Орозбекова 128, кв. 8',1),
 (20,'Омурзакова','Айпери','2023-04-08','F','г. Бишкек, мкр. Джал 165',1),
 (21,'Абдырахманов','Нурислам','2023-02-17','M','г. Бишкек, мкр. Асанбай 202, кв. 34',1),
 (22,'Маматов','Эрнис','2022-03-02','M','г. Бишкек, мкр. Восток-5 239, кв. 47',1),
 (23,'Соколова','Алиса','2022-12-12','F','г. Бишкек, мкр. Аламедин-1 276, кв. 60',1),
 (24,'Турдубаев','Айбек','2022-09-05','M','г. Бишкек, пр. Чуй 23',1),
 (25,'Исакова','Камила','2023-01-19','F','г. Бишкек, пр. Манаса 60, кв. 6',1),
 (26,'Нурматов','Байел','2022-10-27','M','г. Бишкек, ул. Токтогула 97, кв. 19',2),
 (27,'Волкова','Ева','2023-05-15','F','г. Бишкек, ул. Киевская 134, кв. 32',1),
 (28,'Шамшиев','Эрлан','2022-08-08','M','г. Бишкек, ул. Ахунбаева 171',1),
 (29,'Бообекова','Айсулуу','2023-07-01','F','г. Бишкек, пр. Жибек Жолу 208, кв. 58',1),
 (30,'Орозов','Бекназар','2021-12-30','M','г. Бишкек, ул. Юнусалиева 245, кв. 71',1),
 (31,'Смирнова','Алина','2022-05-05','F','г. Бишкек, ул. Московская 282, кв. 4',1),
 (32,'Джаксыбеков','Руслан','2022-09-12','M','г. Бишкек, ул. Советская 29',1),
 (33,'Маматова','Дария','2021-07-15','F','г. Бишкек, мкр. Восток-5 239, кв. 47',3),
 (34,'Нурланова','Камила','2022-01-27','F','г. Бишкек, ул. Горького 103, кв. 43',1),
 (35,'Султанова','Айша','2022-07-19','F','г. Бишкек, ул. Абдрахманова 140, кв. 56',1),
 (36,'Кадыров','Самир','2021-09-23','M','г. Бишкек, ул. Фрунзе 177',1),
 (37,'Попова','Милана','2022-02-14','F','г. Бишкек, ул. Раззакова 214, кв. 2',1),
 (38,'Усенов','Бакай','2021-10-30','M','г. Бишкек, ул. Ибраимова 251, кв. 15',2),
 (39,'Эркинбекова','Айбийке','2022-04-04','F','г. Бишкек, ул. Льва Толстого 288, кв. 28',1),
 (40,'Козлов','Артём','2021-06-18','M','г. Бишкек, ул. Шопокова 35',1),
 (41,'Чотонова','Нурай','2022-06-11','F','г. Бишкек, ул. Анкара 72, кв. 54',1),
 (42,'Абдиев','Мирлан','2021-08-02','M','г. Бишкек, ул. Курманжан Датки 109, кв. 67',1),
 (43,'Чыныбекова','Аяна','2021-08-09','F','г. Бишкек, ул. Орозбекова 146, кв. 80',1),
 (44,'Волков','Максим','2021-01-21','M','г. Бишкек, мкр. Джал 183',1),
 (45,'Абдырахманова','Айзада','2021-03-18','F','г. Бишкек, мкр. Асанбай 202, кв. 34',3),
 (46,'Ташиев','Самат','2021-06-04','M','г. Бишкек, мкр. Восток-5 257, кв. 39',1),
 (47,'Курманбекова','Зарина','2020-10-02','F','г. Бишкек, мкр. Аламедин-1 294, кв. 52',1),
 (48,'Белова','Ксения','2020-12-15','F','г. Бишкек, пр. Чуй 41',1),
 (49,'Жапаров','Эмирлан','2020-05-27','M','г. Бишкек, пр. Манаса 78, кв. 78',1),
 (50,'Асылбекова','Нуриза','2020-09-09','F','г. Бишкек, ул. Токтогула 115, кв. 11',1),
 (51,'Лебедев','Кирилл','2020-02-13','M','г. Бишкек, ул. Киевская 152, кв. 24',1),
 (52,'Токтосунов','Арген','2020-07-30','M','г. Бишкек, ул. Ахунбаева 189',1),
 (53,'Маматкулова','Сезим','2021-02-06','F','г. Бишкек, пр. Жибек Жолу 226, кв. 50',1),
 (54,'Иманалиев','Данияр','2020-11-21','M','г. Бишкек, ул. Юнусалиева 263, кв. 63',1),
 (55,'Федорова','Полина','2020-04-03','F','г. Бишкек, ул. Московская 10, кв. 76',1),
 (56,'Муканов','Эльдар','2023-08-10','M','г. Бишкек, ул. Советская 47',1),
 (57,'Садырова','Мира','2022-01-18','F','г. Бишкек, ул. Исанова 84, кв. 22',1);

INSERT INTO parents (parent_id, last_name, first_name, phone) VALUES
 (1,'Токтогулова','Гульмира','+996555200001'),
 (2,'Асанова','Айнура','+996555200002'),
 (3,'Бекова','Сайкал','+996555200003'),
 (4,'Иванова','Елена','+996555200004'),
 (5,'Касымова','Назгуль','+996555200005'),
 (6,'Сыдыкова','Бурул','+996555200006'),
 (7,'Осмонова','Венера','+996555200007'),
 (8,'Жээнбекова','Жылдыз','+996555200008'),
 (9,'Кузнецова','Наталья','+996555200009'),
 (10,'Абдыкадырова','Гульзат','+996555200010'),
 (11,'Сатыбалдиева','Алтынай','+996555200011'),
 (12,'Морозова','Дильфуза','+996555200012'),
 (13,'Мамбетова','Нурзат','+996555200013'),
 (14,'Эсенова','Айгуль','+996555200014'),
 (15,'Тагаева','Каныкей','+996555200015'),
 (16,'Петрова','Ирина','+996555200016'),
 (17,'Жумабаева','Айжан','+996555200017'),
 (18,'Алымбекова','Салтанат','+996555200018'),
 (19,'Каримова','Эльмира','+996555200019'),
 (20,'Омурзакова','Татьяна','+996555200020'),
 (21,'Абдырахманова','Жаныл','+996555200021'),
 (22,'Маматова','Бегимай','+996555200022'),
 (23,'Соколова','Аселя','+996555200023'),
 (24,'Турдубаева','Айнагуль','+996555200024'),
 (25,'Исакова','Чолпон','+996555200025'),
 (26,'Нурматова','Анара','+996555200026'),
 (27,'Волкова','Ольга','+996555200027'),
 (28,'Шамшиева','Айзада','+996555200028'),
 (29,'Бообекова','Светлана','+996555200029'),
 (30,'Орозова','Нургуль','+996555200030'),
 (31,'Смирнова','Динара','+996555200031'),
 (32,'Джаксыбекова','Марина','+996555200032'),
 (33,'Нурланова','Асель','+996555200033'),
 (34,'Султанова','Жибек','+996555200034'),
 (35,'Кадырова','Гулина','+996555200035'),
 (36,'Попова','Екатерина','+996555200036'),
 (37,'Усенова','Аида','+996555200037'),
 (38,'Эркинбекова','Мадина','+996555200038'),
 (39,'Козлова','Юлия','+996555200039'),
 (40,'Чотонова','Самара','+996555200040'),
 (41,'Абдиева','Акылай','+996555200041'),
 (42,'Чыныбекова','Анастасия','+996555200042'),
 (43,'Волкова','Бактыгуль','+996555200043'),
 (44,'Ташиева','Элеонора','+996555200044'),
 (45,'Курманбекова','Перизат','+996555200045'),
 (46,'Белова','Наргиза','+996555200046'),
 (47,'Жапарова','Мария','+996555200047'),
 (48,'Асылбекова','Карина','+996555200048'),
 (49,'Лебедева','Айсулуу','+996555200049'),
 (50,'Токтосунова','Кристина','+996555200050'),
 (51,'Маматкулова','Эркеайым','+996555200051'),
 (52,'Иманалиева','Мээрим','+996555200052'),
 (53,'Федорова','Виктория','+996555200053'),
 (54,'Муканова','Назира','+996555200054'),
 (55,'Садырова','Гульнара','+996555200055'),
 (56,'Токтогулов','Болот','+996555200056'),
 (57,'Беков','Азамат','+996555200057'),
 (58,'Кузнецов','Канат','+996555200058'),
 (59,'Петров','Сергей','+996555200059'),
 (60,'Алымбеков','Эрлан','+996555200060'),
 (61,'Абдырахманов','Талант','+996555200061'),
 (62,'Маматов','Максат','+996555200062'),
 (63,'Орозов','Марат','+996555200063'),
 (64,'Джаксыбеков','Дмитрий','+996555200064'),
 (65,'Козлов','Улан','+996555200065'),
 (66,'Волков','Нурлан','+996555200066'),
 (67,'Ташиев','Бакыт','+996555200067'),
 (68,'Лебедев','Алексей','+996555200068'),
 (69,'Иманалиев','Темир','+996555200069'),
 (70,'Осмонов','Медер','+996555200070'),
 (71,'Асанова','Бермет','+996555200071');

INSERT INTO child_parent (child_id, parent_id, relationship, is_primary_contact) VALUES
 (1,1,'mother',1),
 (2,2,'mother',1),
 (3,3,'mother',1),
 (4,4,'mother',1),
 (5,5,'mother',1),
 (6,6,'mother',1),
 (7,7,'mother',1),
 (8,8,'mother',1),
 (9,9,'mother',1),
 (10,10,'mother',1),
 (11,11,'mother',1),
 (12,12,'mother',1),
 (13,13,'mother',1),
 (14,14,'mother',1),
 (15,15,'mother',1),
 (16,16,'mother',1),
 (17,17,'mother',1),
 (18,18,'mother',1),
 (19,19,'mother',1),
 (20,20,'mother',1),
 (21,21,'mother',1),
 (22,22,'mother',1),
 (23,23,'mother',1),
 (24,24,'mother',1),
 (25,25,'mother',1),
 (26,26,'mother',1),
 (27,27,'mother',1),
 (28,28,'mother',1),
 (29,29,'mother',1),
 (30,30,'mother',1),
 (31,31,'mother',1),
 (32,32,'mother',1),
 (34,33,'mother',1),
 (35,34,'mother',1),
 (36,35,'mother',1),
 (37,36,'mother',1),
 (38,37,'mother',1),
 (39,38,'mother',1),
 (40,39,'mother',1),
 (41,40,'mother',1),
 (42,41,'mother',1),
 (43,42,'mother',1),
 (44,43,'mother',1),
 (46,44,'mother',1),
 (47,45,'mother',1),
 (48,46,'mother',1),
 (49,47,'mother',1),
 (50,48,'mother',1),
 (51,49,'mother',1),
 (52,50,'mother',1),
 (53,51,'mother',1),
 (54,52,'mother',1),
 (55,53,'mother',1),
 (56,54,'mother',1),
 (57,55,'mother',1),
 (33,22,'mother',1),
 (45,21,'mother',1),
 (1,56,'father',0),
 (3,57,'father',0),
 (9,58,'father',0),
 (16,59,'father',0),
 (18,60,'father',0),
 (21,61,'father',0),
 (22,62,'father',0),
 (30,63,'father',0),
 (32,64,'father',0),
 (40,65,'father',0),
 (44,66,'father',0),
 (46,67,'father',0),
 (51,68,'father',0),
 (54,69,'father',0),
 (7,70,'father',0),
 (33,62,'father',0),
 (45,61,'father',0),
 (2,71,'grandmother',0);

INSERT INTO enrollments (child_id, group_id, start_date)
SELECT child_id,
       CASE WHEN child_id <= 15 THEN 1 WHEN child_id <= 29 THEN 2 WHEN child_id <= 42 THEN 3 ELSE 4 END,
       CASE child_id WHEN 4 THEN '2026-09-15' WHEN 15 THEN '2026-11-02' WHEN 27 THEN '2026-10-01'
                     WHEN 49 THEN '2026-10-12' ELSE '2026-09-01' END
  FROM children WHERE child_id <= 55 ORDER BY child_id;

CALL sp_transfer_child(16, 3, '2026-10-15', 'Высокий уровень развития, решение педсовета');

INSERT INTO activities (activity_id, name, category) VALUES
 (1,'Завтрак','meal'),(2,'Свободная игра','play'),(3,'Математика','class'),(4,'Развитие речи','class'),
 (5,'Рисование','class'),(6,'Окружающий мир','class'),(7,'Лепка','class'),(8,'Английский язык','class'),
 (9,'Конструирование','class'),(10,'Музыка','class'),(11,'Физкультура','class'),(12,'Прогулка','walk'),
 (13,'Обед','meal'),(14,'Тихий час','rest'),(15,'Полдник','meal'),(16,'Творческая мастерская','play'),
 (17,'Ужин','meal'),(18,'Вечерние игры, уход домой','play');

CREATE TEMPORARY TABLE tmp_routine (st TIME, et TIME, act TINYINT UNSIGNED);
INSERT INTO tmp_routine VALUES
 ('08:00','08:30',1),('08:30','09:00',2),('10:20','11:40',12),('12:00','12:40',13),
 ('12:40','15:00',14),('15:20','15:50',15),('16:00','16:50',16),('17:00','17:30',17),('17:30','18:00',18);

INSERT INTO schedule (group_id, weekday, start_time, end_time, activity_id, staff_id)
SELECT g.group_id, d.wd, r.st, r.et, r.act, NULL
  FROM kg_groups g
  CROSS JOIN (SELECT 1 AS wd UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4 UNION ALL SELECT 5) d
  CROSS JOIN tmp_routine r;
DROP TEMPORARY TABLE tmp_routine;

INSERT INTO schedule (group_id, weekday, start_time, end_time, activity_id, staff_id)
SELECT x.group_id, x.wd, x.st, x.et, x.act,
       CASE x.act WHEN 10 THEN 10 WHEN 11 THEN 11
            ELSE (SELECT gt.staff_id FROM group_teachers gt
                   WHERE gt.group_id = x.group_id AND gt.role = 'lead' AND gt.end_date IS NULL) END
  FROM (
    SELECT g.group_id, d.wd, s.st, s.et,
           CASE WHEN s.slot = 1 AND d.wd = g.group_id     THEN 10
                WHEN s.slot = 2 AND d.wd = g.group_id + 1 THEN 11
                WHEN s.slot = 1 THEN ELT(MOD(g.group_id + d.wd, 4) + 1, 3, 4, 5, 6)
                ELSE                 ELT(MOD(g.group_id + 2 * d.wd, 4) + 1, 7, 8, 9, 4) END AS act
      FROM kg_groups g
      CROSS JOIN (SELECT 1 AS wd UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4 UNION ALL SELECT 5) d
      CROSS JOIN (SELECT 1 AS slot, '09:00' AS st, '09:30' AS et UNION ALL SELECT 2, '09:40', '10:10') s
  ) x;

INSERT INTO allergens (allergen_id, name) VALUES
 (1,'Молоко'),(2,'Яйца'),(3,'Глютен'),(4,'Рыба'),(5,'Арахис'),(6,'Орехи'),(7,'Мёд'),(8,'Цитрусовые');

INSERT INTO dishes (dish_id, name, calories_kcal, portion_g) VALUES
 (1,'Овсяная каша на молоке',180,200),(2,'Гречневая каша со сливочным маслом',210,200),
 (3,'Манная каша',190,200),(4,'Омлет паровой',160,100),(5,'Рисовая каша на молоке',200,180),
 (6,'Борщ',120,250),(7,'Куриный суп с лапшой',130,250),(8,'Чечевичный суп',140,250),
 (9,'Котлета говяжья с картофельным пюре',320,180),(10,'Плов с говядиной',340,200),
 (11,'Рыбная котлета с рисом',290,180),(12,'Макароны с курицей',300,200),
 (13,'Кефир с печеньем',150,150),(14,'Фруктовый салат',90,120),
 (15,'Творожная запеканка',230,130),(16,'Печёное яблоко с мёдом',110,120),(17,'Компот из сухофруктов',60,150),
 (18,'Сырники со сметаной',270,150),(19,'Рыба, запечённая с овощами',220,180),(20,'Тефтели куриные с гречкой',280,180),
 (21,'Овощное рагу с индейкой',210,200),(22,'Ленивые вареники',250,150),(23,'Чай с молоком',60,150),(24,'Кисель ягодный',80,150);

INSERT INTO dish_allergens (dish_id, allergen_id) VALUES
 (1,1),(1,3),(2,1),(3,1),(3,3),(4,1),(4,2),(5,1),(7,2),(7,3),(9,1),(9,2),(9,3),
 (11,2),(11,3),(11,4),(12,3),(13,1),(13,3),(14,8),(15,1),(15,2),(15,3),(16,7),
 (18,1),(18,2),(18,3),(19,4),(22,1),(22,2),(22,3),(23,1);

CREATE TEMPORARY TABLE tmp_menu_plan (wd TINYINT, meal_type VARCHAR(10), dish_id INT);
INSERT INTO tmp_menu_plan VALUES
 (1,'breakfast',1),(1,'lunch',6),(1,'lunch',9),(1,'lunch',17),(1,'snack',13),(1,'dinner',18),(1,'dinner',24),
 (2,'breakfast',4),(2,'lunch',7),(2,'lunch',10),(2,'lunch',17),(2,'snack',14),(2,'dinner',19),(2,'dinner',23),
 (3,'breakfast',2),(3,'lunch',8),(3,'lunch',11),(3,'lunch',17),(3,'snack',15),(3,'dinner',20),(3,'dinner',24),
 (4,'breakfast',3),(4,'lunch',6),(4,'lunch',12),(4,'lunch',17),(4,'snack',16),(4,'dinner',21),(4,'dinner',23),
 (5,'breakfast',5),(5,'lunch',7),(5,'lunch',10),(5,'lunch',17),(5,'snack',13),(5,'dinner',22),(5,'dinner',24);

INSERT INTO menu (menu_date, meal_type, dish_id)
WITH RECURSIVE cal (d) AS (
  SELECT CURDATE() - INTERVAL 14 DAY
  UNION ALL
  SELECT d + INTERVAL 1 DAY FROM cal WHERE d < CURDATE() + INTERVAL 14 DAY
)
SELECT cal.d, p.meal_type, p.dish_id
  FROM cal JOIN tmp_menu_plan p ON p.wd = WEEKDAY(cal.d) + 1;
DROP TEMPORARY TABLE tmp_menu_plan;

INSERT INTO medical_records (child_id, blood_type, doctor_name, doctor_phone, insurance_number, last_checkup_date)
SELECT child_id,
       ELT(MOD(child_id, 8) + 1, 'O+', 'A+', 'B+', 'AB+', 'O-', 'A-', 'B-', 'AB-'),
       ELT(MOD(child_id, 3) + 1, 'Сыдыков Айбек Маратович', 'Кенжебаева Назира Токтобековна', 'Громова Марина Сергеевна'),
       ELT(MOD(child_id, 3) + 1, '+996312600101', '+996312600102', '+996312600103'),
       CONCAT('KG-MED-', LPAD(child_id, 6, '0')),
       '2026-08-20'
  FROM children;
UPDATE medical_records SET chronic_conditions = 'Лёгкая бронхиальная астма',
       regular_medication = 'Сальбутамол (ингалятор) при необходимости',
       notes = 'Избегать интенсивного бега в холодную погоду' WHERE child_id = 20;
UPDATE medical_records SET chronic_conditions = 'Атопический дерматит',
       regular_medication = 'Увлажняющий крем после тихого часа' WHERE child_id = 31;
UPDATE medical_records SET special_needs = 'Ортопедические стельки',
       notes = 'Плоскостопие, не прыгать с высоты' WHERE child_id = 47;

INSERT INTO child_allergies (child_id, allergen_id, severity, reaction) VALUES
 (1,2,'mild','Сыпь на коже'), (3,1,'moderate','Сыпь, боль в животе'), (5,1,'mild','Расстройство пищеварения'),
 (9,7,'mild','Крапивница'), (18,2,'mild','Сыпь на коже'),
 (20,5,'severe','Риск анафилаксии — автоинъектор адреналина в медкабинете'),
 (25,8,'mild','Покраснение кожи'), (32,4,'severe','Отёк, затруднённое дыхание'), (35,3,'moderate','Расстройство пищеварения'),
 (43,8,'mild','Покраснение кожи'), (44,7,'moderate','Крапивница'), (50,1,'mild','Вздутие живота');

INSERT INTO vaccinations (child_id, vaccine_name, vaccination_date, next_due_date)
SELECT child_id, 'КПК (корь, краснуха, паротит)', birth_date + INTERVAL 12 MONTH, birth_date + INTERVAL 6 YEAR FROM children;
INSERT INTO vaccinations (child_id, vaccine_name, vaccination_date, next_due_date)
SELECT child_id, 'АКДС (ревакцинация)', birth_date + INTERVAL 18 MONTH, birth_date + INTERVAL 7 YEAR FROM children;

INSERT INTO attendance (enrollment_id, attendance_date, status, arrival_time, departure_time, marked_by)
WITH RECURSIVE cal (d) AS (
  SELECT DATE('2026-09-01')
  UNION ALL
  SELECT d + INTERVAL 1 DAY FROM cal WHERE d < CURDATE() - INTERVAL 1 DAY
),
x AS (
  SELECT e.enrollment_id, e.child_id, e.group_id, cal.d,
         MOD(e.child_id * 31 + TO_DAYS(cal.d) * 17, 100) AS r,
         (SELECT fp.day_end FROM children c JOIN fee_plans fp ON fp.fee_plan_id = c.fee_plan_id
           WHERE c.child_id = e.child_id) AS day_end
    FROM enrollments e
    JOIN cal ON cal.d BETWEEN e.start_date AND COALESCE(e.end_date, CURDATE() - INTERVAL 1 DAY)
   WHERE DAYOFWEEK(cal.d) BETWEEN 2 AND 6
)
SELECT x.enrollment_id, x.d,
       CASE WHEN x.r < 85 THEN 'present' WHEN x.r < 92 THEN 'sick' WHEN x.r < 96 THEN 'excused' ELSE 'unexcused' END,
       CASE WHEN x.r < 85 THEN SEC_TO_TIME(27000 + MOD(x.child_id * 97 + TO_DAYS(x.d) * 13, 90) * 60) END,
       CASE WHEN x.r < 85 THEN SEC_TO_TIME(TIME_TO_SEC(x.day_end) - MOD(x.child_id * 53 + TO_DAYS(x.d) * 7, 60) * 60) END,
       (SELECT gt.staff_id FROM group_teachers gt WHERE gt.group_id = x.group_id AND gt.role = 'lead' AND gt.end_date IS NULL)
  FROM x;

INSERT INTO benefits (benefit_id, name, kind, value, description) VALUES
 (1, 'Многодетная семья',                'percent',  30, 'Три и более несовершеннолетних детей в семье'),
 (2, 'Малообеспеченная семья',           'percent',  50, 'Справка из соцзащиты, продлевается каждые полгода'),
 (3, 'Ребёнок сотрудника детского сада', 'percent',  50, 'Пока родитель работает в детском саду'),
 (4, 'Ребёнок под опекой',               'percent', 100, 'Полное освобождение от родительской платы'),
 (5, 'Скидка попечительского совета',    'fixed',  1000, 'Фиксированная сумма в месяц по решению совета');

INSERT INTO child_benefits (child_id, benefit_id, valid_from, valid_to, basis) VALUES
 (6,  1, '2026-09-01', NULL,         'Удостоверение многодетной семьи № 01123'),
 (6,  5, '2026-11-01', '2027-05-31', 'Протокол попечительского совета № 3'),
 (12, 1, '2026-09-01', NULL,         'Удостоверение многодетной семьи № 00987'),
 (18, 2, '2026-09-01', '2026-12-31', 'Справка соцзащиты № 4512 от 20.08.2026'),
 (24, 3, '2026-10-01', NULL,         'Приказ № 12-к: родитель работает в детском саду'),
 (30, 4, '2026-09-01', NULL,         'Решение органа опеки № 77 от 15.08.2026'),
 (42, 5, '2026-11-01', '2027-05-31', 'Протокол попечительского совета № 3'),
 (45, 2, '2026-11-01', '2027-04-30', 'Справка соцзащиты № 4630 от 28.10.2026');

INSERT INTO extra_services (service_id, name, category, billing, price, description) VALUES
 (1,  'Онлайн-видеонаблюдение',              'safety',    'monthly',   500, 'Доступ родителей к камерам группы через приложение'),
 (2,  'Английский язык',                     'education', 'monthly',  1500, '2 занятия в неделю, группы по 6 детей'),
 (3,  'Логопед',                             'health',    'monthly',  2000, 'Индивидуальные занятия 2 раза в неделю'),
 (4,  'Хореография',                         'sport',     'monthly',  1200, '2 занятия в неделю в музыкальном зале'),
 (5,  'Шахматы',                             'education', 'monthly',  1000, 'С 5 лет, 1 занятие в неделю'),
 (6,  'ИЗО-студия',                          'education', 'monthly',  1000, 'Рисование и лепка, материалы включены'),
 (7,  'Подготовка к школе',                  'education', 'monthly',  1800, 'Для детей 5–7 лет, 3 занятия в неделю'),
 (8,  'Плавание',                            'sport',     'monthly',  2500, 'Бассейн-партнёр, трансфер включён'),
 (9,  'Психолог',                            'health',    'monthly',  1200, 'Консультации и занятия'),
 (10, 'Фото- и видеосъёмка праздника',       'events',    'one_time',  800, 'Фотограф на утреннике, фото в электронном виде'),
 (11, 'Новогодний подарок',                  'events',    'one_time', 1200, 'Сладкий подарок и игрушка'),
 (12, 'Экскурсия',                           'events',    'one_time',  700, 'Выездное мероприятие с сопровождением'),
 (13, 'Страхование от несчастного случая',   'safety',    'one_time', 1500, 'Полис на учебный год');

INSERT INTO child_services (child_id, service_id, start_date, end_date, note) VALUES
 (1, 1, '2026-09-01', NULL, NULL), (2, 1, '2026-09-01', NULL, NULL), (3, 1, '2026-09-01', NULL, NULL), (5, 1, '2026-09-01', NULL, NULL),
 (8, 1, '2026-09-01', NULL, NULL), (13, 1, '2026-09-01', NULL, NULL), (14, 1, '2026-10-01', NULL, NULL), (20, 1, '2026-09-01', NULL, NULL),
 (22, 1, '2026-09-01', NULL, NULL), (27, 1, '2026-10-01', NULL, NULL), (33, 1, '2026-09-01', NULL, NULL), (41, 1, '2026-11-01', NULL, NULL),
 (47, 1, '2026-09-01', NULL, NULL),
 (4, 2, '2026-09-01', NULL, NULL), (9, 2, '2026-09-01', NULL, NULL), (21, 2, '2026-09-01', NULL, NULL), (28, 2, '2026-09-01', NULL, NULL),
 (34, 2, '2026-09-01', NULL, NULL), (10, 2, '2026-10-01', '2026-11-30', 'Родители решили сделать перерыв'),
 (7, 3, '2026-10-01', NULL, 'Направление логопеда-диагноста'), (25, 3, '2026-10-01', NULL, NULL),
 (11, 4, '2026-09-01', NULL, NULL), (16, 4, '2026-09-01', NULL, NULL), (29, 4, '2026-09-01', NULL, NULL), (36, 4, '2026-09-01', NULL, NULL),
 (19, 5, '2026-11-01', NULL, NULL), (44, 5, '2026-11-01', NULL, NULL),
 (23, 6, '2026-09-01', NULL, NULL), (31, 6, '2026-09-01', NULL, NULL), (38, 6, '2026-09-01', NULL, NULL),
 (46, 7, '2026-09-01', NULL, NULL), (49, 7, '2026-09-01', NULL, NULL), (50, 7, '2026-09-01', NULL, NULL), (52, 7, '2026-09-01', NULL, NULL),
 (12, 8, '2026-10-01', NULL, NULL),
 (39, 9, '2026-11-01', '2026-11-30', 'Адаптация'),
 (1, 10, '2026-10-23', NULL, 'Осенний утренник'), (6, 10, '2026-10-23', NULL, 'Осенний утренник'), (17, 10, '2026-10-23', NULL, 'Осенний утренник'),
 (2, 13, '2026-09-01', NULL, NULL), (26, 13, '2026-09-01', NULL, NULL),
 (18, 12, '2026-11-15', NULL, 'Зоопарк'),
 (3, 11, '2026-12-01', NULL, NULL), (5, 11, '2026-12-01', NULL, NULL);

CALL sp_generate_monthly_charges('2026-09-01');
CALL sp_generate_monthly_charges('2026-10-01');
CALL sp_generate_monthly_charges('2026-11-01');

CREATE TEMPORARY TABLE tmp_pay AS
SELECT ch.charge_id,
       (SELECT cp.parent_id FROM child_parent cp WHERE cp.child_id = ch.child_id AND cp.is_primary_contact = 1) AS parent_id,
       CASE WHEN ch.period_month = '2026-10-01' AND MOD(ch.charge_id, 8) = 1 THEN ROUND(ch.amount / 2, 2) ELSE ch.amount END AS amount,
       LEAST(CURDATE(), DATE(CASE ch.period_month
            WHEN '2026-09-01' THEN DATE('2026-09-05') + INTERVAL MOD(ch.charge_id, 5) DAY
            WHEN '2026-10-01' THEN DATE('2026-10-06') + INTERVAL MOD(ch.charge_id, 6) DAY
            ELSE                   DATE('2026-11-05') + INTERVAL MOD(ch.charge_id, 10) DAY END)) AS payment_date,
       ELT(MOD(ch.charge_id, 4) + 1, 'cash', 'card', 'bank_transfer', 'mobile_app') AS method,
       CONCAT('RC-', DATE_FORMAT(ch.period_month, '%y%m'), '-', LPAD(ch.charge_id, 4, '0')) AS receipt_no
  FROM charges ch
 WHERE ch.amount > 0 AND (
       (ch.period_month = '2026-09-01' AND MOD(ch.charge_id, 13) <> 0)
    OR (ch.period_month = '2026-10-01' AND MOD(ch.charge_id, 9) <> 0)
    OR (ch.period_month = '2026-11-01' AND MOD(ch.charge_id, 6) <> 0));

INSERT INTO payments (charge_id, parent_id, amount, payment_date, method, receipt_no, received_by)
SELECT charge_id, parent_id, amount, payment_date, method, receipt_no, 14 FROM tmp_pay ORDER BY charge_id;
DROP TEMPORARY TABLE tmp_pay;

INSERT INTO staff_attendance (staff_id, work_date, status, arrival_time, note)
WITH RECURSIVE cal (d) AS (
  SELECT DATE('2026-09-01')
  UNION ALL
  SELECT d + INTERVAL 1 DAY FROM cal WHERE d < CURDATE() - INTERVAL 1 DAY
)
SELECT s.staff_id, cal.d,
       CASE WHEN (s.staff_id, cal.d) IN ((6, '2026-10-14'), (13, '2026-11-11')) THEN 'absent'
            WHEN MOD(s.staff_id * 7 + TO_DAYS(cal.d), 23) = 0 OR (s.staff_id = 13 AND MOD(TO_DAYS(cal.d), 9) = 0) THEN 'late'
            ELSE 'present' END,
       CASE WHEN (s.staff_id, cal.d) IN ((6, '2026-10-14'), (13, '2026-11-11')) THEN NULL
            WHEN MOD(s.staff_id * 7 + TO_DAYS(cal.d), 23) = 0 OR (s.staff_id = 13 AND MOD(TO_DAYS(cal.d), 9) = 0)
              THEN SEC_TO_TIME(30600 + MOD(s.staff_id * 13 + TO_DAYS(cal.d), 50) * 60)
            ELSE SEC_TO_TIME(27000 + MOD(s.staff_id * 11 + TO_DAYS(cal.d), 25) * 60) END,
       CASE WHEN (s.staff_id, cal.d) IN ((6, '2026-10-14'), (13, '2026-11-11')) THEN 'Не вышел, не предупредил' END
  FROM staff s
  JOIN cal ON cal.d >= s.hire_date AND WEEKDAY(cal.d) < 5
 WHERE NOT EXISTS (SELECT 1 FROM staff_leaves l WHERE l.staff_id = s.staff_id AND cal.d BETWEEN l.start_date AND l.end_date)
 ORDER BY s.staff_id, cal.d;

CALL sp_generate_payroll('2026-09-01');
UPDATE payroll SET bonus = 3000, note = 'Подготовка групп к учебному году'
 WHERE period_month = '2026-09-01' AND staff_id IN (2, 3, 4, 5);
CALL sp_approve_payroll('2026-09-01');
CALL sp_pay_payroll('2026-09-01', NULL, '2026-10-05');

CALL sp_generate_payroll('2026-10-01');
UPDATE payroll SET deduction = 5000, note = 'Удержание выданного аванса'
 WHERE period_month = '2026-10-01' AND staff_id = 13;
UPDATE payroll SET bonus = 2000, note = 'Осенний утренник'
 WHERE period_month = '2026-10-01' AND staff_id = 10;
CALL sp_approve_payroll('2026-10-01');
CALL sp_pay_payroll('2026-10-01', NULL, '2026-11-05');

CALL sp_generate_payroll('2026-11-01');

INSERT INTO document_types (doc_type_id, name, is_required, has_expiry, note) VALUES
 (1, 'Свидетельство о рождении',                     1, 0, 'Копия'),
 (2, 'Заявление родителей о приёме',                 1, 0, NULL),
 (3, 'Договор с родителями',                         1, 0, 'Подписан обеими сторонами'),
 (4, 'Медицинская карта ребёнка (ф. 026/у)',         1, 0, NULL),
 (5, 'Сертификат о прививках',                       1, 0, 'Копия'),
 (6, 'Паспорт родителя (копия)',                     1, 0, NULL),
 (7, 'Справка о состоянии здоровья',                 1, 1, 'Действует один год'),
 (8, 'Согласие на обработку персональных данных',    1, 0, NULL),
 (9, 'Документ, подтверждающий льготу',              0, 1, 'Только для детей с льготой');

INSERT INTO child_documents (child_id, doc_type_id, doc_number, issued_on, valid_until, file_name, file_size_kb, received_on)
SELECT c.child_id, dt.doc_type_id,
       CASE dt.doc_type_id WHEN 1 THEN CONCAT('I-АН № ', 500000 + c.child_id * 137)
                           WHEN 3 THEN CONCAT('Д-', LPAD(c.child_id, 4, '0'))
                           WHEN 7 THEN CONCAT('СЗ-', 2600 + c.child_id) END,
       CASE dt.doc_type_id WHEN 1 THEN c.birth_date + INTERVAL 10 DAY
                           WHEN 7 THEN CASE WHEN MOD(c.child_id, 17) = 0 THEN DATE('2025-11-10')
                                            WHEN MOD(c.child_id, 10) = 0 THEN DATE('2025-12-01')
                                            ELSE DATE('2026-08-10') + INTERVAL MOD(c.child_id, 20) DAY END END,
       CASE dt.doc_type_id WHEN 7 THEN CASE WHEN MOD(c.child_id, 17) = 0 THEN DATE('2026-11-10')
                                            WHEN MOD(c.child_id, 10) = 0 THEN DATE('2026-12-01')
                                            ELSE DATE('2027-08-10') + INTERVAL MOD(c.child_id, 20) DAY END END,
       CONCAT(ELT(dt.doc_type_id, 'svidetelstvo', 'zayavlenie', 'dogovor', 'medkarta_026u', 'privivki',
                  'pasport_roditelya', 'spravka_zdorovie', 'soglasie_pd'), '_', c.child_id, '.pdf'),
       120 + MOD(c.child_id * 37 + dt.doc_type_id * 11, 900),
       DATE('2026-08-20') + INTERVAL MOD(c.child_id, 10) DAY
  FROM children c
  JOIN document_types dt ON dt.is_required = 1
 WHERE MOD(c.child_id * 7 + dt.doc_type_id * 3, 11) <> 0
   AND (c.child_id <= 55 OR dt.doc_type_id IN (1, 2, 6))
 ORDER BY c.child_id, dt.doc_type_id;

INSERT INTO child_documents (child_id, doc_type_id, doc_number, issued_on, valid_until, file_name, file_size_kb, received_on, note)
SELECT cb.child_id, 9, NULL, cb.valid_from - INTERVAL 10 DAY, cb.valid_to, CONCAT('lgota_', cb.child_id, '.pdf'), 240, cb.valid_from, cb.basis
  FROM child_benefits cb
 WHERE cb.child_benefit_id = (SELECT MIN(x.child_benefit_id) FROM child_benefits x WHERE x.child_id = cb.child_id)
   AND cb.child_id <> 42;

INSERT INTO work_shifts (shift_id, code, name, start_time, end_time) VALUES
 (1, 'У', 'Утренняя', '07:30', '13:30'),
 (2, 'В', 'Вечерняя', '12:00', '18:00'),
 (3, 'Д', 'Дневная',  '08:00', '17:00'),
 (4, 'К', 'Кухня',    '06:30', '15:00');

CALL sp_assign_roster(2, 1, 1, '2026-11-01', '2026-11-30', 'weekdays');
CALL sp_assign_roster(6, 1, 2, '2026-11-01', '2026-11-30', 'weekdays');
CALL sp_assign_roster(3, 2, 1, '2026-11-01', '2026-11-30', 'weekdays');
CALL sp_assign_roster(7, 2, 2, '2026-11-01', '2026-11-30', 'weekdays');
CALL sp_assign_roster(4, 3, 1, '2026-11-01', '2026-11-30', 'weekdays');
CALL sp_assign_roster(8, 3, 2, '2026-11-01', '2026-11-30', 'weekdays');
CALL sp_assign_roster(5, 4, 1, '2026-11-01', '2026-11-30', 'weekdays');
CALL sp_assign_roster(9, 4, 2, '2026-11-01', '2026-11-30', 'weekdays');
CALL sp_assign_roster(2, 1, 2, '2026-12-01', '2026-12-31', 'weekdays');
CALL sp_assign_roster(6, 1, 1, '2026-12-01', '2026-12-31', 'weekdays');
CALL sp_assign_roster(3, 2, 2, '2026-12-01', '2026-12-31', 'weekdays');
CALL sp_assign_roster(7, 2, 1, '2026-12-01', '2026-12-31', 'weekdays');
CALL sp_assign_roster(4, 3, 2, '2026-12-01', '2026-12-31', 'weekdays');
CALL sp_assign_roster(8, 3, 1, '2026-12-01', '2026-12-31', 'weekdays');
CALL sp_assign_roster(5, 4, 2, '2026-12-01', '2026-12-31', 'weekdays');
CALL sp_assign_roster(9, 4, 1, '2026-12-01', '2026-12-31', 'weekdays');
CALL sp_assign_roster(1,  NULL, 3, '2026-11-01', '2026-12-31', 'weekdays');
CALL sp_assign_roster(10, NULL, 3, '2026-11-01', '2026-12-31', 'weekdays');
CALL sp_assign_roster(11, NULL, 3, '2026-11-01', '2026-12-31', 'weekdays');
CALL sp_assign_roster(12, NULL, 3, '2026-11-01', '2026-12-31', 'weekdays');
CALL sp_assign_roster(14, NULL, 3, '2026-11-01', '2026-12-31', 'weekdays');
CALL sp_assign_roster(13, NULL, 4, '2026-11-01', '2026-12-31', 'weekdays');
CALL sp_assign_roster(15, NULL, 4, '2026-11-01', '2026-12-31', 'weekdays');

INSERT INTO staffing_plan (position_id, effective_from, units, salary, order_no) VALUES
 (1, '2026-09-01', 1, 55000, 'Приказ № 47-к от 25.08.2026'),
 (2, '2026-09-01', 6, 32000, 'Приказ № 47-к от 25.08.2026'),
 (3, '2026-09-01', 4, 20000, 'Приказ № 47-к от 25.08.2026'),
 (4, '2026-09-01', 1, 24000, 'Приказ № 47-к от 25.08.2026'),
 (5, '2026-09-01', 1, 24000, 'Приказ № 47-к от 25.08.2026'),
 (6, '2026-09-01', 1, 26000, 'Приказ № 47-к от 25.08.2026'),
 (7, '2026-09-01', 2, 22000, 'Приказ № 47-к от 25.08.2026'),
 (8, '2026-09-01', 1, 30000, 'Приказ № 47-к от 25.08.2026'),
 (9, '2026-09-01', 1, 17000, 'Приказ № 47-к от 25.08.2026'),
 (10, '2026-09-01', 1, 30000, 'Приказ № 47-к от 25.08.2026');

INSERT INTO annual_plan (start_date, end_date, category, title, description, group_id, responsible_id, status, result_note) VALUES
 ('2026-09-01', '2026-09-01', 'holiday',    'День знаний',                                 'Праздник для всех групп', NULL, 10, 'done', 'Проведён, пришли 48 родителей'),
 ('2026-09-07', '2026-09-18', 'education',  'Входная диагностика развития детей',          'Речь, математика, моторика', NULL, 1, 'done', NULL),
 ('2026-09-10', '2026-09-10', 'methodical', 'Педсовет № 1: годовые задачи',                NULL, NULL, 1, 'done', 'Утверждён годовой план'),
 ('2026-09-15', '2026-09-18', 'parents',    'Родительские собрания в группах',             NULL, NULL, 2, 'done', NULL),
 ('2026-09-21', '2026-09-25', 'health',     'Плановый осмотр педиатра',                    NULL, NULL, 12, 'done', NULL),
 ('2026-10-05', '2026-10-09', 'health',     'Вакцинация от гриппа',                        'По согласию родителей', NULL, 12, 'done', NULL),
 ('2026-10-23', '2026-10-23', 'holiday',    'Осенний утренник',                            NULL, NULL, 10, 'done', NULL),
 ('2026-10-28', '2026-10-28', 'admin',      'Учебная пожарная эвакуация',                  NULL, NULL, 1, 'done', 'Эвакуация за 3 мин 40 с'),
 ('2026-11-09', '2026-11-13', 'health',     'Неделя здоровья',                             'Зарядка, спортивные игры', NULL, 11, 'done', NULL),
 ('2026-11-12', '2026-11-12', 'methodical', 'Открытое занятие по развитию речи',           NULL, 3, 4, 'cancelled', 'Перенесено: карантин в группе'),
 ('2026-11-26', '2026-11-26', 'methodical', 'Педсовет № 2: развитие речи',                 NULL, NULL, 1, 'planned', NULL),
 ('2026-11-27', '2026-11-27', 'parents',    'Консультация «Питание дошкольника»',          NULL, NULL, 12, 'planned', NULL),
 ('2026-12-07', '2026-12-11', 'admin',      'Инструктаж по охране труда',                  NULL, NULL, 1, 'planned', NULL),
 ('2026-12-24', '2026-12-29', 'holiday',    'Новогодние утренники',                        'По расписанию групп', NULL, 10, 'planned', NULL),
 ('2027-01-18', '2027-01-22', 'education',  'Промежуточная диагностика',                   NULL, NULL, 1, 'planned', NULL),
 ('2027-02-10', '2027-02-10', 'methodical', 'Педсовет № 3: здоровьесберегающие технологии', NULL, NULL, 1, 'planned', NULL),
 ('2027-02-20', '2027-02-20', 'holiday',    'Спортивный праздник «Папа и я»',              NULL, NULL, 11, 'planned', NULL),
 ('2027-03-06', '2027-03-06', 'holiday',    'Утренник к 8 Марта',                          NULL, NULL, 10, 'planned', NULL),
 ('2027-03-18', '2027-03-18', 'holiday',    'Нооруз',                                      NULL, NULL, 10, 'planned', NULL),
 ('2027-04-12', '2027-04-16', 'parents',    'Неделя открытых дверей',                      NULL, NULL, 1, 'planned', NULL),
 ('2027-04-19', '2027-04-23', 'health',     'Медосмотр перед летом',                       NULL, NULL, 12, 'planned', NULL),
 ('2027-05-17', '2027-05-21', 'education',  'Итоговая диагностика',                        NULL, NULL, 1, 'planned', NULL),
 ('2027-05-26', '2027-05-26', 'methodical', 'Итоговый педсовет',                           NULL, NULL, 1, 'planned', NULL),
 ('2027-05-28', '2027-05-28', 'holiday',    'Выпускной',                                   NULL, 4, 5, 'planned', NULL),
 ('2027-06-01', '2027-06-01', 'holiday',    'День защиты детей',                           NULL, NULL, 10, 'planned', NULL),
 ('2027-07-05', '2027-07-30', 'admin',      'Косметический ремонт групп',                  'Группы работают по очереди', NULL, 1, 'planned', NULL),
 ('2027-08-23', '2027-08-27', 'admin',      'Подготовка к новому учебному году',           NULL, NULL, 1, 'planned', NULL);

INSERT INTO product_categories (category_id, name, deliveries_per_week, sort_order, note) VALUES
 (1, 'Молочные продукты',       2, 10, 'Только свежее: привоз 2 раза в неделю (пн и чт), хранить не дольше 72 часов'),
 (2, 'Мясо и птица',            1, 20, 'Охлаждённое, с ветеринарной справкой'),
 (3, 'Рыба',                    1, 30, 'Филе без костей, глубокой заморозки'),
 (4, 'Яйца',                    1, 40, 'Только категории С0 / С1'),
 (5, 'Овощи',                   1, 50, NULL),
 (6, 'Фрукты и ягоды',          1, 60, NULL),
 (7, 'Крупы, мука, макароны',   1, 70, NULL),
 (8, 'Хлеб',                    1, 80, NULL),
 (9, 'Бакалея',                 1, 90, 'Сахар, чай, растительное масло, мёд, печенье, специи');

INSERT INTO products (product_id, name, unit, price) VALUES
 (1,'Молоко','l',90),(2,'Крупа овсяная','kg',85),(3,'Крупа гречневая','kg',110),(4,'Крупа манная','kg',70),
 (5,'Рис','kg',120),(6,'Масло сливочное','kg',750),(7,'Сахар','kg',85),(8,'Яйцо куриное','pcs',12),
 (9,'Мука пшеничная','kg',55),(10,'Макароны','kg',95),(11,'Картофель','kg',35),(12,'Морковь','kg',40),
 (13,'Лук репчатый','kg',30),(14,'Свёкла','kg',35),(15,'Капуста белокочанная','kg',30),(16,'Говядина','kg',650),
 (17,'Курица (филе)','kg',380),(18,'Рыба (филе минтая)','kg',420),(19,'Чечевица','kg',140),(20,'Творог','kg',280),
 (21,'Сметана','kg',260),(22,'Кефир','l',110),(23,'Печенье','kg',220),(24,'Яблоки','kg',90),
 (25,'Бананы','kg',140),(26,'Апельсины','kg',160),(27,'Сухофрукты','kg',300),(28,'Мёд','kg',650),
 (29,'Масло подсолнечное','l',170),(30,'Индейка (филе)','kg',520),(31,'Кабачки','kg',60),(32,'Ягоды замороженные','kg',380),
 (33,'Чай чёрный','kg',1100),(34,'Хлеб пшеничный','kg',70),(35,'Томатная паста','kg',240);
UPDATE products SET category_id = CASE
   WHEN product_id IN (1, 6, 20, 21, 22)              THEN 1
   WHEN product_id IN (16, 17, 30)                    THEN 2
   WHEN product_id = 18                               THEN 3
   WHEN product_id = 8                                THEN 4
   WHEN product_id IN (11, 12, 13, 14, 15, 31)        THEN 5
   WHEN product_id IN (24, 25, 26, 27, 32)            THEN 6
   WHEN product_id IN (2, 3, 4, 5, 9, 10, 19)         THEN 7
   WHEN product_id = 34                               THEN 8
   ELSE 9 END
 WHERE product_id > 0;

INSERT INTO dish_ingredients (dish_id, product_id, qty_per_portion) VALUES
 (1,1,150),(1,2,30),(1,7,5),(1,6,5),
 (2,3,50),(2,6,7),
 (3,1,160),(3,4,25),(3,7,6),(3,6,5),
 (4,8,2),(4,1,40),(4,6,4),
 (5,1,130),(5,5,30),(5,7,6),(5,6,5),
 (6,14,40),(6,15,35),(6,11,40),(6,12,15),(6,13,10),(6,16,25),(6,35,5),(6,21,10),
 (7,17,30),(7,10,15),(7,11,40),(7,12,15),(7,13,10),
 (8,19,30),(8,11,40),(8,12,15),(8,13,10),(8,29,5),
 (9,16,70),(9,34,10),(9,8,0.2),(9,11,150),(9,1,30),(9,6,5),
 (10,5,60),(10,16,60),(10,12,40),(10,13,15),(10,29,10),
 (11,18,70),(11,34,10),(11,8,0.2),(11,5,50),(11,6,5),
 (12,10,60),(12,17,60),(12,6,5),
 (13,22,150),(13,23,25),
 (14,24,50),(14,25,40),(14,26,30),
 (15,20,100),(15,8,0.5),(15,4,10),(15,7,10),(15,21,15),
 (16,24,130),(16,28,10),
 (17,27,20),(17,7,10),
 (18,20,110),(18,9,15),(18,8,0.5),(18,7,10),(18,21,20),(18,29,5),
 (19,18,80),(19,31,60),(19,12,30),(19,13,10),(19,29,5),
 (20,17,70),(20,5,10),(20,3,40),(20,12,10),(20,13,10),(20,6,5),
 (21,30,60),(21,11,80),(21,31,50),(21,12,20),(21,13,10),(21,29,5),
 (22,20,90),(22,9,25),(22,8,0.3),(22,21,20),(22,7,5),
 (23,33,1),(23,1,50),(23,7,7),
 (24,32,20),(24,7,12);

INSERT INTO document_types (doc_type_id, name, is_required, has_expiry, applies_to, code, note) VALUES
 (10, 'Паспорт (копия)',                          1, 0, 'staff', NULL,       NULL),
 (11, 'Трудовой договор',                         1, 0, 'staff', NULL,       'Подписан обеими сторонами'),
 (12, 'Медицинская (санитарная) книжка',          1, 1, 'staff', 'med_book', 'Медосмотр раз в год'),
 (13, 'Справка о несудимости',                    1, 0, 'staff', NULL,       'При приёме на работу'),
 (14, 'Диплом / аттестат об образовании',         1, 0, 'staff', NULL,       'Копия'),
 (15, 'Флюорография',                             1, 1, 'staff', 'fluoro',   'Раз в год'),
 (16, 'Удостоверение о повышении квалификации',   0, 1, 'staff', 'qualif',   'Для педагогов, раз в 3 года'),
 (17, 'ИНН и полис соцфонда (копии)',             1, 0, 'staff', NULL,       NULL);

INSERT INTO staff_documents (staff_id, doc_type_id, doc_number, issued_on, file_name, file_size_kb, received_on)
SELECT s.staff_id, dt.doc_type_id,
       CASE dt.doc_type_id WHEN 10 THEN CONCAT('ID', 1000000 + s.staff_id * 7919) WHEN 11 THEN CONCAT('ТД-', LPAD(s.staff_id, 3, '0')) END,
       CASE dt.doc_type_id WHEN 11 THEN s.hire_date WHEN 13 THEN s.hire_date - INTERVAL 20 DAY END,
       CONCAT(ELT(dt.doc_type_id - 9, 'pasport', 'trud_dogovor', 'medknizhka', 'nesudimost', 'diplom', 'fluoro', 'kvalifikaciya', 'inn'),
              '_', s.staff_id, '.pdf'),
       150 + MOD(s.staff_id * 53 + dt.doc_type_id * 17, 800),
       s.hire_date
  FROM staff s JOIN document_types dt ON dt.doc_type_id IN (10, 11, 13, 14, 17)
 WHERE MOD(s.staff_id * 5 + dt.doc_type_id, 13) <> 0
 ORDER BY s.staff_id, dt.doc_type_id;

INSERT INTO staff_documents (staff_id, doc_type_id, issued_on, valid_until, file_name, file_size_kb, received_on)
SELECT s.staff_id, 15,
       CASE s.staff_id WHEN 4 THEN DATE('2025-12-20') WHEN 11 THEN DATE('2025-11-01') ELSE DATE('2026-08-15') + INTERVAL s.staff_id DAY END,
       CASE s.staff_id WHEN 4 THEN DATE('2026-12-20') WHEN 11 THEN DATE('2026-11-01') ELSE DATE('2027-08-15') + INTERVAL s.staff_id DAY END,
       CONCAT('fluoro_', s.staff_id, '.jpg'), 400 + s.staff_id * 11, DATE('2026-08-25')
  FROM staff s WHERE s.staff_id <> 9;

INSERT INTO staff_documents (staff_id, doc_type_id, doc_number, issued_on, valid_until, file_name, file_size_kb, received_on)
SELECT s.staff_id, 16, CONCAT('ПК-', 2024 + MOD(s.staff_id, 3), '-', s.staff_id),
       DATE('2024-03-01') + INTERVAL MOD(s.staff_id, 3) YEAR, DATE('2027-03-01') + INTERVAL MOD(s.staff_id, 3) YEAR,
       CONCAT('kvalifikaciya_', s.staff_id, '.pdf'), 300, DATE('2026-08-25')
  FROM staff s JOIN positions p ON p.position_id = s.position_id
 WHERE p.is_teaching = 1 AND s.staff_id NOT IN (8, 9);

INSERT INTO staff_documents (staff_id, doc_type_id, doc_number, issued_on, valid_until, file_name, file_size_kb, received_on) VALUES
 (1, 12, 'МК-1001', DATE('2027-03-01') - INTERVAL 1 YEAR, '2027-03-01', 'medknizhka_1.pdf', 527, DATE('2027-03-01') - INTERVAL 1 YEAR),
 (2, 12, 'МК-1002', DATE('2027-01-15') - INTERVAL 1 YEAR, '2027-01-15', 'medknizhka_2.pdf', 534, DATE('2027-01-15') - INTERVAL 1 YEAR),
 (3, 12, 'МК-1003', DATE('2026-12-05') - INTERVAL 1 YEAR, '2026-12-05', 'medknizhka_3.pdf', 541, DATE('2026-12-05') - INTERVAL 1 YEAR),
 (4, 12, 'МК-1004', DATE('2027-02-20') - INTERVAL 1 YEAR, '2027-02-20', 'medknizhka_4.pdf', 548, DATE('2027-02-20') - INTERVAL 1 YEAR),
 (5, 12, 'МК-1005', DATE('2027-04-10') - INTERVAL 1 YEAR, '2027-04-10', 'medknizhka_5.pdf', 555, DATE('2027-04-10') - INTERVAL 1 YEAR),
 (6, 12, 'МК-1006', DATE('2027-01-30') - INTERVAL 1 YEAR, '2027-01-30', 'medknizhka_6.pdf', 562, DATE('2027-01-30') - INTERVAL 1 YEAR),
 (7, 12, 'МК-1007', DATE('2026-11-10') - INTERVAL 1 YEAR, '2026-11-10', 'medknizhka_7.pdf', 569, DATE('2026-11-10') - INTERVAL 1 YEAR),
 (8, 12, 'МК-1008', DATE('2027-05-01') - INTERVAL 1 YEAR, '2027-05-01', 'medknizhka_8.pdf', 576, DATE('2027-05-01') - INTERVAL 1 YEAR),
 (9, 12, 'МК-1009', DATE('2027-02-01') - INTERVAL 1 YEAR, '2027-02-01', 'medknizhka_9.pdf', 583, DATE('2027-02-01') - INTERVAL 1 YEAR),
 (10, 12, 'МК-1010', DATE('2027-01-15') - INTERVAL 1 YEAR, '2027-01-15', 'medknizhka_10.pdf', 590, DATE('2027-01-15') - INTERVAL 1 YEAR),
 (11, 12, 'МК-1011', DATE('2027-03-01') - INTERVAL 1 YEAR, '2027-03-01', 'medknizhka_11.pdf', 597, DATE('2027-03-01') - INTERVAL 1 YEAR),
 (12, 12, 'МК-1012', DATE('2027-06-01') - INTERVAL 1 YEAR, '2027-06-01', 'medknizhka_12.pdf', 604, DATE('2027-06-01') - INTERVAL 1 YEAR),
 (13, 12, 'МК-1013', DATE('2027-01-20') - INTERVAL 1 YEAR, '2027-01-20', 'medknizhka_13.pdf', 611, DATE('2027-01-20') - INTERVAL 1 YEAR),
 (14, 12, 'МК-1014', DATE('2027-02-15') - INTERVAL 1 YEAR, '2027-02-15', 'medknizhka_14.pdf', 618, DATE('2027-02-15') - INTERVAL 1 YEAR),
 (15, 12, 'МК-1015', DATE('2027-10-01') - INTERVAL 1 YEAR, '2027-10-01', 'medknizhka_15.pdf', 625, DATE('2027-10-01') - INTERVAL 1 YEAR);

INSERT INTO staff_documents (staff_id, doc_type_id, doc_number, issued_on, valid_until, file_name, file_size_kb, received_on)
VALUES (16, 12, 'МК-1016', '2026-03-10', '2027-03-10', 'medknizhka_16.pdf', 610, '2026-03-10');

INSERT INTO children (child_id, last_name, first_name, middle_name, birth_date, gender, address, fee_plan_id, status, registered_on) VALUES
 (58, 'Абдыкадыров', 'Эмир', 'Азаматович', '2019-09-04', 'M', 'г. Бишкек, ул. Ахунбаева 12, кв. 4', 1, 'active', '2025-08-18'),
 (59, 'Бейшеналиева', 'Айсулуу', 'Таалайбековна', '2019-09-17', 'F', 'г. Бишкек, мкр. Асанбай 22, кв. 31', 1, 'active', '2025-08-18'),
 (60, 'Васильев', 'Артём', 'Игоревич', '2019-10-02', 'M', 'г. Бишкек, ул. Боконбаева 77, кв. 9', 1, 'active', '2025-08-19'),
 (61, 'Джумабаева', 'Нурай', 'Эрлановна', '2019-10-11', 'F', 'г. Бишкек, ул. Исанова 40, кв. 15', 3, 'active', '2025-08-19'),
 (62, 'Ибраев', 'Тимур', 'Русланович', '2019-10-25', 'M', 'г. Бишкек, мкр. Тунгуч 5, кв. 62', 1, 'active', '2025-08-20'),
 (63, 'Калыбекова', 'Алина', 'Мирлановна', '2019-11-03', 'F', 'г. Бишкек, ул. Фрунзе 301, кв. 7', 2, 'active', '2025-08-20'),
 (64, 'Мамбетов', 'Нурислам', 'Улукбекович', '2019-11-14', 'M', 'г. Бишкек, ул. Тыныстанова 88, кв. 12', 1, 'active', '2025-08-21'),
 (65, 'Осмонова', 'Аделя', 'Кубанычбековна', '2019-11-26', 'F', 'г. Бишкек, мкр. Восток-5 14, кв. 40', 1, 'active', '2025-08-21'),
 (66, 'Сатыбалдиев', 'Байэл', 'Нурланович', '2019-12-05', 'M', 'г. Бишкек, ул. Льва Толстого 19, кв. 3', 1, 'active', '2025-08-22'),
 (67, 'Токтогулова', 'Сабина', 'Адилетовна', '2019-12-18', 'F', 'г. Бишкек, ул. Жукеева-Пудовкина 6, кв. 21', 1, 'active', '2025-08-22'),
 (68, 'Уметалиев', 'Даниэль', 'Бакытович', '2019-10-08', 'M', 'г. Бишкек, ул. Ден Сяопина 33, кв. 54', 1, 'active', '2025-08-25'),
 (69, 'Шаршеева', 'Камила', 'Женишбековна', '2019-12-29', 'F', 'г. Бишкек, ул. Медерова 161, кв. 8', 1, 'active', '2025-08-25');

INSERT INTO parents (parent_id, last_name, first_name, middle_name, phone, email) VALUES
 (72, 'Абдыкадырова', 'Жамиля', 'Сооронбаевна', '+996700550058', NULL), (73, 'Бейшеналиева', 'Гулзат', 'Акылбековна', '+996700550059', NULL),
 (74, 'Васильева', 'Марина', 'Олеговна', '+996700550060', 'marina.v@mail.kg'), (75, 'Джумабаева', 'Айгуль', 'Шайлообековна', '+996700550061', NULL),
 (76, 'Ибраева', 'Динара', 'Каримовна', '+996700550062', NULL), (77, 'Калыбекова', 'Нуриза', 'Асылбековна', '+996700550063', NULL),
 (78, 'Мамбетова', 'Бермет', 'Сапаровна', '+996700550064', NULL), (79, 'Осмонова', 'Чынара', 'Токтоматовна', '+996700550065', NULL),
 (80, 'Сатыбалдиева', 'Асель', 'Маратовна', '+996700550066', NULL), (81, 'Токтогулова', 'Венера', 'Абдыраевна', '+996700550067', NULL),
 (82, 'Уметалиева', 'Самара', 'Бекболотовна', '+996700550068', NULL), (83, 'Шаршеева', 'Нургуль', 'Талантбековна', '+996700550069', NULL);
INSERT INTO child_parent (child_id, parent_id, relationship, is_primary_contact, can_pick_up)
SELECT child_id, child_id + 14, 'mother', 1, 1 FROM children WHERE child_id BETWEEN 58 AND 69;

INSERT INTO staff (staff_id, last_name, first_name, middle_name, position_id, phone, email, hire_date, db_login) VALUES
 (17, 'Иманалиева', 'Гульмира', 'Сагынбековна', 2, '+996555100017', NULL, '2019-09-01', NULL);
INSERT INTO staff_profiles (staff_id, birth_date, education, institution, specialty, prior_experience_months)
VALUES (17, '1979-03-14', 'higher', 'КГУ им. И. Арабаева', 'Дошкольное образование', 96);
INSERT INTO salary_history (staff_id, effective_from, base_salary, reason) VALUES
 (17, '2019-09-01', 24000, 'Приём на работу'), (17, '2025-09-01', 29500, 'Ежегодная индексация');
INSERT INTO group_teachers (group_id, staff_id, role, start_date, end_date) VALUES (4, 17, 'lead', '2025-09-01', '2026-05-29');

INSERT INTO enrollments (child_id, group_id, start_date, end_date, end_reason)
SELECT child_id, 4, '2025-09-01',
       CASE child_id WHEN 68 THEN '2026-01-30' WHEN 69 THEN '2025-12-26' ELSE '2026-05-29' END,
       IF(child_id IN (68, 69), 'withdrawn', 'graduated')
  FROM children WHERE child_id BETWEEN 58 AND 69 ORDER BY child_id;

INSERT INTO attendance (enrollment_id, attendance_date, status, arrival_time, departure_time, marked_by, note)
SELECT x.enrollment_id, x.d, x.st,
       IF(x.st = 'present', SEC_TO_TIME(28200 + MOD(x.child_id * 37 + TO_DAYS(x.d), 50) * 60), NULL),
       IF(x.st = 'present', SEC_TO_TIME(60600 + MOD(x.child_id * 53 + TO_DAYS(x.d), 60) * 60), NULL),
       17, IF(x.st = 'sick', 'Справка от врача', NULL)
  FROM (WITH RECURSIVE cal (d) AS (
          SELECT DATE('2025-09-01') UNION ALL SELECT d + INTERVAL 1 DAY FROM cal WHERE d < '2026-05-29')
        SELECT e.enrollment_id, e.child_id, cal.d,
               CASE WHEN MOD(e.child_id * 3 + TO_DAYS(cal.d), 17) = 0 THEN 'sick'
                    WHEN MOD(e.child_id * 5 + TO_DAYS(cal.d), 41) = 0 THEN 'excused'
                    WHEN MOD(e.child_id * 7 + TO_DAYS(cal.d), 97) = 0 THEN 'unexcused'
                    ELSE 'present' END AS st
          FROM enrollments e JOIN cal ON cal.d BETWEEN e.start_date AND e.end_date
         WHERE e.child_id BETWEEN 58 AND 69 AND WEEKDAY(cal.d) < 5
           AND cal.d NOT IN ('2025-12-31', '2026-01-01', '2026-01-02', '2026-01-07', '2026-02-23',
                             '2026-03-09', '2026-03-20', '2026-03-23', '2026-05-01', '2026-05-05', '2026-05-08')) x
 ORDER BY x.d, x.enrollment_id;

INSERT INTO charges (child_id, period_month, base_amount, discount_amount, amount, due_date, description)
SELECT e.child_id, m.m, fp.fee, 0, fp.fee, m.m + INTERVAL 9 DAY,
       CONCAT('Оплата за ', ELT(MONTH(m.m), 'январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август',
                                'сентябрь', 'октябрь', 'ноябрь', 'декабрь'), ' ', YEAR(m.m))
  FROM (WITH RECURSIVE mon (m) AS (SELECT DATE('2025-09-01') UNION ALL SELECT m + INTERVAL 1 MONTH FROM mon WHERE m < '2026-05-01')
        SELECT m FROM mon) m
  JOIN enrollments e ON e.child_id BETWEEN 58 AND 69 AND m.m <= e.end_date AND LAST_DAY(m.m) >= e.start_date
  JOIN children c ON c.child_id = e.child_id
  JOIN (SELECT 1 AS fee_plan_id, 5500 AS fee UNION ALL SELECT 2, 3800 UNION ALL SELECT 3, 4950) fp ON fp.fee_plan_id = c.fee_plan_id
 ORDER BY m.m, e.child_id;
CREATE TEMPORARY TABLE tmp_arch_pay AS
SELECT ch.charge_id, ch.child_id + 14 AS parent_id, ch.amount, ch.period_month + INTERVAL MOD(ch.child_id, 8) + 1 DAY AS payment_date,
       ELT(1 + MOD(ch.child_id + MONTH(ch.period_month), 4), 'cash', 'card', 'bank_transfer', 'mobile_app') AS method,
       CONCAT('RC-', DATE_FORMAT(ch.period_month, '%y%m'), '-A', LPAD(ch.child_id, 3, '0')) AS receipt_no, 14 AS received_by
  FROM charges ch
 WHERE ch.child_id BETWEEN 58 AND 69 AND NOT (ch.child_id = 69 AND ch.period_month = '2025-12-01')
 ORDER BY ch.charge_id;
INSERT INTO payments (charge_id, parent_id, amount, payment_date, method, receipt_no, received_by)
SELECT * FROM tmp_arch_pay ORDER BY charge_id;
DROP TEMPORARY TABLE tmp_arch_pay;

INSERT INTO annual_plan (start_date, end_date, category, title, description, group_id, responsible_id, status, result_note) VALUES
 ('2025-09-01', '2025-09-01', 'holiday', 'День знаний', 'Праздник для всех групп', NULL, 10, 'done', 'Проведён'),
 ('2025-09-08', '2025-09-19', 'education', 'Входная диагностика развития детей', 'Речь, математика, моторика', NULL, 1, 'done', NULL),
 ('2025-10-15', '2025-10-15', 'parents', 'Общее родительское собрание', 'Итоги адаптации, план на год', NULL, 1, 'done', 'Пришли 41 родитель'),
 ('2025-10-24', '2025-10-24', 'holiday', 'Осенний утренник', NULL, NULL, 10, 'done', NULL),
 ('2025-11-17', '2025-11-21', 'health', 'Неделя здоровья', 'Зарядка, беседы о питании', NULL, 11, 'done', NULL),
 ('2025-12-26', '2025-12-26', 'holiday', 'Новогодний утренник', NULL, NULL, 10, 'done', 'Фото- и видеосъёмка'),
 ('2026-02-16', '2026-02-20', 'methodical', 'Открытые занятия воспитателей', 'Взаимопосещение', NULL, 1, 'done', NULL),
 ('2026-03-06', '2026-03-06', 'holiday', 'Праздник 8 Марта', NULL, NULL, 10, 'done', NULL),
 ('2026-04-13', '2026-04-24', 'education', 'Итоговая диагностика', 'Готовность к школе', 4, 17, 'done', '9 из 10 детей готовы к школе'),
 ('2026-04-21', '2026-04-21', 'health', 'Учебная эвакуация', NULL, NULL, 1, 'cancelled', 'Перенесена на май из-за погоды'),
 ('2026-05-28', '2026-05-28', 'holiday', 'Выпускной утренник', 'Выпуск подготовительной группы «Радуга»', 4, 17, 'done', 'Выпущено 10 детей');

UPDATE children SET status = 'graduated' WHERE child_id BETWEEN 58 AND 67;
UPDATE children SET status = 'withdrawn' WHERE child_id IN (68, 69);
UPDATE staff SET termination_date = '2026-06-30', is_active = 0 WHERE staff_id = 17;

DELIMITER $$

CREATE PROCEDURE sp_audit(IN p_action VARCHAR(6), IN p_table VARCHAR(40), IN p_row VARCHAR(40),
                          IN p_summary VARCHAR(255), IN p_details JSON)
BEGIN
  INSERT INTO kindergarten_audit.audit_log (db_user, action, table_name, row_id, summary, details)
  VALUES (USER(), p_action, p_table, p_row, p_summary, p_details);
END$$

CREATE TRIGGER trg_audit_children_au AFTER UPDATE ON children FOR EACH ROW
  CALL sp_audit('update', 'children', NEW.child_id, CONCAT('Ребёнок: ', NEW.last_name, ' ', NEW.first_name),
    JSON_OBJECT('old', JSON_OBJECT('last_name', OLD.last_name, 'first_name', OLD.first_name, 'birth_date', OLD.birth_date,
                                   'address', OLD.address, 'fee_plan_id', OLD.fee_plan_id, 'status', OLD.status),
                'new', JSON_OBJECT('last_name', NEW.last_name, 'first_name', NEW.first_name, 'birth_date', NEW.birth_date,
                                   'address', NEW.address, 'fee_plan_id', NEW.fee_plan_id, 'status', NEW.status)))$$
CREATE TRIGGER trg_audit_children_ad AFTER DELETE ON children FOR EACH ROW
  CALL sp_audit('delete', 'children', OLD.child_id, CONCAT('Удалена карточка: ', OLD.last_name, ' ', OLD.first_name),
    JSON_OBJECT('birth_date', OLD.birth_date, 'status', OLD.status))$$

CREATE TRIGGER trg_audit_parents_au AFTER UPDATE ON parents FOR EACH ROW
  CALL sp_audit('update', 'parents', NEW.parent_id, CONCAT('Родитель: ', NEW.last_name, ' ', NEW.first_name),
    JSON_OBJECT('old', JSON_OBJECT('phone', OLD.phone, 'email', OLD.email, 'address', OLD.address),
                'new', JSON_OBJECT('phone', NEW.phone, 'email', NEW.email, 'address', NEW.address)))$$

CREATE TRIGGER trg_audit_child_benefits_ai AFTER INSERT ON child_benefits FOR EACH ROW
  CALL sp_audit('insert', 'child_benefits', NEW.child_benefit_id, CONCAT('Льгота назначена ребёнку №', NEW.child_id),
    JSON_OBJECT('benefit_id', NEW.benefit_id, 'valid_from', NEW.valid_from, 'valid_to', NEW.valid_to, 'basis', NEW.basis))$$
CREATE TRIGGER trg_audit_child_benefits_ad AFTER DELETE ON child_benefits FOR EACH ROW
  CALL sp_audit('delete', 'child_benefits', OLD.child_benefit_id, CONCAT('Льгота снята с ребёнка №', OLD.child_id),
    JSON_OBJECT('benefit_id', OLD.benefit_id, 'valid_from', OLD.valid_from, 'valid_to', OLD.valid_to))$$

CREATE TRIGGER trg_audit_child_services_ai AFTER INSERT ON child_services FOR EACH ROW
  CALL sp_audit('insert', 'child_services', NEW.child_service_id, CONCAT('Подключена услуга ребёнку №', NEW.child_id),
    JSON_OBJECT('service_id', NEW.service_id, 'start_date', NEW.start_date, 'end_date', NEW.end_date))$$
CREATE TRIGGER trg_audit_child_services_ad AFTER DELETE ON child_services FOR EACH ROW
  CALL sp_audit('delete', 'child_services', OLD.child_service_id, CONCAT('Удалена услуга ребёнка №', OLD.child_id),
    JSON_OBJECT('service_id', OLD.service_id, 'start_date', OLD.start_date, 'end_date', OLD.end_date))$$

CREATE TRIGGER trg_audit_charges_au AFTER UPDATE ON charges FOR EACH ROW
  CALL sp_audit('update', 'charges', NEW.charge_id, CONCAT('Пересчитан счёт ребёнка №', NEW.child_id, ' за ', DATE_FORMAT(NEW.period_month, '%m.%Y')),
    JSON_OBJECT('old_amount', OLD.amount, 'new_amount', NEW.amount, 'discount', NEW.discount_amount, 'services', NEW.services_amount))$$

CREATE TRIGGER trg_audit_payments_ai AFTER INSERT ON payments FOR EACH ROW
  CALL sp_audit('insert', 'payments', NEW.payment_id, CONCAT('Платёж ', NEW.receipt_no, ' на ', NEW.amount, ' сом'),
    JSON_OBJECT('charge_id', NEW.charge_id, 'parent_id', NEW.parent_id, 'amount', NEW.amount, 'method', NEW.method))$$
CREATE TRIGGER trg_audit_payments_au AFTER UPDATE ON payments FOR EACH ROW
  CALL sp_audit('update', 'payments', NEW.payment_id, CONCAT('Платёж ', NEW.receipt_no, ': ', NEW.status),
    JSON_OBJECT('status', NEW.status, 'cancel_reason', NEW.cancel_reason, 'amount', NEW.amount))$$

CREATE TRIGGER trg_audit_payroll_au AFTER UPDATE ON payroll FOR EACH ROW
  CALL sp_audit('update', 'payroll', NEW.payroll_id, CONCAT('Зарплата сотрудника №', NEW.staff_id, ' за ', DATE_FORMAT(NEW.period_month, '%m.%Y')),
    JSON_OBJECT('old', JSON_OBJECT('status', OLD.status, 'bonus', OLD.bonus, 'deduction', OLD.deduction, 'net_pay', OLD.net_pay),
                'new', JSON_OBJECT('status', NEW.status, 'bonus', NEW.bonus, 'deduction', NEW.deduction, 'net_pay', NEW.net_pay)))$$

CREATE TRIGGER trg_audit_salary_ai AFTER INSERT ON salary_history FOR EACH ROW
  CALL sp_audit('insert', 'salary_history', NEW.salary_id, CONCAT('Новый оклад сотрудника №', NEW.staff_id),
    JSON_OBJECT('effective_from', NEW.effective_from, 'base_salary', NEW.base_salary, 'reason', NEW.reason))$$

CREATE TRIGGER trg_audit_staff_ai AFTER INSERT ON staff FOR EACH ROW
  CALL sp_audit('insert', 'staff', NEW.staff_id, CONCAT('Принят сотрудник: ', NEW.last_name, ' ', NEW.first_name),
    JSON_OBJECT('position_id', NEW.position_id, 'hire_date', NEW.hire_date))$$
CREATE TRIGGER trg_audit_staff_au AFTER UPDATE ON staff FOR EACH ROW
  CALL sp_audit('update', 'staff', NEW.staff_id, CONCAT('Сотрудник: ', NEW.last_name, ' ', NEW.first_name),
    JSON_OBJECT('old', JSON_OBJECT('position_id', OLD.position_id, 'phone', OLD.phone, 'termination_date', OLD.termination_date, 'is_active', OLD.is_active),
                'new', JSON_OBJECT('position_id', NEW.position_id, 'phone', NEW.phone, 'termination_date', NEW.termination_date, 'is_active', NEW.is_active)))$$

CREATE TRIGGER trg_audit_leaves_ai AFTER INSERT ON staff_leaves FOR EACH ROW
  CALL sp_audit('insert', 'staff_leaves', NEW.leave_id, CONCAT('Отпуск / больничный сотрудника №', NEW.staff_id),
    JSON_OBJECT('leave_type', NEW.leave_type, 'start_date', NEW.start_date, 'end_date', NEW.end_date))$$
CREATE TRIGGER trg_audit_leaves_ad AFTER DELETE ON staff_leaves FOR EACH ROW
  CALL sp_audit('delete', 'staff_leaves', OLD.leave_id, CONCAT('Удалён отпуск сотрудника №', OLD.staff_id),
    JSON_OBJECT('leave_type', OLD.leave_type, 'start_date', OLD.start_date, 'end_date', OLD.end_date))$$

CREATE TRIGGER trg_audit_groups_au AFTER UPDATE ON kg_groups FOR EACH ROW
  CALL sp_audit('update', 'kg_groups', NEW.group_id, CONCAT('Группа: ', NEW.name),
    JSON_OBJECT('old', JSON_OBJECT('name', OLD.name, 'capacity', OLD.capacity, 'room', OLD.room, 'is_active', OLD.is_active),
                'new', JSON_OBJECT('name', NEW.name, 'capacity', NEW.capacity, 'room', NEW.room, 'is_active', NEW.is_active)))$$

CREATE TRIGGER trg_audit_fee_plans_au AFTER UPDATE ON fee_plans FOR EACH ROW
  CALL sp_audit('update', 'fee_plans', NEW.fee_plan_id, CONCAT('Тариф: ', NEW.name),
    JSON_OBJECT('old_fee', OLD.monthly_fee, 'new_fee', NEW.monthly_fee))$$

CREATE TRIGGER trg_audit_services_au AFTER UPDATE ON extra_services FOR EACH ROW
  CALL sp_audit('update', 'extra_services', NEW.service_id, CONCAT('Услуга: ', NEW.name),
    JSON_OBJECT('old_price', OLD.price, 'new_price', NEW.price, 'is_active', NEW.is_active))$$

CREATE TRIGGER trg_audit_child_docs_ad AFTER DELETE ON child_documents FOR EACH ROW
  CALL sp_audit('delete', 'child_documents', OLD.document_id, CONCAT('Удалён документ ребёнка №', OLD.child_id),
    JSON_OBJECT('doc_type_id', OLD.doc_type_id, 'file_name', OLD.file_name))$$
CREATE TRIGGER trg_audit_staff_docs_ad AFTER DELETE ON staff_documents FOR EACH ROW
  CALL sp_audit('delete', 'staff_documents', OLD.document_id, CONCAT('Удалён документ сотрудника №', OLD.staff_id),
    JSON_OBJECT('doc_type_id', OLD.doc_type_id, 'file_name', OLD.file_name))$$

CREATE TRIGGER trg_audit_annual_ad AFTER DELETE ON annual_plan FOR EACH ROW
  CALL sp_audit('delete', 'annual_plan', OLD.plan_item_id, CONCAT('Удалено из годового плана: ', OLD.title),
    JSON_OBJECT('start_date', OLD.start_date, 'status', OLD.status))$$

CREATE TRIGGER trg_audit_groups_ai AFTER INSERT ON kg_groups FOR EACH ROW
  CALL sp_audit('insert', 'kg_groups', NEW.group_id, CONCAT('Группа добавлен(а): ', NEW.name), NULL)$$
CREATE TRIGGER trg_audit_groups_ad AFTER DELETE ON kg_groups FOR EACH ROW
  CALL sp_audit('delete', 'kg_groups', OLD.group_id, CONCAT('Группа удалён(а): ', OLD.name), NULL)$$
CREATE TRIGGER trg_audit_fee_plans_ai AFTER INSERT ON fee_plans FOR EACH ROW
  CALL sp_audit('insert', 'fee_plans', NEW.fee_plan_id, CONCAT('Тариф добавлен(а): ', NEW.name), NULL)$$
CREATE TRIGGER trg_audit_fee_plans_ad AFTER DELETE ON fee_plans FOR EACH ROW
  CALL sp_audit('delete', 'fee_plans', OLD.fee_plan_id, CONCAT('Тариф удалён(а): ', OLD.name), NULL)$$
CREATE TRIGGER trg_audit_services_ai AFTER INSERT ON extra_services FOR EACH ROW
  CALL sp_audit('insert', 'extra_services', NEW.service_id, CONCAT('Услуга добавлен(а): ', NEW.name), NULL)$$
CREATE TRIGGER trg_audit_services_ad AFTER DELETE ON extra_services FOR EACH ROW
  CALL sp_audit('delete', 'extra_services', OLD.service_id, CONCAT('Услуга удалён(а): ', OLD.name), NULL)$$
CREATE TRIGGER trg_audit_benefits_ai AFTER INSERT ON benefits FOR EACH ROW
  CALL sp_audit('insert', 'benefits', NEW.benefit_id, CONCAT('Льгота добавлен(а): ', NEW.name), NULL)$$
CREATE TRIGGER trg_audit_benefits_au AFTER UPDATE ON benefits FOR EACH ROW
  CALL sp_audit('update', 'benefits', NEW.benefit_id, CONCAT('Льгота изменён(а): ', NEW.name), JSON_OBJECT('old_name', OLD.name, 'new_name', NEW.name))$$
CREATE TRIGGER trg_audit_benefits_ad AFTER DELETE ON benefits FOR EACH ROW
  CALL sp_audit('delete', 'benefits', OLD.benefit_id, CONCAT('Льгота удалён(а): ', OLD.name), NULL)$$
CREATE TRIGGER trg_audit_positions_ai AFTER INSERT ON positions FOR EACH ROW
  CALL sp_audit('insert', 'positions', NEW.position_id, CONCAT('Должность добавлен(а): ', NEW.title), NULL)$$
CREATE TRIGGER trg_audit_positions_au AFTER UPDATE ON positions FOR EACH ROW
  CALL sp_audit('update', 'positions', NEW.position_id, CONCAT('Должность изменён(а): ', NEW.title), JSON_OBJECT('old_name', OLD.title, 'new_name', NEW.title))$$
CREATE TRIGGER trg_audit_positions_ad AFTER DELETE ON positions FOR EACH ROW
  CALL sp_audit('delete', 'positions', OLD.position_id, CONCAT('Должность удалён(а): ', OLD.title), NULL)$$
CREATE TRIGGER trg_audit_shifts_ai AFTER INSERT ON work_shifts FOR EACH ROW
  CALL sp_audit('insert', 'work_shifts', NEW.shift_id, CONCAT('Смена добавлен(а): ', NEW.name), NULL)$$
CREATE TRIGGER trg_audit_shifts_au AFTER UPDATE ON work_shifts FOR EACH ROW
  CALL sp_audit('update', 'work_shifts', NEW.shift_id, CONCAT('Смена изменён(а): ', NEW.name), JSON_OBJECT('old_name', OLD.name, 'new_name', NEW.name))$$
CREATE TRIGGER trg_audit_shifts_ad AFTER DELETE ON work_shifts FOR EACH ROW
  CALL sp_audit('delete', 'work_shifts', OLD.shift_id, CONCAT('Смена удалён(а): ', OLD.name), NULL)$$
CREATE TRIGGER trg_audit_activities_ai AFTER INSERT ON activities FOR EACH ROW
  CALL sp_audit('insert', 'activities', NEW.activity_id, CONCAT('Вид занятия добавлен(а): ', NEW.name), NULL)$$
CREATE TRIGGER trg_audit_activities_au AFTER UPDATE ON activities FOR EACH ROW
  CALL sp_audit('update', 'activities', NEW.activity_id, CONCAT('Вид занятия изменён(а): ', NEW.name), JSON_OBJECT('old_name', OLD.name, 'new_name', NEW.name))$$
CREATE TRIGGER trg_audit_activities_ad AFTER DELETE ON activities FOR EACH ROW
  CALL sp_audit('delete', 'activities', OLD.activity_id, CONCAT('Вид занятия удалён(а): ', OLD.name), NULL)$$
CREATE TRIGGER trg_audit_dishes_ai AFTER INSERT ON dishes FOR EACH ROW
  CALL sp_audit('insert', 'dishes', NEW.dish_id, CONCAT('Блюдо добавлен(а): ', NEW.name), NULL)$$
CREATE TRIGGER trg_audit_dishes_au AFTER UPDATE ON dishes FOR EACH ROW
  CALL sp_audit('update', 'dishes', NEW.dish_id, CONCAT('Блюдо изменён(а): ', NEW.name), JSON_OBJECT('old_name', OLD.name, 'new_name', NEW.name))$$
CREATE TRIGGER trg_audit_dishes_ad AFTER DELETE ON dishes FOR EACH ROW
  CALL sp_audit('delete', 'dishes', OLD.dish_id, CONCAT('Блюдо удалён(а): ', OLD.name), NULL)$$
CREATE TRIGGER trg_audit_allergens_ai AFTER INSERT ON allergens FOR EACH ROW
  CALL sp_audit('insert', 'allergens', NEW.allergen_id, CONCAT('Аллерген добавлен(а): ', NEW.name), NULL)$$
CREATE TRIGGER trg_audit_allergens_au AFTER UPDATE ON allergens FOR EACH ROW
  CALL sp_audit('update', 'allergens', NEW.allergen_id, CONCAT('Аллерген изменён(а): ', NEW.name), JSON_OBJECT('old_name', OLD.name, 'new_name', NEW.name))$$
CREATE TRIGGER trg_audit_allergens_ad AFTER DELETE ON allergens FOR EACH ROW
  CALL sp_audit('delete', 'allergens', OLD.allergen_id, CONCAT('Аллерген удалён(а): ', OLD.name), NULL)$$
CREATE TRIGGER trg_audit_products_ai AFTER INSERT ON products FOR EACH ROW
  CALL sp_audit('insert', 'products', NEW.product_id, CONCAT('Продукт добавлен(а): ', NEW.name), NULL)$$
CREATE TRIGGER trg_audit_products_au AFTER UPDATE ON products FOR EACH ROW
  CALL sp_audit('update', 'products', NEW.product_id, CONCAT('Продукт изменён(а): ', NEW.name), JSON_OBJECT('old_name', OLD.name, 'new_name', NEW.name))$$
CREATE TRIGGER trg_audit_products_ad AFTER DELETE ON products FOR EACH ROW
  CALL sp_audit('delete', 'products', OLD.product_id, CONCAT('Продукт удалён(а): ', OLD.name), NULL)$$
CREATE TRIGGER trg_audit_doc_types_ai AFTER INSERT ON document_types FOR EACH ROW
  CALL sp_audit('insert', 'document_types', NEW.doc_type_id, CONCAT('Тип документа добавлен(а): ', NEW.name), NULL)$$
CREATE TRIGGER trg_audit_doc_types_au AFTER UPDATE ON document_types FOR EACH ROW
  CALL sp_audit('update', 'document_types', NEW.doc_type_id, CONCAT('Тип документа изменён(а): ', NEW.name), JSON_OBJECT('old_name', OLD.name, 'new_name', NEW.name))$$
CREATE TRIGGER trg_audit_doc_types_ad AFTER DELETE ON document_types FOR EACH ROW
  CALL sp_audit('delete', 'document_types', OLD.doc_type_id, CONCAT('Тип документа удалён(а): ', OLD.name), NULL)$$

CREATE TRIGGER trg_audit_staff_docs_ai AFTER INSERT ON staff_documents FOR EACH ROW
  CALL sp_audit('insert', 'staff_documents', NEW.document_id, CONCAT('Документ сотрудника №', NEW.staff_id, ' добавлен'),
    JSON_OBJECT('doc_type_id', NEW.doc_type_id, 'valid_until', NEW.valid_until, 'file_name', NEW.file_name))$$
CREATE TRIGGER trg_audit_staff_docs_au AFTER UPDATE ON staff_documents FOR EACH ROW
  CALL sp_audit('update', 'staff_documents', NEW.document_id, CONCAT('Документ сотрудника №', NEW.staff_id, ' изменён'),
    JSON_OBJECT('doc_type_id', NEW.doc_type_id, 'old_valid_until', OLD.valid_until, 'new_valid_until', NEW.valid_until))$$
CREATE TRIGGER trg_audit_child_docs_ai AFTER INSERT ON child_documents FOR EACH ROW
  CALL sp_audit('insert', 'child_documents', NEW.document_id, CONCAT('Документ ребёнка №', NEW.child_id, ' добавлен'),
    JSON_OBJECT('doc_type_id', NEW.doc_type_id, 'valid_until', NEW.valid_until, 'file_name', NEW.file_name))$$
CREATE TRIGGER trg_audit_child_docs_au AFTER UPDATE ON child_documents FOR EACH ROW
  CALL sp_audit('update', 'child_documents', NEW.document_id, CONCAT('Документ ребёнка №', NEW.child_id, ' изменён'),
    JSON_OBJECT('doc_type_id', NEW.doc_type_id, 'old_valid_until', OLD.valid_until, 'new_valid_until', NEW.valid_until))$$
CREATE TRIGGER trg_audit_child_services_au AFTER UPDATE ON child_services FOR EACH ROW
  CALL sp_audit('update', 'child_services', NEW.child_service_id, CONCAT('Услуга ребёнка №', NEW.child_id, ' изменена'),
    JSON_OBJECT('service_id', NEW.service_id, 'old_end', OLD.end_date, 'new_end', NEW.end_date))$$
CREATE TRIGGER trg_audit_annual_ai AFTER INSERT ON annual_plan FOR EACH ROW
  CALL sp_audit('insert', 'annual_plan', NEW.plan_item_id, CONCAT('В годовой план: ', NEW.title), JSON_OBJECT('start_date', NEW.start_date))$$
CREATE TRIGGER trg_audit_annual_au AFTER UPDATE ON annual_plan FOR EACH ROW
  CALL sp_audit('update', 'annual_plan', NEW.plan_item_id, CONCAT('Годовой план изменён: ', NEW.title),
    JSON_OBJECT('old_status', OLD.status, 'new_status', NEW.status, 'old_start', OLD.start_date, 'new_start', NEW.start_date))$$

DELIMITER ;

DELIMITER $$
CREATE TRIGGER trg_audit_schedule_ai AFTER INSERT ON schedule FOR EACH ROW
  CALL sp_audit('insert', 'schedule', NEW.schedule_id, CONCAT('Расписание: группа ', NEW.group_id, ', день ', NEW.weekday, ', ', TIME_FORMAT(NEW.start_time, '%H:%i')),
    JSON_OBJECT('activity_id', NEW.activity_id, 'staff_id', NEW.staff_id, 'end_time', NEW.end_time))$$
CREATE TRIGGER trg_audit_schedule_au AFTER UPDATE ON schedule FOR EACH ROW
  CALL sp_audit('update', 'schedule', NEW.schedule_id, CONCAT('Расписание изменено: группа ', NEW.group_id, ', день ', NEW.weekday),
    JSON_OBJECT('old', JSON_OBJECT('weekday', OLD.weekday, 'start', OLD.start_time, 'end', OLD.end_time, 'activity_id', OLD.activity_id, 'staff_id', OLD.staff_id),
                'new', JSON_OBJECT('weekday', NEW.weekday, 'start', NEW.start_time, 'end', NEW.end_time, 'activity_id', NEW.activity_id, 'staff_id', NEW.staff_id)))$$
CREATE TRIGGER trg_audit_schedule_ad AFTER DELETE ON schedule FOR EACH ROW
  CALL sp_audit('delete', 'schedule', OLD.schedule_id, CONCAT('Занятие убрано из расписания: группа ', OLD.group_id, ', день ', OLD.weekday),
    JSON_OBJECT('start', OLD.start_time, 'end', OLD.end_time, 'activity_id', OLD.activity_id, 'staff_id', OLD.staff_id))$$
CREATE TRIGGER trg_audit_vacc_au AFTER UPDATE ON vaccinations FOR EACH ROW
  CALL sp_audit('update', 'vaccinations', NEW.vaccination_id, CONCAT('Прививка исправлена: ребёнок №', NEW.child_id),
    JSON_OBJECT('old', JSON_OBJECT('vaccine', OLD.vaccine_name, 'date', OLD.vaccination_date, 'next', OLD.next_due_date),
                'new', JSON_OBJECT('vaccine', NEW.vaccine_name, 'date', NEW.vaccination_date, 'next', NEW.next_due_date)))$$
CREATE TRIGGER trg_audit_vacc_ad AFTER DELETE ON vaccinations FOR EACH ROW
  CALL sp_audit('delete', 'vaccinations', OLD.vaccination_id, CONCAT('Прививка удалена: ребёнок №', OLD.child_id),
    JSON_OBJECT('vaccine', OLD.vaccine_name, 'date', OLD.vaccination_date))$$
CREATE TRIGGER trg_audit_allergy_ai AFTER INSERT ON child_allergies FOR EACH ROW
  CALL sp_audit('insert', 'child_allergies', CONCAT(NEW.child_id, '-', NEW.allergen_id), CONCAT('Аллергия записана: ребёнок №', NEW.child_id),
    JSON_OBJECT('allergen_id', NEW.allergen_id, 'severity', NEW.severity))$$
CREATE TRIGGER trg_audit_allergy_au AFTER UPDATE ON child_allergies FOR EACH ROW
  CALL sp_audit('update', 'child_allergies', CONCAT(NEW.child_id, '-', NEW.allergen_id), CONCAT('Аллергия изменена: ребёнок №', NEW.child_id),
    JSON_OBJECT('old_severity', OLD.severity, 'new_severity', NEW.severity, 'reaction', NEW.reaction))$$
CREATE TRIGGER trg_audit_allergy_ad AFTER DELETE ON child_allergies FOR EACH ROW
  CALL sp_audit('delete', 'child_allergies', CONCAT(OLD.child_id, '-', OLD.allergen_id), CONCAT('Аллергия удалена: ребёнок №', OLD.child_id),
    JSON_OBJECT('allergen_id', OLD.allergen_id, 'severity', OLD.severity))$$
CREATE TRIGGER trg_audit_menu_ad AFTER DELETE ON menu FOR EACH ROW
  CALL sp_audit('delete', 'menu', CONCAT(OLD.menu_date, '-', OLD.meal_type), CONCAT('Блюдо убрано из меню на ', DATE_FORMAT(OLD.menu_date, '%d.%m.%Y')),
    JSON_OBJECT('meal_type', OLD.meal_type, 'dish_id', OLD.dish_id))$$
CREATE TRIGGER trg_audit_pcat_ai AFTER INSERT ON product_categories FOR EACH ROW
  CALL sp_audit('insert', 'product_categories', NEW.category_id, CONCAT('Группа продуктов добавлена: ', NEW.name),
    JSON_OBJECT('deliveries_per_week', NEW.deliveries_per_week))$$
CREATE TRIGGER trg_audit_pcat_au AFTER UPDATE ON product_categories FOR EACH ROW
  CALL sp_audit('update', 'product_categories', NEW.category_id, CONCAT('Группа продуктов изменена: ', NEW.name),
    JSON_OBJECT('old_deliveries', OLD.deliveries_per_week, 'new_deliveries', NEW.deliveries_per_week, 'old_name', OLD.name))$$
CREATE TRIGGER trg_audit_pcat_ad AFTER DELETE ON product_categories FOR EACH ROW
  CALL sp_audit('delete', 'product_categories', OLD.category_id, CONCAT('Группа продуктов удалена: ', OLD.name), NULL)$$
DELIMITER ;

DROP USER IF EXISTS 'kg_admin'@'localhost', 'teacher_nurgul'@'localhost', 'teacher_gulnara'@'localhost',
                    'teacher_aijan'@'localhost', 'teacher_zhyldyz'@'localhost', 'nurse_olga'@'localhost',
                    'cook_ruslan'@'localhost', 'cook_aidai'@'localhost', 'accountant_mairam'@'localhost',
                    'methodist_aigerim'@'localhost';
DROP ROLE IF EXISTS 'kg_admin_role', 'kg_teacher_role', 'kg_medic_role', 'kg_accountant_role', 'kg_cook_role', 'kg_methodist_role';

CREATE ROLE 'kg_admin_role', 'kg_teacher_role', 'kg_medic_role', 'kg_accountant_role', 'kg_cook_role', 'kg_methodist_role';

GRANT SELECT, INSERT, UPDATE, DELETE, EXECUTE, CREATE TEMPORARY TABLES, SHOW VIEW, LOCK TABLES
   ON kindergarten_db.* TO 'kg_admin_role';
GRANT SELECT ON kindergarten_audit.* TO 'kg_admin_role';

GRANT SELECT ON kindergarten_db.v_my_groups            TO 'kg_teacher_role';
GRANT SELECT ON kindergarten_db.v_my_children          TO 'kg_teacher_role';
GRANT SELECT ON kindergarten_db.v_my_children_parents  TO 'kg_teacher_role';
GRANT SELECT ON kindergarten_db.v_my_allergy_alerts    TO 'kg_teacher_role';
GRANT SELECT ON kindergarten_db.v_my_attendance        TO 'kg_teacher_role';
GRANT SELECT ON kindergarten_db.v_my_schedule          TO 'kg_teacher_role';
GRANT SELECT ON kindergarten_db.v_today_menu           TO 'kg_teacher_role';
GRANT EXECUTE ON PROCEDURE kindergarten_db.sp_open_attendance_sheet TO 'kg_teacher_role';
GRANT EXECUTE ON PROCEDURE kindergarten_db.sp_mark_attendance       TO 'kg_teacher_role';

GRANT SELECT, INSERT, UPDATE ON kindergarten_db.medical_records TO 'kg_medic_role';
GRANT SELECT, INSERT, UPDATE ON kindergarten_db.child_allergies TO 'kg_medic_role';
GRANT SELECT, INSERT, UPDATE ON kindergarten_db.vaccinations    TO 'kg_medic_role';
GRANT SELECT ON kindergarten_db.allergens         TO 'kg_medic_role';
GRANT SELECT ON kindergarten_db.v_children_basic  TO 'kg_medic_role';
GRANT SELECT ON kindergarten_db.v_allergy_alerts  TO 'kg_medic_role';
GRANT EXECUTE ON PROCEDURE kindergarten_db.sp_medical_card TO 'kg_medic_role';

GRANT SELECT ON kindergarten_db.fee_plans         TO 'kg_accountant_role';
GRANT SELECT ON kindergarten_db.charges           TO 'kg_accountant_role';
GRANT SELECT ON kindergarten_db.payments          TO 'kg_accountant_role';
GRANT SELECT ON kindergarten_db.v_children_basic  TO 'kg_accountant_role';
GRANT SELECT ON kindergarten_db.v_charge_status   TO 'kg_accountant_role';
GRANT SELECT ON kindergarten_db.v_debtors         TO 'kg_accountant_role';
GRANT EXECUTE ON PROCEDURE kindergarten_db.sp_generate_monthly_charges TO 'kg_accountant_role';
GRANT EXECUTE ON PROCEDURE kindergarten_db.sp_register_payment         TO 'kg_accountant_role';
GRANT EXECUTE ON PROCEDURE kindergarten_db.sp_cancel_payment           TO 'kg_accountant_role';
GRANT EXECUTE ON PROCEDURE kindergarten_db.sp_report_debtors           TO 'kg_accountant_role';
GRANT SELECT ON kindergarten_db.v_payroll         TO 'kg_accountant_role';
GRANT SELECT ON kindergarten_db.v_me              TO 'kg_teacher_role', 'kg_medic_role', 'kg_accountant_role', 'kg_cook_role';
GRANT SELECT ON kindergarten_db.v_payroll_summary TO 'kg_accountant_role';
GRANT EXECUTE ON PROCEDURE kindergarten_db.sp_pay_payroll    TO 'kg_accountant_role';
GRANT EXECUTE ON PROCEDURE kindergarten_db.sp_report_payroll TO 'kg_accountant_role';

GRANT SELECT ON kindergarten_db.dishes                 TO 'kg_cook_role';
GRANT SELECT ON kindergarten_db.dish_allergens         TO 'kg_cook_role';
GRANT SELECT ON kindergarten_db.allergens              TO 'kg_cook_role';
GRANT SELECT, INSERT, UPDATE ON kindergarten_db.menu   TO 'kg_cook_role';
GRANT SELECT ON kindergarten_db.v_today_menu           TO 'kg_cook_role';
GRANT SELECT ON kindergarten_db.v_today_menu_conflicts TO 'kg_cook_role';
GRANT SELECT ON kindergarten_db.v_allergy_alerts       TO 'kg_cook_role';

GRANT SELECT ON kindergarten_db.v_my_roster   TO 'kg_teacher_role', 'kg_medic_role', 'kg_accountant_role', 'kg_cook_role';
GRANT SELECT ON kindergarten_db.v_annual_plan TO 'kg_teacher_role', 'kg_medic_role', 'kg_accountant_role', 'kg_cook_role';

GRANT SELECT, INSERT ON kindergarten_db.products        TO 'kg_cook_role';
GRANT UPDATE (name, unit) ON kindergarten_db.products   TO 'kg_cook_role';
GRANT SELECT, INSERT, UPDATE, DELETE ON kindergarten_db.dish_ingredients TO 'kg_cook_role';
GRANT EXECUTE ON PROCEDURE kindergarten_db.sp_food_weekly_report TO 'kg_cook_role';

GRANT SELECT ON kindergarten_db.benefits          TO 'kg_accountant_role';
GRANT SELECT ON kindergarten_db.v_child_benefits  TO 'kg_accountant_role';
GRANT SELECT ON kindergarten_db.products          TO 'kg_accountant_role';
GRANT SELECT ON kindergarten_db.dish_ingredients  TO 'kg_accountant_role';
GRANT UPDATE (price) ON kindergarten_db.products  TO 'kg_accountant_role';
GRANT EXECUTE ON PROCEDURE kindergarten_db.sp_recalculate_charges TO 'kg_accountant_role';
GRANT EXECUTE ON PROCEDURE kindergarten_db.sp_report_staffing     TO 'kg_accountant_role';
GRANT EXECUTE ON PROCEDURE kindergarten_db.sp_report_annual       TO 'kg_accountant_role';
GRANT EXECUTE ON PROCEDURE kindergarten_db.sp_food_weekly_report  TO 'kg_accountant_role';

GRANT SELECT ON kindergarten_db.extra_services   TO 'kg_accountant_role';
GRANT SELECT ON kindergarten_db.v_child_services TO 'kg_accountant_role';
GRANT SELECT ON kindergarten_db.charge_services  TO 'kg_accountant_role';
GRANT EXECUTE ON PROCEDURE kindergarten_db.sp_copy_menu_week TO 'kg_cook_role';
GRANT INSERT, UPDATE ON kindergarten_db.dishes          TO 'kg_cook_role';
GRANT INSERT, DELETE ON kindergarten_db.dish_allergens  TO 'kg_cook_role';
GRANT INSERT, UPDATE ON kindergarten_db.allergens       TO 'kg_medic_role', 'kg_cook_role';
GRANT DELETE ON kindergarten_db.child_allergies         TO 'kg_medic_role';

GRANT SELECT ON kindergarten_db.product_categories TO 'kg_cook_role', 'kg_accountant_role';
GRANT UPDATE (category_id) ON kindergarten_db.products TO 'kg_cook_role';
GRANT SELECT ON kindergarten_db.v_kitchen_today    TO 'kg_cook_role';

GRANT SELECT, INSERT, UPDATE, DELETE ON kindergarten_db.annual_plan TO 'kg_methodist_role';
GRANT SELECT, INSERT, UPDATE, DELETE ON kindergarten_db.schedule    TO 'kg_methodist_role';
GRANT SELECT, INSERT, UPDATE         ON kindergarten_db.activities  TO 'kg_methodist_role';
GRANT EXECUTE ON PROCEDURE kindergarten_db.sp_copy_annual_plan TO 'kg_methodist_role';
GRANT EXECUTE ON PROCEDURE kindergarten_db.sp_copy_schedule    TO 'kg_methodist_role';
GRANT SELECT ON kindergarten_db.kg_groups               TO 'kg_methodist_role';
GRANT SELECT ON kindergarten_db.positions               TO 'kg_methodist_role';
GRANT SELECT (staff_id, last_name, first_name, middle_name, position_id, is_active) ON kindergarten_db.staff TO 'kg_methodist_role';
GRANT SELECT ON kindergarten_db.v_annual_plan           TO 'kg_methodist_role';
GRANT SELECT ON kindergarten_db.v_group_overview        TO 'kg_methodist_role';
GRANT SELECT ON kindergarten_db.v_group_roster          TO 'kg_methodist_role';
GRANT SELECT ON kindergarten_db.v_children_basic        TO 'kg_methodist_role';
GRANT SELECT ON kindergarten_db.v_kitchen_today         TO 'kg_methodist_role';
GRANT SELECT ON kindergarten_db.v_teacher_qualification TO 'kg_methodist_role';
GRANT SELECT ON kindergarten_db.v_me                    TO 'kg_methodist_role';
GRANT SELECT ON kindergarten_db.v_my_roster             TO 'kg_methodist_role';

CREATE USER 'kg_admin'@'localhost'          IDENTIFIED BY 'Admin#2026kg'
  PASSWORD HISTORY 3 PASSWORD REQUIRE CURRENT FAILED_LOGIN_ATTEMPTS 5 PASSWORD_LOCK_TIME 1;
CREATE USER 'teacher_nurgul'@'localhost'    IDENTIFIED BY 'Teacher#2026kg'
  PASSWORD HISTORY 3 PASSWORD REQUIRE CURRENT FAILED_LOGIN_ATTEMPTS 5 PASSWORD_LOCK_TIME 1;
CREATE USER 'teacher_gulnara'@'localhost'   IDENTIFIED BY 'Teacher#2026kg'
  PASSWORD HISTORY 3 PASSWORD REQUIRE CURRENT FAILED_LOGIN_ATTEMPTS 5 PASSWORD_LOCK_TIME 1;
CREATE USER 'teacher_aijan'@'localhost'     IDENTIFIED BY 'Teacher#2026kg'
  PASSWORD HISTORY 3 PASSWORD REQUIRE CURRENT FAILED_LOGIN_ATTEMPTS 5 PASSWORD_LOCK_TIME 1;
CREATE USER 'teacher_zhyldyz'@'localhost'   IDENTIFIED BY 'Teacher#2026kg'
  PASSWORD HISTORY 3 PASSWORD REQUIRE CURRENT FAILED_LOGIN_ATTEMPTS 5 PASSWORD_LOCK_TIME 1;
CREATE USER 'nurse_olga'@'localhost'        IDENTIFIED BY 'Nurse#2026kg'
  PASSWORD HISTORY 3 PASSWORD REQUIRE CURRENT FAILED_LOGIN_ATTEMPTS 5 PASSWORD_LOCK_TIME 1;
CREATE USER 'cook_ruslan'@'localhost'       IDENTIFIED BY 'Cook#2026kg'
  PASSWORD HISTORY 3 PASSWORD REQUIRE CURRENT FAILED_LOGIN_ATTEMPTS 5 PASSWORD_LOCK_TIME 1;
CREATE USER 'cook_aidai'@'localhost'        IDENTIFIED BY 'Cook#2026kg'
  PASSWORD HISTORY 3 PASSWORD REQUIRE CURRENT FAILED_LOGIN_ATTEMPTS 5 PASSWORD_LOCK_TIME 1;
CREATE USER 'accountant_mairam'@'localhost' IDENTIFIED BY 'Account#2026kg'
  PASSWORD HISTORY 3 PASSWORD REQUIRE CURRENT FAILED_LOGIN_ATTEMPTS 5 PASSWORD_LOCK_TIME 1;
CREATE USER 'methodist_aigerim'@'localhost' IDENTIFIED BY 'Method#2026kg'
  PASSWORD HISTORY 3 PASSWORD REQUIRE CURRENT FAILED_LOGIN_ATTEMPTS 5 PASSWORD_LOCK_TIME 1;

GRANT 'kg_admin_role'      TO 'kg_admin'@'localhost';
GRANT 'kg_teacher_role'    TO 'teacher_nurgul'@'localhost', 'teacher_gulnara'@'localhost',
                              'teacher_aijan'@'localhost', 'teacher_zhyldyz'@'localhost';
GRANT 'kg_medic_role'      TO 'nurse_olga'@'localhost';
GRANT 'kg_cook_role'       TO 'cook_ruslan'@'localhost', 'cook_aidai'@'localhost';
GRANT 'kg_accountant_role' TO 'accountant_mairam'@'localhost';
GRANT 'kg_methodist_role'  TO 'methodist_aigerim'@'localhost';

SET DEFAULT ROLE ALL TO 'kg_admin'@'localhost', 'teacher_nurgul'@'localhost', 'teacher_gulnara'@'localhost',
                        'teacher_aijan'@'localhost', 'teacher_zhyldyz'@'localhost', 'nurse_olga'@'localhost',
                        'cook_ruslan'@'localhost', 'cook_aidai'@'localhost', 'accountant_mairam'@'localhost',
                        'methodist_aigerim'@'localhost';
