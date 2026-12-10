import { executeQuery } from '../config/db.js';

const VEHICLE_WITH_DRIVER_SELECT = `
  SELECT 
    v.id, 
    v.plate_number AS plateNumber, 
    v.model, 
    v.make, 
    v.year, 
    v.status, 
    v.created_at AS createdAt, 
    v.updated_at AS updatedAt,
    d.id AS driverId,
    d.name AS driverName,
    d.email AS driverEmail,
    d.phone AS driverPhone
  FROM vehicles v
  LEFT JOIN drivers d ON v.current_driver_id = d.id
`;

const UPDATABLE_COLUMNS = {
  plateNumber: 'plate_number',
  model: 'model',
  make: 'make',
  year: 'year',
  status: 'status',
};

function formatVehicleRow(row) {
  const { driverId, driverName, driverEmail, driverPhone, ...vehicleData } = row;
  return {
    ...vehicleData,
    currentDriver: driverId
      ? {
          id: driverId,
          name: driverName,
          email: driverEmail,
          phone: driverPhone,
        }
      : null,
  };
}

export class VehicleRepository {
  /**
   * Finds a vehicle by ID with its currently assigned driver.
   */
  static async findById(id, connection = null) {
    const [rows] = await executeQuery(
      `${VEHICLE_WITH_DRIVER_SELECT} WHERE v.id = ?`,
      [id],
      connection
    );
    return rows.length > 0 ? formatVehicleRow(rows[0]) : null;
  }

  /**
   * Locks and fetches a vehicle row for transactional state transitions.
   */
  static async findByIdForUpdate(id, connection) {
    const [rows] = await executeQuery(
      'SELECT id, model, make, status, current_driver_id AS currentDriverId FROM vehicles WHERE id = ? FOR UPDATE',
      [id],
      connection
    );
    return rows[0] || null;
  }

  /**
   * Checks if a vehicle with the given plate number exists (optionally excluding an ID).
   */
  static async findByPlate(plateNumber, excludeId = null, connection = null) {
    const sql = excludeId
      ? 'SELECT id FROM vehicles WHERE id != ? AND plate_number = ?'
      : 'SELECT id FROM vehicles WHERE plate_number = ?';
    const params = excludeId ? [excludeId, plateNumber] : [plateNumber];

    const [rows] = await executeQuery(sql, params, connection);
    return rows[0] || null;
  }

  /**
   * Locks and returns vehicles currently assigned to a driver (optionally excluding one vehicle).
   */
  static async findByDriverIdForUpdate(driverId, excludeVehicleId = null, connection) {
    const sql = excludeVehicleId
      ? 'SELECT id FROM vehicles WHERE current_driver_id = ? AND id != ? FOR UPDATE'
      : 'SELECT id FROM vehicles WHERE current_driver_id = ? FOR UPDATE';
    const params = excludeVehicleId ? [driverId, excludeVehicleId] : [driverId];

    const [rows] = await executeQuery(sql, params, connection);
    return rows;
  }

  /**
   * Lists vehicles with optional status filter, search query, and pagination.
   */
  static async findAll({ page = 1, limit = 10, status, search }) {
    const conditions = [];
    const params = [];

    if (status) {
      conditions.push('v.status = ?');
      params.push(status);
    }

    if (search) {
      conditions.push('(v.plate_number LIKE ? OR v.model LIKE ? OR v.make LIKE ?)');
      const searchPattern = `%${search}%`;
      params.push(searchPattern, searchPattern, searchPattern);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const [countResult] = await executeQuery(
      `SELECT COUNT(*) AS total FROM vehicles v ${whereClause}`,
      params
    );
    const total = countResult[0].total;

    const offset = (page - 1) * limit;
    const fetchParams = [...params, Number(limit), Number(offset)];

    const [rows] = await executeQuery(
      `${VEHICLE_WITH_DRIVER_SELECT}
       ${whereClause}
       ORDER BY v.created_at DESC, v.id ASC
       LIMIT ? OFFSET ?`,
      fetchParams
    );

    return {
      vehicles: rows.map(formatVehicleRow),
      total,
    };
  }

  /**
   * Inserts a new vehicle record.
   */
  static async create(
    { id, plateNumber, model, make, year, status = 'AVAILABLE', currentDriverId = null },
    connection = null
  ) {
    await executeQuery(
      `INSERT INTO vehicles (id, plate_number, model, make, year, status, current_driver_id)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, plateNumber, model, make, year, status, currentDriverId],
      connection
    );
  }

  /**
   * Updates mutable vehicle fields by ID.
   */
  static async update(id, updateData, connection = null) {
    const fields = [];
    const values = [];

    for (const [key, column] of Object.entries(UPDATABLE_COLUMNS)) {
      if (updateData[key] !== undefined) {
        fields.push(`${column} = ?`);
        values.push(updateData[key]);
      }
    }

    if (fields.length === 0) {
      return;
    }

    values.push(id);
    await executeQuery(`UPDATE vehicles SET ${fields.join(', ')} WHERE id = ?`, values, connection);
  }

  /**
   * Assigns a driver to a vehicle and marks it ASSIGNED.
   */
  static async assignDriver(vehicleId, driverId, connection = null) {
    await executeQuery(
      "UPDATE vehicles SET current_driver_id = ?, status = 'ASSIGNED' WHERE id = ?",
      [driverId, vehicleId],
      connection
    );
  }

  /**
   * Unassigns a vehicle by its ID and marks it AVAILABLE.
   */
  static async unassignByVehicleId(vehicleId, connection = null) {
    await executeQuery(
      "UPDATE vehicles SET current_driver_id = NULL, status = 'AVAILABLE' WHERE id = ?",
      [vehicleId],
      connection
    );
  }

  /**
   * Unassigns any vehicle currently assigned to the given driver.
   */
  static async unassignByDriverId(driverId, connection = null) {
    await executeQuery(
      "UPDATE vehicles SET current_driver_id = NULL, status = 'AVAILABLE' WHERE current_driver_id = ?",
      [driverId],
      connection
    );
  }

  /**
   * Releases a vehicle back to AVAILABLE after a trip ends (unless in MAINTENANCE).
   */
  static async releaseIfNotMaintenance(vehicleId, connection = null) {
    await executeQuery(
      "UPDATE vehicles SET status = 'AVAILABLE', current_driver_id = NULL WHERE id = ? AND status != 'MAINTENANCE'",
      [vehicleId],
      connection
    );
  }

  /**
   * Deletes a vehicle record by ID.
   */
  static async deleteById(id, connection = null) {
    await executeQuery('DELETE FROM vehicles WHERE id = ?', [id], connection);
  }
}
