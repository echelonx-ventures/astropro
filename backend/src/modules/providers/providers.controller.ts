import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { ProvidersService } from './providers.service';
import { ProviderType, ProviderStatus } from './enums/provider.enums';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@ApiTags('Admin - Providers')
@Controller('admin/providers')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN)
@ApiBearerAuth()
export class ProvidersController {
  constructor(private readonly providersService: ProvidersService) {}

  // ==================== PROVIDER DEFINITIONS ====================

  @Get('definitions')
  @ApiOperation({ summary: 'Get all available provider definitions' })
  @ApiResponse({ status: 200, description: 'List of all provider definitions' })
  @ApiQuery({ name: 'type', required: false, enum: ProviderType })
  async getDefinitions(@Query('type') type?: ProviderType) {
    if (type) {
      return this.providersService.getDefinitionsByType(type);
    }
    return this.providersService.getAllDefinitions();
  }

  @Get('definitions/:type/:subType')
  @ApiOperation({ summary: 'Get specific provider definition' })
  @ApiResponse({ status: 200, description: 'Provider definition details' })
  @ApiResponse({ status: 404, description: 'Definition not found' })
  async getDefinition(
    @Param('type') type: ProviderType,
    @Param('subType') subType: string
  ) {
    const definition = this.providersService.getDefinition(type, subType);
    if (!definition) {
      return { message: 'Definition not found' };
    }
    return definition;
  }

  // ==================== PROVIDER CRUD ====================

  @Post()
  @ApiOperation({ summary: 'Create a new provider configuration' })
  @ApiResponse({ status: 201, description: 'Provider created successfully' })
  @ApiResponse({ status: 400, description: 'Invalid input' })
  async createProvider(
    @Body() data: {
      tenantId?: string;
      type: ProviderType;
      subType: string;
      name: string;
      displayName: string;
      credentials: Record<string, any>;
      config?: Record<string, any>;
      isDefault?: boolean;
      priority?: number;
    },
    @CurrentUser() user: { id: string }
  ) {
    return this.providersService.createProvider({
      ...data,
      createdBy: user.id,
    });
  }

  @Get()
  @ApiOperation({ summary: 'List all provider configurations' })
  @ApiResponse({ status: 200, description: 'List of providers' })
  @ApiQuery({ name: 'tenantId', required: false })
  @ApiQuery({ name: 'type', required: false, enum: ProviderType })
  @ApiQuery({ name: 'status', required: false, enum: ProviderStatus })
  @ApiQuery({ name: 'isDefault', required: false, type: Boolean })
  async getProviders(
    @Query('tenantId') tenantId?: string,
    @Query('type') type?: ProviderType,
    @Query('status') status?: ProviderStatus,
    @Query('isDefault') isDefault?: boolean
  ) {
    return this.providersService.getProviders({ tenantId, type, status, isDefault });
  }

