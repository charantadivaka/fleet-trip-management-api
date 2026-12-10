import crypto from 'crypto';
import { withTransaction } from '../config/db.js';
import { TripRepository } from '../repositories/tripRepository.js';
import { VehicleRepository } from '../repositories/vehicleRepository.js';
import { DriverRepository } from '../repositories/driverRepository.js';
import { NotFoundError, ConflictError, BadRequestError } from '../utils/errors.js';

export class TripService {
  /**
   * Create a trip with strict active trip duplicate prevention.
   * Ensures neither the vehicle nor the driver is currently on an ACTIVE trip.
   */
  static async createTrip({
    vehicleId,
    driverId,
    startTime,
    endTime = null,
    distance = 0.00,
    fare = 0.00,
    status = 'ACTIVE',
  }) {
    const tripId = crypto.randomUUID();

    try {
      await withTransaction(async (connection) => {
        // 1. Lock and verify vehicle exists and is operational (always lock vehicles before drivers)
        const vehicle = await VehicleRepository.findByIdForUpdate(vehicleId, connection);
        if (!vehicle) {
          throw new NotFoundError(`Vehicle with ID '${vehicleId}' does not exist`);
        }
        if (vehicle.status === 'MAINTENANCE') {
          throw new ConflictError(
            `Vehicle '${vehicleId}' (${vehicle.make} ${vehicle.model}) is currently in MAINTENANCE and cannot be dispatched`
          );
        }

        // 2. Lock and verify driver exists and is active
        const driver = await DriverRepository.findByIdForUpdate(driverId, connection);
        if (!driver) {
          throw new NotFoundError(`Driver with ID '${driverId}' does not exist`);
        }
        if (driver.status !== 'ACTIVE') {
          throw new ConflictError(
            `Cannot create trip for driver '${driver.name}' because driver account is INACTIVE`
          );
        }

        // 3. Prevent duplicate active trips for the same vehicle or driver
        if (status === 'ACTIVE') {
          const activeVehicleTrip = await TripRepository.findActiveByVehicleId(
            vehicleId,
            { forUpdate: true },
            connection
          );
          if (activeVehicleTrip) {
            throw new ConflictError(
              `Vehicle '${vehicleId}' already has an active trip in progress (Trip ID: ${activeVehicleTrip.id})`
            );
          }

          const activeDriverTrip = await TripRepository.findActiveByDriverId(
            driverId,
            { forUpdate: true },
            connection
          );
          if (activeDriverTrip) {
            throw new ConflictError(
              `Driver '${driver.name}' (${driverId}) is already assigned to an active trip (Trip ID: ${activeDriverTrip.id})`
            );
          }
        }

        // 4. Insert trip
        await TripRepository.create(
          { id: tripId, vehicleId, driverId, startTime, endTime, distance, fare, status },
          connection
        );

        // 5. Mark vehicle ASSIGNED to this driver when creating an ACTIVE trip
        if (status === 'ACTIVE') {
          await VehicleRepository.assignDriver(vehicleId, driverId, connection);
        }
      });
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') {
        if (error.message?.includes('uq_trips_active_vehicle')) {
          throw new ConflictError(`Vehicle '${vehicleId}' already has an active trip in progress`);
        }
        if (error.message?.includes('uq_trips_active_driver')) {
          throw new ConflictError(`Driver '${driverId}' is already assigned to an active trip`);
        }
      }
      throw error;
    }

    return this.getTripById(tripId);
  }

  /**
   * Return trips with dynamic filters and pagination
   */
  static async getTrips(filters) {
    const page = filters.page ?? 1;
    const limit = filters.limit ?? 10;
    const { trips, total } = await TripRepository.findAll({ ...filters, page, limit });
    return { trips, total, page, limit };
  }

  /**
   * Get single trip by ID with populated driver and vehicle
   */
  static async getTripById(id) {
    const trip = await TripRepository.findById(id);
    if (!trip) {
      throw new NotFoundError(`Trip with ID '${id}' was not found`);
    }
    return trip;
  }

  /**
   * Summary analytics endpoint:
   * - Total trips, total distance, total fare, average fare, top 5 drivers by fare
   */
  static async getTripSummary({ startDate, endDate } = {}) {
    const stats = await TripRepository.getSummaryStats({ startDate, endDate });
    const topDriversByFare = await TripRepository.getTopDriversByFare({
      startDate,
      endDate,
      limit: 5,
    });

    return {
      ...stats,
      topDriversByFare,
    };
  }

  /**
   * Complete or cancel an existing trip and release its vehicle atomically
   */
  static async updateTripStatus(id, { status, endTime, distance, fare }) {
    await withTransaction(async (connection) => {
      const trip = await TripRepository.findByIdForUpdate(id, connection);
      if (!trip) {
        throw new NotFoundError(`Trip with ID '${id}' was not found`);
      }

      if (trip.status !== 'ACTIVE') {
        throw new ConflictError(
          `Cannot update status for Trip '${id}' because it is already marked as ${trip.status}`
        );
      }

      const finalEndTime = endTime ? new Date(endTime) : new Date();
      if (finalEndTime < new Date(trip.startTime)) {
        throw new BadRequestError('Trip end time cannot be earlier than its start time');
      }

      await TripRepository.updateStatus(
        id,
        { status, endTime: finalEndTime, distance, fare },
        connection
      );

      await VehicleRepository.releaseIfNotMaintenance(trip.vehicleId, connection);
    });

    return this.getTripById(id);
  }

  /**
   * Delete a trip record
   */
  static async deleteTrip(id) {
    await this.getTripById(id);
    await TripRepository.deleteById(id);
    return { message: `Trip with ID '${id}' deleted successfully` };
  }
}
