import { toAdminProfileResponse } from "./admins.mapper.js";
import type { AdminsRepository } from "./admins.repository.js";
import type { AdminProfileResponse } from "./admins.types.js";

export class AdminsService {
  private readonly adminsRepository: AdminsRepository;

  constructor(adminsRepository: AdminsRepository) {
    this.adminsRepository = adminsRepository;
  }

  async findProfileByUserId(userId: string): Promise<AdminProfileResponse | null> {
    const admin = await this.adminsRepository.findByUserId(userId);
    if (!admin?.user) return null;
    return toAdminProfileResponse(admin, admin.user);
  }
}
