import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Public, RequireSiteRole } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { ApiErrors } from '../common/error-response.dto';
import { PublicSettingsDto, UpdateProductNameDto } from './settings.dto';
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
    return { productName: await this.settings.getProductName() };
  }

  @Put('product-name')
  @RequireSiteRole('admin')
  @ApiOperation({ operationId: 'updateProductName', summary: 'Change the product name. Site admins only' })
  @ApiOkResponse({ type: PublicSettingsDto })
  @ApiErrors(400, 401, 403)
  async updateProductName(@Body() body: UpdateProductNameDto, @CurrentUser() user: AuthUser): Promise<PublicSettingsDto> {
    return { productName: await this.settings.setProductName(body.productName, user.id) };
  }
}
