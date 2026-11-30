import crypto from 'crypto';
import { query } from '../config/db.js';
import { NotFoundError, ConflictError } from '../utils/errors.js';

export class DriverService {
  /**
   * Create a new driver record
   */
  static async createDriver({ name, email, phone, licenseNumber, status = 'ACTIVE' }) {
    // 1. Check for duplicate email or license number
    const [existing] = await query(
      'SELECT id, email, license_number FROM drivers WHERE email = ? OR license_number = ?',
      [email, licenseNumber]
    );

    if (existing.length > 0) {
      if (existing[0].email === email) {
        throw new ConflictError(`Driver with email '${email}' already exists`);
      }
      throw new ConflictError(`Driver with license number '${licenseNumber}' already exists`);
    }

    const id = crypto.randomUUID();

    await query(
      `INSERT INTO drivers (id, name, email, phone, license_number, status)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, name, email, phone, licenseNumber, status]
    );

    return this.getDriverById(id);
  }

  /**
   * List drivers with filtering, search, and pagination
   */
  static async getDrivers({ page = 1, limit = 10, status, search }) {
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

    // Count total matching drivers
    const [countResult] = await query(
      `SELECT COUNT(*) AS total FROM drivers d ${whereClause}`,
      params
    );
    const total = countResult[0].total;

    // Fetch paginated drivers
    const offset = (page - 1) * limit;
    const fetchParams = [...params, Number(limit), Number(offset)];

    const [rows] = await query(
      `SELECT 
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
       ${whereClause}
       ORDER BY d.created_at DESC, d.id ASC
       LIMIT ? OFFSET ?`,
      fetchParams
    );

    // Format assigned vehicle as nested object if present
    const drivers = rows.map((row) => {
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
    });

    return { drivers, total, page, limit };
  }

  /**
   * Get single driver by ID with assigned vehicle details
   */
  static async getDriverById(id) {
    const [rows] = await query(
      `SELECT 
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
       WHERE d.id = ?`,
      [id]
    );

    if (rows.length === 0) {
      throw new NotFoundError(`Driver with ID '${id}' was not found`);
    }

    const row = rows[0];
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

  /**
   * Update an existing driver's details
   */
  static async updateDriver(id, updateData) {
    // 1. Ensure driver exists
    await this.getDriverById(id);

    // 2. If email or licenseNumber is updated, ensure uniqueness
    if (updateData.email || updateData.licenseNumber) {
      const checkConditions = [];
      const checkParams = [id];

      if (updateData.email) {
        checkConditions.push('email = ?');
        checkParams.push(updateData.email);
      }
      if (updateData.licenseNumber) {
        checkConditions.push('license_number = ?');
        checkParams.push(updateData.licenseNumber);
      }

      const [conflict] = await query(
        `SELECT id, email, license_number FROM drivers 
         WHERE id != ? AND (${checkConditions.join(' OR ')})`,
        checkParams
      );

      if (conflict.length > 0) {
        if (conflict[0].email === updateData.email) {
          throw new ConflictError(`Driver with email '${updateData.email}' already exists`);
        }
        throw new ConflictError(`Driver with license number '${updateData.licenseNumber}' already exists`);
      }
    }

    // 3. Construct dynamic UPDATE query
    const fields = [];
    const values = [];

    if (updateData.name !== undefined) {
      fields.push('name = ?');
      values.push(updateData.name);
    }
    if (updateData.email !== undefined) {
      fields.push('email = ?');
      values.push(updateData.email);
    }
    if (updateData.phone !== undefined) {
      fields.push('phone = ?');
      values.push(updateData.phone);
    }
    if (updateData.licenseNumber !== undefined) {
      fields.push('license_number = ?');
      values.push(updateData.licenseNumber);
    }
    if (updateData.status !== undefined) {
      fields.push('status = ?');
      values.push(updateData.status);
    }

    values.push(id);
    await query(`UPDATE drivers SET ${fields.join(', ')} WHERE id = ?`, values);

    return this.getDriverById(id);
  }

  /**
   * Delete a driver record
   */
  static async deleteDriver(id) {
    // 1. Verify driver exists
    await this.getDriverById(id);

    // 2. Prevent deletion if driver is on an active trip
    const [activeTrips] = await query(
      "SELECT id FROM trips WHERE driver_id = ? AND status = 'ACTIVE' LIMIT 1",
      [id]
    );
    if (activeTrips.length > 0) {
      throw new ConflictError(
        `Cannot delete driver '${id}' because they currently have an active trip in progress (Trip ID: ${activeTrips[0].id})`
      );
    }

    // 3. Unassign from any vehicles before deletion
    await query(
      "UPDATE vehicles SET current_driver_id = NULL, status = 'AVAILABLE' WHERE current_driver_id = ?",
      [id]
    );

    // 4. Delete driver
    await query('DELETE FROM drivers WHERE id = ?', [id]);

    return { message: `Driver with ID '${id}' deleted successfully` };
  }
}
