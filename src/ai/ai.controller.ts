import {
  Controller,
  Get,
  Query,
  HttpCode,
  HttpStatus,
  Optional,
} from '@nestjs/common';
import { AiService } from './ai.service';
import { AnalysisDto } from './dto/analysis.dto';


@Controller('ai')
export class AiController {
  constructor(private readonly aiService: AiService) {}

  @Get('analyze')
  @HttpCode(HttpStatus.OK)
  async analyze(
    @Query('reportId') @Optional() reportId?: number,
    @Query('konfident') @Optional() konfident?: boolean
  ): Promise<AnalysisDto> {
    return this.aiService.analyze(reportId, konfident);
  }
}
