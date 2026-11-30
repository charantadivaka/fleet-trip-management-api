import crypto from 'crypto';
import { query } from '../config/db.js';
import { NotFoundError, ConflictError } from '../utils/errors.js';

export class VehicleService {
  /**
   * Create a new vehicle record
   */
  static async createVehicle({ plateNumber, model, make, year, status = 'AVAILABLE', currentDriverId = null }) {
    // 1. Check plate number uniqueness
    const [existing] = await query('SELECT id FROM vehicles WHERE plate_number = ?', [plateNumber]);
    if (existing.length > 0) {
      throw new ConflictError(`Vehicle with plate number '${plateNumber}' already exists`);
    }

    // 2. If assigning a driver during creation, validate driver
    let finalDriverId = null;
    let finalStatus = status;

    if (currentDriverId) {
      const [driver] = await query('SELECT id, status FROM drivers WHERE id = ?', [currentDriverId]);
      if (driver.length === 0) {
        throw new NotFoundError(`Driver with ID '${currentDriverId}' does not exist`);
      }
      if (driver[0].status !== 'ACTIVE') {
        throw new ConflictError(`Cannot assign vehicle to inactive driver '${currentDriverId}'`);
      }
      finalDriverId = currentDriverId;
      finalStatus = 'ASSIGNED';
    }

    const id = crypto.randomUUID();

    await query(
      `INSERT INTO vehicles (id, plate_number, model, make, year, status, current_driver_id)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, plateNumber, model, make, year, finalStatus, finalDriverId]
    );

    return this.getVehicleById(id);
  }

  /**
   * List vehicles with filters and pagination
   */
  static async getVehicles({ page = 1, limit = 10, status, search }) {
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

    // Total count
    const [countResult] = await query(
      `SELECT COUNT(*) AS total FROM vehicles v ${whereClause}`,
      params
    );
    const total = countResult[0].total;

    // Fetch paginated vehicles with current driver details
    const offset = (page - 1) * limit;
    const fetchParams = [...params, Number(limit), Number(offset)];

    const [rows] = await query(
      `SELECT 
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
       ${whereClause}
       ORDER BY v.created_at DESC, v.id ASC
       LIMIT ? OFFSET ?`,
      fetchParams
    );

    const vehicles = rows.map((row) => {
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
    });

    return { vehicles, total, page, limit };
  }

  /**
   * Get single vehicle by ID
   */
  static async getVehicleById(id) {
    const [rows] = await query(
      `SELECT 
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
       WHERE v.id = ?`,
      [id]
    );

    if (rows.length === 0) {
      throw new NotFoundError(`Vehicle with ID '${id}' was not found`);
    }

    const { driverId, driverName, driverEmail, driverPhone, ...vehicleData } = rows[0];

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

  /**
   * Update an existing vehicle's details
   */
  static async updateVehicle(id, updateData) {
    // 1. Verify vehicle exists
    await this.getVehicleById(id);

    // 2. If plate number is updated, check uniqueness
    if (updateData.plateNumber) {
      const [conflict] = await query(
        'SELECT id FROM vehicles WHERE id != ? AND plate_number = ?',
        [id, updateData.plateNumber]
      );
      if (conflict.length > 0) {
        throw new ConflictError(`Vehicle with plate number '${updateData.plateNumber}' already exists`);
      }
    }

    // 3. Construct dynamic UPDATE
    const fields = [];
    const values = [];

    if (updateData.plateNumber !== undefined) {
      fields.push('plate_number = ?');
      values.push(updateData.plateNumber);
    }
    if (updateData.model !== undefined) {
      fields.push('model = ?');
      values.push(updateData.model);
    }
    if (updateData.make !== undefined) {
      fields.push('make = ?');
      values.push(updateData.make);
    }
    if (updateData.year !== undefined) {
      fields.push('year = ?');
      values.push(updateData.year);
    }
    if (updateData.status !== undefined) {
      fields.push('status = ?');
      values.push(updateData.status);
    }

    values.push(id);
    await query(`UPDATE vehicles SET ${fields.join(', ')} WHERE id = ?`, values);

    return this.getVehicleById(id);
  }

  /**
   * Delete a vehicle record
   */
  static async deleteVehicle(id) {
    // 1. Verify vehicle exists
    await this.getVehicleById(id);

    // 2. Prevent deletion if vehicle is on an active trip
    const [activeTrips] = await query(
      "SELECT id FROM trips WHERE vehicle_id = ? AND status = 'ACTIVE' LIMIT 1",
      [id]
    );
    if (activeTrips.length > 0) {
      throw new ConflictError(
        `Cannot delete vehicle '${id}' because it currently has an active trip in progress (Trip ID: ${activeTrips[0].id})`
      );
    }

    // 3. Delete vehicle
    await query('DELETE FROM vehicles WHERE id = ?', [id]);

    return { message: `Vehicle with ID '${id}' deleted successfully` };
  }

  /**
   * Assign a vehicle to a driver
   */
  static async assignVehicle(vehicleId, driverId) {
    // 1. Verify vehicle exists
    const vehicle = await this.getVehicleById(vehicleId);

    // Cannot assign if vehicle is undergoing maintenance
    if (vehicle.status === 'MAINTENANCE') {
      throw new ConflictError(`Cannot assign vehicle '${vehicleId}' because its status is MAINTENANCE`);
    }

    // 2. Verify driver exists and is ACTIVE
    const [driverRows] = await query('SELECT id, name, status FROM drivers WHERE id = ?', [driverId]);
    if (driverRows.length === 0) {
      throw new NotFoundError(`Driver with ID '${driverId}' was not found`);
    }
    const driver = driverRows[0];
    if (driver.status !== 'ACTIVE') {
      throw new ConflictError(`Cannot assign vehicle to driver '${driver.name}' because driver status is INACTIVE`);
    }

    // 3. If driver already has another vehicle assigned, unassign that vehicle first (1-to-1 active vehicle assignment)
    await query(
      "UPDATE vehicles SET current_driver_id = NULL, status = 'AVAILABLE' WHERE current_driver_id = ? AND id != ?",
      [driverId, vehicleId]
    );

    // 4. Update vehicle assignment
    await query(
      "UPDATE vehicles SET current_driver_id = ?, status = 'ASSIGNED' WHERE id = ?",
      [driverId, vehicleId]
    );

    return this.getVehicleById(vehicleId);
  }

  /**
   * Unassign vehicle from its current driver
   */
  static async unassignVehicle(vehicleId) {
    // 1. Verify vehicle exists
    await this.getVehicleById(vehicleId);

    // 2. Check if vehicle is on an active trip
    const [activeTrips] = await query(
      "SELECT id FROM trips WHERE vehicle_id = ? AND status = 'ACTIVE' LIMIT 1",
      [vehicleId]
    );
    if (activeTrips.length > 0) {
      throw new ConflictError(
        `Cannot unassign vehicle '${vehicleId}' while it has an active trip in progress (Trip ID: ${activeTrips[0].id})`
      );
    }

    // 3. Unassign vehicle
    await query(
      "UPDATE vehicles SET current_driver_id = NULL, status = 'AVAILABLE' WHERE id = ?",
      [vehicleId]
    );

    return this.getVehicleById(vehicleId);
  }
}
