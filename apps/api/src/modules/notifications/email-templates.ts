import { formatArsFromCents, VenueStatus } from '@canchi/shared';

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function wrapLayout(title: string, bodyHtml: string): string {
  return `<!DOCTYPE html>
<html lang="es-AR">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(title)}</title>
  </head>
  <body style="margin:0;padding:24px;background-color:#F8FAFC;font-family:Inter,system-ui,-apple-system,sans-serif;color:#0F172A;">
    <div style="max-width:560px;margin:0 auto;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:16px;overflow:hidden;">
      <div style="background:#071A14;padding:20px 28px;">
        <span style="font-size:20px;font-weight:700;color:#BEF264;letter-spacing:-0.02em;">canchi.</span>
      </div>
      <div style="padding:28px;">
        ${bodyHtml}
      </div>
      <div style="padding:16px 28px;border-top:1px solid #E2E8F0;background:#F8FAFC;font-size:12px;color:#475569;">
        Este correo fue enviado automáticamente por Canchi. No respondas a esta dirección.
      </div>
    </div>
  </body>
</html>`;
}

export interface RenderedEmailTemplate {
  subject: string;
  text: string;
  html: string;
}

export interface VerificationEmailTemplateInput {
  fullName: string;
  verifyUrl: string;
  expiresInHours: number;
}

export function renderVerificationEmail(
  input: VerificationEmailTemplateInput,
): RenderedEmailTemplate {
  const safeName = escapeHtml(input.fullName);
  const safeUrl = escapeHtml(input.verifyUrl);
  const subject = 'Verificá tu cuenta en Canchi';

  const text = [
    `Hola ${input.fullName},`,
    '',
    'Te damos la bienvenida a Canchi. Confirmá tu correo electrónico abriendo este enlace:',
    input.verifyUrl,
    '',
    `Este enlace vence en ${input.expiresInHours} horas.`,
    'Si no creaste esta cuenta, podés ignorar este correo.',
  ].join('\n');

  const html = wrapLayout(
    subject,
    `<h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;color:#0F172A;">Hola, ${safeName}</h1>
    <p style="margin:0 0 20px;font-size:15px;line-height:1.5;color:#475569;">
      Confirmá tu dirección de correo para activar tu cuenta en <strong>Canchi</strong> y empezar a reservar canchas o administrar tu complejo.
    </p>
    <p style="margin:0 0 24px;">
      <a href="${safeUrl}" style="display:inline-block;background-color:#047857;color:#FFFFFF;text-decoration:none;font-weight:600;padding:14px 24px;border-radius:8px;">
        Verificar mi correo
      </a>
    </p>
    <p style="margin:0 0 8px;font-size:13px;color:#475569;">
      Este enlace vence en ${input.expiresInHours} horas. Si el botón no abre, copiá este enlace en tu navegador:
    </p>
    <p style="margin:0;font-size:13px;word-break:break-all;color:#1D4ED8;">${safeUrl}</p>`,
  );

  return { subject, text, html };
}

export interface PasswordResetEmailTemplateInput {
  fullName: string;
  resetUrl: string;
  expiresInMinutes: number;
}

export function renderPasswordResetEmail(
  input: PasswordResetEmailTemplateInput,
): RenderedEmailTemplate {
  const safeName = escapeHtml(input.fullName);
  const safeUrl = escapeHtml(input.resetUrl);
  const subject = 'Restablecé tu contraseña en Canchi';

  const text = [
    `Hola ${input.fullName},`,
    '',
    'Recibimos una solicitud para restablecer la contraseña de tu cuenta en Canchi.',
    'Abrí este enlace de un solo uso para definir una nueva contraseña:',
    input.resetUrl,
    '',
    `Este enlace vence en ${input.expiresInMinutes} minutos.`,
    'Si no pediste este cambio, podés ignorar este mensaje.',
  ].join('\n');

  const html = wrapLayout(
    subject,
    `<h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;color:#0F172A;">Restablecé tu contraseña</h1>
    <p style="margin:0 0 20px;font-size:15px;line-height:1.5;color:#475569;">
      Hola <strong>${safeName}</strong>, recibimos una solicitud para cambiar la contraseña de tu cuenta.
    </p>
    <p style="margin:0 0 24px;">
      <a href="${safeUrl}" style="display:inline-block;background-color:#047857;color:#FFFFFF;text-decoration:none;font-weight:600;padding:14px 24px;border-radius:8px;">
        Crear nueva contraseña
      </a>
    </p>
    <p style="margin:0 0 8px;font-size:13px;color:#475569;">
      Este enlace es de un solo uso y vence en ${input.expiresInMinutes} minutos:
    </p>
    <p style="margin:0;font-size:13px;word-break:break-all;color:#1D4ED8;">${safeUrl}</p>`,
  );

  return { subject, text, html };
}

