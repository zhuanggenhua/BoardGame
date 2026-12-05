import { IsIn, IsString, Matches, MaxLength, ValidateIf } from 'class-validator';

export type RecentGameMode = 'online' | 'local' | 'ai' | 'tutorial' | 'external';
export type RecentGameEntry = { gameId: string; mode?: RecentGameMode; lastPlayedAt: string };

export class UpdateRecentGameDto {
    @IsString()
    @MaxLength(128)
    @Matches(/^[a-zA-Z0-9_-]+$/)
    gameId!: string;

    @ValidateIf((_, mode) => mode !== undefined)
    @IsIn(['online', 'local', 'ai', 'tutorial', 'external'])
    mode?: RecentGameMode;
}
