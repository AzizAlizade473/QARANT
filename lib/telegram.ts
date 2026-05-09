const BASE = `https://api.telegram.org/bot${process.env.TG_BOT_TOKEN}`;

export async function sendTelegramMessage(chatId: string, text: string) {
  const res = await fetch(`${BASE}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML' }),
  });
  if (!res.ok) {
    const err = await res.text();
    console.error('Telegram sendMessage failed:', err);
  }
  return res.ok;
}

export async function setTelegramWebhook(webhookUrl: string) {
  const res = await fetch(`${BASE}/setWebhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      url: webhookUrl,
      secret_token: process.env.TG_WEBHOOK_SECRET,
    }),
  });
  return res.json();
}
