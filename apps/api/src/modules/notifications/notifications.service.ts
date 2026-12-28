import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as webpush from 'web-push';
import {
  PushSubscriptionInput,
} from '@sunnix/shared';
import { AuthUser } from '../../shared/auth/current-user.decorator';
import { PrismaService } from '../../shared/prisma/prisma.service';

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  urgent?: boolean;
}

@Injectable()
export class NotificationsService implements OnModuleInit {
  private readonly logger = new Logger(NotificationsService.name);
  private configured = false;
  private publicKey = '';

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  onModuleInit(): void {
    const pub = this.config.get<string>('VAPID_PUBLIC_KEY', '').trim();
    const priv = this.config.get<string>('VAPID_PRIVATE_KEY', '').trim();
    const subject = this.config.get<string>(
      'VAPID_SUBJECT',
      'mailto:soporte@sunnixgastro.com',
    );

    if (pub && priv) {
      webpush.setVapidDetails(subject, pub, priv);
      this.publicKey = pub;
      this.configured = true;
      this.logger.log('Web Push (VAPID) initialized');
    } else {
      this.logger.warn(
        'VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY missing — Web Push delivery disabled',
      );
    }
  }

  getPublicKey() {
    return {
      enabled: this.configured,
      publicKey: this.publicKey || null,
    };
  }

  async subscribe(user: AuthUser, input: PushSubscriptionInput) {
    return this.prisma.withTenant(user.organizationId, (tx) =>
      tx.pushSubscription.upsert({
        where: { endpoint: input.endpoint },
        update: {
          organizationId: user.organizationId,
          branchId: user.branchId,
          staffUserId: user.sub,
          p256dh: input.keys.p256dh,
          auth: input.keys.auth,
          userAgent: input.userAgent,
        },
        create: {
          organizationId: user.organizationId,
          branchId: user.branchId,
          staffUserId: user.sub,
          endpoint: input.endpoint,
          p256dh: input.keys.p256dh,
          auth: input.keys.auth,
          userAgent: input.userAgent,
        },
        select: {
          id: true,
          endpoint: true,
          staffUserId: true,
          createdAt: true,
        },
      }),
    );
  }

  async unsubscribe(user: AuthUser, endpoint: string) {
    await this.prisma.withTenant(user.organizationId, (tx) =>
      tx.pushSubscription.deleteMany({
        where: { endpoint, staffUserId: user.sub },
      }),
    );
    return { ok: true };
  }

  /**
   * Sends a Web Push notification to all active subscriptions of a staff user.
   * Never throws so real-time restaurant operations are never blocked by push failures.
   */
  async sendToUser(
    organizationId: string,
    staffUserId: string,
    payload: PushPayload,
  ): Promise<{ sent: number; failed: number }> {
    if (!this.configured) {
      return { sent: 0, failed: 0 };
    }

    try {
      const subscriptions = await this.prisma.withTenant(organizationId, (tx) =>
        tx.pushSubscription.findMany({
          where: { staffUserId },
        }),
      );

      if (subscriptions.length === 0) {
        return { sent: 0, failed: 0 };
      }

      const body = JSON.stringify({
        title: payload.title,
        body: payload.body,
        url: payload.url ?? '/waiter',
        tag: payload.tag ?? 'sunnix-alert',
        urgent: Boolean(payload.urgent),
      });

      let sent = 0;
      let failed = 0;

      await Promise.all(
        subscriptions.map(async (sub) => {
          try {
            await webpush.sendNotification(
              {
                endpoint: sub.endpoint,
                keys: { p256dh: sub.p256dh, auth: sub.auth },
              },
              body,
            );
            sent += 1;
          } catch (err: unknown) {
            failed += 1;
            const statusCode =
              typeof err === 'object' && err !== null && 'statusCode' in err
                ? (err as { statusCode?: number }).statusCode
                : undefined;
            // Remove expired/revoked subscriptions (404/410)
            if (statusCode === 404 || statusCode === 410) {
              await this.prisma.withTenant(organizationId, (tx) =>
                tx.pushSubscription.deleteMany({ where: { id: sub.id } }),
              );
            } else {
              this.logger.warn(
                `Failed to deliver Web Push to ${sub.id}: ${String(err)}`,
              );
            }
          }
        }),
      );

      return { sent, failed };
    } catch (err) {
      this.logger.warn(`sendToUser error: ${String(err)}`);
      return { sent: 0, failed: 0 };
    }
  }
}
