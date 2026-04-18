import { AlertTriangle } from 'lucide-react';

interface LegalWarningProps {
  compact?: boolean;
}

export function LegalWarning({ compact = false }: LegalWarningProps) {
  if (compact) {
    return (
      <div className="flex items-center gap-2 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700/50 rounded-lg px-3 py-2">
        <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-500 flex-shrink-0" />
        <p className="text-xs text-amber-700 dark:text-amber-400">
          Ensure you have proper authorization and consent before sending any emails. Unauthorized email sending may violate CAN-SPAM, GDPR, and other laws.
        </p>
      </div>
    );
  }

  return (
    <div className="bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-700/40 rounded-xl p-4">
      <div className="flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-500 flex-shrink-0 mt-0.5" />
        <div>
          <h3 className="text-sm font-semibold text-amber-800 dark:text-amber-400 mb-1">⚖️ Legal Disclaimer</h3>
          <p className="text-xs text-amber-700 dark:text-amber-500 leading-relaxed">
            This tool sends real test emails to verify email inbox deliverability. You must have explicit authorization and legal basis to send emails to any address.
            Unauthorized use may violate <strong>CAN-SPAM Act</strong>, <strong>GDPR</strong>, <strong>CASL</strong>, and other anti-spam regulations.
            The operator assumes full responsibility for compliance with all applicable laws and regulations.
            <strong> Use only with proper consent and for legitimate, authorized purposes.</strong>
          </p>
        </div>
      </div>
    </div>
  );
}
