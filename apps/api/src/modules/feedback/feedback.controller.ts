import { Body, Controller, Delete, Get, Inject, Param, Patch, Post, Query, UseGuards, Request, NotFoundException } from '@nestjs/common';
import { FeedbackService } from './feedback.service';
import { AttachPrivateReplayDto, BulkFeedbackIdsDto, CreateFeedbackDto, CreateSystemFeedbackDto, FeedbackFilterDto, UpdateFeedbackContentDto, UpdateFeedbackStatusDto, QueryFeedbackDto } from './dto';
import { JwtAuthGuard } from '../../shared/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../../shared/guards/optional-jwt-auth.guard';
import { Roles } from '../admin/guards/roles.decorator';
import { AdminGuard } from '../admin/guards/admin.guard';
import { InternalFeedbackGuard } from '../../shared/guards/internal-feedback.guard';

type FeedbackAdminRequest = {
    user?: {
        userId: string;
    };
};

@Controller('feedback')
export class FeedbackController {
    constructor(@Inject(FeedbackService) private readonly feedbackService: FeedbackService) { }

    /**
     * 创建反馈
     * 
     * 速率限制：
     * - 匿名用户：每 IP 每分钟最多 3 次请求
     * - 已登录用户：每用户每分钟最多 10 次请求
     * 
     * TODO: 添加 @nestjs/throttler 依赖后启用速率限制
     * @Throttle({ default: { limit: 3, ttl: 60000 } }) // 匿名用户限制
     */
    @UseGuards(OptionalJwtAuthGuard)
    @Post()
    async create(@Request() req: FeedbackAdminRequest, @Body() dto: CreateFeedbackDto) {
        // 如果用户已登录，使用用户 ID；否则使用 null（匿名反馈）
        const userId = req.user?.userId || null;
        return this.feedbackService.create(userId, dto);
    }
}

@UseGuards(InternalFeedbackGuard)
@Controller('internal/feedback')
export class FeedbackInternalController {
    constructor(@Inject(FeedbackService) private readonly feedbackService: FeedbackService) { }

    @Post('system')
    async createSystem(@Body() dto: CreateSystemFeedbackDto) {
        return this.feedbackService.createSystem(dto);
    }

    @Post(':id/private-replay')
    async attachPrivateReplay(@Param('id') id: string, @Body() dto: AttachPrivateReplayDto) {
        const attached = await this.feedbackService.attachPrivateReplay(id, dto);
        if (!attached) throw new NotFoundException('feedback capture target not found');
        return { attached: true };
    }
}

@Controller('admin-api/feedback')
export class FeedbackAdminController {
    constructor(@Inject(FeedbackService) private readonly feedbackService: FeedbackService) { }

    @UseGuards(OptionalJwtAuthGuard)
    @Get()
    async findAll(@Request() req: FeedbackAdminRequest, @Query() query: QueryFeedbackDto) {
        return this.feedbackService.findAll(req.user?.userId ?? null, query);
    }

    @Get('scope-capabilities')
    scopeCapabilities() { return { platformOnly: 1, publicPlayerFeedback: 1 }; }

    @UseGuards(OptionalJwtAuthGuard)
    @Get(':id')
    async findOne(@Request() req: FeedbackAdminRequest, @Param('id') id: string, @Query('externalPublic') scope?: string) {
        const item = await this.feedbackService.findOne(req.user?.userId ?? null, id, scope === 'false');
        if (!item) {
            throw new NotFoundException('feedback not found');
        }
        return scope === 'false' ? { ...item, gameScope: 'platform' } : item;
    }

    @UseGuards(JwtAuthGuard, AdminGuard)
    @Roles('admin')
    @Get(':id/private-replay')
    async findPrivateReplay(@Request() req: FeedbackAdminRequest, @Param('id') id: string) {
        const replay = await this.feedbackService.findPrivateReplay(req.user!.userId, id);
        if (!replay) throw new NotFoundException('feedback replay not found');
        return replay;
    }

    @UseGuards(JwtAuthGuard)
    @Patch(':id/content')
    async editContent(@Request() req: FeedbackAdminRequest, @Param('id') id: string, @Body() dto: UpdateFeedbackContentDto) {
        const updated = await this.feedbackService.editContent(req.user!.userId, id, dto.content);
        if (!updated) throw new NotFoundException('feedback not found');
        return updated;
    }

    @UseGuards(OptionalJwtAuthGuard)
    @Patch(':id/status')
    async updateStatus(@Request() req: FeedbackAdminRequest, @Param('id') id: string, @Body() dto: UpdateFeedbackStatusDto, @Query('externalPublic') scope?: string) {
        const updated = await this.feedbackService.updateStatus(req.user?.userId ?? null, id, dto, scope === 'false');
        if (!updated) {
            throw new NotFoundException('feedback not found');
        }
        return updated;
    }

    @UseGuards(JwtAuthGuard, AdminGuard)
    @Roles('admin', 'developer', 'user')
    @Delete(':id')
    async deleteOne(@Request() req: FeedbackAdminRequest, @Param('id') id: string) {
        const ok = await this.feedbackService.deleteOne(req.user!.userId, id);
        return { ok };
    }

    @UseGuards(JwtAuthGuard, AdminGuard)
    @Roles('admin', 'developer', 'user')
    @Post('bulk-delete')
    async bulkDelete(@Request() req: FeedbackAdminRequest, @Body() body: BulkFeedbackIdsDto) {
        return this.feedbackService.bulkDeleteByIds(req.user!.userId, body.ids || []);
    }

    @UseGuards(JwtAuthGuard, AdminGuard)
    @Roles('admin', 'developer', 'user')
    @Post('bulk-delete-by-filter')
    async bulkDeleteByFilter(@Request() req: FeedbackAdminRequest, @Body() body: FeedbackFilterDto) {
        return this.feedbackService.bulkDeleteByFilter(req.user!.userId, body);
    }
}
