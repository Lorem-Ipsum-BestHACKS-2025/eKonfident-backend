import { DatabaseModule } from "src/database/database.module";

import { HttpModule } from "@nestjs/axios";
import { Module } from "@nestjs/common";

import { ReportController } from "./report.controller";
import { ReportService } from "./report.service";

@Module({
  imports: [DatabaseModule, HttpModule],
  controllers: [ReportController],
  providers: [ReportService],
})
export class ReportModule {}
