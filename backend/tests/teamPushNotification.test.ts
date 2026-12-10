import { randomUUID } from "node:crypto";
import { generateVAPIDKeys } from "web-push";
import { describe, expect, it, vi } from "vitest";
import type { PushSubscription as WebPushSubscription, SendResult } from "web-push";
import type { TeamPushSubscription } from "../src/domain/team.js";
import { TeamPushNotificationService } from "../src/services/TeamPushNotificationService.js";

const companyId = randomUUID();
const employeeId = randomUUID();
const subscription: TeamPushSubscription = {
  companyId,
  employeeId,
  endpoint: "https://fcm.googleapis.com/fcm/send/subscription",
  p256dh: "employee-public-key",
  auth: "employee-auth",
  createdAt: "2026-12-10T12:00:00.000Z",
};

function createService(
  sendPush: (subscription: WebPushSubscription, payload?: string | Buffer | null) => Promise<SendResult>,
) {
  const repository = {
    listTeamPushSubscriptions: vi.fn(async (_companyId: string, employeeIds: string[]) =>
      employeeIds.includes(employeeId) ? [subscription] : [],
    ),
    deleteTeamPushSubscription: vi.fn(async () => {}),
  };
  const vapidKeys = generateVAPIDKeys();
  return {
    repository,
    service: new TeamPushNotificationService(repository, {
      ...vapidKeys,
      subject: "mailto:notifications@example.test",
    }, sendPush),
  };
}

describe("team push notifications", () => {
  it("sends a new-order notification only to the assigned employee's subscription", async () => {
    const sent: string[] = [];
    const { repository, service } = createService(async (_subscription, payload) => {
      sent.push(String(payload));
      return { statusCode: 201, body: "", headers: {} };
    });

    await service.notifyAssignedEmployees(companyId, { id: "order-id", number: "OS-0042" }, [employeeId]);

    expect(repository.listTeamPushSubscriptions).toHaveBeenCalledWith(companyId, [employeeId]);
    expect(sent).toHaveLength(1);
    expect(JSON.parse(sent[0]!)).toEqual({
      title: "Nova ordem de serviço",
      body: "A OS OS-0042 foi atribuída a você.",
      url: "/equipe?orderId=order-id",
    });
  });

  it("removes expired push subscriptions", async () => {
    const { repository, service } = createService(async () => {
      throw Object.assign(new Error("Subscription expired"), { statusCode: 410 });
    });

    await service.notifyAssignedEmployees(companyId, { id: "order-id", number: "OS-0042" }, [employeeId]);

    expect(repository.deleteTeamPushSubscription).toHaveBeenCalledWith(
      companyId,
      employeeId,
      subscription.endpoint,
    );
  });
});
