import { AddressInfo, createServer, Server, Socket } from 'net';
import { VirusScannerService } from './virus-scanner.service';

describe('VirusScannerService', () => {
  let server: Server | undefined;

  /** A stand-in for clamd that records what it gets and answers as told. */
  const clamd = async (answer: (received: Buffer, socket: Socket) => void) => {
    server = createServer((socket) => {
      let received: Buffer = Buffer.alloc(0);
      socket.on('error', () => undefined);
      socket.on('data', (data) => {
        received = Buffer.concat([received, data]);
        answer(received, socket);
      });
    });
    await new Promise<void>((ready) => server!.listen(0, '127.0.0.1', ready));
    return make({
      'documents.scannerHost': '127.0.0.1',
      'documents.scannerPort': (server.address() as AddressInfo).port,
    });
  };
  const make = (values: Record<string, unknown>) =>
    new VirusScannerService({ get: (key: string) => values[key] } as any);
  const atEnd = (reply: string) => (received: Buffer, socket: Socket) => {
    if (received.subarray(-4).equals(Buffer.alloc(4))) socket.end(reply);
  };

  afterEach(() => {
    server?.close();
    server = undefined;
  });

  it('sends the whole file and accepts a clean one', async () => {
    const file = Buffer.alloc(150_000, 'a');
    let got: Buffer = Buffer.alloc(0);
    const scanner = await clamd((received, socket) => {
      got = received;
      atEnd('stream: OK\0')(received, socket);
    });
    await expect(scanner.scan(file)).resolves.toEqual({ clean: true, scannedAt: expect.any(Date) });
    expect(got.subarray(0, 10).toString()).toBe('zINSTREAM\0');
    // Command, three pieces with their lengths, and the closing zero.
    expect(got.length).toBe(10 + 3 * 4 + file.length + 4);
  });

  it('names the virus', async () => {
    const scanner = await clamd(atEnd('stream: Eicar-Test-Signature FOUND\0'));
    await expect(scanner.scan(Buffer.from('x'))).resolves.toEqual({ clean: false, virus: 'Eicar-Test-Signature' });
  });

  it.each([
    ['reports an error', 'INSTREAM size limit exceeded. ERROR\0'],
    ['says nothing', ''],
    ['breaks off', 'stream: O'],
  ])('never calls a file clean when the scanner %s', async (_, reply) => {
    const scanner = await clamd(atEnd(reply));
    await expect(scanner.scan(Buffer.from('x'))).rejects.toThrow('could not be checked');
  });

  it('refuses files when the scanner is down, or missing in production', async () => {
    await expect(make({ 'documents.scannerHost': '127.0.0.1', 'documents.scannerPort': 1 }).scan(Buffer.from('x')))
      .rejects.toThrow('could not be checked');
    await expect(make({ 'app.nodeEnv': 'production' }).scan(Buffer.from('x'))).rejects.toThrow('could not be checked');
    await expect(make({ 'app.nodeEnv': 'development' }).scan(Buffer.from('x')))
      .resolves.toEqual({ clean: true, scannedAt: null });
  });

  it('reports old definitions', async () => {
    const version = (date: Date) => (_: Buffer, socket: Socket) => {
      const [day, , month] = date.toUTCString().replace(',', '').split(' ');
      socket.end(`ClamAV 1.4.7/1/${day} ${month} ${date.getUTCDate()} 06:00:00 ${date.getUTCFullYear()}\0`);
    };
    await expect((await clamd(version(new Date()))).status()).resolves.toBe('ok');
    server?.close();
    await expect((await clamd(version(new Date(Date.now() - 20 * 86_400_000)))).status()).resolves.toBe('outdated');
    await expect(make({ 'documents.scannerHost': '127.0.0.1', 'documents.scannerPort': 1 }).status()).resolves.toBe('error');
  });
});
