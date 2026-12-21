import { Processor, WorkerHost, OnWorkerEvent } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { QueueService, DocumentProcessingJob } from '../queue.service';
import { DocumentsService } from '../../modules/documents/documents.service';

@Processor('document-processing')
@Injectable()
export class DocumentProcessor extends WorkerHost {
  private readonly logger = new Logger(DocumentProcessor.name);

  constructor(
    private documentsService: DocumentsService,
  ) {
    super();
  }

  async process(job: Job<DocumentProcessingJob>): Promise<void> {
    const { documentId, action, filePath, mimeType } = job.data;

    this.logger.log(`Processing document ${documentId}: ${action}`);

    try {
      switch (action) {
        case 'encrypt':
          await this.encryptDocument(documentId, filePath);
          break;
        case 'decrypt':
          await this.decryptDocument(documentId, filePath);
          break;
        case 'generate-thumbnail':
          await this.generateThumbnail(documentId, filePath, mimeType);
          break;
        case 'ocr':
          await this.processOCR(documentId, filePath, mimeType);
          break;
        case 'virus-scan':
          await this.virusScan(documentId, filePath);
          break;
        default:
          this.logger.warn(`Unknown document action: ${action}`);
      }

      await this.documentsService.updateProcessingStatus(documentId, action, 'completed');
      this.logger.log(`Document ${documentId} processing completed: ${action}`);
    } catch (error) {
      this.logger.error(`Document ${documentId} processing failed: ${action}`, error);
      await this.documentsService.updateProcessingStatus(documentId, action, 'failed', error.message);
      throw error;
    }
  }

  private async encryptDocument(documentId: string, filePath: string): Promise<void> {
    this.logger.log(`Encrypting document ${documentId} at ${filePath}`);

    // Note: Document encryption is handled at upload time in DocumentsService
    // This processor just marks the document as processed
    await this.documentsService.update(documentId, {
      metadata: {
        processing: {
          action: 'encrypt',
          status: 'completed',
          processedAt: new Date().toISOString(),
        },
      } as any,
    });
  }

  private async decryptDocument(documentId: string, filePath: string): Promise<void> {
    this.logger.log(`Decrypting document ${documentId} at ${filePath}`);

    // Note: Document decryption is handled at download time in DocumentsService
    await this.documentsService.update(documentId, {
      metadata: {
        processing: {
          action: 'decrypt',
          status: 'completed',
          processedAt: new Date().toISOString(),
        },
      } as any,
    });
  }

  private async generateThumbnail(documentId: string, filePath: string, mimeType: string): Promise<void> {
    this.logger.log(`Generating thumbnail for document ${documentId}`);

    if (!mimeType.startsWith('image/') && mimeType !== 'application/pdf') {
      this.logger.warn(`Thumbnail generation not supported for ${mimeType}`);
      return;
    }

    // For images: use sharp to resize
    // For PDFs: use pdf-poppler or similar to extract first page

    // const thumbnailPath = await this.createThumbnail(filePath, mimeType);
    // await this.documentsService.update(documentId, { thumbnailPath });
  }

  private async processOCR(documentId: string, filePath: string, mimeType: string): Promise<void> {
    this.logger.log(`Processing OCR for document ${documentId}`);

    if (!['application/pdf', 'image/png', 'image/jpeg'].includes(mimeType)) {
      this.logger.warn(`OCR not supported for ${mimeType}`);
      return;
    }

    // Use Tesseract.js or cloud OCR service (AWS Textract, Google Vision)
    // const extractedText = await this.ocrService.extractText(filePath, mimeType);
    // await this.documentsService.update(documentId, { ocrText: extractedText });
  }

  private async virusScan(documentId: string, filePath: string): Promise<void> {
    // No scanner (ClamAV, cloud AV) is integrated yet. Do NOT set
    // virusScanned=true here: that flag must only mean a scan actually ran
    // and found the file clean. Integrate a scanner, then set it on success.
    this.logger.warn(`No virus scanner configured; document ${documentId} left unscanned`);
  }

  @OnWorkerEvent('completed')
  onCompleted(job: Job<DocumentProcessingJob>) {
    this.logger.debug(`Document processing completed for ${job.data.documentId} (${job.data.action})`);
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job<DocumentProcessingJob>, error: Error) {
    this.logger.error(`Document processing failed for ${job.data.documentId} (${job.data.action})`, error);
  }
}