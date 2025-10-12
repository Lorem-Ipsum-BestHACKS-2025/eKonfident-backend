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
    @Query('konfident') @Optional() konfident?: boolean,
    @Query('city') @Optional() city?: string
  ): Promise<AnalysisDto> {
    return this.aiService.analyze(konfident, city);
  }

  @Get('analyze-by-city')
  @HttpCode(HttpStatus.OK)
  async analyzeByCity(
    @Query('konfident') @Optional() konfident?: boolean
  ): Promise<Record<string, AnalysisDto>> {
    return this.aiService.analyzeAllCities(konfident);
  }

  @Get('summary')
  @HttpCode(HttpStatus.OK)
  async getSummary(
    @Query('konfident') @Optional() konfident?: boolean
  ): Promise<{ summary: string; totalReports: number; timestamp: Date }> {
    return this.aiService.generateSummary(konfident);
  }
}
