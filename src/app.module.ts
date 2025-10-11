import { Module } from "@nestjs/common";

import { AppController } from "./app.controller";
import { AppService } from "./app.service";
import { DatabaseModule } from "./database/database.module";
import { CommentModule } from "./comment/comment.module";
import { ReportModule } from "./report/report.module";
import { LeaderboardModule } from './leaderboard/leaderboard.module';

@Module({
  imports: [DatabaseModule, CommentModule, ReportModule, LeaderboardModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