export interface ClubModerationEmailTemplateInput {
  ownerFullName: string;
  venueName: string;
  status: VenueStatus;
  reason: string | null;
  dashboardUrl: string;
}

export function renderClubModerationEmail(
  input: ClubModerationEmailTemplateInput,
): RenderedEmailTemplate {
  const safeOwner = escapeHtml(input.ownerFullName);
  const safeUrl = escapeHtml(input.dashboardUrl);
  const isApproved = input.status === VenueStatus.APPROVED;
  const isSuspended = input.status === VenueStatus.SUSPENDED;

  const subject = isApproved
    ? `Tu complejo "${input.venueName}" fue aprobado en Canchi`
    : isSuspended
      ? `Tu complejo "${input.venueName}" fue suspendido en Canchi`
      : `Actualización sobre la solicitud de "${input.venueName}"`;

  const statusHeading = isApproved
    ? 'Tu complejo ya está publicado'
    : isSuspended
      ? 'Tu complejo fue suspendido temporalmente'
      : 'Necesitamos revisar tu solicitud';

  const statusCopy = isApproved
    ? `Aprobamos la sede "${input.venueName}". Ya aparece en las búsquedas públicas y podés recibir reservas online.`
    : isSuspended
      ? `La sede "${input.venueName}" fue suspendida y no aparecerá en búsquedas públicas hasta regularizar la situación.`
      : `No pudimos aprobar la sede "${input.venueName}" por el momento.`;

  const reasonBlockText = input.reason ? `\nMotivo: ${input.reason}\n` : '';
  const reasonBlockHtml = input.reason
    ? `<div style="margin:0 0 20px;padding:14px 16px;background:#FEF2F2;border:1px solid #FECACA;border-radius:8px;font-size:14px;color:#991B1B;">
        <strong>Motivo:</strong> ${escapeHtml(input.reason)}
      </div>`
    : '';

  const text = [
    `Hola ${input.ownerFullName},`,
    '',
    statusCopy,
    reasonBlockText,
    `Accedé a tu panel de gestión: ${input.dashboardUrl}`,
  ]
    .filter(Boolean)
    .join('\n');

  const html = wrapLayout(
    subject,
    `<h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;color:#0F172A;">${escapeHtml(statusHeading)}</h1>
    <p style="margin:0 0 16px;font-size:15px;line-height:1.5;color:#475569;">
      Hola <strong>${safeOwner}</strong>, ${escapeHtml(statusCopy)}
    </p>
    ${reasonBlockHtml}
    <p style="margin:0;">
      <a href="${safeUrl}" style="display:inline-block;background-color:#047857;color:#FFFFFF;text-decoration:none;font-weight:600;padding:14px 24px;border-radius:8px;">
        Ir al panel de gestión
      </a>
    </p>`,
  );

  return { subject, text, html };
}

export interface BookingConfirmationEmailTemplateInput {
  playerName: string;
  bookingCode: string;
  venueName: string;
  venueAddress: string;
  courtName: string;
  startsAtLabel: string;
  totalPriceCents: number;
  paidOnlineCents: number;
  remainingAtClubCents: number;
  receiptUrl: string;
}

