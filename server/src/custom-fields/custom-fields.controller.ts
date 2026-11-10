import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequireSiteRole } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { ApiErrors } from '../common/error-response.dto';
import { IdParamPipe } from '../common/id-param.pipe';
import { SpaceAccess } from '../spaces/space-access.service';
import { ContextListDto, CreateContextDto, CreateCustomFieldDto, CustomFieldDto, CustomFieldListDto, CustomFieldListQueryDto, CustomFieldLookupDto, SaveTypeFieldsDto, TypeFieldListDto, UpdateContextDto, UpdateCustomFieldDto } from './custom-fields.dto';
import { CustomFieldsService } from './custom-fields.service';

@ApiTags('custom-fields')
@Controller()
export class CustomFieldsController {
  constructor(
    private readonly fields: CustomFieldsService,
    private readonly access: SpaceAccess,
  ) {}

  @Get('custom-fields/lookup')
  @ApiOperation({ operationId: 'lookupCustomFields', summary: 'Id, name and type of the custom fields that apply in spaces you can see, for search columns, card layout and estimate pickers', description: 'Any signed-in person. Site admins get every field.' })
  @ApiOkResponse({ type: CustomFieldLookupDto })
  @ApiErrors(401)
  lookup(@CurrentUser() user: AuthUser): Promise<CustomFieldLookupDto> {
    return this.fields.lookup(user);
  }

  @Get('custom-fields')
  @RequireSiteRole('admin')
  @ApiOperation({ operationId: 'listCustomFields', summary: 'Custom fields with the spaces they apply to and how many items hold a value. Site admins only' })
  @ApiOkResponse({ type: CustomFieldListDto })
  @ApiErrors(400, 401, 403)
  list(@Query() query: CustomFieldListQueryDto): Promise<CustomFieldListDto> {
    return this.fields.list(query);
  }

  @Post('custom-fields')
  @RequireSiteRole('admin')
  @ApiOperation({ operationId: 'createCustomField', summary: 'Create a field of one of the 11 types (WI-03). Site admins only', description: '409 NAME_TAKEN. 400 when the name is a standard field or query keyword, or a select field has no options.' })
  @ApiCreatedResponse({ type: CustomFieldDto })
  @ApiErrors(400, 401, 403, 409)
  create(@Body() body: CreateCustomFieldDto, @CurrentUser() user: AuthUser): Promise<CustomFieldDto> {
    return this.fields.create(body, user.id);
  }

  @Get('custom-fields/:id')
  @RequireSiteRole('admin')
  @ApiOperation({ operationId: 'getCustomField', summary: 'One field with its options and how many items hold each. Site admins only' })
  @ApiOkResponse({ type: CustomFieldDto })
  @ApiErrors(401, 403, 404)
  get(@Param('id', IdParamPipe) id: number): Promise<CustomFieldDto> {
    return this.fields.get(id);
  }

  @Patch('custom-fields/:id')
  @RequireSiteRole('admin')
  @ApiOperation({ operationId: 'updateCustomField', summary: 'Rename, describe, and edit the options of a select field. The type cannot change. Site admins only', description: 'Options: send the whole ordered list; disable an option to retire it. 409 OPTION_IN_USE when a removed option is held by work items.' })
  @ApiOkResponse({ type: CustomFieldDto })
  @ApiErrors(400, 401, 403, 404, 409)
  update(@Param('id', IdParamPipe) id: number, @Body() body: UpdateCustomFieldDto, @CurrentUser() user: AuthUser): Promise<CustomFieldDto> {
    return this.fields.update(id, body, user.id);
  }

  @Delete('custom-fields/:id')
  @RequireSiteRole('admin')
  @HttpCode(204)
  @ApiOperation({ operationId: 'deleteCustomField', summary: 'Delete a field; its values stop appearing. Blocked while a board uses it as its estimate. Site admins only', description: '409 FIELD_IN_USE_AS_ESTIMATE with details.boards. Saved queries that name it show an error when run.' })
  @ApiNoContentResponse()
  @ApiErrors(401, 403, 404, 409)
  async remove(@Param('id', IdParamPipe) id: number, @CurrentUser() user: AuthUser): Promise<void> {
    await this.fields.remove(id, user.id);
  }

