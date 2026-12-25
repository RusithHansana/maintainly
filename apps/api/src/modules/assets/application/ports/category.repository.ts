import type { Category } from '../../domain/asset';

export abstract class CategoryRepository {
  abstract findByName(name: string): Promise<Category | null>;
  abstract listAll(): Promise<Category[]>;
  abstract save(category: Category): Promise<Category>;
}
