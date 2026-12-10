import crypto from 'crypto';
import { query, getConnection } from '../config/db.js';
import { NotFoundError, ConflictError, BadRequestError } from '../utils/errors.js';

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function formatMySqlDateTime(date) {
  return date.toISOString().slice(0, 19).replace('T', ' ');
}

export class TripService {
  /**
   * Appends sargable start_time range predicates.
   * Date-only endDate values (YYYY-MM-DD) use an exclusive next-day midnight bound
   * so trips occurring later on endDate are included.
   */
  static _appendDateRangeConditions({ startDate, endDate, column = 'start_time', conditions, params }) {
    if (startDate) {
      conditions.push(`${column} >= ?`);
      params.push(formatMySqlDateTime(new Date(startDate)));
    }

    if (endDate) {
      if (typeof endDate === 'string' && DATE_ONLY_REGEX.test(endDate.trim())) {
        const nextDay = new Date(`${endDate.trim()}T00:00:00.000Z`);
        nextDay.setUTCDate(nextDay.getUTCDate() + 1);
        conditions.push(`${column} < ?`);
        params.push(formatMySqlDateTime(nextDay));
      } else {
        conditions.push(`${column} <= ?`);
        params.push(formatMySqlDateTime(new Date(endDate)));
      }
    }
  }
  /**
   * Create a trip with strict active trip duplicate prevention
   * Ensures that neither the vehicle nor the driver is currently on an ACTIVE trip.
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
    // Acquire dedicated connection for atomic transaction
    const connection = await getConnection();

    try {
      await connection.beginTransaction();

      // 1. Lock and verify vehicle exists and is operational (always lock vehicles before drivers to avoid deadlocks)
      const [vehicleRows] = await connection.execute(
        'SELECT id, model, make, status FROM vehicles WHERE id = ? FOR UPDATE',
        [vehicleId]
      );
      if (vehicleRows.length === 0) {
        throw new NotFoundError(`Vehicle with ID '${vehicleId}' does not exist`);
      }
      const vehicle = vehicleRows[0];
      if (vehicle.status === 'MAINTENANCE') {
        throw new ConflictError(
          `Vehicle '${vehicleId}' (${vehicle.make} ${vehicle.model}) is currently in MAINTENANCE and cannot be dispatched`
        );
      }

      // 2. Lock and verify driver exists and is active
      const [driverRows] = await connection.execute(
        'SELECT id, name, status FROM drivers WHERE id = ? FOR UPDATE',
        [driverId]
      );
      if (driverRows.length === 0) {
        throw new NotFoundError(`Driver with ID '${driverId}' does not exist`);
      }
      const driver = driverRows[0];
      if (driver.status !== 'ACTIVE') {
        throw new ConflictError(
          `Cannot create trip for driver '${driver.name}' because driver account is INACTIVE`
        );
      }

      // 3. CORE REQUIREMENT: Prevent duplicate active trips for the same vehicle
      if (status === 'ACTIVE') {
        const [activeVehicles] = await connection.execute(
          `SELECT id, start_time FROM trips 
           WHERE vehicle_id = ? AND status = 'ACTIVE' 
           FOR UPDATE`,
          [vehicleId]
        );

        if (activeVehicles.length > 0) {
          throw new ConflictError(
            `Vehicle '${vehicleId}' already has an active trip in progress (Trip ID: ${activeVehicles[0].id})`
          );
        }

        // Fleet Safety Guard: Ensure driver is not concurrently on another active trip
        const [activeDrivers] = await connection.execute(
          `SELECT id, start_time FROM trips 
           WHERE driver_id = ? AND status = 'ACTIVE' 
           FOR UPDATE`,
          [driverId]
        );

        if (activeDrivers.length > 0) {
          throw new ConflictError(
            `Driver '${driver.name}' (${driverId}) is already assigned to an active trip (Trip ID: ${activeDrivers[0].id})`
          );
        }
      }

      // 4. Insert trip
      const tripId = crypto.randomUUID();
      const formattedStartTime = new Date(startTime).toISOString().slice(0, 19).replace('T', ' ');
      const formattedEndTime = endTime ? new Date(endTime).toISOString().slice(0, 19).replace('T', ' ') : null;

      await connection.execute(
        `INSERT INTO trips (id, vehicle_id, driver_id, start_time, end_time, distance, fare, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [tripId, vehicleId, driverId, formattedStartTime, formattedEndTime, distance, fare, status]
      );

      // 5. Update vehicle to ASSIGNED status with this driver if creating an active trip
      if (status === 'ACTIVE') {
        await connection.execute(
          "UPDATE vehicles SET current_driver_id = ?, status = 'ASSIGNED' WHERE id = ?",
          [driverId, vehicleId]
        );
      }

      await connection.commit();

      // Return complete trip record
      return await this.getTripById(tripId);
    } catch (error) {
      await connection.rollback();
      if (error.code === 'ER_DUP_ENTRY') {
        if (error.message?.includes('uq_trips_active_vehicle')) {
          throw new ConflictError(`Vehicle '${vehicleId}' already has an active trip in progress`);
        }
        if (error.message?.includes('uq_trips_active_driver')) {
          throw new ConflictError(`Driver '${driverId}' is already assigned to an active trip`);
        }
      }
      throw error;
    } finally {
      connection.release();
    }
  }

  /**
   * Return trips with dynamic filters and pagination
   * Filters: driverId, vehicleId, date range (startDate & endDate), minFare, status
   */
  static async getTrips({
    driverId,
    vehicleId,
    startDate,
    endDate,
    minFare,
    status,
    page = 1,
    limit = 10,
  }) {
    const conditions = [];
    const params = [];

    if (driverId) {
      conditions.push('t.driver_id = ?');
      params.push(driverId);
    }

    if (vehicleId) {
      conditions.push('t.vehicle_id = ?');
      params.push(vehicleId);
    }

    this._appendDateRangeConditions({
      startDate,
      endDate,
      column: 't.start_time',
      conditions,
      params,
    });

    if (minFare !== undefined && minFare !== null) {
      conditions.push('t.fare >= ?');
      params.push(Number(minFare));
    }

    if (status) {
      conditions.push('t.status = ?');
      params.push(status);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    // Count total matching records
    const [countResult] = await query(
      `SELECT COUNT(*) AS total FROM trips t ${whereClause}`,
      params
    );
    const total = countResult[0].total;

    // Fetch paginated trips with driver and vehicle metadata
    const offset = (page - 1) * limit;
    const fetchParams = [...params, Number(limit), Number(offset)];

    const [rows] = await query(
      `SELECT 
         t.id, 
         t.vehicle_id AS vehicleId, 
         t.driver_id AS driverId, 
         t.start_time AS startTime, 
         t.end_time AS endTime, 
         t.distance, 
         t.fare, 
         t.status, 
         t.created_at AS createdAt, 
         t.updated_at AS updatedAt,
         d.name AS driverName, 
         d.email AS driverEmail,
         d.phone AS driverPhone,
         v.plate_number AS vehiclePlate, 
         v.model AS vehicleModel, 
         v.make AS vehicleMake
       FROM trips t
       INNER JOIN drivers d ON t.driver_id = d.id
       INNER JOIN vehicles v ON t.vehicle_id = v.id
       ${whereClause}
       ORDER BY t.start_time DESC
       LIMIT ? OFFSET ?`,
      fetchParams
    );

    const trips = rows.map((row) => ({
      id: row.id,
      vehicleId: row.vehicleId,
      driverId: row.driverId,
      startTime: row.startTime,
      endTime: row.endTime,
      distance: parseFloat(row.distance),
      fare: parseFloat(row.fare),
      status: row.status,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      driver: {
        id: row.driverId,
        name: row.driverName,
        email: row.driverEmail,
        phone: row.driverPhone,
      },
      vehicle: {
        id: row.vehicleId,
        plateNumber: row.vehiclePlate,
        model: row.vehicleModel,
        make: row.vehicleMake,
      },
    }));

    return { trips, total, page, limit };
  }

  /**
   * Get single trip by ID with populated driver and vehicle
   */
  static async getTripById(id) {
    const [rows] = await query(
      `SELECT 
         t.id, 
         t.vehicle_id AS vehicleId, 
         t.driver_id AS driverId, 
         t.start_time AS startTime, 
         t.end_time AS endTime, 
         t.distance, 
         t.fare, 
         t.status, 
         t.created_at AS createdAt, 
         t.updated_at AS updatedAt,
         d.name AS driverName, 
         d.email AS driverEmail,
         d.phone AS driverPhone,
         v.plate_number AS vehiclePlate, 
         v.model AS vehicleModel, 
         v.make AS vehicleMake
       FROM trips t
       INNER JOIN drivers d ON t.driver_id = d.id
       INNER JOIN vehicles v ON t.vehicle_id = v.id
       WHERE t.id = ?`,
      [id]
    );

    if (rows.length === 0) {
      throw new NotFoundError(`Trip with ID '${id}' was not found`);
    }

    const row = rows[0];
    return {
      id: row.id,
      vehicleId: row.vehicleId,
      driverId: row.driverId,
      startTime: row.startTime,
      endTime: row.endTime,
      distance: parseFloat(row.distance),
      fare: parseFloat(row.fare),
      status: row.status,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      driver: {
        id: row.driverId,
        name: row.driverName,
        email: row.driverEmail,
        phone: row.driverPhone,
      },
      vehicle: {
        id: row.vehicleId,
        plateNumber: row.vehiclePlate,
        model: row.vehicleModel,
        make: row.vehicleMake,
      },
    };
  }

  /**
   * Summary analytics endpoint:
   * - Total trips
   * - Total distance
   * - Total fare
   * - Average fare
   * - Top 5 drivers by fare
   */
  static async getTripSummary({ startDate, endDate } = {}) {
    const conditions = ["status = 'COMPLETED'"];
    const params = [];

    this._appendDateRangeConditions({
      startDate,
      endDate,
      column: 'start_time',
      conditions,
      params,
    });

    const whereClause = `WHERE ${conditions.join(' AND ')}`;

    // 1. Overall Aggregations
    const [overallRows] = await query(
      `SELECT 
         COUNT(*) AS totalTrips,
         COALESCE(SUM(distance), 0.00) AS totalDistance,
         COALESCE(SUM(fare), 0.00) AS totalFare,
         COALESCE(AVG(fare), 0.00) AS averageFare
       FROM trips
       ${whereClause}`,
      params
    );

    const overall = overallRows[0];

    // 2. Top 5 Drivers by Fare Aggregation
    const driverConditions = ["t.status = 'COMPLETED'"];
    const driverParams = [];

    this._appendDateRangeConditions({
      startDate,
      endDate,
      column: 't.start_time',
      conditions: driverConditions,
      params: driverParams,
    });

    const driverWhereClause = `WHERE ${driverConditions.join(' AND ')}`;

    const [topDriverRows] = await query(
      `SELECT 
         d.id AS driverId,
         d.name,
         d.email,
         d.phone,
         COUNT(t.id) AS tripCount,
         COALESCE(SUM(t.fare), 0.00) AS totalFare,
         COALESCE(SUM(t.distance), 0.00) AS totalDistance
       FROM drivers d
       INNER JOIN trips t ON d.id = t.driver_id
       ${driverWhereClause}
       GROUP BY d.id, d.name, d.email, d.phone
       ORDER BY totalFare DESC
       LIMIT 5`,
      driverParams
    );

    const topDriversByFare = topDriverRows.map((row, index) => ({
      rank: index + 1,
      driverId: row.driverId,
      name: row.name,
      email: row.email,
      phone: row.phone,
      tripCount: Number(row.tripCount),
      totalFare: parseFloat(Number(row.totalFare).toFixed(2)),
      totalDistance: parseFloat(Number(row.totalDistance).toFixed(2)),
    }));

    return {
      totalTrips: Number(overall.totalTrips),
      totalDistance: parseFloat(Number(overall.totalDistance).toFixed(2)),
      totalFare: parseFloat(Number(overall.totalFare).toFixed(2)),
      averageFare: parseFloat(Number(overall.averageFare).toFixed(2)),
      topDriversByFare,
    };
  }

  /**
   * Complete or cancel an existing trip and release its vehicle atomically
   */
  static async updateTripStatus(id, { status, endTime, distance, fare }) {
    const connection = await getConnection();

    try {
      await connection.beginTransaction();

      // 1. Lock trip row so concurrent status updates cannot race
      const [tripRows] = await connection.execute(
        'SELECT id, vehicle_id, driver_id, start_time, status FROM trips WHERE id = ? FOR UPDATE',
        [id]
      );
      if (tripRows.length === 0) {
        throw new NotFoundError(`Trip with ID '${id}' was not found`);
      }

      const trip = tripRows[0];
      if (trip.status !== 'ACTIVE') {
        throw new ConflictError(
          `Cannot update status for Trip '${id}' because it is already marked as ${trip.status}`
        );
      }

      // 2. Validate and format final end time
      const finalEndTime = endTime ? new Date(endTime) : new Date();
      if (finalEndTime < new Date(trip.start_time)) {
        throw new BadRequestError('Trip end time cannot be earlier than its start time');
      }

      const fields = ['status = ?', 'end_time = ?'];
      const values = [status, finalEndTime.toISOString().slice(0, 19).replace('T', ' ')];

      if (distance !== undefined) {
        fields.push('distance = ?');
        values.push(distance);
      }

      if (fare !== undefined) {
        fields.push('fare = ?');
        values.push(fare);
      }

      values.push(id);
      await connection.execute(`UPDATE trips SET ${fields.join(', ')} WHERE id = ?`, values);

      // 3. Release vehicle back to AVAILABLE (unless flagged for MAINTENANCE)
      await connection.execute(
        "UPDATE vehicles SET status = 'AVAILABLE', current_driver_id = NULL WHERE id = ? AND status != 'MAINTENANCE'",
        [trip.vehicle_id]
      );

      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }

    return this.getTripById(id);
  }

  /**
   * Delete a trip record
   */
  static async deleteTrip(id) {
    await this.getTripById(id);
    await query('DELETE FROM trips WHERE id = ?', [id]);
    return { message: `Trip with ID '${id}' deleted successfully` };
  }
}
