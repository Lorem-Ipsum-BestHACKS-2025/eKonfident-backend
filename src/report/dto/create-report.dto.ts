import { Type } from "class-transformer";
import { IsBoolean, IsDate, IsEmail, IsEnum, IsNotEmpty, IsOptional, IsPositive, IsString, ValidateIf } from "class-validator";
import { Decimal } from "../../../generated/prisma/runtime/library";
import { KonfidentCategory, NieKonfidentCategory } from "../../../generated/prisma";
export class CreateReportDto {
    @IsEmail()
    email: string;

    @IsString()
    @IsOptional()
    title?: string;

    @IsString()
    @IsOptional()
    nickname?: string;

    @IsString()
    firstName: string;

    @IsBoolean()
    konfident: boolean;

    @IsString()
    lastName: string;

    @IsOptional()
    @IsString()
    city?: string;

    @IsOptional()
    @IsString()
    street?: string;
    
    @IsOptional()
    @IsString()
    postalCode?: string;

    @Type(() => Decimal)
    @IsPositive()
    latitude: Decimal;

    @Type(() => Decimal)
    @IsPositive()
    longitude: Decimal;

    @Type(() => Date)
    @IsDate()
    date: Date;

    @ValidateIf((o: CreateReportDto) => o.konfident)
    @IsNotEmpty({ message: 'konfidentCategory is required when konfident is true' })
    @IsEnum(KonfidentCategory)
    konfidentCategory?: KonfidentCategory;

    @ValidateIf((o: CreateReportDto) => !o.konfident)
    @IsNotEmpty({ message: 'nieKonfidentCategory is required when konfident is false' })
    @IsEnum(NieKonfidentCategory)
    nieKonfidentCategory?: NieKonfidentCategory;

    @IsOptional()
    @IsString()
    note?: string;
}