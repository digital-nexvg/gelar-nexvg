import type { Pool } from "pg";

type Migration = {
  version: string;
  statements: string[];
};

const controlPlaneMigrations: Migration[] = [
  {
    version: "001_control_plane",
    statements: [
      `CREATE TABLE admins (
        id uuid PRIMARY KEY,
        login text NOT NULL,
        email text NOT NULL,
        password_hash text NOT NULL,
        status text NOT NULL CHECK (status IN ('active', 'blocked')),
        created_at timestamptz NOT NULL
      )`,
      `CREATE UNIQUE INDEX admins_login_unique
        ON admins (lower(btrim(login)))`,
      `CREATE UNIQUE INDEX admins_email_unique
        ON admins (lower(btrim(email)))`,
      `CREATE TABLE companies (
        id uuid PRIMARY KEY,
        name text NOT NULL,
        email text NOT NULL,
        status text NOT NULL CHECK (status IN ('active', 'blocked')),
        database_name text NOT NULL UNIQUE,
        created_at timestamptz NOT NULL
      )`,
      `CREATE TABLE client_users (
        id uuid PRIMARY KEY,
        company_id uuid NOT NULL REFERENCES companies(id),
        login text NOT NULL,
        email text NOT NULL,
        password_hash text NOT NULL,
        status text NOT NULL CHECK (status IN ('active', 'blocked')),
        must_change_password boolean NOT NULL,
        created_at timestamptz NOT NULL
      )`,
      `CREATE TABLE client_user_identifiers (
        identifier text PRIMARY KEY,
        user_id uuid NOT NULL REFERENCES client_users(id) ON DELETE CASCADE
      )`,
      `CREATE INDEX client_users_company_id_index
        ON client_users (company_id)`,
      `CREATE TABLE auth_sessions (
        id uuid PRIMARY KEY,
        principal_type text NOT NULL CHECK (principal_type IN ('admin', 'client')),
        principal_id uuid NOT NULL,
        company_id uuid REFERENCES companies(id),
        refresh_token_hash text NOT NULL UNIQUE,
        expires_at timestamptz NOT NULL,
        revoked_at timestamptz,
        created_at timestamptz NOT NULL,
        CHECK (
          (principal_type = 'admin' AND company_id IS NULL) OR
          (principal_type = 'client' AND company_id IS NOT NULL)
        )
      )`,
      `CREATE INDEX auth_sessions_principal_index
        ON auth_sessions (principal_type, principal_id)`,
    ],
  },
  {
    version: "002_client_user_last_seen",
    statements: [
      "ALTER TABLE client_users ADD COLUMN last_seen_at timestamptz",
    ],
  },
  {
    version: "003_company_segment",
    statements: [
      `ALTER TABLE companies
       ADD COLUMN segment text NOT NULL DEFAULT 'climatization'
       CHECK (segment IN ('climatization', 'automotive'))`,
    ],
  },
  {
    version: "004_aesthetics_company_segment",
    statements: [
      "ALTER TABLE companies DROP CONSTRAINT companies_segment_check",
      `ALTER TABLE companies
       ADD CONSTRAINT companies_segment_check
       CHECK (segment IN ('climatization', 'automotive', 'aesthetics'))`,
    ],
  },
  {
    version: "005_client_password_reset_tokens",
    statements: [
      `CREATE TABLE password_reset_tokens (
        id uuid PRIMARY KEY,
        user_id uuid NOT NULL REFERENCES client_users(id) ON DELETE CASCADE,
        token_hash text NOT NULL UNIQUE,
        expires_at timestamptz NOT NULL,
        created_at timestamptz NOT NULL
      )`,
      `CREATE UNIQUE INDEX password_reset_tokens_user_id_unique
        ON password_reset_tokens (user_id)`,
    ],
  },
  {
    version: "006_company_team_codes",
    statements: [
      "ALTER TABLE companies ADD COLUMN team_code text",
      "ALTER TABLE companies ADD COLUMN team_session_version integer NOT NULL DEFAULT 0",
      "UPDATE companies SET team_code = left(replace(id::text, '-', ''), 16)",
      "ALTER TABLE companies ALTER COLUMN team_code SET NOT NULL",
      `CREATE UNIQUE INDEX companies_team_code_unique
       ON companies (team_code)`,
    ],
  },
  {
    version: "007_company_logo",
    statements: [
      "ALTER TABLE companies ADD COLUMN logo_data_url text",
    ],
  },
];

