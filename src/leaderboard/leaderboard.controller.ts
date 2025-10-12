import { Controller, Get, Query } from '@nestjs/common';
import { LeaderboardService } from './leaderboard.service';
import { FindAllReportDto } from 'src/report/dto/find-all-report.dto';

@Controller('leaderboard')
export class LeaderboardController {
  constructor(private readonly leaderboardService: LeaderboardService) {}

  @Get()
  async getLeaderboard(@Query() query: FindAllReportDto) {
    return this.leaderboardService.getLeaderboard(query);
  }
}