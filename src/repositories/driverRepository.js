import { executeQuery } from '../config/db.js';

const DRIVER_WITH_VEHICLE_SELECT = `
  SELECT 
    d.id, 
    d.name, 
    d.email, 
    d.phone, 
    d.license_number AS licenseNumber, 
    d.status, 
    d.created_at AS createdAt, 
    d.updated_at AS updatedAt,
    v.id AS assignedVehicleId,
    v.plate_number AS assignedVehiclePlate,
    v.model AS assignedVehicleModel,
    v.make AS assignedVehicleMake
  FROM drivers d
  LEFT JOIN vehicles v ON v.current_driver_id = d.id
`;

const UPDATABLE_COLUMNS = {
  name: 'name',
  email: 'email',
  phone: 'phone',
  licenseNumber: 'license_number',
  status: 'status',
};

function formatDriverRow(row) {
  const {
    assignedVehicleId,
    assignedVehiclePlate,
    assignedVehicleModel,
    assignedVehicleMake,
    ...driverData
  } = row;

  return {
    ...driverData,
    assignedVehicle: assignedVehicleId
      ? {
          id: assignedVehicleId,
          plateNumber: assignedVehiclePlate,
          model: assignedVehicleModel,
          make: assignedVehicleMake,
        }
      : null,
  };
}

export class DriverRepository {
  /**
   * Finds a driver by ID with their currently assigned vehicle.
   */
  static async findById(id, connection = null) {
    const [rows] = await executeQuery(
      `${DRIVER_WITH_VEHICLE_SELECT} WHERE d.id = ?`,
      [id],
      connection
    );
    return rows.length > 0 ? formatDriverRow(rows[0]) : null;
  }

  /**
   * Locks and fetches a driver row for transactional updates.
   */
  static async findByIdForUpdate(id, connection) {
    const [rows] = await executeQuery(
      'SELECT id, name, status FROM drivers WHERE id = ? FOR UPDATE',
      [id],
      connection
    );
    return rows[0] || null;
  }

  /**
   * Finds an existing driver matching email or licenseNumber (optionally excluding an ID).
   */
  static async findByEmailOrLicense({ email, licenseNumber, excludeId = null }, connection = null) {
    const matchConditions = [];
    const params = [];

    if (excludeId) {
      params.push(excludeId);
    }

    if (email) {
      matchConditions.push('email = ?');
      params.push(email);
    }

    if (licenseNumber) {
      matchConditions.push('license_number = ?');
      params.push(licenseNumber);
    }

    if (matchConditions.length === 0) {
      return null;
    }

    const whereClause = excludeId
      ? `WHERE id != ? AND (${matchConditions.join(' OR ')})`
      : `WHERE ${matchConditions.join(' OR ')}`;

    const [rows] = await executeQuery(
      `SELECT id, email, license_number AS licenseNumber FROM drivers ${whereClause}`,
      params,
      connection
    );
    return rows[0] || null;
  }

  /**
   * Lists drivers with optional status filter, text search, and pagination.
   */
  static async findAll({ page = 1, limit = 10, status, search }) {
    const conditions = [];
    const params = [];

    if (status) {
      conditions.push('d.status = ?');
      params.push(status);
    }

    if (search) {
      conditions.push('(d.name LIKE ? OR d.email LIKE ? OR d.license_number LIKE ?)');
      const searchPattern = `%${search}%`;
      params.push(searchPattern, searchPattern, searchPattern);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const [countResult] = await executeQuery(
      `SELECT COUNT(*) AS total FROM drivers d ${whereClause}`,
      params
    );
    const total = countResult[0].total;

    const offset = (page - 1) * limit;
    const fetchParams = [...params, Number(limit), Number(offset)];

    const [rows] = await executeQuery(
      `${DRIVER_WITH_VEHICLE_SELECT}
       ${whereClause}
       ORDER BY d.created_at DESC, d.id ASC
       LIMIT ? OFFSET ?`,
      fetchParams
    );

    return {
      drivers: rows.map(formatDriverRow),
      total,
    };
  }

  /**
   * Inserts a new driver record.
   */
  static async create({ id, name, email, phone, licenseNumber, status = 'ACTIVE' }, connection = null) {
    await executeQuery(
      `INSERT INTO drivers (id, name, email, phone, license_number, status)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, name, email, phone, licenseNumber, status],
      connection
    );
  }

  /**
   * Updates mutable driver fields by ID.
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
    await executeQuery(`UPDATE drivers SET ${fields.join(', ')} WHERE id = ?`, values, connection);
  }

  /**
   * Deletes a driver record by ID.
   */
  static async deleteById(id, connection = null) {
    await executeQuery('DELETE FROM drivers WHERE id = ?', [id], connection);
  }
}
