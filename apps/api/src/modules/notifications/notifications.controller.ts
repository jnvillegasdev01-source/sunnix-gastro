import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  pushSubscriptionSchema,
  pushUnsubscribeSchema,
} from '@sunnix/shared';
import { AuthUser, CurrentUser } from '../../shared/auth/current-user.decorator';
import { JwtAuthGuard } from '../../shared/auth/jwt-auth.guard';
import { NotificationsService } from './notifications.service';

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get('vapid-public-key')
  getVapidPublicKey() {
    return this.notifications.getPublicKey();
  }

  @Post('subscribe')
  @UseGuards(JwtAuthGuard)
  subscribe(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    const parsed = pushSubscriptionSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    return this.notifications.subscribe(user, parsed.data);
  }

  @Post('unsubscribe')
  @UseGuards(JwtAuthGuard)
  unsubscribe(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    const parsed = pushUnsubscribeSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    return this.notifications.unsubscribe(user, parsed.data.endpoint);
  }

  @Post('test')
  @UseGuards(JwtAuthGuard)
  sendTest(@CurrentUser() user: AuthUser) {
    return this.notifications.sendToUser(user.organizationId, user.sub, {
      title: 'Sunnix Gastro · Prueba de alerta',
      body: `Las notificaciones push están activas para ${user.fullName}.`,
      url: user.role === 'WAITER' ? '/waiter' : '/supervisor',
      tag: 'sunnix-test',
    });
  }
}
