import { IsBoolean, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

export class CreateReviewDto {
    @IsOptional() @IsBoolean()
    isPositive?: boolean;

    @IsOptional() @IsInt() @Min(1) @Max(5)
    starRating?: number;

    @IsOptional()
    @IsString()
    content?: string;
}
