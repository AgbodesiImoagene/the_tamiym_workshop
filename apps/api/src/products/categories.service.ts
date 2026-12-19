import {
  Injectable,
  NotFoundException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';
import { ProductStatus } from '../generated/prisma/enums';
import type { Prisma } from '../generated/prisma/client';
import {
  ADMIN_OPTIONS_LIMIT,
  paginate,
  warnIfOptionsTruncated,
} from '../common/pagination';

@Injectable()
export class CategoriesService {
  private readonly logger = new Logger(CategoriesService.name);

  constructor(private prisma: PrismaService) {}

  /**
   * Generate URL-safe slug from name
   */
  private slugify(name: string): string {
    return name
      .toLowerCase()
      .trim()
      .replace(/\s+/g, '-')
      .replace(/[^\w-]+/g, '');
  }

  /**
   * List all categories (public)
   */
  async findAll() {
    return this.prisma.category.findMany({
      orderBy: { name: 'asc' },
    });
  }

  /** One page of categories for admin, searched by name. */
  async adminPage(query: { page?: number; limit?: number; q?: string }) {
    const text = query.q?.trim();
    const where: Prisma.CategoryWhereInput = text
      ? { name: { contains: text, mode: 'insensitive' } }
      : {};
    return paginate(query, {
      count: () => this.prisma.category.count({ where }),
      findMany: ({ skip, take }) =>
        this.prisma.category.findMany({
          where,
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
          skip,
          take,
        }),
    });
  }

  /** Every category (capped), for dropdowns: unlike the page route it needs all of them. */
  async adminOptions() {
    const rows = await this.prisma.category.findMany({
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      take: ADMIN_OPTIONS_LIMIT,
    });
    warnIfOptionsTruncated(this.logger, 'GET /admin/categories/options', rows);
    return rows;
  }

  /**
   * Get a single category by ID (public)
   */
  async findOne(id: string) {
    const category = await this.prisma.category.findUnique({
      where: { id },
      include: {
        products: {
          where: { status: ProductStatus.ACTIVE },
          select: { id: true, name: true, slug: true, status: true },
        },
      },
    });
    if (!category) {
      throw new NotFoundException('Category not found');
    }
    return category;
  }

  /**
   * Create a category (admin)
   */
  async create(dto: CreateCategoryDto) {
    const slug = dto.slug ?? this.slugify(dto.name);
    const existing = await this.prisma.category.findUnique({
      where: { slug },
    });
    if (existing) {
      throw new ConflictException(
        `Category with slug "${slug}" already exists`,
      );
    }
    return this.prisma.category.create({
      data: {
        name: dto.name,
        slug,
        description: dto.description,
      },
    });
  }

  /**
   * Update a category (admin)
   */
  async update(id: string, dto: UpdateCategoryDto) {
    const category = await this.prisma.category.findUnique({
      where: { id },
    });
    if (!category) {
      throw new NotFoundException('Category not found');
    }
    const slug = dto.slug ?? (dto.name ? this.slugify(dto.name) : undefined);
    if (slug) {
      const existing = await this.prisma.category.findFirst({
        where: { slug, id: { not: id } },
      });
      if (existing) {
        throw new ConflictException(
          `Category with slug "${slug}" already exists`,
        );
      }
    }
    return this.prisma.category.update({
      where: { id },
      data: {
        ...(dto.name && { name: dto.name }),
        ...(slug && { slug }),
        ...(dto.description !== undefined && { description: dto.description }),
      },
    });
  }

  /**
   * Delete a category (admin).
   * Blocks deletion if any products still reference this category.
   */
  async remove(id: string) {
    const category = await this.prisma.category.findUnique({
      where: { id },
    });
    if (!category) {
      throw new NotFoundException('Category not found');
    }
    const productCount = await this.prisma.product.count({
      where: { categoryId: id },
    });
    if (productCount > 0) {
      throw new ConflictException(
        `Cannot delete category: ${productCount} product(s) are assigned to it. ` +
          'Reassign or delete those products first.',
      );
    }
    return this.prisma.category.delete({
      where: { id },
    });
  }
}