export function renderBookingConfirmationEmail(
  input: BookingConfirmationEmailTemplateInput,
): RenderedEmailTemplate {
  const safePlayer = escapeHtml(input.playerName);
  const safeCode = escapeHtml(input.bookingCode);
  const safeVenue = escapeHtml(input.venueName);
  const safeAddress = escapeHtml(input.venueAddress);
  const safeCourt = escapeHtml(input.courtName);
  const safeStarts = escapeHtml(input.startsAtLabel);
  const safeUrl = escapeHtml(input.receiptUrl);

  const totalFormatted = formatArsFromCents(input.totalPriceCents);
  const paidFormatted = formatArsFromCents(input.paidOnlineCents);
  const remainingFormatted = formatArsFromCents(input.remainingAtClubCents);

  const subject = `Reserva confirmada (${input.bookingCode}) — ${input.venueName}`;

  const text = [
    `Hola ${input.playerName},`,
    '',
    `Tu reserva ${input.bookingCode} en ${input.venueName} está confirmada.`,
    `Cancha: ${input.courtName}`,
    `Horario: ${input.startsAtLabel}`,
    `Dirección: ${input.venueAddress}`,
    `Total: ${totalFormatted} | Pagado online: ${paidFormatted} | Saldo en sede: ${remainingFormatted}`,
    '',
    `Ver comprobante y QR: ${input.receiptUrl}`,
  ].join('\n');

  const html = wrapLayout(
    subject,
    `<h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;color:#0F172A;">Reserva confirmada</h1>
    <p style="margin:0 0 20px;font-size:15px;line-height:1.5;color:#475569;">
      Hola <strong>${safePlayer}</strong>, ya tenés tu turno asegurado en <strong>${safeVenue}</strong>.
    </p>
    <table style="width:100%;border-collapse:collapse;margin:0 0 20px;border:1px solid #E2E8F0;border-radius:8px;">
      <tr><td style="padding:10px 14px;border-bottom:1px solid #E2E8F0;color:#475569;font-size:14px;">Código</td><td style="padding:10px 14px;border-bottom:1px solid #E2E8F0;font-weight:600;text-align:right;font-variant-numeric:tabular-nums;">${safeCode}</td></tr>
      <tr><td style="padding:10px 14px;border-bottom:1px solid #E2E8F0;color:#475569;font-size:14px;">Cancha</td><td style="padding:10px 14px;border-bottom:1px solid #E2E8F0;font-weight:600;text-align:right;">${safeCourt}</td></tr>
      <tr><td style="padding:10px 14px;border-bottom:1px solid #E2E8F0;color:#475569;font-size:14px;">Horario</td><td style="padding:10px 14px;border-bottom:1px solid #E2E8F0;font-weight:600;text-align:right;font-variant-numeric:tabular-nums;">${safeStarts}</td></tr>
      <tr><td style="padding:10px 14px;border-bottom:1px solid #E2E8F0;color:#475569;font-size:14px;">Dirección</td><td style="padding:10px 14px;border-bottom:1px solid #E2E8F0;text-align:right;">${safeAddress}</td></tr>
      <tr><td style="padding:10px 14px;border-bottom:1px solid #E2E8F0;color:#475569;font-size:14px;">Pagado online</td><td style="padding:10px 14px;border-bottom:1px solid #E2E8F0;font-weight:600;color:#047857;text-align:right;font-variant-numeric:tabular-nums;">${escapeHtml(paidFormatted)}</td></tr>
      <tr><td style="padding:10px 14px;color:#475569;font-size:14px;">Saldo en sede</td><td style="padding:10px 14px;font-weight:600;text-align:right;font-variant-numeric:tabular-nums;">${escapeHtml(remainingFormatted)} (Total ${escapeHtml(totalFormatted)})</td></tr>
    </table>
    <p style="margin:0;">
      <a href="${safeUrl}" style="display:inline-block;background-color:#047857;color:#FFFFFF;text-decoration:none;font-weight:600;padding:14px 24px;border-radius:8px;">
        Ver comprobante y QR
      </a>
    </p>`,
  );

  return { subject, text, html };
}

export interface BookingCancellationEmailTemplateInput {
  recipientName: string;
  bookingCode: string;
  venueName: string;
  courtName: string;
  startsAtLabel: string;
  withinNoticeWindow: boolean;
  depositRetained: boolean;
  reason: string | null;
}

export function renderBookingCancellationEmail(
  input: BookingCancellationEmailTemplateInput,
): RenderedEmailTemplate {
  const safeRecipient = escapeHtml(input.recipientName);
  const safeCode = escapeHtml(input.bookingCode);
  const safeVenue = escapeHtml(input.venueName);
  const safeCourt = escapeHtml(input.courtName);
  const safeStarts = escapeHtml(input.startsAtLabel);
  const subject = `Reserva cancelada (${input.bookingCode}) — ${input.venueName}`;

  const policyNote = input.depositRetained
    ? 'La cancelación se realizó dentro del plazo de anticipación de la sede, por lo que aplica retención de seña según la política del complejo.'
    : 'El turno fue liberado sin retención de seña pendiente.';

  const reasonLine = input.reason ? `Motivo informado: ${input.reason}` : null;

  const text = [
    `Hola ${input.recipientName},`,
    '',
    `La reserva ${input.bookingCode} en ${input.venueName} (${input.courtName}, ${input.startsAtLabel}) fue cancelada.`,
    policyNote,
    ...(reasonLine ? [reasonLine] : []),
  ].join('\n');

  const html = wrapLayout(
    subject,
    `<h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;color:#0F172A;">Reserva cancelada</h1>
    <p style="margin:0 0 16px;font-size:15px;line-height:1.5;color:#475569;">
      Hola <strong>${safeRecipient}</strong>, confirmamos la cancelación de la reserva <strong>${safeCode}</strong> en <strong>${safeVenue}</strong> (${safeCourt}, ${safeStarts}).
    </p>
    <p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#0F172A;">
      ${escapeHtml(policyNote)}
    </p>
    ${
      reasonLine
        ? `<p style="margin:0;font-size:13px;color:#475569;"><strong>Motivo:</strong> ${escapeHtml(input.reason!)}</p>`
        : ''
    }`,
  );

  return { subject, text, html };
}