  @Get('custom-fields/:id/contexts')
  @RequireSiteRole('admin')
  @ApiOperation({ operationId: 'listCustomFieldContexts', summary: 'Where a field applies: space, work types and default. Site admins only' })
  @ApiOkResponse({ type: ContextListDto })
  @ApiErrors(401, 403, 404)
  contexts(@Param('id', IdParamPipe) id: number): Promise<ContextListDto> {
    return this.fields.contexts(id);
  }

  @Post('custom-fields/:id/contexts')
  @RequireSiteRole('admin')
  @ApiOperation({ operationId: 'addCustomFieldContext', summary: 'Make a field apply to a space, to all its work types or to some. Site admins only', description: 'Shows the field on those types. 409 CONTEXT_EXISTS when the space and type pair is covered already.' })
  @ApiCreatedResponse({ type: ContextListDto })
  @ApiErrors(400, 401, 403, 404, 409)
  addContext(@Param('id', IdParamPipe) id: number, @Body() body: CreateContextDto, @CurrentUser() user: AuthUser): Promise<ContextListDto> {
    return this.fields.addContext(id, body, user.id);
  }

  @Patch('custom-field-contexts/:id')
  @RequireSiteRole('admin')
  @ApiOperation({ operationId: 'updateCustomFieldContext', summary: 'Change the default value of a context. Site admins only' })
  @ApiOkResponse({ type: ContextListDto })
  @ApiErrors(400, 401, 403, 404)
  updateContext(@Param('id', IdParamPipe) id: number, @Body() body: UpdateContextDto, @CurrentUser() user: AuthUser): Promise<ContextListDto> {
    return this.fields.updateContext(id, body, user.id);
  }

  @Delete('custom-field-contexts/:id')
  @RequireSiteRole('admin')
  @HttpCode(204)
  @ApiOperation({ operationId: 'removeCustomFieldContext', summary: 'Stop a field applying there; its stored values are kept. Site admins only' })
  @ApiNoContentResponse()
  @ApiErrors(401, 403, 404)
  async removeContext(@Param('id', IdParamPipe) id: number, @CurrentUser() user: AuthUser): Promise<void> {
    await this.fields.removeContext(id, user.id);
  }

  @Get('spaces/:key/work-types/:typeId/custom-fields')
  @ApiOperation({ operationId: 'getWorkTypeCustomFields', summary: 'The custom fields that apply to a work type: shown, required, order, options and context default (Fields page, create dialog). Browse space' })
  @ApiOkResponse({ type: TypeFieldListDto })
  @ApiErrors(401, 403, 404)
  async typeFields(@Param('key') key: string, @Param('typeId', IdParamPipe) typeId: number, @CurrentUser() user: AuthUser): Promise<TypeFieldListDto> {
    const { space } = await this.access.browse(key.toUpperCase(), user);
    return this.fields.typeConfig(space.id, typeId);
  }

  @Put('spaces/:key/work-types/:typeId/custom-fields')
  @ApiOperation({ operationId: 'saveWorkTypeCustomFields', summary: 'Which custom fields a work type shows, which are required, and their order. Administer space', description: 'A required field is always shown; a checkbox cannot be required. Existing items keep their values and are only flagged.' })
  @ApiOkResponse({ type: TypeFieldListDto })
  @ApiErrors(400, 401, 403, 404, 409)
  async saveTypeFields(@Param('key') key: string, @Param('typeId', IdParamPipe) typeId: number, @Body() body: SaveTypeFieldsDto, @CurrentUser() user: AuthUser): Promise<TypeFieldListDto> {
    const { space } = await this.access.administer(key.toUpperCase(), user);
    return this.fields.saveTypeConfig(space.id, typeId, body, user.id);
  }
}
