import crypto from 'crypto';
import { query } from '../config/db.js';
import { DriverRepository } from '../repositories/driverRepository.js';
import { NotFoundError, ConflictError } from '../utils/errors.js';

export class DriverService {
  /**
   * Create a new driver record
   */
  static async createDriver({ name, email, phone, licenseNumber, status = 'ACTIVE' }) {
    const existing = await DriverRepository.findByEmailOrLicense({ email, licenseNumber });

    if (existing) {
      if (existing.email === email) {
        throw new ConflictError(`Driver with email '${email}' already exists`);
      }
      throw new ConflictError(`Driver with license number '${licenseNumber}' already exists`);
    }

    const id = crypto.randomUUID();
    await DriverRepository.create({ id, name, email, phone, licenseNumber, status });

    return this.getDriverById(id);
  }

  /**
   * List drivers with filtering, search, and pagination
   */
  static async getDrivers({ page = 1, limit = 10, status, search }) {
    const { drivers, total } = await DriverRepository.findAll({ page, limit, status, search });
    return { drivers, total, page, limit };
  }

  /**
   * Get single driver by ID with assigned vehicle details
   */
  static async getDriverById(id) {
    const driver = await DriverRepository.findById(id);
    if (!driver) {
      throw new NotFoundError(`Driver with ID '${id}' was not found`);
    }
    return driver;
  }

  /**
   * Update an existing driver's details
   */
  static async updateDriver(id, updateData) {
    await this.getDriverById(id);

    if (updateData.email || updateData.licenseNumber) {
      const conflict = await DriverRepository.findByEmailOrLicense({
        email: updateData.email,
        licenseNumber: updateData.licenseNumber,
        excludeId: id,
      });

      if (conflict) {
        if (conflict.email === updateData.email) {
          throw new ConflictError(`Driver with email '${updateData.email}' already exists`);
        }
        throw new ConflictError(`Driver with license number '${updateData.licenseNumber}' already exists`);
      }
    }

    await DriverRepository.update(id, updateData);
    return this.getDriverById(id);
  }

  /**
   * Delete a driver record
   */
  static async deleteDriver(id) {
    // 1. Verify driver exists
    await this.getDriverById(id);

    // 2. Prevent deletion if driver is on an active trip (moved to TripRepository in Task 5)
    const [activeTrips] = await query(
      "SELECT id FROM trips WHERE driver_id = ? AND status = 'ACTIVE' LIMIT 1",
      [id]
    );
    if (activeTrips.length > 0) {
      throw new ConflictError(
        `Cannot delete driver '${id}' because they currently have an active trip in progress (Trip ID: ${activeTrips[0].id})`
      );
    }

    // 3. Unassign from any vehicles before deletion (moved to VehicleRepository in Task 4)
    await query(
      "UPDATE vehicles SET current_driver_id = NULL, status = 'AVAILABLE' WHERE current_driver_id = ?",
      [id]
    );

    // 4. Delete driver
    await DriverRepository.deleteById(id);

    return { message: `Driver with ID '${id}' deleted successfully` };
  }
}
