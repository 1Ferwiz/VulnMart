import { Injectable } from '@nestjs/common';
import nodemailer from 'nodemailer';

@Injectable()
export class ResetMailService {
  private readonly transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST ?? '127.0.0.1',
    port: Number(process.env.SMTP_PORT ?? 1025),
    secure: process.env.SMTP_SECURE === 'true',
    requireTLS: process.env.SMTP_REQUIRE_TLS === 'true',
    connectionTimeout: 5_000,
    greetingTimeout: 5_000,
    socketTimeout: 10_000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });

  async send(recipient: string, resetUrl: string): Promise<void> {
    await this.transporter.sendMail({
      from: process.env.MAIL_FROM ?? 'VulnMart <accounts@vulnmart.test>',
      to: [{ name: '', address: recipient }],
      subject: 'Reset your VulnMart password',
      text: `Open this link within 30 minutes to reset your password:\n\n${resetUrl}\n\nIf you did not request a reset, ignore this message.`,
    });
  }
}
