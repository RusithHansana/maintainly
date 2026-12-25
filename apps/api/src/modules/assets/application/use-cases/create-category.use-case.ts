import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Category } from '../../domain/asset';
import { DuplicateCategoryNameError } from '../../domain/errors';
import { CategoryRepository } from '../ports/category.repository';

@Injectable()
export class CreateCategoryUseCase {
  constructor(private readonly categories: CategoryRepository) {}

  async execute(input: { name: string }) {
    const name = input.name.trim();
    const existing = await this.categories.findByName(name);
    if (existing) {
      throw new DuplicateCategoryNameError(name);
    }

    const saved = await this.categories.save(new Category({ id: randomUUID(), name }));
    return saved.toSnapshot();
  }
}
