import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Req,
} from '@nestjs/common';

import { DatabaseService } from './database.service';
import type { DatabaseStatsDto } from './dto/database-stats.dto';
import type { DatabaseRequest } from './dto/database-request';

@Controller('database')
export class DatabaseController {
  constructor(private databaseService: DatabaseService) {}

  @Get('stats')
  @HttpCode(HttpStatus.OK)
  async getStats(@Req() request: DatabaseRequest): Promise<DatabaseStatsDto> {
    const stats = await this.databaseService.getStats();

    request.database = stats;

    return stats;
  }
}
