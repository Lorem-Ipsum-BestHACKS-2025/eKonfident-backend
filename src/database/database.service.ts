import { PrismaClient } from '../../generated/prisma';

import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';

import type { DatabaseStatsDto } from './dto/database-stats.dto';

@Injectable()
export class DatabaseService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }

  async getStats(): Promise<DatabaseStatsDto> {
    const [reports, comments] = await Promise.all([
      this.report.count(),
      this.comment.count(),
    ]);

    return {
      reports,
      comments,
      timestamp: new Date(),
    };
  }
}
