import nodemailer from 'nodemailer';
import { SocksClient } from 'socks';
import net from 'net';
import { logger } from '../config/logger';
import type { SmtpAccount, ProxyConfig } from '../types';

interface SendOptions {
  to: string;
  subject: string;
  text?: string;
  html?: string;
  smtp: SmtpAccount;
  proxy?: ProxyConfig;
  timeout?: number;
  verifyToken?: string;
}

interface SendResult {
  success: boolean;
  messageId?: string;
  response?: string;
  error?: string;
  responseCode?: number;
}

async function createProxiedTransport(smtp: SmtpAccount, proxy: ProxyConfig) {
  const { socket: proxySocket } = await SocksClient.createConnection({
    proxy: {
      host: proxy.host,
      port: proxy.port,
      type: 5,
      userId: proxy.username,
      password: proxy.password,
    },
    command: 'connect',
    destination: { host: smtp.host, port: smtp.port },
  });

  return nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    auth: { user: smtp.user, pass: smtp.password },
    connection: proxySocket as unknown as net.Socket,
    tls: { rejectUnauthorized: false },
  } as Parameters<typeof nodemailer.createTransport>[0]);
}

export async function sendTestEmail(opts: SendOptions): Promise<SendResult> {
  const { to, subject, text, html, smtp, proxy, timeout = 30000, verifyToken } = opts;

  try {
    let transporter: nodemailer.Transporter;

    if (proxy && proxy.type === 'socks5') {
      transporter = await createProxiedTransport(smtp, proxy);
    } else {
      transporter = nodemailer.createTransport({
        host: smtp.host,
        port: smtp.port,
        secure: smtp.secure,
        auth: { user: smtp.user, pass: smtp.password },
        tls: { rejectUnauthorized: false },
        connectionTimeout: timeout,
        greetingTimeout: timeout,
        socketTimeout: timeout,
      });
    }

    const headers: Record<string, string> = {};
    if (verifyToken) {
      headers['X-Verify-Token'] = verifyToken;
    }

    // Embed the token invisibly in the body so bounces that strip custom headers
    // but quote the original message still contain it
    const tokenMarker = verifyToken ? `\n\n<!-- ${verifyToken} -->` : '';
    const tokenPlain = verifyToken ? `\n\n[ref:${verifyToken}]` : '';

    const info = await transporter.sendMail({
      from: `"${smtp.fromName}" <${smtp.fromEmail}>`,
      to,
      subject,
      text: (text || '') + tokenPlain,
      html: html ? html + tokenMarker : undefined,
      headers,
    });

    logger.debug(`Email sent to ${to}: ${info.messageId}`);
    return { success: true, messageId: info.messageId, response: info.response };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    const responseCode = (err as { responseCode?: number }).responseCode;
    logger.warn(`Failed to send email to ${to}: ${msg}`);
    return { success: false, error: msg, responseCode };
  }
}

export async function testSmtpConnection(smtp: SmtpAccount): Promise<{ ok: boolean; message: string }> {
  try {
    const transporter = nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.secure,
      auth: { user: smtp.user, pass: smtp.password },
      tls: { rejectUnauthorized: false },
      connectionTimeout: 10000,
    });
    await transporter.verify();
    return { ok: true, message: 'Connection successful' };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, message: msg };
  }
}
