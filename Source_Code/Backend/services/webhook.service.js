import axios from "axios";
import crypto from "node:crypto";

export const triggerWebhook = async (event, data) => {
  try {
    const webhookUrl = process.env.WEBHOOK_URL;

    if (!webhookUrl) {
      throw new Error("WEBHOOK_URL is not configured");
    }

    const payload = {
      event,
      eventId: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      data,
    };

    const response = await axios.post(webhookUrl, payload, {
      timeout: 10000,
      headers: {
        "Content-Type": "application/json",
      },
    });

    console.log(`Webhook sent: ${event}`);

    return {
      success: true,
      status: response.status,
    };
  } catch (error) {
    console.error(`Webhook failed: ${event}`, error.message);

    return {
      success: false,
      error: error.message,
    };
  }
};