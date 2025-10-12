import { Injectable } from '@nestjs/common';
import { FindAllReportDto } from 'src/report/dto/find-all-report.dto';
import { DatabaseService } from 'src/database/database.service';

@Injectable()
export class LeaderboardService {
  constructor(private readonly database: DatabaseService) {}

  async getLeaderboard(query: FindAllReportDto) {
    const aggregatedData = await this.database.report.groupBy({
      by: ['email', 'firstName', 'lastName', 'nickname'],
      where: {
        konfident: query.konfident,
      },
      _count: {
        id: true,
      },
      _sum: {
        upvotes: true,
        downvotes: true,
      },
    });

    const leaderboard = aggregatedData.map(userStats => {
      const reportCount = userStats._count.id;
      const totalUpvotes = userStats._sum.upvotes ?? 0;
      const totalDownvotes = userStats._sum.downvotes ?? 0;

      const score = (reportCount * 10) + totalUpvotes - totalDownvotes;

      return {
        firstName: userStats.firstName,
        lastName: userStats.lastName,
        nickname: userStats.nickname,
        score,
      };
    });

    return leaderboard.toSorted((a, b) => b.score - a.score);
  }
}