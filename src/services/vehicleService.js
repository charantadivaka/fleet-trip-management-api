import crypto from 'crypto';
import { executeQuery, withTransaction } from '../config/db.js';
import { VehicleRepository } from '../repositories/vehicleRepository.js';
import { DriverRepository } from '../repositories/driverRepository.js';
import { NotFoundError, ConflictError } from '../utils/errors.js';

export class VehicleService {
  /**
   * Validates that a driver exists and is ACTIVE, checks their previous vehicle
   * does not have an active trip, and unassigns any previous vehicle inside a transaction.
   */
  static async _prepareDriverForAssignment(connection, driverId, excludeVehicleId = null) {
    const driver = await DriverRepository.findByIdForUpdate(driverId, connection);
    if (!driver) {
      throw new NotFoundError(`Driver with ID '${driverId}' was not found`);
    }

    if (driver.status !== 'ACTIVE') {
      throw new ConflictError(`Cannot assign vehicle to driver '${driver.name}' because driver status is INACTIVE`);
    }

    const prevVehicles = await VehicleRepository.findByDriverIdForUpdate(
      driverId,
      excludeVehicleId,
      connection
    );

    for (const prevVehicle of prevVehicles) {
      // Moved to TripRepository in Task 5
      const [activeTrips] = await executeQuery(
        "SELECT id FROM trips WHERE vehicle_id = ? AND status = 'ACTIVE' LIMIT 1 FOR UPDATE",
        [prevVehicle.id],
        connection
      );
      if (activeTrips.length > 0) {
        throw new ConflictError(
          `Cannot reassign driver '${driver.name}' because their current vehicle '${prevVehicle.id}' has an active trip in progress (Trip ID: ${activeTrips[0].id})`
        );
      }

      await VehicleRepository.unassignByVehicleId(prevVehicle.id, connection);
    }
  }

  /**
   * Create a new vehicle record
   */
  static async createVehicle({ plateNumber, model, make, year, status = 'AVAILABLE', currentDriverId = null }) {
    const normalizedDriverId = currentDriverId || null;
    const id = crypto.randomUUID();

    if (!normalizedDriverId) {
      const existing = await VehicleRepository.findByPlate(plateNumber);
      if (existing) {
        throw new ConflictError(`Vehicle with plate number '${plateNumber}' already exists`);
      }

      await VehicleRepository.create({
        id,
        plateNumber,
        model,
        make,
        year,
        status,
        currentDriverId: null,
      });

      return this.getVehicleById(id);
    }

    await withTransaction(async (connection) => {
      const existing = await VehicleRepository.findByPlate(plateNumber, null, connection);
      if (existing) {
        throw new ConflictError(`Vehicle with plate number '${plateNumber}' already exists`);
      }

      await this._prepareDriverForAssignment(connection, normalizedDriverId, null);

      await VehicleRepository.create(
        {
          id,
          plateNumber,
          model,
          make,
          year,
          status: 'ASSIGNED',
          currentDriverId: normalizedDriverId,
        },
        connection
      );
    });

    return this.getVehicleById(id);
  }

  /**
   * List vehicles with filters and pagination
   */
  static async getVehicles({ page = 1, limit = 10, status, search }) {
    const { vehicles, total } = await VehicleRepository.findAll({ page, limit, status, search });
    return { vehicles, total, page, limit };
  }

  /**
   * Get single vehicle by ID
   */
  static async getVehicleById(id) {
    const vehicle = await VehicleRepository.findById(id);
    if (!vehicle) {
      throw new NotFoundError(`Vehicle with ID '${id}' was not found`);
    }
    return vehicle;
  }

  /**
   * Update an existing vehicle's details
   */
  static async updateVehicle(id, updateData) {
    await this.getVehicleById(id);

    if (updateData.plateNumber) {
      const conflict = await VehicleRepository.findByPlate(updateData.plateNumber, id);
      if (conflict) {
        throw new ConflictError(`Vehicle with plate number '${updateData.plateNumber}' already exists`);
      }
    }

    await VehicleRepository.update(id, updateData);
    return this.getVehicleById(id);
  }

  /**
   * Delete a vehicle record
   */
  static async deleteVehicle(id) {
    await this.getVehicleById(id);

    // Moved to TripRepository in Task 5
    const [activeTrips] = await executeQuery(
      "SELECT id FROM trips WHERE vehicle_id = ? AND status = 'ACTIVE' LIMIT 1",
      [id]
    );
    if (activeTrips.length > 0) {
      throw new ConflictError(
        `Cannot delete vehicle '${id}' because it currently has an active trip in progress (Trip ID: ${activeTrips[0].id})`
      );
    }

    await VehicleRepository.deleteById(id);
    return { message: `Vehicle with ID '${id}' deleted successfully` };
  }

  /**
   * Assign a vehicle to a driver atomically
   */
  static async assignVehicle(vehicleId, driverId) {
    await withTransaction(async (connection) => {
      const vehicle = await VehicleRepository.findByIdForUpdate(vehicleId, connection);
      if (!vehicle) {
        throw new NotFoundError(`Vehicle with ID '${vehicleId}' was not found`);
      }

      if (vehicle.status === 'MAINTENANCE') {
        throw new ConflictError(`Cannot assign vehicle '${vehicleId}' because its status is MAINTENANCE`);
      }

      if (vehicle.currentDriverId && vehicle.currentDriverId !== driverId) {
        // Moved to TripRepository in Task 5
        const [activeTrips] = await executeQuery(
          "SELECT id FROM trips WHERE vehicle_id = ? AND status = 'ACTIVE' LIMIT 1 FOR UPDATE",
          [vehicleId],
          connection
        );
        if (activeTrips.length > 0) {
          throw new ConflictError(
            `Cannot assign vehicle '${vehicleId}' while it has an active trip in progress (Trip ID: ${activeTrips[0].id})`
          );
        }
      }

      await this._prepareDriverForAssignment(connection, driverId, vehicleId);
      await VehicleRepository.assignDriver(vehicleId, driverId, connection);
    });

    return this.getVehicleById(vehicleId);
  }

  /**
   * Unassign vehicle from its current driver
   */
  static async unassignVehicle(vehicleId) {
    await this.getVehicleById(vehicleId);

    // Moved to TripRepository in Task 5
    const [activeTrips] = await executeQuery(
      "SELECT id FROM trips WHERE vehicle_id = ? AND status = 'ACTIVE' LIMIT 1",
      [vehicleId]
    );
    if (activeTrips.length > 0) {
      throw new ConflictError(
        `Cannot unassign vehicle '${vehicleId}' while it has an active trip in progress (Trip ID: ${activeTrips[0].id})`
      );
    }

    await VehicleRepository.unassignByVehicleId(vehicleId);
    return this.getVehicleById(vehicleId);
  }
}
