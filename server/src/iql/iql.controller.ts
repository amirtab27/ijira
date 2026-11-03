import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { ApiErrors } from '../common/error-response.dto';
import { IqlMetadataDto, IqlValueListDto, IqlValuesQueryDto, ValidateQueryDto, ValidationResultDto } from './iql.dto';
import { IqlService } from './iql.service';

@ApiTags('query')
@Controller('iql')
export class IqlController {
  constructor(private readonly iql: IqlService) {}

  @Get('metadata')
  @ApiOperation({ operationId: 'getQueryMetadata', summary: 'Fields, operators and functions the query language supports (SE-03)', description: 'The editor and the Columns popover read this, so a new custom field appears without a release.' })
  @ApiOkResponse({ type: IqlMetadataDto })
  @ApiErrors(401)
  metadata(): IqlMetadataDto {
    return this.iql.metadata();
  }

  @Post('validate')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'validateQuery',
    summary: 'Check query text as it is typed (SE-03)',
    description: 'Gives the line and column of the first syntax problem, an unknown field or a wrong operator, and lists values that do not exist where the caller can see ("Value \'Blocked\' doesn\'t exist for status."). Always 200; read `valid`.',
  })
  @ApiOkResponse({ type: ValidationResultDto })
  @ApiErrors(400, 401)
  validate(@Body() body: ValidateQueryDto, @CurrentUser() user: AuthUser): Promise<ValidationResultDto> {
    return this.iql.validate(body.query, user);
  }

  @Get('values')
  @ApiOperation({ operationId: 'suggestQueryValues', summary: 'Autocomplete values for a field: statuses, types, priorities, people, labels, versions, components, sprints, spaces', description: 'Up to 10, in the spaces the caller can see.' })
  @ApiOkResponse({ type: IqlValueListDto })
  @ApiErrors(400, 401)
  values(@Query() query: IqlValuesQueryDto, @CurrentUser() user: AuthUser): Promise<IqlValueListDto> {
    return this.iql.values(query.field, query.prefix ?? '', user);
  }
}
