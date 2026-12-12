export interface SignupConfirmationEmailPayload {
  email: string;
  fullName: string;
  companyName: string;
  planCode: string;
  confirmUrl: string;
}

export interface PasswordRecoveryEmailPayload {
  email: string;
  resetUrl: string;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Envía el correo de confirmación de nueva cuenta vía Resend REST API
 * usando el dominio verificado `vittkly.com`.
 */
export async function sendSignupConfirmationEmail(
  payload: SignupConfirmationEmailPayload,
): Promise<{ sent: boolean; error?: string }> {
  if (process.env.NODE_ENV === "development") {
    console.log(
      `[MAILER] Enlace de confirmación generado para ${payload.email} (${payload.companyName}): ${payload.confirmUrl}`,
    );
  }

  if (!process.env.RESEND_API_KEY) {
    return {
      sent: false,
      error: "RESEND_API_KEY no configurada en el servidor.",
    };
  }

  const fromEmail =
    process.env.RESEND_FROM_EMAIL || "Vittkly <notificaciones@vittkly.com>";
  const safeName = escapeHtml(payload.fullName || "Propietario");
  const safeCompany = escapeHtml(payload.companyName || "tu empresa");
  const safePlan = escapeHtml((payload.planCode || "crece").toUpperCase());

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [payload.email],
        subject: `Confirma tu cuenta y activa ${payload.companyName} en Vittkly`,
        html: `
          <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #0E2A3B; background: #FFFFFF; border: 1px solid #DDE7EC; border-radius: 16px;">
            <h2 style="color: #157AA8; margin-top: 0;">¡Bienvenido a Vittkly!</h2>
            <p>Hola <strong>${safeName}</strong>,</p>
            <p>Estás a un clic de activar tu cuenta como propietario de <strong>${safeCompany}</strong> con tus <strong>30 días de prueba gratis</strong> en el plan <strong>${safePlan}</strong>.</p>
            <div style="margin: 28px 0; text-align: center;">
              <a href="${payload.confirmUrl}" style="background-color: #157AA8; color: #FFFFFF; padding: 12px 28px; border-radius: 8px; text-decoration: none; font-weight: bold; display: inline-block;">
                Confirmar mi correo y activar cuenta
              </a>
            </div>
            <p style="font-size: 13px; color: #52626D; line-height: 1.5;">
              Si el botón no abre, copia y pega este enlace en tu navegador:<br/>
              <a href="${payload.confirmUrl}" style="color: #157AA8; word-break: break-all;">${payload.confirmUrl}</a>
            </p>
          </div>
        `,
      }),
    });

    if (!res.ok) {
      const errBody = await res.text();
      console.error("[Vittkly Auth Mailer] Error HTTP de Resend:", errBody);
      return {
        sent: false,
        error: "No se pudo despachar el correo con Resend.",
      };
    }

    return { sent: true };
  } catch (err) {
    console.error("[Vittkly Auth Mailer] Excepción enviando correo:", err);
    return {
      sent: false,
      error: err instanceof Error ? err.message : "Error enviando correo.",
    };
  }
}

/**
 * Envía el correo de recuperación de contraseña vía Resend REST API como respaldo
 * cuando el SMTP interno de Supabase falla.
 */
export async function sendPasswordRecoveryEmail(
  payload: PasswordRecoveryEmailPayload,
): Promise<{ sent: boolean }> {
  if (process.env.NODE_ENV === "development") {
    console.log(
      `[MAILER] Enlace de recuperación generado para ${payload.email}: ${payload.resetUrl}`,
    );
  }

  if (!process.env.RESEND_API_KEY) {
    return { sent: false };
  }

  const fromEmail =
    process.env.RESEND_FROM_EMAIL || "Vittkly <notificaciones@vittkly.com>";

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [payload.email],
        subject: "Restablece tu contraseña en Vittkly",
        html: `
          <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #0E2A3B; background: #FFFFFF; border: 1px solid #DDE7EC; border-radius: 16px;">
            <h2 style="color: #157AA8; margin-top: 0;">Recuperación de contraseña</h2>
            <p>Recibimos una solicitud para restablecer la contraseña de tu cuenta en Vittkly.</p>
            <div style="margin: 28px 0; text-align: center;">
              <a href="${payload.resetUrl}" style="background-color: #157AA8; color: #FFFFFF; padding: 12px 28px; border-radius: 8px; text-decoration: none; font-weight: bold; display: inline-block;">
                Crear nueva contraseña
              </a>
            </div>
            <p style="font-size: 13px; color: #52626D; line-height: 1.5;">
              Si no solicitaste este cambio, puedes ignorar este mensaje de forma segura.
            </p>
          </div>
        `,
      }),
    });
    return { sent: res.ok };
  } catch {
    return { sent: false };
  }
}
