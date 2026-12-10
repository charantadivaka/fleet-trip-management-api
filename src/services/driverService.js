import crypto from 'crypto';
import { withTransaction } from '../config/db.js';
import { DriverRepository } from '../repositories/driverRepository.js';
import { VehicleRepository } from '../repositories/vehicleRepository.js';
import { TripRepository } from '../repositories/tripRepository.js';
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
   * Delete a driver record atomically
   */
  static async deleteDriver(id) {
    await withTransaction(async (connection) => {
      const driver = await DriverRepository.findByIdForUpdate(id, connection);
      if (!driver) {
        throw new NotFoundError(`Driver with ID '${id}' was not found`);
      }

      const activeTrip = await TripRepository.findActiveByDriverId(
        id,
        { forUpdate: true },
        connection
      );
      if (activeTrip) {
        throw new ConflictError(
          `Cannot delete driver '${id}' because they currently have an active trip in progress (Trip ID: ${activeTrip.id})`
        );
      }

      await VehicleRepository.unassignByDriverId(id, connection);
      await DriverRepository.deleteById(id, connection);
    });

    return { message: `Driver with ID '${id}' deleted successfully` };
  }
}