const tenantMigrations: Migration[] = [
  {
    version: "001_tenant_operations",
    statements: [
      `CREATE TABLE customers (
        id uuid PRIMARY KEY,
        name text NOT NULL,
        email text NOT NULL DEFAULT '',
        phone text NOT NULL DEFAULT '',
        document text NOT NULL DEFAULT '',
        address text NOT NULL DEFAULT '',
        number text NOT NULL DEFAULT '',
        neighborhood text NOT NULL DEFAULT '',
        city text NOT NULL DEFAULT '',
        notes text NOT NULL DEFAULT '',
        created_at timestamptz NOT NULL
      )`,
      `CREATE UNIQUE INDEX customers_email_unique
        ON customers (lower(btrim(email))) WHERE email <> ''`,
      `CREATE UNIQUE INDEX customers_document_unique
        ON customers (btrim(document)) WHERE document <> ''`,
      `CREATE TABLE financial_entries (
        id uuid PRIMARY KEY,
        customer_id uuid REFERENCES customers(id),
        counterparty text NOT NULL,
        description text NOT NULL,
        kind text NOT NULL CHECK (kind IN ('income', 'expense')),
        category text NOT NULL CHECK (category IN ('service', 'parts', 'transport', 'utilities', 'other')),
        status text NOT NULL CHECK (status IN ('pending', 'paid')),
        amount numeric(14, 2) NOT NULL CHECK (amount > 0),
        due_date date NOT NULL,
        payment_method text CHECK (payment_method IN ('pix', 'cash', 'card', 'transfer', 'boleto')),
        service_order text,
        created_at timestamptz NOT NULL
      )`,
      `CREATE INDEX financial_entries_created_at_index
        ON financial_entries (created_at DESC)`,
      `CREATE TABLE service_orders (
        id uuid PRIMARY KEY,
        number text NOT NULL UNIQUE,
        customer_id uuid NOT NULL REFERENCES customers(id),
        phone text NOT NULL,
        service_type text NOT NULL CHECK (service_type IN ('installation', 'preventive', 'corrective', 'cleaning', 'repair')),
        equipment text NOT NULL,
        address text NOT NULL,
        date date NOT NULL,
        priority text NOT NULL CHECK (priority IN ('normal', 'high', 'urgent')),
        problem text NOT NULL,
        status text NOT NULL CHECK (status IN ('open', 'scheduled', 'in_progress', 'waiting_parts', 'completed', 'cancelled')),
        created_at timestamptz NOT NULL
      )`,
      `CREATE INDEX service_orders_created_at_index
        ON service_orders (created_at DESC)`,
      `CREATE TABLE appointments (
        id uuid PRIMARY KEY,
        customer_id uuid NOT NULL REFERENCES customers(id),
        service text NOT NULL,
        date date NOT NULL,
        time text NOT NULL,
        recurrence text NOT NULL DEFAULT 'none' CHECK (recurrence IN ('none', 'every_15_days', 'every_30_days', 'every_3_months', 'every_6_months')),
        technician text NOT NULL,
        address text NOT NULL,
        notes text NOT NULL DEFAULT '',
        status text NOT NULL CHECK (status IN ('scheduled', 'confirmed', 'in_route', 'completed', 'cancelled')),
        created_at timestamptz NOT NULL
      )`,
      `CREATE INDEX appointments_date_time_index
        ON appointments (date, time)`,
      `CREATE TABLE inventory_items (
        id uuid PRIMARY KEY,
        name text NOT NULL,
        category text NOT NULL CHECK (category IN ('refrigerant', 'electrical', 'piping', 'insulation', 'other')),
        unit text NOT NULL CHECK (unit IN ('unit', 'meter', 'kilogram', 'liter')),
        quantity numeric(14, 3) NOT NULL CHECK (quantity >= 0),
        minimum numeric(14, 3) NOT NULL CHECK (minimum >= 0),
        supplier text NOT NULL DEFAULT '',
        created_at timestamptz NOT NULL
      )`,
      `CREATE UNIQUE INDEX inventory_items_name_unique
        ON inventory_items (lower(btrim(name)))`,
      `CREATE TABLE inventory_movements (
        id uuid PRIMARY KEY,
        item_id uuid NOT NULL REFERENCES inventory_items(id),
        kind text NOT NULL CHECK (kind IN ('in', 'out')),
        quantity numeric(14, 3) NOT NULL CHECK (quantity > 0),
        reference text NOT NULL,
        created_at timestamptz NOT NULL
      )`,
      `CREATE INDEX inventory_movements_created_at_index
        ON inventory_movements (created_at DESC)`,
    ],
  },
  {
    version: "002_automotive_customer_details",
    statements: [
      `ALTER TABLE customers
       ADD COLUMN vehicle_plate text NOT NULL DEFAULT '',
       ADD COLUMN vehicle_make text NOT NULL DEFAULT '',
       ADD COLUMN vehicle_model text NOT NULL DEFAULT '',
       ADD COLUMN vehicle_year text NOT NULL DEFAULT '',
       ADD COLUMN vehicle_color text NOT NULL DEFAULT ''`,
    ],
  },
  {
    version: "003_automotive_operation_categories",
    statements: [
      `ALTER TABLE service_orders
       DROP CONSTRAINT service_orders_service_type_check`,
      `ALTER TABLE service_orders
       ADD CONSTRAINT service_orders_service_type_check CHECK (
         service_type IN (
           'installation', 'preventive', 'corrective', 'cleaning', 'repair',
           'window_film', 'windshield_replacement', 'multimedia_installation',
           'alarm_lock_installation', 'hitch_cover_installation',
           'power_window_installation', 'other_automotive'
         )
       )`,
      `ALTER TABLE inventory_items
       DROP CONSTRAINT inventory_items_category_check`,
      `ALTER TABLE inventory_items
       ADD CONSTRAINT inventory_items_category_check CHECK (
         category IN (
           'refrigerant', 'electrical', 'piping', 'insulation',
           'automotive', 'other'
         )
       )`,
    ],
  },
  {
    version: "004_inventory_costs_and_service_materials",
    statements: [
       `ALTER TABLE inventory_items
        ADD COLUMN unit_cost numeric(14, 2) NOT NULL DEFAULT 0
        CHECK (unit_cost >= 0)`,
       `CREATE TABLE service_order_materials (
         id uuid PRIMARY KEY,
         service_order_id uuid NOT NULL REFERENCES service_orders(id),
         financial_entry_id uuid NOT NULL REFERENCES financial_entries(id),
         item_id uuid NOT NULL REFERENCES inventory_items(id),
         quantity numeric(14, 3) NOT NULL CHECK (quantity > 0),
         unit_cost numeric(14, 2) NOT NULL CHECK (unit_cost >= 0),
         date date NOT NULL,
         created_at timestamptz NOT NULL
       )`,
       `CREATE INDEX service_order_materials_date_index
        ON service_order_materials (date)`,
    ],
  },
  {
    version: "005_customer_service_history",
    statements: [
      `ALTER TABLE financial_entries
       ADD COLUMN service_order_id uuid REFERENCES service_orders(id)`,
      `UPDATE financial_entries AS entry
       SET service_order_id = service_order.id
       FROM service_orders AS service_order
       WHERE entry.service_order = service_order.number
         AND entry.customer_id = service_order.customer_id`,
      `CREATE INDEX financial_entries_service_order_id_index
       ON financial_entries (service_order_id)`,
      `CREATE TABLE customer_service_history (
        financial_entry_id uuid PRIMARY KEY REFERENCES financial_entries(id),
        service_order_id uuid NOT NULL REFERENCES service_orders(id),
        customer_id uuid NOT NULL REFERENCES customers(id),
        service_order_number text NOT NULL,
        service_date date NOT NULL,
        service_type text NOT NULL,
        description text NOT NULL,
        amount numeric(14, 2) NOT NULL CHECK (amount > 0),
        paid_at timestamptz NOT NULL
      )`,
      `CREATE INDEX customer_service_history_customer_date_index
       ON customer_service_history (customer_id, service_date DESC)`,
    ],
  },
  {
    version: "006_optional_service_order_history",
    statements: [
      "ALTER TABLE financial_entries ADD COLUMN service_date date",
      "ALTER TABLE customer_service_history ALTER COLUMN service_order_id DROP NOT NULL",
      "ALTER TABLE customer_service_history ALTER COLUMN service_order_number DROP NOT NULL",
      "ALTER TABLE customer_service_history ALTER COLUMN service_type DROP NOT NULL",
    ],
  },
  {
    version: "007_aesthetic_procedure_types",
    statements: [
      `ALTER TABLE service_orders
       DROP CONSTRAINT service_orders_service_type_check`,
      `ALTER TABLE service_orders
       ADD CONSTRAINT service_orders_service_type_check CHECK (
         service_type IN (
           'installation', 'preventive', 'corrective', 'cleaning', 'repair',
           'window_film', 'windshield_replacement', 'multimedia_installation',
           'alarm_lock_installation', 'hitch_cover_installation',
           'power_window_installation', 'other_automotive',
           'skin_cleansing', 'facial_treatment', 'body_treatment',
           'massage', 'hair_removal', 'other_aesthetic'
         )
       )`,
    ],
  },
  {
    version: "008_team_portal",
    statements: [
      `CREATE TABLE team_employees (
        id uuid PRIMARY KEY,
        name text NOT NULL,
        login text NOT NULL,
        job_title text NOT NULL,
        password_hash text NOT NULL,
        status text NOT NULL CHECK (status IN ('active', 'blocked')),
        view_all_orders boolean NOT NULL,
        update_status boolean NOT NULL,
        add_notes boolean NOT NULL,
        created_at timestamptz NOT NULL
      )`,
      `CREATE UNIQUE INDEX team_employees_login_unique
       ON team_employees (lower(btrim(login)))`,
      `CREATE TABLE team_sessions (
        id uuid PRIMARY KEY,
        employee_id uuid NOT NULL REFERENCES team_employees(id) ON DELETE CASCADE,
        expires_at timestamptz NOT NULL
      )`,
      `CREATE INDEX team_sessions_employee_index ON team_sessions (employee_id)`,
      `CREATE TABLE team_order_assignments (
        order_id uuid NOT NULL REFERENCES service_orders(id) ON DELETE CASCADE,
        employee_id uuid NOT NULL REFERENCES team_employees(id),
        PRIMARY KEY (order_id, employee_id)
      )`,
      `CREATE INDEX team_order_assignments_employee_index
       ON team_order_assignments (employee_id, order_id)`,
      `CREATE TABLE team_order_events (
        id uuid PRIMARY KEY,
        order_id uuid NOT NULL REFERENCES service_orders(id) ON DELETE CASCADE,
        actor_id uuid NOT NULL,
        actor_type text NOT NULL CHECK (actor_type IN ('client', 'employee')),
        actor_name text NOT NULL,
        kind text NOT NULL CHECK (kind IN ('status', 'note', 'assignment')),
        previous_status text,
        new_status text,
        note text,
        created_at timestamptz NOT NULL
      )`,
      `CREATE INDEX team_order_events_order_index
       ON team_order_events (order_id, created_at)`,
    ],
  },
  {
    version: "009_service_order_scheduled_time",
    statements: [
      `ALTER TABLE service_orders ADD COLUMN scheduled_time time(0) without time zone`,
    ],
  },
  {
    version: "010_team_attendance",
    statements: [
      `CREATE TABLE team_order_attendances (
        order_id uuid PRIMARY KEY REFERENCES service_orders(id) ON DELETE CASCADE,
        description text NOT NULL,
        photos jsonb NOT NULL,
        revision uuid NOT NULL
      )`,
    ],
  },
  {
    version: "011_team_attendance_closures",
    statements: [
      `ALTER TABLE team_order_attendances
       ADD COLUMN closures jsonb NOT NULL DEFAULT '[]'::jsonb`,
    ],
  },
  {
    version: "012_custom_service_order_types",
    statements: [
      "ALTER TABLE service_orders DROP CONSTRAINT service_orders_service_type_check",
    ],
  },
  {
    version: "013_service_order_warranty",
    statements: [
      `ALTER TABLE service_orders
       ADD COLUMN warranty_days integer
       CHECK (warranty_days IS NULL OR warranty_days IN (30, 90, 180, 360))`,
    ],
  },
  {
    version: "014_team_push_subscriptions",
    statements: [
      `CREATE TABLE team_push_subscriptions (
        endpoint text PRIMARY KEY,
        employee_id uuid NOT NULL REFERENCES team_employees(id) ON DELETE CASCADE,
        p256dh text NOT NULL,
        auth text NOT NULL,
        created_at timestamptz NOT NULL
      )`,
      `CREATE INDEX team_push_subscriptions_employee_index
       ON team_push_subscriptions (employee_id)`,
    ],
  },
  {
    version: "015_service_order_warranty_at_closure",
    statements: [
      `ALTER TABLE service_orders
       DROP CONSTRAINT service_orders_warranty_days_check`,
      `ALTER TABLE service_orders
       ADD CONSTRAINT service_orders_warranty_days_check
       CHECK (warranty_days IS NULL OR warranty_days BETWEEN 1 AND 3650)`,
    ],
  },
  {
    version: "016_financial_entry_paid_at",
    statements: [
      "ALTER TABLE financial_entries ADD COLUMN paid_at timestamptz",
    ],
  },
];

export async function applyControlPlaneMigrations(pool: Pool) {
  await applyMigrations(pool, controlPlaneMigrations);
}

export async function applyTenantMigrations(pool: Pool) {
  await applyMigrations(pool, tenantMigrations);
}

async function applyMigrations(pool: Pool, migrations: Migration[]) {
  await pool.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version text PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
  )`);

  for (const migration of migrations) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(724193811)");
      const applied = await client.query(
        "SELECT 1 FROM schema_migrations WHERE version = $1",
        [migration.version],
      );
      if (applied.rowCount === 0) {
        for (const statement of migration.statements) {
          await client.query(statement);
        }
        await client.query(
          "INSERT INTO schema_migrations (version) VALUES ($1)",
          [migration.version],
        );
      }
      await client.query("COMMIT");
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        throw new AggregateError(
          [error, rollbackError],
          "A migração e sua reversão falharam.",
        );
      }
      throw error;
    } finally {
      client.release();
    }
  }
}
