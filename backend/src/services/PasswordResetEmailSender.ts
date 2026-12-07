import { AppError } from "../domain/errors.js";

export interface PasswordResetEmailSender {
  assertConfigured(): void;
  buildResetUrl(token: string): string;
  sendPasswordResetEmail(recipient: string, resetUrl: string): Promise<void>;
}

export class ResendPasswordResetEmailSender
  implements PasswordResetEmailSender
{
  constructor(
    private readonly apiKey: string | undefined,
    private readonly fromEmail: string | undefined,
    private readonly appBaseUrl: string | undefined,
  ) {}

  assertConfigured() {
    if (!this.apiKey || !this.fromEmail || !this.appBaseUrl) {
      throw new AppError(
        503,
        "PASSWORD_RESET_EMAIL_UNAVAILABLE",
        "A recuperação de senha está temporariamente indisponível.",
      );
    }
  }

  buildResetUrl(token: string) {
    this.assertConfigured();
    const url = new URL("/reset-password", this.appBaseUrl);
    url.searchParams.set("token", token);
    return url.toString();
  }

  async sendPasswordResetEmail(recipient: string, resetUrl: string) {
    this.assertConfigured();
    const safeResetUrl = escapeHtml(resetUrl);
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: this.fromEmail,
        to: [recipient],
        subject: "Redefinição de senha | NEXVG HUB",
        text: [
          "Recebemos uma solicitação para redefinir sua senha do NEXVG HUB.",
          `Use este link em até 30 minutos: ${resetUrl}`,
          "Se você não solicitou a redefinição, ignore este e-mail.",
        ].join("\n\n"),
        html: [
          "<p>Recebemos uma solicitação para redefinir sua senha do NEXVG HUB.</p>",
          `<p><a href="${safeResetUrl}">Criar nova senha</a></p>`,
          "<p>O link expira em 30 minutos. Se você não solicitou a redefinição, ignore este e-mail.</p>",
        ].join(""),
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      throw new Error(`O Resend respondeu com o status ${response.status}.`);
    }
  }
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
