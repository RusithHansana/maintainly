import type { Category } from '../../domain/asset';

export abstract class CategoryRepository {
  abstract findById(id: string): Promise<Category | null>;
  abstract findByName(name: string): Promise<Category | null>;
  abstract listAll(): Promise<Category[]>;
  abstract save(category: Category): Promise<Category>;
}
