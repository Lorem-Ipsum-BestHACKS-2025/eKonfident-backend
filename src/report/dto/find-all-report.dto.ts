import { IsBoolean, IsOptional } from 'class-validator';
import { Transform } from 'class-transformer';

export class FindAllReportDto {
  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => value === 'true')
  konfident?: boolean;
}