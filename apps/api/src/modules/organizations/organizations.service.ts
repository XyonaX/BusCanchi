import type { CreateOrganizationInput, OrganizationDto } from '@canchi/shared';
import { AppError } from '../../shared/errors/app-error';
import type { OrganizationRecord, OrganizationsRepository } from './organizations.repository';

function toOrganizationDto(record: OrganizationRecord): OrganizationDto {
  return {
    id: record.id,
    name: record.name,
    legalName: record.legalName,
    cuit: record.cuit,
    ownerId: record.ownerId,
    status: record.status,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export class OrganizationsService {
  private readonly repo: OrganizationsRepository;

  constructor(repo: OrganizationsRepository) {
    this.repo = repo;
  }

  async createOrganization(
    ownerId: string,
    input: CreateOrganizationInput,
  ): Promise<OrganizationDto> {
    const existing = await this.repo.findByCuit(input.cuit);
    if (existing) {
      throw AppError.conflict(
        'An organization with this CUIT already exists',
        undefined,
        'organization_cuit_exists',
      );
    }

    const created = await this.repo.createWithOwnerMembership({
      name: input.name,
      legalName: input.legalName,
      cuit: input.cuit,
      ownerId,
    });

    return toOrganizationDto(created);
  }

  async listMyOrganizations(ownerId: string): Promise<OrganizationDto[]> {
    const organizations = await this.repo.findByOwnerId(ownerId);
    return organizations.map(toOrganizationDto);
  }
}
