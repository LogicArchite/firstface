import React, { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  BookOpen,
  CalendarCheck,
  ChevronDown,
  ClipboardList,
  FileStack,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  ScrollText,
  ShieldCheck,
  Users,
  X,
  CheckCheck,
} from 'lucide-react';
import { api, fmtTime } from '../lib/api.js';
import { homeFor, roleLabel, useAuth } from '../lib/auth.jsx';
import { Avatar, Badge, Button, IconButton, cn, toast } from './ui.jsx';

const NAV = {
  student: [
    { to: '/student', label: '我的课程', icon: BookOpen, end: true },
    { to: '/student/submissions', label: '我的提交', icon: FileStack },
    { to: '/student/messages', label: '私信', icon: MessageSquare },
  ],
  teacher: [
    { to: '/teacher', label: '概览', icon: LayoutDashboard, end: true },
    { to: '/teacher/tasks', label: '作业任务', icon: ClipboardList },
    { to: '/teacher/messages', label: '私信', icon: MessageSquare },
  ],
  admin: [
    { to: '/admin', label: '数据看板', icon: LayoutDashboard, end: true },
    { to: '/admin/users', label: '用户管理', icon: Users },
    { to: '/admin/courses', label: '课程管理', icon: GraduationCap },
    { to: '/admin/logs', label: '日志审计', icon: ScrollText },
  ],
};

const ROLE_ICON = { admin: ShieldCheck, teacher: GraduationCap, student: BookOpen };

function Brand({ role }) {
  return (
    <div className="flex items-center gap-2.5 px-1">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-ink-900 text-white">
        <CalendarCheck size={17} />
      </span>
      <div className="leading-tight">
        <p className="text-[13px] font-semibold tracking-tight text-ink-900">作业提交系统</p>
        <p className="text-[11px] text-ink-400">{roleLabel(role)}端</p>
      </div>
    </div>
  );
}

function NavItem({ item, onNavigate }) {
  return (
    <NavLink
      to={item.to}
      end={item.end}
      onClick={onNavigate}
      className={({ isActive }) => cn('nav-item', isActive && 'bg-ink-900 text-white hover:bg-ink-800 hover:text-white')}
    >
      <item.icon size={16} />
      {item.label}
    </NavLink>
  );
}

