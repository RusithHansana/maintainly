import { Injectable } from '@nestjs/common';
import { CategoryRepository } from '../ports/category.repository';

@Injectable()
export class ListCategoriesUseCase {
  constructor(private readonly categories: CategoryRepository) {}

  async execute() {
    const rows = await this.categories.listAll();
    return rows.map((c) => c.toSnapshot());
  }
}