export interface BookingReminderEmailTemplateInput {
  playerName: string;
  bookingCode: string;
  venueName: string;
  venueAddress: string;
  courtName: string;
  startsAtLabel: string;
  remainingAtClubCents: number;
  ticketUrl: string;
}

export function renderBookingReminderEmail(
  input: BookingReminderEmailTemplateInput,
): RenderedEmailTemplate {
  const safePlayer = escapeHtml(input.playerName);
  const safeCode = escapeHtml(input.bookingCode);
  const safeVenue = escapeHtml(input.venueName);
  const safeAddress = escapeHtml(input.venueAddress);
  const safeCourt = escapeHtml(input.courtName);
  const safeStarts = escapeHtml(input.startsAtLabel);
  const safeUrl = escapeHtml(input.ticketUrl);
  const remainingFormatted = formatArsFromCents(input.remainingAtClubCents);

  const subject = `Recordatorio: tu turno en ${input.venueName} empieza en 2 hs (${input.bookingCode})`;

  const text = [
    `Hola ${input.playerName},`,
    '',
    `Te recordamos que tu turno ${input.bookingCode} en ${input.venueName} empieza en menos de 2 horas.`,
    `Cancha: ${input.courtName}`,
    `Horario: ${input.startsAtLabel}`,
    `Dirección: ${input.venueAddress}`,
    `Saldo pendiente en sede: ${remainingFormatted}`,
    '',
    `Ver tu ticket y QR: ${input.ticketUrl}`,
  ].join('\n');

  const html = wrapLayout(
    subject,
    `<h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;color:#0F172A;">¡Tu partido está por empezar!</h1>
    <p style="margin:0 0 20px;font-size:15px;line-height:1.5;color:#475569;">
      Hola <strong>${safePlayer}</strong>, te recordamos que en menos de 2 horas jugás en <strong>${safeVenue}</strong>.
    </p>
    <table style="width:100%;border-collapse:collapse;margin:0 0 20px;border:1px solid #E2E8F0;border-radius:8px;">
      <tr><td style="padding:10px 14px;border-bottom:1px solid #E2E8F0;color:#475569;font-size:14px;">Código</td><td style="padding:10px 14px;border-bottom:1px solid #E2E8F0;font-weight:600;text-align:right;font-variant-numeric:tabular-nums;">${safeCode}</td></tr>
      <tr><td style="padding:10px 14px;border-bottom:1px solid #E2E8F0;color:#475569;font-size:14px;">Cancha</td><td style="padding:10px 14px;border-bottom:1px solid #E2E8F0;font-weight:600;text-align:right;">${safeCourt}</td></tr>
      <tr><td style="padding:10px 14px;border-bottom:1px solid #E2E8F0;color:#475569;font-size:14px;">Horario</td><td style="padding:10px 14px;border-bottom:1px solid #E2E8F0;font-weight:600;text-align:right;font-variant-numeric:tabular-nums;">${safeStarts}</td></tr>
      <tr><td style="padding:10px 14px;border-bottom:1px solid #E2E8F0;color:#475569;font-size:14px;">Dirección</td><td style="padding:10px 14px;border-bottom:1px solid #E2E8F0;text-align:right;">${safeAddress}</td></tr>
      <tr><td style="padding:10px 14px;color:#475569;font-size:14px;">Saldo en sede</td><td style="padding:10px 14px;font-weight:600;color:#047857;text-align:right;font-variant-numeric:tabular-nums;">${escapeHtml(remainingFormatted)}</td></tr>
    </table>
    <p style="margin:0;">
      <a href="${safeUrl}" style="display:inline-block;background-color:#047857;color:#FFFFFF;text-decoration:none;font-weight:600;padding:14px 24px;border-radius:8px;">
        Ver ticket y QR
      </a>
    </p>`,
  );

  return { subject, text, html };
}
