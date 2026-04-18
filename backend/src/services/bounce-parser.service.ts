import { simpleParser, ParsedMail } from 'mailparser';

export interface ParsedBounce {
  isBounce: boolean;
  failedRecipients: string[];
  verifyTokens: string[];
  statusCode?: string;
  diagnosticText?: string;
  originalSubject?: string;
}

const BOUNCE_FROM_PATTERNS = [
  /mailer-daemon/i,
  /postmaster/i,
  /mail.?delivery.?(subsystem|system)/i,
  /delivery.?(status|failure|notification)/i,
];

const BOUNCE_SUBJECT_PATTERNS = [
  /undeliver/i,
  /delivery (status|failure|problem|incomplete)/i,
  /failure notice/i,
  /returned mail/i,
  /mail.?delivery.?failed/i,
  /could not be delivered/i,
  /delivery report/i,
  /returned to sender/i,
];

const RECIPIENT_REGEX = /<?([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})>?/g;
const TOKEN_REGEX = /evp-[a-z0-9]{24,40}/gi;
const STATUS_CODE_REGEX = /\b[45]\.\d\.\d\b/;
const SMTP_CODE_REGEX = /\b(4\d{2}|5\d{2})\b/;

function isBounceMessage(mail: ParsedMail): boolean {
  const contentType = (mail.headers.get('content-type') as { value?: string } | string | undefined);
  const ctStr = typeof contentType === 'string'
    ? contentType
    : contentType?.value || '';
  if (/multipart\/report/i.test(ctStr)) return true;

  const fromText = mail.from?.text || '';
  if (BOUNCE_FROM_PATTERNS.some(p => p.test(fromText))) return true;

  const subject = mail.subject || '';
  if (BOUNCE_SUBJECT_PATTERNS.some(p => p.test(subject))) return true;

  // Some servers put the bounce info as a normal text reply
  const body = `${mail.text || ''}`;
  if (/reply to RCPT TO command/i.test(body) && /55\d/.test(body)) return true;

  return false;
}

function extractFailedRecipients(mail: ParsedMail): string[] {
  const results = new Set<string>();

  // Check standard DSN headers
  const xFailed = mail.headers.get('x-failed-recipients');
  if (typeof xFailed === 'string') {
    xFailed.split(/[,;]/).forEach(r => {
      const m = r.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
      if (m) results.add(m[0].toLowerCase());
    });
  }

  // Scan attachments for delivery-status parts
  for (const att of mail.attachments || []) {
    const content = att.content instanceof Buffer ? att.content.toString('utf-8') : '';
    const m = content.match(/Final-Recipient:\s*[^;]*;\s*([^\r\n]+)/i)
            || content.match(/Original-Recipient:\s*[^;]*;\s*([^\r\n]+)/i);
    if (m) {
      const email = m[1].trim().replace(/^<|>$/g, '').toLowerCase();
      if (email.includes('@')) results.add(email);
    }
  }

  // Fallback: scan body for emails that look like the failed recipient
  const body = `${mail.text || ''}\n${mail.html || ''}`;
  const matches = body.match(RECIPIENT_REGEX) || [];
  for (const raw of matches) {
    const email = raw.replace(/^<|>$/g, '').toLowerCase();
    // Skip common support/postmaster addresses
    if (/^(mailer-daemon|postmaster|noreply|no-reply|abuse|support)@/i.test(email)) continue;
    results.add(email);
  }

  return [...results];
}

function extractVerifyTokens(mail: ParsedMail): string[] {
  const blob = [
    mail.subject || '',
    mail.text || '',
    mail.html || '',
    ...(mail.attachments || []).map(a => a.content instanceof Buffer ? a.content.toString('utf-8') : ''),
  ].join('\n');
  const matches = blob.match(TOKEN_REGEX) || [];
  return [...new Set(matches.map(t => t.toLowerCase()))];
}

function extractDiagnostic(mail: ParsedMail): { code?: string; text?: string } {
  const body = `${mail.text || ''}\n${(mail.attachments || []).map(a => a.content instanceof Buffer ? a.content.toString('utf-8') : '').join('\n')}`;
  const codeMatch = body.match(STATUS_CODE_REGEX) || body.match(SMTP_CODE_REGEX);
  const diagMatch = body.match(/Diagnostic-Code:\s*[^;]*;\s*([^\r\n]+)/i)
                 || body.match(/said:\s*([^\r\n]+)/i);
  return {
    code: codeMatch?.[0],
    text: diagMatch?.[1]?.trim(),
  };
}

export async function parseBounceMessage(source: Buffer | string): Promise<ParsedBounce> {
  const mail = await simpleParser(source);
  if (!isBounceMessage(mail)) {
    return { isBounce: false, failedRecipients: [], verifyTokens: [] };
  }
  const { code, text } = extractDiagnostic(mail);
  return {
    isBounce: true,
    failedRecipients: extractFailedRecipients(mail),
    verifyTokens: extractVerifyTokens(mail),
    statusCode: code,
    diagnosticText: text,
    originalSubject: mail.subject,
  };
}
