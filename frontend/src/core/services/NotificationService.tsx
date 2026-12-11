import React from 'react';
import toast, { type ToastOptions } from "react-hot-toast";
import { IconCircleCheck as CheckCircle2, IconAlertTriangle as AlertTriangle, IconCircleX as XCircle, IconInfoCircle as Info, IconLoader2 as Loader2 } from '@tabler/icons-react';

type NotificationKind = "success" | "error" | "warning" | "info" | "loading";
type NotificationOptions = ToastOptions & { id?: string; persistent?: boolean; title?: string };

// Custom Toast Component
interface CustomToastProps {
  t: any;
  kind: NotificationKind;
  title?: string;
  description: string;
}

const CustomToast: React.FC<CustomToastProps> = ({ t, kind, title, description }) => {
  const getIcon = () => {
    switch (kind) {
      case 'success':
        return <CheckCircle2 className="w-6 h-6 text-white flex-shrink-0 mt-0.5" />;
      case 'error':
        return <XCircle className="w-6 h-6 text-white flex-shrink-0 mt-0.5" />;
      case 'warning':
        return <AlertTriangle className="w-6 h-6 text-white flex-shrink-0 mt-0.5" />;
      case 'info':
        return <Info className="w-6 h-6 text-white flex-shrink-0 mt-0.5" />;
      case 'loading':
        return <Loader2 className="w-6 h-6 text-white animate-spin flex-shrink-0 mt-0.5" />;
    }
  };

  const getContainerStyle = () => {
    switch (kind) {
      case 'success':
        return 'bg-emerald-600 border-emerald-700 text-white';
      case 'error':
        return 'bg-red-600 border-red-700 text-white';
      case 'warning':
        return 'bg-amber-500 border-amber-600 text-white';
      case 'info':
        return 'bg-sky-600 border-sky-700 text-white';
      case 'loading':
        return 'bg-blue-600 border-blue-700 text-white';
    }
  };

  const defaultTitle =
    kind === 'loading'
      ? 'Processing...'
      : kind === 'success'
        ? 'Success'
        : kind === 'error'
          ? 'Failed'
          : kind.charAt(0).toUpperCase() + kind.slice(1);

  return (
    <div
      className={`min-w-[340px] max-w-lg w-full border-2 ${getContainerStyle()} shadow-2xl rounded-xl pointer-events-auto flex p-4 sm:p-5 transition-all duration-300 ${t.visible ? 'animate-in fade-in slide-in-from-top-4' : 'animate-out fade-out'
        }`}
    >
      <div className="flex items-start gap-3.5 w-full">
        {getIcon()}
        <div className="flex-1 text-left">
          <p className="text-base font-bold text-white leading-tight">{title || defaultTitle}</p>
          <p className="text-sm font-medium text-white/95 mt-1 leading-snug">{description}</p>
          <span className="text-[11px] text-white/75 block mt-2 font-mono">
            {new Date().toLocaleTimeString()}
          </span>
        </div>
        <button
          onClick={() => toast.dismiss(t.id)}
          className="text-white/80 hover:text-white text-sm font-bold cursor-pointer px-2 py-1 rounded-lg hover:bg-white/15 transition-colors"
          aria-label="Dismiss notification"
        >
          ✕
        </button>
      </div>
    </div>
  );
};

const duration: Record<Exclude<NotificationKind, "loading">, number> = {
  success: 4_000,
  error: 6_000,
  warning: 5_000,
  info: 4_000,
};

function publish(kind: NotificationKind, message: any, options: NotificationOptions = {}): string {
  let safeMessage = "Request could not be completed.";

  if (typeof message === 'string') {
    safeMessage = message.trim() || safeMessage;
  } else if (Array.isArray(message)) {
    safeMessage = message.map(m => (typeof m === 'string' ? m : JSON.stringify(m))).join(', ') || safeMessage;
  } else if (message instanceof Error) {
    safeMessage = message.message;
  } else if (typeof message === 'object' && message !== null) {
    if (typeof message.message === 'string') {
      safeMessage = message.message;
    } else if (Array.isArray(message.message)) {
      safeMessage = message.message.map((m: any) => (typeof m === 'string' ? m : JSON.stringify(m))).join(', ');
    } else {
      try {
        safeMessage = JSON.stringify(message);
      } catch (e) {
        safeMessage = "An unknown error occurred.";
      }
    }
  }

  // Normalize long technical backend errors into concise, actionable messages
  if (kind === 'error' && typeof safeMessage === 'string') {
    const lower = safeMessage.toLowerCase();
    if (lower.includes('unbalanced journal entry') || lower.includes('entries do not balance')) {
      console.error('[NotificationService Developer Log - Journal Imbalance]:', message);
      safeMessage = 'Invoice could not be restored because its accounting entries do not balance. Please try again after the accounting issue is fixed.';
    } else if (lower.includes('entries need correction')) {
      console.error('[NotificationService Developer Log - Accounting Correction Needed]:', message);
      safeMessage = 'Deletion failed because the accounting entries need correction.';
    } else if (
      lower.includes('financial records') ||
      lower.includes('statutory accounting and tax compliance prohibits physical deletion') ||
      lower.includes('protected records') ||
      lower.includes('payment and accounting records')
    ) {
      console.error('[NotificationService Developer Log - Delete Blocker]:', message);
      safeMessage = 'This invoice has financial records and cannot be permanently deleted.';
    } else if (
      lower.includes('invoice could not be deleted') ||
      lower.includes('unable to delete invoice')
    ) {
      console.error('[NotificationService Developer Log - Delete Failure]:', message);
      safeMessage = 'Invoice could not be deleted. No changes were saved.';
    }
  }

  return toast.custom(
    (t) => (
      <CustomToast
        t={t}
        kind={kind}
        title={options.title}
        description={safeMessage}
      />
    ),
    {
      id: options.id,
      duration: options.persistent || kind === "loading" ? Infinity : duration[kind as Exclude<NotificationKind, "loading">],
    }
  );
}

const notification = {
  success: (message: any, options?: NotificationOptions) => publish("success", message, options),
  error: (message: any, options?: NotificationOptions) => publish("error", message, options),
  warning: (message: any, options?: NotificationOptions) => publish("warning", message, options),
  info: (message: any, options?: NotificationOptions) => publish("info", message, options),
  loading: (message: any, options?: NotificationOptions) => publish("loading", message, options),
  progress: (id: string, message: any, completed?: boolean) => publish(completed ? "success" : "loading", message, { id, persistent: !completed }),
  update: (id: string, kind: Exclude<NotificationKind, "loading">, message: any, options?: NotificationOptions) => publish(kind, message, { ...options, id }),
  promise: async <T extends unknown>(promise: Promise<T>, messages: { loading: string; success: string | ((data: T) => string); error: string | ((error: unknown) => string) }, options?: NotificationOptions): Promise<T> => {
    const id = publish("loading", messages.loading, options);
    try {
      const result = await promise;
      publish("success", typeof messages.success === "function" ? messages.success(result) : messages.success, { ...options, id });
      return result;
    } catch (error) {
      publish("error", typeof messages.error === "function" ? messages.error(error) : messages.error, { ...options, id });
      throw error;
    }
  },
  dismiss: (id?: string) => toast.dismiss(id),
  clearAll: () => toast.dismiss(),
};

export default notification;
