import type { AppSettings } from '../../application/ports.js';
import type { AuthService } from '../../application/use-cases/auth.service.js';
import type { ReportService } from '../../application/use-cases/report.service.js';
import type { RoomService } from '../../application/use-cases/room.service.js';
import type { ScanService } from '../../application/use-cases/scan.service.js';

export interface Services {
  auth: AuthService;
  rooms: RoomService;
  scans: ScanService;
  reports: ReportService;
}

export interface RouteDeps {
  services: Services;
  settings: AppSettings;
  authRateLimit: number;
}
