import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { connect } from 'net';

/** Shorter than the request timeout, so that people get a clear answer. */
const SCAN_TIMEOUT_MS = 25_000;
const STATUS_TIMEOUT_MS = 3_000;
const CHUNK = 64 * 1024;
/** Definitions are updated daily; older than this means that updates fail. */
const MAX_DEFINITIONS_AGE_MS = 7 * 86_400_000;

export type ScanResult = { clean: true; scannedAt: Date | null } | { clean: false; virus: string };

/**
 * Checks files with ClamAV (clamd, over TCP). A file that could not be checked
 * is never called clean: the upload fails instead.
 */
@Injectable()
export class VirusScannerService {
  private readonly logger = new Logger(VirusScannerService.name);

  constructor(private config: ConfigService) {}

  get isConfigured(): boolean {
    return Boolean(this.config.get<string>('documents.scannerHost'));
  }

  /** scannedAt is null only in development without a scanner. */
  async scan(file: Buffer): Promise<ScanResult> {
    if (!this.isConfigured) {
      if (this.config.get<string>('app.nodeEnv') === 'production') {
        this.logger.error('CLAMAV_HOST is not set: files are refused because they cannot be scanned');
        throw this.unavailable();
      }
      this.logger.warn('CLAMAV_HOST is not set: file accepted WITHOUT a virus scan (development only)');
      return { clean: true, scannedAt: null };
    }

    let reply: string;
    try {
      reply = await this.ask('INSTREAM', SCAN_TIMEOUT_MS, file);
    } catch (error) {
      this.logger.error(`Virus scan failed: ${(error as Error).message}`);
      throw this.unavailable();
    }
    if (reply === 'stream: OK') return { clean: true, scannedAt: new Date() };
    const virus = /^stream: (.+) FOUND$/.exec(reply)?.[1];
    if (virus) return { clean: false, virus };
    this.logger.error(`Virus scan failed: ${reply || 'empty answer'}`);
    throw this.unavailable();
  }

  /** For the health check: does it answer, and are its definitions recent? */
  async status(): Promise<'ok' | 'outdated' | 'error'> {
    try {
      // "ClamAV 1.4.7/28217/Sun Dec 20 06:27:02 2026"
      const updated = Date.parse(`${(await this.ask('VERSION', STATUS_TIMEOUT_MS)).split('/')[2]} UTC`);
      return Date.now() - updated < MAX_DEFINITIONS_AGE_MS ? 'ok' : 'outdated';
    } catch {
      return 'error';
    }
  }

  private unavailable() {
    return new ServiceUnavailableException('The file could not be checked for viruses. Please try again in a few minutes.');
  }

  private ask(command: string, timeoutMs: number, file?: Buffer): Promise<string> {
    return new Promise((resolve, reject) => {
      const socket = connect({
        host: this.config.get<string>('documents.scannerHost'),
        port: this.config.get<number>('documents.scannerPort') ?? 3310,
      });
      const answer: Buffer[] = [];
      const finish = (error?: Error) => {
        clearTimeout(timer);
        socket.destroy();
        // The scanner may answer and hang up before it has read everything.
        const text = Buffer.concat(answer).toString();
        if (text.endsWith('\0')) resolve(text.slice(0, -1).trim());
        else reject(error ?? new Error('the scanner closed the connection'));
      };
      const timer = setTimeout(() => finish(new Error(`no answer within ${timeoutMs} ms`)), timeoutMs);

      socket.on('data', (data) => {
        answer.push(data);
        if (data.includes(0)) finish();
      });
      socket.on('error', finish);
      socket.on('close', () => finish());
      socket.on('connect', () => {
        socket.write(`z${command}\0`);
        if (!file) return;
        // Each piece is preceded by its length; a length of zero ends the file.
        const size = (length: number) => {
          const prefix = Buffer.alloc(4);
          prefix.writeUInt32BE(length);
          return prefix;
        };
        for (let at = 0; at < file.length; at += CHUNK) {
          const piece = file.subarray(at, at + CHUNK);
          socket.write(size(piece.length));
          socket.write(piece);
        }
        socket.write(size(0));
      });
    });
  }
}
