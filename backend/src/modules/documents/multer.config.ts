import { MulterOptions } from '@nestjs/platform-express/multer/interfaces/multer-options.interface';
import { ConfigService } from '@nestjs/config';
import { BadRequestException } from '@nestjs/common';
import { memoryStorage } from 'multer';

export const multerConfig = (configService: ConfigService): MulterOptions => {
  const allowedTypes = configService.get<string[]>('storage.allowedMimeTypes') ?? [
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain',
    'image/jpeg',
    'image/png',
    'application/zip',
  ];

  const maxSize = configService.get<number>('storage.maxFileSize') ?? 50 * 1024 * 1024; // 50MB default

  return {
    limits: {
      fileSize: maxSize,
      files: 1,
    },
    fileFilter: (_req, file, callback) => {
      if (allowedTypes.includes(file.mimetype)) {
        callback(null, true);
      } else {
        callback(new BadRequestException('This type of file cannot be uploaded'), false);
      }
    },
    // In memory: DocumentsService encrypts the bytes before anything is stored.
    storage: memoryStorage(),
  };
};