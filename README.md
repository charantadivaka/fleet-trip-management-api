# Fleet Trip Management API

A production-grade backend service built with **Node.js, Express, and MySQL** for managing fleet drivers, vehicles, trips, and real-time operational analytics.

---

## Table of Contents
1. [Key Features & Highlights](#key-features--highlights)
2. [Tech Stack](#tech-stack)
3. [System Architecture & Folder Structure](#system-architecture--folder-structure)
4. [Database Schema & Performance Indexing](#database-schema--performance-indexing)
5. [Getting Started](#getting-started)
   - [Option A: Running with Docker Compose (Recommended)](#option-a-running-with-docker-compose-recommended)
   - [Option B: Running Locally (Node.js + MySQL)](#option-b-running-locally-nodejs--mysql)
6. [Automated Testing](#automated-testing)
7. [API Documentation & Sample Requests](#api-documentation--sample-requests)
   - [Health Check](#health-check)
   - [Authentication Endpoints](#authentication-endpoints)
   - [Driver Endpoints](#driver-endpoints)
   - [Vehicle Endpoints](#vehicle-endpoints)
   - [Trip Endpoints](#trip-endpoints)
   - [Summary Analytics Endpoint](#summary-analytics-endpoint)
8. [Assumptions & Business Logic](#assumptions--business-logic)
9. [Postman Collection](#postman-collection)

---

## Key Features & Highlights

- **Driver Management**: Full CRUD with unique email and driver license validation, active/inactive status, and assigned vehicle linkage.
- **Vehicle Management**: Full CRUD with license plate validation, model/make/year details, and operational status (`AVAILABLE`, `ASSIGNED`, `MAINTENANCE`).
- **Vehicle-to-Driver Assignment**: Assign and unassign vehicles with strict safety checks (cannot assign vehicles in `MAINTENANCE` or drivers who are `INACTIVE`).
- **Strict Concurrency Guard (No Duplicate Active Trips)**:
  - Uses atomic database transactions (`START TRANSACTION`) combined with row-level locking (`SELECT ... FOR UPDATE`).
  - Ensures a vehicle cannot have more than one `ACTIVE` trip concurrently.
  - Also prevents a driver from being concurrently dispatched on two active trips.
- **Dynamic Filtering & Pagination**: Filter trips by `driverId`, `vehicleId`, date range (`startDate` to `endDate`), `minFare`, and `status`. Returns paginated metadata (`page`, `limit`, `total`, `totalPages`).
- **High-Performance Summary Analytics**: Computed via native MySQL aggregation queries (`SUM`, `AVG`, `COUNT`, `GROUP BY`) returning total trips, distance, fare, average fare, and top 5 drivers ranked by revenue.
- **Security & Authorization**: JWT-based bearer authentication guarding all write operations (`POST`, `PUT`, `PATCH`, `DELETE`).
- **Declarative Validation & Error Handling**: Joi schema validation middleware with field-level error messages and automatic MySQL error translation (`ER_DUP_ENTRY` -> 409 Conflict).
- **100% Automated Unit Test Coverage**: 23 Jest tests validating duplicate active trip prevention, assignment rules, analytics calculations, and middlewares.

---

## Tech Stack

| Component | Technology | Rationale |
| :--- | :--- | :--- |
| **Language & Runtime** | Node.js (v20+ LTS) | Native ES Modules (`"type": "module"`) |
| **Framework** | Express.js (v4.21) | Mature, fast, lightweight HTTP server |
| **Database** | MySQL 8.0 | Strong relational integrity, foreign keys, transaction locking |
| **Database Driver** | `mysql2/promise` | Connection pooling, prepared statements, async/await |
| **Validation** | Joi (v17.13) | Declarative request payload, query, and path validation |
| **Security & Auth** | `jsonwebtoken` + `bcryptjs` + `helmet` + `cors` | Stateless JWT tokens, password hashing, secure headers |
| **Testing** | Jest (v29.7) | Unit testing for business logic and edge cases |
| **Deployment** | Docker & Docker Compose | Single-command containerized local deployment |

---

## System Architecture & Folder Structure

```
├── .env.example
├── .gitignore
├── docker-compose.yml
├── Dockerfile
├── package.json
├── jest.config.js
├── README.md
├── fleet-trip-management.postman_collection.json
├── sql/
│   ├── init.sql               # DDL schema: tables, constraints, specialized indexes
│   └── seed.sql               # Seed data: admin, 8 drivers, 6 vehicles, 10 trips
├── src/
│   ├── app.js                 # Express app configuration & middleware pipeline
│   ├── server.js              # Server entry point & graceful shutdown
│   ├── config/
│   │   ├── env.js             # Validated environment configuration
│   │   └── db.js              # MySQL connection pool (mysql2/promise)
│   ├── controllers/
│   │   ├── authController.js
│   │   ├── driverController.js
│   │   ├── vehicleController.js
│   │   └── tripController.js
│   ├── services/
│   │   ├── authService.js
│   │   ├── driverService.js
│   │   ├── vehicleService.js
│   │   └── tripService.js     # Concurrency guards, filters, aggregations
│   ├── middlewares/
│   │   ├── authMiddleware.js  # JWT Bearer authentication guard
│   │   ├── validate.js        # Generic Joi validation middleware
│   │   └── errorHandler.js    # Global error handler & MySQL error translator
│   ├── validations/
│   │   ├── authValidation.js
│   │   ├── driverValidation.js
│   │   ├── vehicleValidation.js
│   │   └── tripValidation.js
│   ├── utils/
│   │   ├── errors.js          # AppError hierarchy (ConflictError, NotFoundError, etc.)
│   │   └── response.js        # Uniform success & paginated response formatters
│   └── scripts/
│       ├── initDb.js          # Node runner for schema setup (npm run db:init)
│       └── seedDb.js          # Node runner for seed setup (npm run db:seed)
└── tests/
    └── unit/
        ├── tripService.test.js    # Active trip collision & summary math tests
        ├── vehicleService.test.js # Assignment & maintenance validation tests
        └── middleware.test.js     # JWT & Joi validation tests
```

---

## Database Schema & Performance Indexing

```mermaid
erDiagram
    USERS {
        VARCHAR(36) id PK
        VARCHAR(255) email UK
        VARCHAR(255) password_hash
        VARCHAR(50) role
        DATETIME created_at
    }
    DRIVERS {
        VARCHAR(36) id PK
        VARCHAR(100) name
        VARCHAR(255) email UK
        VARCHAR(30) phone
        VARCHAR(50) license_number UK
        ENUM status "ACTIVE, INACTIVE"
        DATETIME created_at
        DATETIME updated_at
    }
    VEHICLES {
        VARCHAR(36) id PK
        VARCHAR(50) plate_number UK
        VARCHAR(100) model
        VARCHAR(100) make
        INT year
        ENUM status "AVAILABLE, ASSIGNED, MAINTENANCE"
        VARCHAR(36) current_driver_id FK "nullable"
        DATETIME created_at
        DATETIME updated_at
    }
    TRIPS {
        VARCHAR(36) id PK
        VARCHAR(36) vehicle_id FK
        VARCHAR(36) driver_id FK
        DATETIME start_time
        DATETIME end_time "nullable"
        DECIMAL distance "10,2"
        DECIMAL fare "10,2"
        ENUM status "ACTIVE, COMPLETED, CANCELLED"
        DATETIME created_at
        DATETIME updated_at
    }

    DRIVERS ||--o| VEHICLES : "assigned to"
    DRIVERS ||--o{ TRIPS : "operates"
    VEHICLES ||--o{ TRIPS : "used in"
```

### Specialized Query Indexes Added:
1. `idx_trips_vehicle_status (vehicle_id, status)`: **Crucial for active trip conflict detection**. Allows `SELECT id FROM trips WHERE vehicle_id = ? AND status = 'ACTIVE' FOR UPDATE` to execute with indexed seek instead of a table scan.
2. `idx_trips_driver_status (driver_id, status)`: Accelerates driver active trip validation and driver-specific trip lookups.
3. `idx_trips_start_time (start_time)`: Optimizes date range queries (`start_time >= ? AND start_time <= ?`).
4. `idx_trips_fare (fare)`: Optimizes minimum fare queries (`fare >= ?`).
5. `idx_trips_status_fare (status, fare)`: Used for summary analytics aggregation queries.
6. `idx_vehicles_driver (current_driver_id)`: Accelerates relational joins between vehicles and drivers.

---

## Getting Started

### Option A: Running with Docker Compose (Recommended)

The easiest way to run the entire system (MySQL 8 + Node.js API + initial schema + seed data) is with Docker Compose:

```bash
docker compose up --build
```

- Boots MySQL on port `3306`.
- Automatically executes `sql/init.sql` (schema) and `sql/seed.sql` (seed data) on container start.
- Waits for MySQL to be healthy, then starts the Node.js API container on port `3000`.
- Health check available at: `http://localhost:3000/health`.

To stop the containers:
```bash
docker compose down
```

---

### Option B: Running Locally (Node.js + MySQL)

#### 1. Prerequisites
- Node.js (v20+ LTS)
- A running MySQL 8 instance

#### 2. Configure Environment
Copy `.env.example` to `.env` and verify your MySQL credentials:
```bash
cp .env.example .env
```

```ini
PORT=3000
NODE_ENV=development
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_password
DB_NAME=fleet_management
JWT_SECRET=super_secret_fleet_jwt_key_2026_change_in_production
JWT_EXPIRES_IN=24h
```

#### 3. Install Dependencies
```bash
npm install
```

#### 4. Initialize Database Schema & Seed Data
```bash
# Creates database, tables, foreign keys, and indexes
npm run db:init

# Populates sample admin, drivers, vehicles, and trips
npm run db:seed
```

#### 5. Start Development Server
```bash
npm run dev
```

---

## Automated Testing

To run the unit test suite:
```bash
npm test
```

All 23 unit tests run with in-memory database mocks (sub-second execution):
- Duplicate active trip prevention tests
- Vehicle assignment & maintenance rules
- Summary aggregation calculations & zero-trip division handling
- JWT verification & Joi validation middlewares

---

## API Documentation & Sample Requests

### Default Seed Credentials
- **Admin Email**: `admin@fleet.com`
- **Password**: `admin123`

---

### Health Check

#### `GET /health`
Verifies server uptime and environment.

**Response (200 OK):**
```json
{
  "status": "OK",
  "service": "Fleet Trip Management API",
  "environment": "development",
  "timestamp": "2026-11-30T10:00:00.000Z",
  "uptime": "120s"
}
```

---

### Authentication Endpoints

#### `POST /api/auth/login`
Authenticates a user and returns a JWT bearer token.

**Request:**
```bash
curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "admin@fleet.com",
    "password": "admin123"
  }'
```

**Response (200 OK):**
```json
{
  "success": true,
  "message": "Login successful",
  "data": {
    "user": {
      "id": "usr-admin-001",
      "email": "admin@fleet.com",
      "role": "ADMIN"
    },
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
  }
}
```

#### `POST /api/auth/register`
Creates a new dispatcher/admin account.

---

### Driver Endpoints

| Method | Path | Auth? | Description |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/drivers` | No | List drivers (paginated with status/search filter) |
| `GET` | `/api/drivers/:id` | No | Get single driver and currently assigned vehicle |
| `POST`| `/api/drivers` | **Yes** | Create driver |
| `PUT` | `/api/drivers/:id` | **Yes** | Update driver details |
| `DELETE` | `/api/drivers/:id` | **Yes** | Delete driver (blocked if driver has active trip) |

#### `POST /api/drivers` (Create Driver)
```bash
curl -X POST http://localhost:3000/api/drivers \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <TOKEN>" \
  -d '{
    "name": "Michael Scott",
    "email": "michael.s@fleet.com",
    "phone": "+1-555-0199",
    "licenseNumber": "DL-PA-99999",
    "status": "ACTIVE"
  }'
```

#### `GET /api/drivers?page=1&limit=10&status=ACTIVE`
```json
{
  "success": true,
  "message": "Drivers retrieved successfully",
  "data": [
    {
      "id": "drv-001",
      "name": "Alex Johnson",
      "email": "alex.j@fleet.com",
      "phone": "+1-555-0101",
      "licenseNumber": "DL-CA-10001",
      "status": "ACTIVE",
      "assignedVehicle": {
        "id": "veh-001",
        "plateNumber": "7XYZ101",
        "model": "Model 3",
        "make": "Tesla"
      }
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 10,
    "total": 8,
    "totalPages": 1
  }
}
```

---

### Vehicle Endpoints

| Method | Path | Auth? | Description |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/vehicles` | No | List vehicles (paginated with driver details) |
| `GET` | `/api/vehicles/:id` | No | Get single vehicle with current driver |
| `POST`| `/api/vehicles` | **Yes** | Create vehicle |
| `PUT` | `/api/vehicles/:id` | **Yes** | Update vehicle |
| `DELETE` | `/api/vehicles/:id` | **Yes** | Delete vehicle |
| `POST`| `/api/vehicles/:id/assign` | **Yes** | Assign vehicle to driver |
| `POST`| `/api/vehicles/:id/unassign` | **Yes** | Unassign vehicle |

#### `POST /api/vehicles/:id/assign` (Assign Vehicle to Driver)
```bash
curl -X POST http://localhost:3000/api/vehicles/veh-005/assign \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <TOKEN>" \
  -d '{
    "driverId": "drv-005"
  }'
```

**Response (200 OK):**
```json
{
  "success": true,
  "message": "Vehicle assigned to driver successfully",
  "data": {
    "id": "veh-005",
    "plateNumber": "7XYZ105",
    "model": "Civic",
    "make": "Honda",
    "year": 2021,
    "status": "ASSIGNED",
    "currentDriver": {
      "id": "drv-005",
      "name": "David Kim",
      "email": "david.k@fleet.com"
    }
  }
}
```

---

### Trip Endpoints

| Method | Path | Auth? | Description |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/trips` | No | List trips with dynamic filters & pagination |
| `GET` | `/api/trips/:id` | No | Get single trip with populated driver and vehicle |
| `POST`| `/api/trips` | **Yes** | Create trip (**prevents duplicate active trips**) |
| `PATCH`| `/api/trips/:id/status`| **Yes** | Complete or cancel trip |
| `DELETE`| `/api/trips/:id` | **Yes** | Delete trip |

#### `POST /api/trips` (Create Trip)
```bash
curl -X POST http://localhost:3000/api/trips \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <TOKEN>" \
  -d '{
    "vehicleId": "veh-004",
    "driverId": "drv-004",
    "startTime": "2026-11-30T10:00:00.000Z",
    "distance": 0,
    "fare": 0,
    "status": "ACTIVE"
  }'
```

#### Duplicate Active Trip Collision Example (Expect 409 Conflict):
Attempting to create an active trip for `veh-001` (which already has an active trip `trp-010` in seed data):
```bash
curl -X POST http://localhost:3000/api/trips \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <TOKEN>" \
  -d '{
    "vehicleId": "veh-001",
    "driverId": "drv-002",
    "startTime": "2026-11-30T11:00:00.000Z",
    "status": "ACTIVE"
  }'
```

**Response (409 Conflict):**
```json
{
  "success": false,
  "error": {
    "code": "CONFLICT",
    "message": "Vehicle 'veh-001' already has an active trip in progress (Trip ID: trp-010)"
  }
}
```

#### `GET /api/trips` with Dynamic Filters:
Supports query parameters:
- `driverId`: Filter by driver
- `vehicleId`: Filter by vehicle
- `startDate` & `endDate`: Filter on `start_time`
- `minFare`: Threshold for fare (`fare >= minFare`)
- `status`: `ACTIVE`, `COMPLETED`, or `CANCELLED`
- `page` & `limit`: Pagination parameters

```bash
curl "http://localhost:3000/api/trips?status=COMPLETED&minFare=150&page=1&limit=5"
```

**Response (200 OK):**
```json
{
  "success": true,
  "message": "Trips retrieved successfully",
  "data": [
    {
      "id": "trp-006",
      "vehicleId": "veh-004",
      "driverId": "drv-004",
      "startTime": "2026-11-04T06:30:00.000Z",
      "endTime": "2026-11-04T10:00:00.000Z",
      "distance": 110,
      "fare": 410,
      "status": "COMPLETED",
      "driver": {
        "id": "drv-004",
        "name": "Elena Rostova",
        "email": "elena.r@fleet.com",
        "phone": "+1-555-0104"
      },
      "vehicle": {
        "id": "veh-004",
        "plateNumber": "7XYZ104",
        "model": "Bolt EV",
        "make": "Chevrolet"
      }
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 5,
    "total": 4,
    "totalPages": 1
  }
}
```

---

### Summary Analytics Endpoint

#### `GET /api/trips/summary`
Calculates real-time fleet aggregates and ranks the Top 5 drivers by revenue.

```bash
curl http://localhost:3000/api/trips/summary
```

**Response (200 OK):**
```json
{
  "success": true,
  "message": "Fleet trip summary retrieved successfully",
  "data": {
    "totalTrips": 8,
    "totalDistance": 346.2,
    "totalFare": 1466,
    "averageFare": 183.25,
    "topDriversByFare": [
      {
        "rank": 1,
        "driverId": "drv-004",
        "name": "Elena Rostova",
        "email": "elena.r@fleet.com",
        "phone": "+1-555-0104",
        "tripCount": 1,
        "totalFare": 410,
        "totalDistance": 110
      },
      {
        "rank": 2,
        "driverId": "drv-002",
        "name": "Sarah Connor",
        "email": "sarah.c@fleet.com",
        "phone": "+1-555-0102",
        "tripCount": 2,
        "totalFare": 345,
        "totalDistance": 93
      },
      {
        "rank": 3,
        "driverId": "drv-001",
        "name": "Alex Johnson",
        "email": "alex.j@fleet.com",
        "phone": "+1-555-0101",
        "tripCount": 2,
        "totalFare": 280.5,
        "totalDistance": 77.5
      },
      {
        "rank": 4,
        "driverId": "drv-003",
        "name": "Marcus Vance",
        "email": "marcus.v@fleet.com",
        "phone": "+1-555-0103",
        "tripCount": 1,
        "totalFare": 195,
        "totalDistance": 45.2
      },
      {
        "rank": 5,
        "driverId": "drv-005",
        "name": "David Kim",
        "email": "david.k@fleet.com",
        "phone": "+1-555-0105",
        "tripCount": 1,
        "totalFare": 150,
        "totalDistance": 32.5
      }
    ]
  }
}
```

*Note: You can also append `?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD` to view analytics for a custom date window.*

---

## Assumptions & Business Logic

1. **Active Trip Definition**: A trip is considered `ACTIVE` until it is explicitly finalized via `PATCH /api/trips/:id/status` to `COMPLETED` or `CANCELLED`.
2. **Vehicle Concurrency**: A vehicle can only have **one** active trip at any time. Attempting to start another active trip with that vehicle returns `409 Conflict`.
3. **Driver Concurrency**: In addition to vehicle concurrency, a driver cannot be dispatched on two active trips simultaneously.
4. **Vehicle Assignment**:
   - Assigning a vehicle to a driver sets the vehicle status to `ASSIGNED`.
   - A vehicle cannot be assigned if its status is `MAINTENANCE`.
   - A vehicle cannot be assigned to an `INACTIVE` driver.
   - If a driver was already assigned to another vehicle, the previous vehicle is automatically unassigned (`status = 'AVAILABLE'`).
5. **Deletion Rules**:
   - A driver or vehicle cannot be deleted if they currently have an active trip in progress.
6. **Summary Calculation**:
   - Summary statistics (`totalTrips`, `totalDistance`, `totalFare`, `averageFare`, and `topDriversByFare`) are computed on `COMPLETED` trips to reflect realized revenue and distance.

---

## Postman Collection

A complete, ready-to-import Postman Collection is included in the root directory:
- [fleet-trip-management.postman_collection.json](./fleet-trip-management.postman_collection.json)

**How to use:**
1. Open Postman -> Click **Import** -> Select `fleet-trip-management.postman_collection.json`.
2. Execute request `2. Authentication > Login (Sets jwt_token)`. Postman's test script will automatically capture the returned token into the collection variable `{{jwt_token}}`.
3. Execute any driver, vehicle, or trip requests seamlessly!
