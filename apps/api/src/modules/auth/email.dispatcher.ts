import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../../config/env';

export interface SendVerificationEmailInput {
  to: string;
  fullName: string;
  rawToken: string;
  expiresInHours: number;
}

export interface SendPasswordResetEmailInput {
  to: string;
  fullName: string;
  rawToken: string;
  expiresInMinutes: number;
}

export interface AuthEmailDispatcher {
  sendVerificationEmail(input: SendVerificationEmailInput): Promise<void>;
  sendPasswordResetEmail(input: SendPasswordResetEmailInput): Promise<void>;
}

export function buildVerificationUrl(webBaseUrl: string, rawToken: string): string {
  const base = webBaseUrl.replace(/\/+$/, '');
  return `${base}/verificar-email?token=${encodeURIComponent(rawToken)}`;
}

export function buildPasswordResetUrl(webBaseUrl: string, rawToken: string): string {
  const base = webBaseUrl.replace(/\/+$/, '');
  return `${base}/restablecer-contrasena?token=${encodeURIComponent(rawToken)}`;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface NodemailerDispatcherOptions {
  transporter?: Transporter;
  from?: string;
  webBaseUrl?: string;
}

export class NodemailerAuthEmailDispatcher implements AuthEmailDispatcher {
  private readonly transporter: Transporter;
  private readonly from: string;
  private readonly webBaseUrl: string;

  constructor(options: NodemailerDispatcherOptions = {}) {
    this.from = options.from ?? env.EMAIL_FROM;
    this.webBaseUrl = options.webBaseUrl ?? env.WEB_URL;
    this.transporter =
      options.transporter ??
      nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_SECURE,
        ...(env.SMTP_USER && env.SMTP_PASS
          ? {
              auth: {
                user: env.SMTP_USER,
                pass: env.SMTP_PASS,
              },
            }
          : {}),
      });
  }

  async sendVerificationEmail(input: SendVerificationEmailInput): Promise<void> {
    const verifyUrl = buildVerificationUrl(this.webBaseUrl, input.rawToken);
    const safeName = escapeHtml(input.fullName);

    const subject = 'Verificá tu cuenta en Canchi';
    const text = [
      `¡Hola ${input.fullName}!`,
      '',
      'Te damos la bienvenida a Canchi. Para activar tu cuenta, abrí el siguiente enlace:',
      verifyUrl,
      '',
      `Este enlace vence en ${input.expiresInHours} horas.`,
      'Si no creaste esta cuenta, podés ignorar este correo.',
    ].join('\n');

    const html = `<!DOCTYPE html>
<html lang="es-AR">
  <body style="margin:0;padding:24px;background-color:#F8FAFC;font-family:Inter,system-ui,sans-serif;color:#0F172A;">
    <div style="max-width:520px;margin:0 auto;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:12px;padding:32px;">
      <h1 style="margin:0 0 12px;font-size:22px;color:#0F172A;">¡Hola, ${safeName}!</h1>
      <p style="margin:0 0 20px;font-size:16px;line-height:1.5;color:#475569;">
        Te damos la bienvenida a <strong>Canchi</strong>. Confirmá tu correo electrónico para empezar a reservar canchas o gestionar tu complejo.
      </p>
      <p style="margin:0 0 24px;">
        <a href="${verifyUrl}" style="display:inline-block;background-color:#047857;color:#FFFFFF;text-decoration:none;font-weight:600;padding:14px 24px;border-radius:8px;">
          Verificar mi correo
        </a>
      </p>
      <p style="margin:0 0 8px;font-size:13px;color:#475569;">
        Este enlace vence en ${input.expiresInHours} horas. Si el botón no abre, copiá esta dirección en tu navegador:
      </p>
      <p style="margin:0;font-size:13px;word-break:break-all;color:#1D4ED8;">${verifyUrl}</p>
    </div>
  </body>
</html>`;

    await this.transporter.sendMail({
      from: this.from,
      to: input.to,
      subject,
      text,
      html,
    });
  }

  async sendPasswordResetEmail(input: SendPasswordResetEmailInput): Promise<void> {
    const resetUrl = buildPasswordResetUrl(this.webBaseUrl, input.rawToken);
    const safeName = escapeHtml(input.fullName);

    const subject = 'Restablecé tu contraseña en Canchi';
    const text = [
      `¡Hola ${input.fullName}!`,
      '',
      'Recibimos una solicitud para restablecer la contraseña de tu cuenta en Canchi.',
      'Abrí el siguiente enlace para crear una nueva contraseña:',
      resetUrl,
      '',
      `Este enlace es de un solo uso y vence en ${input.expiresInMinutes} minutos.`,
      'Si no solicitaste este cambio, podés ignorar este correo de forma segura.',
    ].join('\n');

    const html = `<!DOCTYPE html>
<html lang="es-AR">
  <body style="margin:0;padding:24px;background-color:#F8FAFC;font-family:Inter,system-ui,sans-serif;color:#0F172A;">
    <div style="max-width:520px;margin:0 auto;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:12px;padding:32px;">
      <h1 style="margin:0 0 12px;font-size:22px;color:#0F172A;">Restablecé tu contraseña</h1>
      <p style="margin:0 0 20px;font-size:16px;line-height:1.5;color:#475569;">
        Hola, <strong>${safeName}</strong>. Recibimos una solicitud para cambiar tu contraseña en <strong>Canchi</strong>.
      </p>
      <p style="margin:0 0 24px;">
        <a href="${resetUrl}" style="display:inline-block;background-color:#047857;color:#FFFFFF;text-decoration:none;font-weight:600;padding:14px 24px;border-radius:8px;">
          Crear nueva contraseña
        </a>
      </p>
      <p style="margin:0 0 8px;font-size:13px;color:#475569;">
        Este enlace es de un solo uso y vence en ${input.expiresInMinutes} minutos. Si no solicitaste este cambio, ignorá este correo.
      </p>
      <p style="margin:0;font-size:13px;word-break:break-all;color:#1D4ED8;">${resetUrl}</p>
    </div>
  </body>
</html>`;

    await this.transporter.sendMail({
      from: this.from,
      to: input.to,
      subject,
      text,
      html,
    });
  }
}

export class NoopAuthEmailDispatcher implements AuthEmailDispatcher {
  async sendVerificationEmail(_input: SendVerificationEmailInput): Promise<void> {
    // Intentional no-op used as default in isolated non-auth tests
  }

  async sendPasswordResetEmail(_input: SendPasswordResetEmailInput): Promise<void> {
    // Intentional no-op used as default in isolated non-auth tests
  }
}
