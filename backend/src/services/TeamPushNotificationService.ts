import { sendNotification, setVapidDetails } from "web-push";
import type { PushSubscription as WebPushSubscription, SendResult } from "web-push";
import { AppError } from "../domain/errors.js";
import type { ServiceOrder } from "../domain/operations.js";
import type { ApplicationRepository } from "../repositories/ApplicationRepository.js";

type VapidConfig = {
  publicKey?: string;
  privateKey?: string;
  subject?: string;
};
type PushRepository = Pick<
  ApplicationRepository,
  "listTeamPushSubscriptions" | "deleteTeamPushSubscription"
>;
type PushSender = (
  subscription: WebPushSubscription,
  payload?: string | Buffer | null,
) => Promise<SendResult>;

export class TeamPushNotificationService {
  private readonly publicKey?: string;

  constructor(
    private readonly repository: PushRepository,
    config: VapidConfig,
    private readonly sendPush: PushSender = sendNotification,
  ) {
    if (config.publicKey && config.privateKey && config.subject) {
      setVapidDetails(config.subject, config.publicKey, config.privateKey);
      this.publicKey = config.publicKey;
    }
  }

  getPublicKey() {
    if (!this.publicKey) {
      throw new AppError(
        503,
        "PUSH_NOT_CONFIGURED",
        "As notificações ainda não estão configuradas no servidor.",
      );
    }
    return this.publicKey;
  }

  async notifyAssignedEmployees(
    companyId: string,
    order: Pick<ServiceOrder, "id" | "number">,
    employeeIds: string[],
  ) {
    if (employeeIds.length === 0) return;
    const subscriptions = await this.repository.listTeamPushSubscriptions(companyId, employeeIds);
    if (subscriptions.length === 0) return;
    if (!this.publicKey) {
      throw new AppError(503, "PUSH_NOT_CONFIGURED", "As notificações ainda não estão configuradas no servidor.");
    }

    const payload = JSON.stringify({
      title: "Nova ordem de serviço",
      body: `A OS ${order.number} foi atribuída a você.`,
      url: `/equipe?orderId=${encodeURIComponent(order.id)}`,
    });
    await Promise.all(subscriptions.map(async (subscription) => {
      try {
        await this.sendPush({
          endpoint: subscription.endpoint,
          keys: { p256dh: subscription.p256dh, auth: subscription.auth },
        }, payload);
      } catch (error) {
        const statusCode = getPushStatusCode(error);
        if (statusCode === 404 || statusCode === 410) {
          await this.repository.deleteTeamPushSubscription(
            companyId,
            subscription.employeeId,
            subscription.endpoint,
          );
          return;
        }
        console.error(
          `Falha ao enviar notificação push da OS ${order.number} para um funcionário (HTTP ${statusCode ?? "indisponível"}).`,
        );
      }
    }));
  }
}

function getPushStatusCode(error: unknown) {
  if (
    typeof error === "object" &&
    error !== null &&
    "statusCode" in error &&
    typeof error.statusCode === "number"
  ) {
    return error.statusCode;
  }
  return undefined;
}
