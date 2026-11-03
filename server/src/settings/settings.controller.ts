import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Public, RequireSiteRole } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { ApiErrors } from '../common/error-response.dto';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '../auth/password';
import { ProductNameDto, PublicSettingsDto, TimeSettingsDto, TimeSettingsInfoDto, UpdateProductNameDto } from './settings.dto';
import { SettingsService } from './settings.service';

@ApiTags('settings')
@Controller('settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get('public')
  @Public()
  @ApiOperation({ operationId: 'getPublicSettings', summary: 'Settings the sign-in page needs before anyone is signed in' })
  @ApiOkResponse({ type: PublicSettingsDto })
  async getPublic(): Promise<PublicSettingsDto> {
    return { productName: await this.settings.getProductName(), passwordMinLength: PASSWORD_MIN_LENGTH, passwordMaxLength: PASSWORD_MAX_LENGTH };
  }

  @Put('product-name')
  @RequireSiteRole('admin')
  @ApiOperation({ operationId: 'updateProductName', summary: 'Change the product name. Site admins only' })
  @ApiOkResponse({ type: ProductNameDto })
  @ApiErrors(400, 401, 403)
  async updateProductName(@Body() body: UpdateProductNameDto, @CurrentUser() user: AuthUser): Promise<ProductNameDto> {
    return { productName: await this.settings.setProductName(body.productName, user.id) };
  }

  @Get('time-tracking')
  @ApiOperation({ operationId: 'getTimeSettings', summary: 'Hours per day and days per week: how "1d" and "1w" are read and shown (TT-01). Any signed-in user' })
  @ApiOkResponse({ type: TimeSettingsInfoDto })
  @ApiErrors(401)
  async getTime(): Promise<TimeSettingsInfoDto> {
    return { ...(await this.settings.getTimeSettings()), hasStoredTime: await this.settings.hasStoredTime() };
  }

  @Put('time-tracking')
  @RequireSiteRole('admin')
  @ApiOperation({ operationId: 'updateTimeSettings', summary: 'Change the time settings. Site admins only. Stored minutes do not change' })
  @ApiOkResponse({ type: TimeSettingsDto })
  @ApiErrors(400, 401, 403)
  async setTime(@Body() body: TimeSettingsDto, @CurrentUser() user: AuthUser): Promise<TimeSettingsDto> {
    return this.settings.setTimeSettings({ hoursPerDay: body.hoursPerDay, daysPerWeek: body.daysPerWeek }, user.id);
  }
}
