import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { X, Check, AlertCircle, Loader2, Inbox } from 'lucide-react';

export const cn = (...parts) => parts.filter(Boolean).join(' ');

/* ---------------------------------- 按钮 ---------------------------------- */

const BTN_VARIANTS = {
  primary: 'bg-ink-900 text-white hover:bg-ink-800 focus-visible:ring-ink-900/20 disabled:bg-ink-300',
  outline: 'border border-ink-300 bg-white text-ink-800 hover:border-ink-900 hover:text-ink-900 focus-visible:ring-ink-900/10',
  ghost: 'text-ink-600 hover:bg-ink-100 hover:text-ink-900 focus-visible:ring-ink-900/10',
  subtle: 'bg-ink-100 text-ink-800 hover:bg-ink-200',
  danger: 'border border-ink-300 bg-white text-ink-900 hover:border-ink-900 hover:bg-ink-50',
};

const BTN_SIZES = {
  sm: 'h-8 px-3 text-[13px] gap-1.5',
  md: 'h-9.5 px-4 text-sm gap-2',
  lg: 'h-11 px-5 text-sm gap-2',
};

export function Button({ variant = 'primary', size = 'md', className, loading, children, ...props }) {
  return (
    <button
      className={cn(
        'inline-flex select-none items-center justify-center rounded-lg font-medium transition focus:outline-none focus-visible:ring-4 disabled:cursor-not-allowed disabled:opacity-60',
        BTN_VARIANTS[variant],
        BTN_SIZES[size],
        className,
      )}
      disabled={loading || props.disabled}
      {...props}
    >
      {loading ? <Loader2 size={15} className="animate-spin" /> : null}
      {children}
    </button>
  );
}

