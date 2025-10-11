import { IsEmail, IsNumber, IsOptional, IsPositive, IsString } from "class-validator";

export class CreateCommentDto {
    @IsString()
    firstname: string;
    @IsString()
    lastname: string;
    @IsString()
    @IsOptional()
    nickname?: string;
    @IsString()
    content: string;
    @IsEmail()
    email: string;
    @IsNumber()
    @IsPositive()
    reportId: number;

}
