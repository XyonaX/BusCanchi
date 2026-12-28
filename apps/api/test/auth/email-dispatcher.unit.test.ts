import nodemailer from 'nodemailer';
import { describe, expect, it } from 'vitest';
import {
  buildVerificationUrl,
  NodemailerAuthEmailDispatcher,
} from '../../src/modules/auth/email.dispatcher';

describe('NodemailerAuthEmailDispatcher (unit)', () => {
  it('builds encoded verification URL and formats Spanish HTML + text email for Mailhog/SMTP', async () => {
    const transport = nodemailer.createTransport({ jsonTransport: true });
    const sentMessages: Array<{ message: string }> = [];

    const origSendMail = transport.sendMail.bind(transport);
    transport.sendMail = (async (mailOptions: Parameters<typeof origSendMail>[0]) => {
      const info = (await origSendMail(mailOptions)) as unknown as { message: string };
      sentMessages.push(info);
      return info;
    }) as typeof transport.sendMail;

    const dispatcher = new NodemailerAuthEmailDispatcher({
      transporter: transport,
      from: 'Canchi <no-reply@canchi.local>',
      webBaseUrl: 'http://localhost:3000',
    });

    const rawToken = 'a'.repeat(64);
    const expectedUrl = buildVerificationUrl('http://localhost:3000', rawToken);
    expect(expectedUrl).toBe(`http://localhost:3000/verificar-email?token=${rawToken}`);

    await dispatcher.sendVerificationEmail({
      to: 'martin.gomez@email.com',
      fullName: 'Martín Gómez',
      rawToken,
      expiresInHours: 24,
    });

    expect(sentMessages).toHaveLength(1);
    const payload = JSON.parse(sentMessages[0]!.message) as {
      from: { address: string };
      to: Array<{ address: string }>;
      subject: string;
      text: string;
      html: string;
    };

    expect(payload.from.address).toBe('no-reply@canchi.local');
    expect(payload.to[0]?.address).toBe('martin.gomez@email.com');
    expect(payload.subject).toContain('Verificá tu cuenta');
    expect(payload.text).toContain(expectedUrl);
    expect(payload.html).toContain(expectedUrl);
    expect(payload.html).toContain('Martín Gómez');
  });
});
