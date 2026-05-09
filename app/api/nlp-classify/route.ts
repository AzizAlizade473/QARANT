import { NextResponse } from 'next/server';
import Anthropic from '@anthropic-ai/sdk';

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

export async function POST(req: Request) {
  try {
    const { transcription } = await req.json();
    if (!transcription || typeof transcription !== 'string') {
      return NextResponse.json({ error: 'transcription required' }, { status: 400 });
    }

    const message = await client.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 256,
      system: `You are an infrastructure defect classifier for the Narimanov district of Baku, Azerbaijan.
The inspector's note may be in Azerbaijani, Russian, or English.
Always return ONLY a raw JSON object — no markdown, no explanation.

Valid agency IDs and what they own:
- "azersu"    → water mains, sewage pipes, flooding, burst pipes
- "azerishig" → street lights, electrical faults, power outages
- "azergaz"   → gas leaks, gas pipe damage
- "rayon"     → potholes, broken pavements, fallen trees, illegal dumping, bench/park damage

Severity rules:
- "high"   → immediate safety risk (gas, water main burst, live wire) → SLA 4h
- "medium" → service disruption (streetlight out, sewage overflow) → SLA 24h
- "low"    → cosmetic / non-urgent (pothole, broken bench) → SLA 72h

JSON schema:
{
  "category": "short_snake_case_label",
  "agency":   "azersu|azerishig|azergaz|rayon",
  "severity": "high|medium|low",
  "summary":  "One sentence in Azerbaijani describing the issue"
}`,
      messages: [
        { role: 'user', content: `Inspector note: "${transcription}"` }
      ],
    });

    const raw = message.content[0].type === 'text' ? message.content[0].text : '';
    const result = JSON.parse(raw);

    // Validate required fields
    const requiredFields = ['category', 'agency', 'severity', 'summary'];
    for (const f of requiredFields) {
      if (!result[f]) throw new Error(`Missing field: ${f}`);
    }

    return NextResponse.json(result);
  } catch (err) {
    console.error('NLP classification error:', err);
    return NextResponse.json({ error: 'Classification failed' }, { status: 500 });
  }
}
