-- Seed Data for Fleet Trip Management API

USE fleet_management;

-- 1. Seed Admin User (Email: admin@fleet.com | Password: admin123)
INSERT INTO users (id, email, password_hash, role)
VALUES (
    'usr-admin-001',
    'admin@fleet.com',
    '$2a$10$O2Av0/g7.Px.bf3YEeQrKe.awkpm6L6.2.I2h1na7EpDh8E8KayOm',
    'ADMIN'
)
ON DUPLICATE KEY UPDATE email=VALUES(email);

-- 2. Seed Drivers (8 drivers to demonstrate top 5 rankings)
INSERT INTO drivers (id, name, email, phone, license_number, status)
VALUES
    ('drv-001', 'Alex Johnson', 'alex.j@fleet.com', '+1-555-0101', 'DL-CA-10001', 'ACTIVE'),
    ('drv-002', 'Sarah Connor', 'sarah.c@fleet.com', '+1-555-0102', 'DL-CA-10002', 'ACTIVE'),
    ('drv-003', 'Marcus Vance', 'marcus.v@fleet.com', '+1-555-0103', 'DL-CA-10003', 'ACTIVE'),
    ('drv-004', 'Elena Rostova', 'elena.r@fleet.com', '+1-555-0104', 'DL-CA-10004', 'ACTIVE'),
    ('drv-005', 'David Kim', 'david.k@fleet.com', '+1-555-0105', 'DL-CA-10005', 'ACTIVE'),
    ('drv-006', 'Rachel Green', 'rachel.g@fleet.com', '+1-555-0106', 'DL-CA-10006', 'ACTIVE'),
    ('drv-007', 'Thomas Miller', 'thomas.m@fleet.com', '+1-555-0107', 'DL-CA-10007', 'ACTIVE'),
    ('drv-008', 'James Wilson', 'james.w@fleet.com', '+1-555-0108', 'DL-CA-10008', 'INACTIVE')
ON DUPLICATE KEY UPDATE name=VALUES(name);

-- 3. Seed Vehicles
INSERT INTO vehicles (id, plate_number, model, make, year, status, current_driver_id)
VALUES
    ('veh-001', '7XYZ101', 'Model 3', 'Tesla', 2023, 'ASSIGNED', 'drv-001'),
    ('veh-002', '7XYZ102', 'Transit 250', 'Ford', 2022, 'ASSIGNED', 'drv-002'),
    ('veh-003', '7XYZ103', 'Camry Hybrid', 'Toyota', 2024, 'ASSIGNED', 'drv-003'),
    ('veh-004', '7XYZ104', 'Bolt EV', 'Chevrolet', 2023, 'AVAILABLE', NULL),
    ('veh-005', '7XYZ105', 'Civic', 'Honda', 2021, 'AVAILABLE', NULL),
    ('veh-006', '7XYZ106', 'Ioniq 5', 'Hyundai', 2024, 'MAINTENANCE', NULL)
ON DUPLICATE KEY UPDATE model=VALUES(model);

-- 4. Seed Trips (Diverse trips across dates, fares, and statuses)
INSERT INTO trips (id, vehicle_id, driver_id, start_time, end_time, distance, fare, status)
VALUES
    -- Completed Trips for Alex Johnson (drv-001) -> Total Fare = $280.50
    ('trp-001', 'veh-001', 'drv-001', '2026-11-01 08:30:00', '2026-11-01 09:45:00', 35.50, 120.50, 'COMPLETED'),
    ('trp-002', 'veh-001', 'drv-001', '2026-11-05 10:15:00', '2026-11-05 11:30:00', 42.00, 160.00, 'COMPLETED'),

    -- Completed Trips for Sarah Connor (drv-002) -> Total Fare = $345.00
    ('trp-003', 'veh-002', 'drv-002', '2026-11-02 07:00:00', '2026-11-02 09:30:00', 65.00, 210.00, 'COMPLETED'),
    ('trp-004', 'veh-002', 'drv-002', '2026-11-06 13:00:00', '2026-11-06 14:15:00', 28.00, 135.00, 'COMPLETED'),

    -- Completed Trips for Marcus Vance (drv-003) -> Total Fare = $195.00
    ('trp-005', 'veh-003', 'drv-003', '2026-11-03 11:00:00', '2026-11-03 12:45:00', 45.20, 195.00, 'COMPLETED'),

    -- Completed Trips for Elena Rostova (drv-004) -> Total Fare = $410.00 (Top Earner)
    ('trp-006', 'veh-004', 'drv-004', '2026-11-04 06:30:00', '2026-11-04 10:00:00', 110.00, 410.00, 'COMPLETED'),

    -- Completed Trips for David Kim (drv-005) -> Total Fare = $150.00
    ('trp-007', 'veh-005', 'drv-005', '2026-11-07 14:00:00', '2026-11-07 15:30:00', 32.50, 150.00, 'COMPLETED'),

    -- Completed Trips for Rachel Green (drv-006) -> Total Fare = $85.00
    ('trp-008', 'veh-001', 'drv-006', '2026-11-08 08:00:00', '2026-11-08 08:45:00', 18.00, 85.00, 'COMPLETED'),

    -- Cancelled Trip
    ('trp-009', 'veh-003', 'drv-007', '2026-11-09 09:00:00', '2026-11-09 09:10:00', 0.00, 0.00, 'CANCELLED'),

    -- Active Trip (Vehicle veh-001 is on an active trip with Alex Johnson drv-001)
    ('trp-010', 'veh-001', 'drv-001', '2026-11-28 14:00:00', NULL, 15.00, 45.00, 'ACTIVE')
ON DUPLICATE KEY UPDATE status=VALUES(status);
