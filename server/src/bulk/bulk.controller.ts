import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiAcceptedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { ApiErrors } from '../common/error-response.dto';
import { IdParamPipe } from '../common/id-param.pipe';
import { BulkJobDto, BulkPreviewDto, BulkRequestDto } from './bulk.dto';
import { BulkService } from './bulk.service';

@ApiTags('bulk')
@Controller('bulk-edit')
export class BulkController {
  constructor(private readonly bulk: BulkService) {}

  @Post('preview')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'previewBulkEdit',
    summary: 'Step 3 of the bulk change wizard: what would change and what would be skipped, per item (WI-11)',
    description:
      'Permissions are checked for every item: skipped ones carry the reason ("No permission to edit", "Transition not allowed", "A required field is missing: …", "{name} isn\'t a member of {space}.", "Not in this sprint\'s space."). Select by `keys`, or by `query`/`filterId` for "Select all" (up to 1,000). 400 BULK_TOO_MANY over 1,000. Nothing is written.',
  })
  @ApiOkResponse({ type: BulkPreviewDto })
  @ApiErrors(400, 401, 404)
  preview(@Body() body: BulkRequestDto, @CurrentUser() user: AuthUser): Promise<BulkPreviewDto> {
    return this.bulk.preview(body, user);
  }

  @Post()
  @HttpCode(202)
  @ApiOperation({
    operationId: 'startBulkEdit',
    summary: 'Run a bulk change in the background (WI-11, P-56)',
    description:
      'Only status, assignee, sprint, labels, priority and delete (up to 1,000 work items). Returns at once with the job; follow it with GET /bulk-edit/jobs/{id} ("Updating {done} of {total}"); the dialog may be closed meanwhile. Each item is checked again when it is changed and is changed as the caller, so history, notifications and live updates behave as for a single edit. One running job per person: 409 BULK_BUSY.',
  })
  @ApiAcceptedResponse({ type: BulkJobDto })
  @ApiErrors(400, 401, 404, 409)
  start(@Body() body: BulkRequestDto, @CurrentUser() user: AuthUser): Promise<BulkJobDto> {
    return this.bulk.start(body, user);
  }

  @Get('jobs/:id')
  @ApiOperation({ operationId: 'getBulkEditJob', summary: 'Progress and, when finished, the per-item result list of a bulk change. Only its starter can read it' })
  @ApiOkResponse({ type: BulkJobDto })
  @ApiErrors(401, 404)
  job(@Param('id', IdParamPipe) id: number, @CurrentUser() user: AuthUser): Promise<BulkJobDto> {
    return this.bulk.get(id, user);
  }
}
