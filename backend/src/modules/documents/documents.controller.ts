import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { IsString, IsOptional, IsNumber, Min, IsNotEmpty } from 'class-validator';
import { AuthenticatedUser } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { DocumentsService, UploadedFileData } from './documents.service';
import { ListDocumentsQueryDto, ShareDocumentDto, UploadDocumentDto } from './dto/document.dto';

export class PresignedUploadDto {
  @IsString()
  @IsNotEmpty()
  fileName: string;

  @IsString()
  @IsNotEmpty()
  mimeType: string;

  @IsNumber()
  @Min(1)
  maxSize: number;

  @IsString()
  @IsOptional()
  appointmentId?: string;
}

export class ConfirmUploadDto {
  @IsNumber()
  @Min(1)
  size: number;

  @IsString()
  @IsNotEmpty()
  checksum: string;
}

@ApiTags('documents')
@Controller('documents')
@UseGuards(RolesGuard)
@ApiBearerAuth()
export class DocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  @Post('upload')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload a document (encrypted at rest)' })
  upload(
    @Req() req: { user: AuthenticatedUser; ip?: string },
    @UploadedFile() file: UploadedFileData | undefined,
    @Body() body: UploadDocumentDto,
  ) {
    return this.documentsService.uploadDocument(req.user.id, file, body);
  }

  @Post('presigned-url')
  @ApiOperation({ summary: 'Get a presigned POST URL for direct-to-S3 upload' })
  getPresignedUrl(@Req() req: { user: AuthenticatedUser }, @Body() dto: PresignedUploadDto) {
    return this.documentsService.getPresignedUploadUrl(req.user.id, dto);
  }

  @Post(':id/confirm-upload')
  @ApiOperation({ summary: 'Confirm document upload completion' })
  confirmUpload(@Req() req: { user: AuthenticatedUser }, @Param('id') id: string, @Body() dto: ConfirmUploadDto) {
    return this.documentsService.confirmUpload(req.user.id, id, dto);
  }

  @Get()
  @ApiOperation({ summary: 'List my documents (owned + shared with me)' })
  list(@Req() req: { user: AuthenticatedUser }, @Query() query: ListDocumentsQueryDto) {
    return this.documentsService.listUserDocuments(req.user.id, query);
  }

  @Get('contacts')
  @ApiOperation({ summary: 'People I have an appointment with, to share a document with' })
  contacts(@Req() req: { user: AuthenticatedUser }) {
    return this.documentsService.listContacts(req.user.id);
  }

  @Get(':id/download')
  @ApiOperation({ summary: 'Download a document I own or was granted access to' })
  async download(
    @Req() req: { user: AuthenticatedUser; ip: string; headers: Record<string, string> },
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const { document, buffer } = await this.documentsService.downloadDocument(
      req.user.id,
      id,
      req.ip,
      req.headers['user-agent'],
    );
    res.setHeader('Content-Type', document.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(document.name)}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(buffer);
  }

  @Get(':id/download-url')
  @ApiOperation({ summary: 'Get a CDN signed URL for document download (faster, cacheable)' })
  async getDownloadUrl(
    @Req() req: { user: AuthenticatedUser },
    @Param('id') id: string,
  ) {
    const cdnUrl = await this.documentsService.getCdnDownloadUrl(req.user.id, id);
    if (!cdnUrl) {
      // Fallback: return the direct download endpoint
      return { url: `/documents/${id}/download`, expiresAt: null, cdn: false };
    }
    return { ...cdnUrl, cdn: true };
  }

  @Post(':id/share')
  @ApiOperation({ summary: 'Share a document with another user' })
  share(
    @Req() req: { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() dto: ShareDocumentDto,
  ) {
    return this.documentsService.shareDocument(req.user.id, id, dto);
  }

  @Delete(':id/share/:userId')
  @ApiOperation({ summary: 'Stop sharing my document with a person' })
  unshare(@Req() req: { user: AuthenticatedUser }, @Param('id') id: string, @Param('userId') userId: string) {
    return this.documentsService.unshareDocument(req.user.id, id, userId);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete (archive) my document' })
  remove(@Req() req: { user: AuthenticatedUser }, @Param('id') id: string) {
    return this.documentsService.deleteDocument(req.user.id, id);
  }
}