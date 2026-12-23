import { BadRequestException, Injectable } from '@nestjs/common';
import { KycStatus } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { DocumentsService, UploadedFileData } from '../documents/documents.service';
import { IdentityDocumentDto } from './dto/consultant-profile.dto';

/** Accepted types, with the first bytes that every such file has. */
const ACCEPTED: Record<string, string> = {
  'application/pdf': '255044462d', // %PDF-
  'image/jpeg': 'ffd8ff',
  'image/png': '89504e470d0a1a0a',
};

/** Identity papers and licences that applicants send in for verification. */
@Injectable()
export class KycService {
  constructor(
    private prisma: PrismaService,
    private documents: DocumentsService,
  ) {}

  async submit(userId: string, file: UploadedFileData | undefined, dto: IdentityDocumentDto) {
    if (!file) throw new BadRequestException('Choose a file to upload');
    // The type is only what the sender claims, and reviewers open these files.
    const start = ACCEPTED[file.mimetype];
    if (!start || !file.buffer.toString('hex', 0, start.length / 2).startsWith(start)) {
      throw new BadRequestException('The file must be a PDF, JPG or PNG');
    }

    const document = await this.documents.uploadDocument(userId, file, { name: file.originalname });
    // documentFrontUrl holds the id of the stored, encrypted document:
    // identity papers never get a public address.
    const data = { documentNumber: dto.documentNumber.trim(), documentFrontUrl: document.id };

    const waiting = await this.prisma.kycRecord.findFirst({
      where: { userId, documentType: dto.documentType, status: KycStatus.PENDING },
    });
    if (waiting) {
      await this.prisma.kycRecord.update({ where: { id: waiting.id }, data });
      await this.documents.deleteDocument(userId, waiting.documentFrontUrl);
    } else {
      await this.prisma.kycRecord.create({ data: { ...data, userId, documentType: dto.documentType } });
    }
    return this.listForUser(userId);
  }

  listForUser(userId: string) {
    return this.prisma.kycRecord.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      select: { id: true, documentType: true, status: true, reviewNotes: true, createdAt: true },
    });
  }
}
