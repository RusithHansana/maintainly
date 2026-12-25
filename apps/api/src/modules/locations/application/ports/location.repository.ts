import type { LocationDependencies } from '../../domain/errors';
import type { Location } from '../../domain/location';

export abstract class LocationRepository {
  abstract findById(id: string): Promise<Location | null>;
  abstract findByCode(code: string): Promise<Location | null>;
  abstract listAll(): Promise<Location[]>;
  abstract save(location: Location): Promise<Location>;
  abstract delete(id: string): Promise<void>;
  abstract countDependencies(id: string): Promise<LocationDependencies>;
}
