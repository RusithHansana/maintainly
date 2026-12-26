import { Injectable } from '@nestjs/common';
import type { AssignableTechnicianDto } from '@maintainly/contracts';
import { Role } from '@maintainly/contracts/enums';
import { UserRepository } from '../../../identity/application/ports/user.repository';

@Injectable()
export class ListAssignableTechniciansUseCase {
  constructor(private readonly users: UserRepository) { }

  async execute(): Promise<AssignableTechnicianDto[]> {
    const allUsers = await this.users.list();
    return allUsers
      .filter((u) => u.active && u.role === Role.TECHNICIAN)
      .map((u) => ({ id: u.id, name: u.name, email: u.email }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }
}