  @Get('default/:type')
  @ApiOperation({ summary: 'Get default provider for a type' })
  @ApiResponse({ status: 200, description: 'Default provider or null' })
  @ApiQuery({ name: 'tenantId', required: false })
  async getDefaultProvider(
    @Param('type') type: ProviderType,
    @Query('tenantId') tenantId?: string
  ) {
    return this.providersService.getDefaultProvider(type, tenantId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get provider by ID' })
  @ApiResponse({ status: 200, description: 'Provider details' })
  @ApiResponse({ status: 404, description: 'Provider not found' })
  async getProvider(@Param('id') id: string) {
    return this.providersService.getProvider(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update provider configuration' })
  @ApiResponse({ status: 200, description: 'Provider updated successfully' })
  @ApiResponse({ status: 404, description: 'Provider not found' })
  @ApiResponse({ status: 400, description: 'Invalid input' })
  async updateProvider(
    @Param('id') id: string,
    @Body() data: {
      displayName?: string;
      credentials?: Record<string, any>;
      config?: Record<string, any>;
      status?: ProviderStatus;
      isDefault?: boolean;
      priority?: number;
    },
    @CurrentUser() user: { id: string }
  ) {
    return this.providersService.updateProvider(id, {
      ...data,
      updatedBy: user.id,
    });
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete (deprecate) a provider' })
  @ApiResponse({ status: 204, description: 'Provider deprecated successfully' })
  @ApiResponse({ status: 404, description: 'Provider not found' })
  async deleteProvider(
    @Param('id') id: string,
    @CurrentUser() user: { id: string }
  ) {
    await this.providersService.deleteProvider(id, user.id);
  }

  @Delete(':id/hard')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Permanently delete a provider (SUPER_ADMIN only)' })
  @ApiResponse({ status: 204, description: 'Provider permanently deleted' })
  @ApiResponse({ status: 403, description: 'SUPER_ADMIN required' })
  @ApiResponse({ status: 404, description: 'Provider not found' })
  async hardDeleteProvider(@Param('id') id: string) {
    await this.providersService.hardDeleteProvider(id);
  }

  // ==================== PROVIDER TESTING ====================

  @Post(':id/test')
  @ApiOperation({ summary: 'Test provider configuration' })
  @ApiResponse({ status: 200, description: 'Test result' })
  @ApiResponse({ status: 404, description: 'Provider not found' })
  async testProvider(@Param('id') id: string) {
    return this.providersService.testProvider(id);
  }

  @Post('test-credentials')
  @ApiOperation({ summary: 'Test credentials without saving' })
  @ApiResponse({ status: 200, description: 'Test result' })
  @ApiResponse({ status: 400, description: 'Invalid provider type' })
  async testCredentials(
    @Body() data: {
      type: ProviderType;
      subType: string;
      credentials: Record<string, any>;
    }
  ) {
    return this.providersService.testProviderCredentials(
      data.type,
      data.subType,
      data.credentials
    );
  }

  // ==================== PROVIDER HEALTH ====================

  @Get(':id/health')
  @ApiOperation({ summary: 'Check provider health' })
  @ApiResponse({ status: 200, description: 'Health check result' })
  @ApiResponse({ status: 404, description: 'Provider not found' })
  async healthCheck(@Param('id') id: string) {
    return this.providersService.healthCheck(id);
  }

  @Get('health/all')
  @ApiOperation({ summary: 'Health check all active providers' })
  @ApiResponse({ status: 200, description: 'Health check results for all providers' })
  @ApiQuery({ name: 'tenantId', required: false })
  async healthCheckAll(@Query('tenantId') tenantId?: string) {
    return this.providersService.healthCheckAll(tenantId);
  }

  // ==================== PROVIDER MANAGEMENT ====================

  @Post(':id/initialize')
  @ApiOperation({ summary: 'Initialize/re-initialize provider instance' })
  @ApiResponse({ status: 200, description: 'Provider initialized' })
  @ApiResponse({ status: 404, description: 'Provider not found' })
  async initializeProvider(@Param('id') id: string) {
    await this.providersService.initializeProvider(id);
    return { success: true, message: 'Provider initialized' };
  }

  @Post(':id/shutdown')
  @ApiOperation({ summary: 'Shutdown provider instance' })
  @ApiResponse({ status: 200, description: 'Provider shutdown' })
  @ApiResponse({ status: 404, description: 'Provider not found' })
  async shutdownProvider(@Param('id') id: string) {
    await this.providersService.shutdownProvider(id);
    return { success: true, message: 'Provider shutdown' };
  }

  @Post(':id/set-default')
  @ApiOperation({ summary: 'Set provider as default for its type' })
  @ApiResponse({ status: 200, description: 'Provider set as default' })
  @ApiResponse({ status: 404, description: 'Provider not found' })
  async setDefault(
    @Param('id') id: string,
    @CurrentUser() user: { id: string }
  ) {
    const provider = await this.providersService.getProvider(id);
    await this.providersService.updateProvider(id, {
      isDefault: true,
      updatedBy: user.id,
    });
    return { success: true, message: `${provider.displayName} set as default ${provider.type} provider` };
  }

  // ==================== PROVIDER SELECTION ====================

  @Get('select/:type')
  @ApiOperation({ summary: 'Select best provider based on criteria' })
  @ApiResponse({ status: 200, description: 'Best matching provider' })
  @ApiQuery({ name: 'tenantId', required: false })
  @ApiQuery({ name: 'region', required: false })
  @ApiQuery({ name: 'currency', required: false })
  @ApiQuery({ name: 'features', required: false, type: [String] })
  async selectBestProvider(
    @Param('type') type: ProviderType,
    @Query('tenantId') tenantId?: string,
    @Query('region') region?: string,
    @Query('currency') currency?: string,
    @Query('features') features?: string[]
  ) {
    return this.providersService.selectBestProvider(type, {
      tenantId,
      region,
      currency,
      features,
    });
  }
}