export function IconButton({ className, title, children, ...props }) {
  return (
    <button
      title={title}
      aria-label={title}
      className={cn(
        'inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-500 transition hover:bg-ink-100 hover:text-ink-900',
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

/* ---------------------------------- 表单 ---------------------------------- */

export function Field({ label, hint, error, required, children, className }) {
  return (
    <div className={className}>
      {label ? (
        <label className="label">
          {label}
          {required ? <span className="ml-0.5 text-ink-400">*</span> : null}
        </label>
      ) : null}
      {children}
      {error ? <p className="mt-1 text-xs text-ink-900">{error}</p> : hint ? <p className="hint">{hint}</p> : null}
    </div>
  );
}

export const Input = React.forwardRef(({ className, ...props }, ref) => (
  <input ref={ref} className={cn('field h-10', className)} {...props} />
));
Input.displayName = 'Input';

export const Textarea = React.forwardRef(({ className, ...props }, ref) => (
  <textarea ref={ref} className={cn('field min-h-[88px] resize-y', className)} {...props} />
));
Textarea.displayName = 'Textarea';

export function Select({ className, children, ...props }) {
  return (
    <select className={cn('field h-10 cursor-pointer appearance-none bg-white pr-8', className)} {...props}>
      {children}
    </select>
  );
}

export function Checkbox({ checked, onChange, label, disabled }) {
  return (
    <label className={cn('inline-flex cursor-pointer select-none items-center gap-2 text-sm text-ink-700', disabled && 'cursor-not-allowed opacity-60')}>
      <span
        className={cn(
          'flex h-[18px] w-[18px] items-center justify-center rounded-[5px] border transition',
          checked ? 'border-ink-900 bg-ink-900 text-white' : 'border-ink-300 bg-white',
        )}
      >
        {checked ? <Check size={12} strokeWidth={3} /> : null}
      </span>
      <input type="checkbox" className="sr-only" checked={!!checked} onChange={(e) => onChange?.(e.target.checked)} disabled={disabled} />
      {label}
    </label>
  );
}

export function Toggle({ checked, onChange, label }) {
  return (
    <button
      type="button"
      onClick={() => onChange?.(!checked)}
      className="inline-flex items-center gap-2.5 text-sm text-ink-700"
    >
      <span className={cn('relative h-5 w-9 rounded-full transition', checked ? 'bg-ink-900' : 'bg-ink-300')}>
        <span className={cn('absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all', checked ? 'left-[18px]' : 'left-0.5')} />
      </span>
      {label}
    </button>
  );
}

/* ---------------------------------- 容器 ---------------------------------- */

export function Card({ className, children, ...props }) {
  return (
    <div className={cn('card', className)} {...props}>
      {children}
    </div>
  );
}

export function PageHeader({ title, description, actions, back }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        {back}
        <h1 className="text-[22px] font-semibold tracking-tight text-ink-900">{title}</h1>
        {description ? <p className="mt-1 text-sm text-ink-500">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function SectionTitle({ children, extra, className }) {
  return (
    <div className={cn('mb-3 flex items-center justify-between', className)}>
      <h2 className="text-[15px] font-semibold text-ink-900">{children}</h2>
      {extra}
    </div>
  );
}

/* ---------------------------------- 徽章 ---------------------------------- */

const BADGE_TONES = {
  default: 'border-ink-200 bg-ink-50 text-ink-700',
  dark: 'border-ink-900 bg-ink-900 text-white',
  outline: 'border-ink-300 bg-white text-ink-700',
  muted: 'border-transparent bg-ink-100 text-ink-500',
};

export function Badge({ tone = 'default', className, children, dot }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium leading-5',
        BADGE_TONES[tone],
        className,
      )}
    >
      {dot ? <span className={cn('h-1.5 w-1.5 rounded-full', tone === 'dark' ? 'bg-white' : 'bg-ink-500')} /> : null}
      {children}
    </span>
  );
}

const STATUS_STYLE = {
  none: ['outline', '未提交'],
  submitted: ['default', '已提交'],
  viewed: ['default', '已阅'],
  returned: ['dark', '已打回'],
  graded: ['muted', '已批改'],
  open: ['default', '进行中'],
  closed: ['muted', '已关闭'],
  pending: ['outline', '待审核'],
  active: ['default', '正常'],
  disabled: ['muted', '已停用'],
  rejected: ['dark', '已驳回'],
};

export function StatusBadge({ code, label }) {
  const [tone, text] = STATUS_STYLE[code] || ['outline', code];
  return <Badge tone={tone}>{label || text}</Badge>;
}

export function Avatar({ name = '?', size = 36, className, dark }) {
  const initial = String(name).trim().slice(0, 1) || '?';
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full border font-medium',
        dark ? 'border-ink-900 bg-ink-900 text-white' : 'border-ink-200 bg-ink-100 text-ink-700',
        className,
      )}
      style={{ width: size, height: size, fontSize: Math.max(11, Math.round(size * 0.42)), lineHeight: 1 }}
    >
      {initial}
    </span>
  );
}

/* ---------------------------------- 弹窗 ---------------------------------- */

export function Modal({ open, onClose, title, description, children, footer, width = 'max-w-lg', bodyClassName }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose?.();
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink-950/30 p-0 backdrop-blur-[2px] sm:items-center sm:p-6">
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        className={cn(
          'relative max-h-[92vh] w-full overflow-hidden rounded-t-2xl border border-ink-200 bg-white shadow-card animate-scale-in sm:rounded-2xl',
          width,
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-ink-100 px-5 py-4">
          <div>
            <h3 className="text-[15px] font-semibold text-ink-900">{title}</h3>
            {description ? <p className="mt-0.5 text-[13px] text-ink-500">{description}</p> : null}
          </div>
          <IconButton onClick={onClose} title="关闭">
            <X size={16} />
          </IconButton>
        </div>
        <div className={cn('max-h-[calc(92vh-9rem)] overflow-y-auto px-5 py-4', bodyClassName)}>{children}</div>
        {footer ? <div className="flex items-center justify-end gap-2 border-t border-ink-100 bg-ink-50/60 px-5 py-3">{footer}</div> : null}
      </div>
    </div>
  );
}

export function ConfirmDialog({ open, title = '确认操作', message, confirmText = '确认', loading, onConfirm, onCancel }) {
  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={title}
      width="max-w-md"
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onCancel}>
            取消
          </Button>
          <Button size="sm" loading={loading} onClick={onConfirm}>
            {confirmText}
          </Button>
        </>
      }
    >
      <p className="text-sm leading-6 text-ink-600">{message}</p>
    </Modal>
  );
}

/* ---------------------------------- 提示 ---------------------------------- */

