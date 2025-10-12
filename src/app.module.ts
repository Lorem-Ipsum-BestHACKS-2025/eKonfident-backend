import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { AppController } from "./app.controller";
import { AppService } from "./app.service";
import { DatabaseModule } from "./database/database.module";
import { CommentModule } from "./comment/comment.module";
import { ReportModule } from "./report/report.module";
import { LeaderboardModule } from './leaderboard/leaderboard.module';
import { AiModule } from './ai/ai.module';
@Module({
  imports: [    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }), DatabaseModule, CommentModule, ReportModule, LeaderboardModule, AiModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
