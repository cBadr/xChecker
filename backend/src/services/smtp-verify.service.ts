import net from 'net';
import tls from 'tls';
import { SocksClient } from 'socks';
import { logger } from '../config/logger';
import type { ProxyConfig } from '../types';

export interface SMTPVerifyResult {
  success: boolean;
  code: number;
  message: string;
  conversation: string[];
}

interface SmtpVerifyOptions {
  email: string;
  mxHost: string;
  fromEmail: string;
  fromDomain: string;
  timeout?: number;
  port?: number;
  proxy?: ProxyConfig;
}

// ─── Core SMTP conversation on a specific port ────────────────────────────────

function smtpVerifyOnPort(opts: SmtpVerifyOptions, port: number, timeoutMs: number): Promise<SMTPVerifyResult> {
  const { email, mxHost, fromEmail } = opts;
  const conversation: string[] = [];

  return new Promise((resolve) => {
    let resolved = false;
    let step = 0;
    let buffer = '';
    let rawSocket: net.Socket;
    let activeSocket: net.Socket | tls.TLSSocket;
    let globalTimer: NodeJS.Timeout;
    let ehloCapabilities: string[] = [];
    let tlsDone = false;

    const done = (result: SMTPVerifyResult) => {
      if (!resolved) {
        resolved = true;
        clearTimeout(globalTimer);
        try { activeSocket?.destroy(); } catch { /* ignored */ }
        try { rawSocket?.destroy(); } catch { /* ignored */ }
        resolve(result);
      }
    };

    const writeLine = (line: string) => {
      conversation.push(`C: ${line}`);
      activeSocket.write(`${line}\r\n`);
    };

    const doStartTls = () => {
      const tlsSock = new tls.TLSSocket(rawSocket, {
        servername: mxHost,
        rejectUnauthorized: false,
      } as tls.TLSSocketOptions);
      activeSocket = tlsSock;

      tlsSock.setTimeout(timeoutMs);
      tlsSock.once('timeout', () => done({ success: false, code: 0, message: 'TLS timeout', conversation }));
      tlsSock.once('error', (err) => done({ success: false, code: 0, message: `TLS: ${err.message}`, conversation }));
      tlsSock.on('data', handleData);

      tlsSock.once('secureConnect', () => {
        conversation.push('[TLS handshake OK]');
        ehloCapabilities = [];
        step = 1;
        writeLine(`EHLO ${opts.fromDomain}`);
      });
    };

    const handleData = (data: Buffer) => {
      buffer += data.toString();
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || '';

      for (const line of lines) {
        if (!line.trim()) continue;
        conversation.push(`S: ${line}`);

        const isMultiLine = line.length >= 4 && line[3] === '-';

        // Collect multi-line EHLO capability names
        if (isMultiLine && step === 1) {
          ehloCapabilities.push(line.substring(4).split(' ')[0].toUpperCase());
          continue;
        }
        if (isMultiLine) continue;

        const code = parseInt(line.substring(0, 3), 10);
        if (isNaN(code)) continue;

        // Collect final EHLO line capability
        if (step === 1 && code === 250) {
          ehloCapabilities.push(line.substring(4).split(' ')[0].toUpperCase());
        }

        switch (step) {
          case 0: // Greeting
            if (code === 220) {
              step = 1;
              ehloCapabilities = [];
              writeLine(`EHLO ${opts.fromDomain}`);
            } else {
              done({ success: false, code, message: line, conversation });
            }
            break;

          case 1: // EHLO/HELO response
            if (code === 250) {
              const hasStartTls = ehloCapabilities.includes('STARTTLS');

              if (hasStartTls && !tlsDone) {
                // Upgrade to TLS before proceeding
                step = 5;
                writeLine('STARTTLS');
              } else {
                step = 2;
                writeLine(`MAIL FROM:<${fromEmail}>`);
              }
            } else if (code === 500 || code === 502) {
              writeLine(`HELO ${opts.fromDomain}`);
            } else {
              done({ success: false, code, message: line, conversation });
            }
            break;

          case 5: // STARTTLS response
            if (code === 220) {
              tlsDone = true;
              doStartTls();
              return; // TLS handler takes over
            } else {
              // Server rejected STARTTLS — proceed without TLS
              step = 2;
              writeLine(`MAIL FROM:<${fromEmail}>`);
            }
            break;

          case 2: // MAIL FROM response
            if (code === 250) {
              step = 3;
              writeLine(`RCPT TO:<${email}>`);
            } else {
              done({ success: false, code, message: line, conversation });
            }
            break;

          case 3: // RCPT TO response — the money shot
            {
              const success = code === 250 || code === 251 || code === 252;
              writeLine('QUIT');
              done({ success, code, message: line, conversation });
            }
            break;
        }
      }
    };

    const attachHandlers = (s: net.Socket) => {
      rawSocket = s;
      activeSocket = s;
      s.setTimeout(timeoutMs);
      s.on('timeout', () => done({ success: false, code: 0, message: 'Connection timeout', conversation }));
      s.on('error', (err) => done({ success: false, code: 0, message: err.message, conversation }));
      s.on('data', handleData);
    };

    // Failsafe: always resolve within timeoutMs + 5s
    globalTimer = setTimeout(() => {
      done({ success: false, code: 0, message: 'Global timeout', conversation });
    }, timeoutMs + 5000);

    if (opts.proxy?.type === 'socks5') {
      SocksClient.createConnection({
        proxy: {
          host: opts.proxy.host,
          port: opts.proxy.port,
          type: 5,
          userId: opts.proxy.username,
          password: opts.proxy.password,
        },
        command: 'connect',
        destination: { host: mxHost, port },
        timeout: timeoutMs,
      }).then(({ socket: proxySocket }) => {
        attachHandlers(proxySocket);
      }).catch((err: Error) => {
        done({ success: false, code: 0, message: `Proxy error: ${err.message}`, conversation });
      });
    } else {
      const s = new net.Socket();
      attachHandlers(s);
      s.connect(port, mxHost);
    }
  });
}