const toastListeners = new Set();
export function toast(message, type = 'info') {
  toastListeners.forEach((fn) => fn({ id: Date.now() + Math.random(), message, type }));
}
toast.success = (m) => toast(m, 'success');
toast.error = (m) => toast(m, 'error');

export function Toaster() {
  const [items, setItems] = useState([]);
  useEffect(() => {
    const fn = (item) => {
      setItems((prev) => [...prev, item]);
      setTimeout(() => setItems((prev) => prev.filter((i) => i.id !== item.id)), 3600);
    };
    toastListeners.add(fn);
    return () => toastListeners.delete(fn);
  }, []);
  return (
    <div className="pointer-events-none fixed bottom-5 left-1/2 z-[60] flex -translate-x-1/2 flex-col items-center gap-2 px-4">
      {items.map((item) => (
        <div
          key={item.id}
          className={cn(
            'pointer-events-auto flex items-center gap-2 rounded-lg px-3.5 py-2 text-[13px] shadow-card animate-fade-in',
            item.type === 'error' ? 'bg-ink-900 text-white' : 'border border-ink-200 bg-white text-ink-800',
          )}
        >
          {item.type === 'success' ? <Check size={14} /> : item.type === 'error' ? <AlertCircle size={14} /> : null}
          {item.message}
        </div>
      ))}
    </div>
  );
}

/* ---------------------------------- 其它 ---------------------------------- */

export function Spinner({ size = 16, className }) {
  return <Loader2 size={size} className={cn('animate-spin text-ink-400', className)} />;
}

export function Loading({ text = '加载中…' }) {
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-sm text-ink-400">
      <Spinner /> {text}
    </div>
  );
}

export function Empty({ icon: Icon = Inbox, title = '暂无数据', description, action, className }) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 py-14 text-center', className)}>
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full border border-ink-200 bg-ink-50 text-ink-400">
        <Icon size={19} />
      </div>
      <p className="text-sm font-medium text-ink-800">{title}</p>
      {description ? <p className="mt-1 max-w-sm text-[13px] leading-6 text-ink-500">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function ProgressBar({ value = 0, className, dark }) {
  return (
    <div className={cn('h-1.5 w-full overflow-hidden rounded-full bg-ink-200', className)}>
      <div
        className={cn('h-full rounded-full transition-all', dark ? 'bg-ink-900' : 'bg-ink-700')}
        style={{ width: `${Math.max(0, Math.min(100, value * 100))}%` }}
      />
    </div>
  );
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="flex gap-1 overflow-x-auto rounded-lg bg-ink-100 p-1">
      {tabs.map((tab) => (
        <button
          key={tab.value}
          onClick={() => onChange(tab.value)}
          className={cn(
            'whitespace-nowrap rounded-md px-3 py-1.5 text-[13px] font-medium transition',
            value === tab.value ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-500 hover:text-ink-800',
          )}
        >
          {tab.label}
          {tab.count !== undefined ? <span className="ml-1.5 text-ink-400">{tab.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function ContextMenu({ items, children }) {
  const [pos, setPos] = useState(null);
  const ref = useRef(null);
  useEffect(() => {
    if (!pos) return undefined;
    const close = () => setPos(null);
    document.addEventListener('click', close);
    document.addEventListener('scroll', close, true);
    return () => {
      document.removeEventListener('click', close);
      document.removeEventListener('scroll', close, true);
    };
  }, [pos]);

  return (
    <span
      ref={ref}
      onContextMenu={(e) => {
        if (!items?.length) return;
        e.preventDefault();
        setPos({ x: e.clientX, y: e.clientY });
      }}
    >
      {children}
      {pos ? (
        <div
          className="fixed z-[70] min-w-[168px] overflow-hidden rounded-lg border border-ink-200 bg-white py-1 shadow-card animate-fade-in"
          style={{ left: Math.min(pos.x, window.innerWidth - 190), top: Math.min(pos.y, window.innerHeight - 100) }}
          onClick={(e) => e.stopPropagation()}
        >
          {items.map((item) => (
            <button
              key={item.label}
              onClick={() => {
                setPos(null);
                item.onClick?.();
              }}
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[13px] text-ink-700 hover:bg-ink-100"
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </span>
  );
}
