import { IsIn, IsNumber, IsOptional } from "class-validator";


export class UpdateReportDto  {
    @IsNumber()
    @IsOptional()
    @IsIn([-1, 1])
    upvoteChange?: number;

    @IsNumber()
    @IsOptional()
    @IsIn([-1, 1])
    downvoteChange?: number;
}
