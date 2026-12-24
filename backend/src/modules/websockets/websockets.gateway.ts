import { runInTenant } from '../../database/tenant-scope';
import { TenantSites } from '../../database/tenant-sites.service';
import { Logger, OnApplicationBootstrap } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { OnGatewayInit, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import type { Namespace, Socket } from 'socket.io';
import { PrismaService } from '../../database/prisma.service';
import { RedisService } from '../../redis/redis.service';
import { REALTIME_CHANNEL } from '../notifications/notifications.service';

const ALLOWED_ORIGINS = (process.env.CORS_ORIGINS || 'http://localhost:3000')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

export const isSameHost = (origin: string, host = '') => URL.canParse(origin) && new URL(origin).host === host.toLowerCase();

/**
 * Sends new notifications to the pages a user has open (socket.io).
 *
 * The worker creates most notifications, but only API processes hold
 * connections. So each new one is published on Redis, and every API process
 * passes it on to the connections it holds. That also works with several API
 * processes, as long as the load balancer keeps a client on one of them.
 */
@WebSocketGateway({
  namespace: '/realtime',
  cors: (req: { headers: Record<string, string | undefined> }, cb: (err: Error | null, options?: object) => void) => {
    // Every tenant's page connects to its own address; other pages have to be on the list.
    const { origin, host } = req.headers;
    if (!origin || isSameHost(origin, host) || ALLOWED_ORIGINS.includes(origin)) return cb(null, { origin: true, credentials: true });
    cb(new Error('Origin not allowed by CORS'));
  },
})
export class WebsocketsGateway implements OnGatewayInit, OnApplicationBootstrap {
  private readonly logger = new Logger(WebsocketsGateway.name);

  @WebSocketServer()
  private server?: Namespace;

  constructor(
    private jwtService: JwtService,
    private prisma: PrismaService,
    private redis: RedisService,
    private sites: TenantSites,
  ) {}

  afterInit(server: Namespace) {
    server.use((socket, next) => {
      this.authenticate(socket).then(
        () => next(),
        () => next(new Error('Unauthorized')),
      );
    });
  }

  onApplicationBootstrap() {
    // Not awaited: the app also starts, and serves everything else, while Redis is away.
    this.redis
      .subscribe(REALTIME_CHANNEL, (message) => this.deliver(message))
      .catch((error: Error) => this.logger.error(`Live notifications are off: ${error.message}`));
  }

  private deliver(message: string) {
    const { userId, notification } = JSON.parse(message);
    this.server?.to(`user:${userId}`).emit('notification', notification);
  }

  /** The same checks as JwtAuthGuard. The connection ends with the token, so that they run again. */
  private async authenticate(socket: Socket): Promise<void> {
    const { cookie = '', authorization = '' } = socket.handshake.headers;
    const token = /(?:^|;\s*)access_token=([^;]+)/.exec(cookie)?.[1] ?? authorization.replace('Bearer ', '');
    const { sub, jti, exp } = await this.jwtService.verifyAsync<{ sub: string; jti: string; exp: number }>(
      decodeURIComponent(token),
    );
    if (await this.redis.get(`blacklist:token:${jti}`)) throw new Error('Token has been revoked');
    const scope = await this.sites.find(socket.handshake.headers.host ?? '');
    const user = await runInTenant(scope, () => this.prisma.user.findUnique({ where: { id: sub }, select: { status: true } }));
    if (user?.status !== 'ACTIVE') throw new Error('Account is not active');

    await socket.join(`user:${sub}`);
    const expiry = setTimeout(() => socket.disconnect(true), exp * 1000 - Date.now());
    socket.on('disconnect', () => clearTimeout(expiry));
  }
}