// ─── Public API ───────────────────────────────────────────────────────────────
// Port 25 is the correct port for MX / inbound SMTP verification.
// Port 587 is for authenticated submission — most MX servers do NOT listen on it.
// If opts.port > 0: use that port only (with STARTTLS support).
// If opts.port === 0 / unset: try 25 first, fall back to 587.

export async function smtpVerify(opts: SmtpVerifyOptions): Promise<SMTPVerifyResult> {
  const timeout = opts.timeout ?? 10000;

  if (opts.port && opts.port > 0) {
    return smtpVerifyOnPort(opts, opts.port, timeout);
  }

  // Auto mode: try 25 first (standard MX port), fall back to 587
  const result25 = await smtpVerifyOnPort(opts, 25, Math.min(Math.floor(timeout / 2), 6000));
  if (result25.code > 0) return result25;

  logger.debug(`SMTP port 25 unreachable for ${opts.mxHost}, trying port 587`);
  const result587 = await smtpVerifyOnPort(opts, 587, timeout);
  if (result587.code > 0) return result587;

  return {
    success: false,
    code: 0,
    message: `SMTP unreachable on ports 25 and 587: ${result25.message}`,
    conversation: result25.conversation,
  };
}

// ─── Catch-all detection ──────────────────────────────────────────────────────

export async function detectCatchAll(
  domain: string,
  mxHost: string,
  fromEmail: string,
  fromDomain: string,
  timeout = 8000,
  proxy?: ProxyConfig,
  port?: number,
): Promise<boolean> {
  const rand = Math.random().toString(36).substring(2, 12);
  const fakeEmail = `noreply.verify.${rand}@${domain}`;
  const result = await smtpVerify({ email: fakeEmail, mxHost, fromEmail, fromDomain, timeout, proxy, port });
  return result.success;
}