function Sidebar({ onNavigate }) {
  const { user } = useAuth();
  const items = NAV[user.role] || [];
  return (
    <div className="flex h-full flex-col">
      <div className="px-4 pb-6 pt-5">
        <Brand role={user.role} />
      </div>
      <nav className="flex-1 space-y-1 px-3">
        {items.map((item) => (
          <NavItem key={item.to} item={item} onNavigate={onNavigate} />
        ))}
      </nav>
      <div className="border-t border-ink-200 p-3">
        <div className="flex items-center gap-2.5 rounded-lg px-2 py-2">
          <Avatar name={user.name} size={32} dark />
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate text-[13px] font-medium text-ink-900">{user.name}</p>
            <p className="truncate text-[11px] text-ink-400">{user.student_no || user.email || user.phone || roleLabel(user.role)}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function Notifications() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const { setUnread: setGlobalUnread } = useAuth();
  const ref = useRef(null);

  const load = async () => {
    try {
      const data = await api('/notifications');
      setItems(data.notifications || []);
      setUnread(data.unread || 0);
      setGlobalUnread(data.unread || 0);
    } catch {
      /* ignore */
    }
  };

  useEffect(() => {
    load();
    const timer = setInterval(load, 30000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => {
      if (!ref.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const markAll = async () => {
    await api('/notifications/read', { method: 'POST', body: {} });
    setUnread(0);
    setGlobalUnread(0);
    setItems((prev) => prev.map((i) => ({ ...i, read_at: i.read_at || fmtTime(new Date()) })));
  };

  return (
    <div className="relative" ref={ref}>
      <IconButton title="消息通知" onClick={() => setOpen((v) => !v)} className="relative">
        <Bell size={17} />
        {unread > 0 ? (
          <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-ink-900 px-1 text-[10px] font-medium text-white">
            {unread > 99 ? '99+' : unread}
          </span>
        ) : null}
      </IconButton>
      {open ? (
        <div className="absolute right-0 top-10 z-40 w-[340px] overflow-hidden rounded-xl border border-ink-200 bg-white shadow-card animate-fade-in">
          <div className="flex items-center justify-between border-b border-ink-100 px-4 py-3">
            <p className="text-[13px] font-semibold text-ink-900">消息通知</p>
            <button onClick={markAll} className="inline-flex items-center gap-1 text-[12px] text-ink-500 hover:text-ink-900">
              <CheckCheck size={13} /> 全部已读
            </button>
          </div>
          <div className="max-h-[380px] overflow-y-auto">
            {items.length === 0 ? (
              <p className="px-4 py-10 text-center text-[13px] text-ink-400">暂无通知</p>
            ) : (
              items.slice(0, 30).map((item) => (
                <a
                  key={item.id}
                  href={item.link || '#'}
                  className={cn('block border-b border-ink-100 px-4 py-3 transition last:border-0 hover:bg-ink-50', !item.read_at && 'bg-ink-50/60')}
                >
                  <div className="flex items-start gap-2">
                    {!item.read_at ? <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-ink-900" /> : <span className="mt-1.5 h-1.5 w-1.5 shrink-0" />}
                    <div className="min-w-0">
                      <p className="text-[13px] font-medium leading-5 text-ink-900">{item.title}</p>
                      {item.body ? <p className="mt-0.5 line-clamp-2 text-[12px] leading-5 text-ink-500">{item.body}</p> : null}
                      <p className="mt-1 text-[11px] text-ink-400">{fmtTime(item.created_at)}</p>
                    </div>
                  </div>
                </a>
              ))
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function UserMenu() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => {
      if (!ref.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 rounded-full border border-ink-200 bg-white py-1 pl-1 pr-2.5 transition hover:border-ink-300"
      >
        <Avatar name={user.name} size={26} dark />
        <span className="hidden text-[13px] font-medium text-ink-800 sm:block">{user.name}</span>
        <ChevronDown size={14} className="text-ink-400" />
      </button>
      {open ? (
        <div className="absolute right-0 top-11 z-40 w-56 overflow-hidden rounded-xl border border-ink-200 bg-white shadow-card animate-fade-in">
          <div className="border-b border-ink-100 px-4 py-3">
            <p className="text-[13px] font-medium text-ink-900">{user.name}</p>
            <p className="mt-0.5 text-[11px] text-ink-400">{user.email || user.phone}</p>
            <div className="mt-2">
              <Badge tone="outline">{roleLabel(user.role)}</Badge>
            </div>
          </div>
          <button
            onClick={async () => {
              await logout();
              toast.success('已退出登录');
              navigate('/login', { replace: true });
            }}
            className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-[13px] text-ink-700 hover:bg-ink-50"
          >
            <LogOut size={14} /> 退出登录
          </button>
        </div>
      ) : null}
    </div>
  );
}

export function AppLayout({ children }) {
  const { user } = useAuth();
  const location = useLocation();
  const [drawer, setDrawer] = useState(false);
  const Icon = ROLE_ICON[user.role] || BookOpen;

  useEffect(() => {
    setDrawer(false);
    window.scrollTo(0, 0);
  }, [location.pathname]);

  return (
    <div className="flex min-h-screen bg-ink-50">
      <aside className="hidden w-[236px] shrink-0 border-r border-ink-200 bg-white lg:flex lg:flex-col">
        <Sidebar />
      </aside>

      {drawer ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-ink-950/30" onClick={() => setDrawer(false)} />
          <div className="absolute left-0 top-0 h-full w-[260px] border-r border-ink-200 bg-white animate-fade-in">
            <div className="flex justify-end p-2">
              <IconButton onClick={() => setDrawer(false)} title="关闭菜单">
                <X size={16} />
              </IconButton>
            </div>
            <Sidebar onNavigate={() => setDrawer(false)} />
          </div>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-ink-200 bg-white/85 px-4 backdrop-blur lg:px-8">
          <div className="flex items-center gap-2">
            <IconButton className="lg:hidden" onClick={() => setDrawer(true)} title="打开菜单">
              <Menu size={18} />
            </IconButton>
            <span className="hidden items-center gap-1.5 text-[13px] text-ink-400 sm:flex">
              <Icon size={14} />
              {roleLabel(user.role)}工作台
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <Notifications />
            <UserMenu />
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1180px] flex-1 px-4 py-6 lg:px-8 lg:py-8">{children}</main>
        <footer className="border-t border-ink-200 px-4 py-4 text-center text-[11px] text-ink-400 lg:px-8">
          作业提交系统 · 简洁交付 · 所有权限均在接口层校验
        </footer>
      </div>
    </div>
  );
}

export function AuthShell({ children }) {
  return <div className="flex min-h-screen flex-col bg-white">{children}</div>;
}
