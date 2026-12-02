import { IsArray, ArrayMaxSize, ArrayUnique, IsInt, IsIn, IsOptional, IsString, IsUrl, Matches, Max, MaxLength, Min } from 'class-validator';

export class GameSubmissionDetailsDto {
    @IsOptional() @IsString() @MaxLength(100) name?: string;
    @IsOptional() @IsString() @MaxLength(40) @Matches(/^[^\p{Cc}]*$/u) category?: string;
    @IsOptional() @IsIn(['competitive', 'cooperative', 'mixed']) gameMode?: 'competitive' | 'cooperative' | 'mixed';
    @IsOptional() @IsIn(['auto', 'landscape', 'portrait']) preferredOrientation?: 'auto' | 'landscape' | 'portrait';
    @IsOptional() @IsArray() @ArrayMaxSize(16) @ArrayUnique() @IsInt({ each: true }) @Min(1, { each: true }) @Max(16, { each: true }) bestPlayers?: number[];
    @IsOptional() @IsInt() @Min(1) @Max(100) minPlayers?: number;
    @IsOptional() @IsInt() @Min(1) @Max(100) maxPlayers?: number;
    @IsOptional() @IsInt() @Min(1) @Max(1440) durationMinutes?: number;
    @IsOptional() @IsString() @MaxLength(100) author?: string;
    @IsOptional() @IsUrl({ protocols: ['https', 'http'], require_protocol: true }) @MaxLength(2048) authorProfileUrl?: string;
    @IsOptional() @IsString() @MaxLength(10000) description?: string;
    @IsOptional() @IsString() @MaxLength(50000) rules?: string;
}

export class GameSubmissionDto extends GameSubmissionDetailsDto {
    @IsUrl({ protocols: ['http', 'https'], require_protocol: true }) @MaxLength(2048) url!: string;
}
