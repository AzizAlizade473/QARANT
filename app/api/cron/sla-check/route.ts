import { NextResponse } from 'next/server';
import { getServiceClient } from '@/lib/supabase-server';
import { sendTelegramMessage } from '@/lib/telegram';
import { ESCALATION_THRESHOLDS } from '@/lib/constants';

export async function GET(req: Request) {
  if (req.headers.get('Authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const supabase = getServiceClient();
  const now = new Date();

  // Fetch all open issues whose SLA deadline has passed
  const { data: overdue, error } = await supabase
    .from('issues')
    .select(`
      id, category, description, sla_deadline, escalation, severity,
      agencies ( name, coordinator_chat_id, dept_head_chat_id )
    `)
    .in('status', ['ASSIGNED', 'ICRADA'])
    .lt('sla_deadline', now.toISOString());

  if (error) {
    console.error('SLA check query failed:', error);
    return NextResponse.json({ error: 'DB query failed' }, { status: 500 });
  }

  if (!overdue?.length) {
    return NextResponse.json({ processed: 0 });
  }

  let processed = 0;

  for (const issue of overdue) {
    const agency = issue.agencies as any;
    const hoursOverdue =
      (now.getTime() - new Date(issue.sla_deadline).getTime()) / 3_600_000;

    const portalLink = `${process.env.NEXT_PUBLIC_APP_URL}/portal/issues/${issue.id}`;
    const issueRef   = issue.id.slice(0, 8).toUpperCase();

    let nextTier: string | null     = null;
    let targetChatId: string | null = null;
    let msg: string                 = '';

    // Determine which tier fires — check from lowest to highest
    // so each cron run advances exactly one tier at a time
    if (
      issue.escalation === 'NONE' &&
      hoursOverdue >= ESCALATION_THRESHOLDS.COORDINATOR
    ) {
      nextTier     = 'COORDINATOR';
      targetChatId = agency?.coordinator_chat_id ?? null;
      msg =
        `⏳ <b>SLA Xəbərdarlığı — ${issueRef}</b>\n\n` +
        `Qurum: ${agency?.name}\n` +
        `Kateqoriya: ${issue.category}\n` +
        `Gecikmə: ${Math.round(hoursOverdue)} saat\n\n` +
        `Zəhmət olmasa dərhal müdaxilə edin.\n` +
        `🔗 <a href="${portalLink}">Tapşırığa bax</a>`;

    } else if (
      issue.escalation === 'COORDINATOR' &&
      hoursOverdue >= ESCALATION_THRESHOLDS.DEPT_HEAD
    ) {
      nextTier     = 'DEPT_HEAD';
      targetChatId = agency?.dept_head_chat_id ?? null;
      msg =
        `⚠️ <b>Eskalasiya — ${issueRef}</b>\n\n` +
        `Koordinator cavab vermədi.\n` +
        `Qurum: ${agency?.name} | Kateqoriya: ${issue.category}\n` +
        `Gecikmə: ${Math.round(hoursOverdue)} saat\n\n` +
        `🔗 <a href="${portalLink}">Tapşırığa bax</a>`;

    } else if (
      issue.escalation === 'DEPT_HEAD' &&
      hoursOverdue >= ESCALATION_THRESHOLDS.EXEC_POWER
    ) {
      nextTier     = 'EXEC_POWER';
      targetChatId = process.env.EXEC_POWER_CHAT_ID ?? null;
      msg =
        `🔴 <b>DİQQƏT — İcra Hakimiyyəti [${issueRef}]</b>\n\n` +
        `${agency?.name} ${Math.round(hoursOverdue)} saatdır həll etmir.\n` +
        `Kateqoriya: ${issue.category} | Ağırlıq: ${issue.severity}\n\n` +
        `Həll olunmamış tapşırıq — müdaxilə tələb olunur.\n` +
        `🔗 <a href="${portalLink}">Tapşırığa bax</a>`;
    }

    if (!nextTier || nextTier === issue.escalation) continue;

    // Send Telegram notification
    if (targetChatId) {
      await sendTelegramMessage(targetChatId, msg);
    } else {
      console.warn(`No chat ID for tier ${nextTier} on issue ${issue.id}`);
    }

    // Update escalation tier in DB
    await supabase
      .from('issues')
      .update({ escalation: nextTier })
      .eq('id', issue.id);

    processed++;
  }

  return NextResponse.json({ processed, total_overdue: overdue.length });
}
