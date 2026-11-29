import React, { useEffect, useMemo, useState } from 'react';
import { Download, ScrollText, ShieldCheck } from 'lucide-react';
import { api, fmtTime } from '../../lib/api.js';
import { Badge, Button, Empty, Field, Input, Loading, PageHeader, Select, Tabs, toast } from '../../components/ui.jsx';

const ROLE_LABEL = { admin: '管理员', teacher: '老师', student: '学生' };

function shortAgent(ua) {
  const s = String(ua || '');
  if (!s) return '—';
  const browser = /Edg\//.test(s) ? 'Edge' : /Chrome\//.test(s) ? 'Chrome' : /Firefox\//.test(s) ? 'Firefox' : /Safari\//.test(s) ? 'Safari' : '其它';
  const os = /Windows/.test(s) ? 'Windows' : /Mac OS X/.test(s) ? 'macOS' : /Android/.test(s) ? 'Android' : /iPhone|iPad/.test(s) ? 'iOS' : '其它';
  return `${browser} · ${os}`;
}

export default function AdminLogs() {
  const [tab, setTab] = useState('login');
  const [loginLogs, setLoginLogs] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({ result: '', role: '', q: '', from: '', to: '' });

  const load = async () => {
    setLoading(true);
    try {
      const query = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));
      const [login, audit] = await Promise.all([api('/admin/logs/login', query), api('/admin/logs/audit')]);
      setLoginLogs(login.logs || []);
      setAuditLogs(audit.logs || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const exportUrl = useMemo(() => {
    const query = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));
    return `/api/admin/logs/login.csv?${new URLSearchParams(query).toString()}`;
  }, [filters]);

  return (
    <div>
      <PageHeader
        title="日志与审计"
        description="登录日志记录每次登录尝试；操作日志记录批改、审核、课程变更等关键动作"
        actions={
          <a href={exportUrl}>
            <Button variant="outline">
              <Download size={15} /> 导出登录日志 CSV
            </Button>
          </a>
        }
      />

      <div className="mb-4">
        <Tabs
          tabs={[
            { value: 'login', label: '登录日志', count: loginLogs.length },
            { value: 'audit', label: '操作日志', count: auditLogs.length },
          ]}
          value={tab}
          onChange={setTab}
        />
      </div>

      {tab === 'login' ? (
        <div className="card">
          <div className="grid gap-2 border-b border-ink-100 p-3 sm:grid-cols-2 lg:grid-cols-5">
            <Field label="结果">
              <Select value={filters.result} onChange={(e) => setFilters((f) => ({ ...f, result: e.target.value }))}>
                <option value="">全部</option>
                <option value="success">成功</option>
                <option value="fail">失败</option>
              </Select>
            </Field>
            <Field label="身份">
              <Select value={filters.role} onChange={(e) => setFilters((f) => ({ ...f, role: e.target.value }))}>
                <option value="">全部</option>
                <option value="student">学生</option>
                <option value="teacher">老师</option>
                <option value="admin">管理员</option>
              </Select>
            </Field>
            <Field label="账号 / IP">
              <Input value={filters.q} onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value }))} placeholder="模糊搜索" />
            </Field>
            <Field label="开始日期">
              <Input type="date" value={filters.from} onChange={(e) => setFilters((f) => ({ ...f, from: e.target.value }))} />
            </Field>
            <Field label="结束日期">
              <Input type="date" value={filters.to} onChange={(e) => setFilters((f) => ({ ...f, to: e.target.value }))} />
            </Field>
          </div>
          <div className="flex justify-end gap-2 px-3 py-2">
            <Button variant="ghost" size="sm" onClick={() => setFilters({ result: '', role: '', q: '', from: '', to: '' })}>
              重置
            </Button>
            <Button size="sm" onClick={load}>
              查询
            </Button>
          </div>

          {loading ? (
            <Loading />
          ) : loginLogs.length === 0 ? (
            <Empty icon={ShieldCheck} title="没有匹配的登录记录" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-y border-ink-100 bg-ink-50/60 text-[11px] text-ink-500">
                    <th className="px-4 py-2 font-medium">时间</th>
                    <th className="px-4 py-2 font-medium">账号</th>
                    <th className="px-4 py-2 font-medium">身份</th>
                    <th className="px-4 py-2 font-medium">IP</th>
                    <th className="hidden px-4 py-2 font-medium lg:table-cell">设备</th>
                    <th className="px-4 py-2 font-medium">结果</th>
                  </tr>
                </thead>
                <tbody>
                  {loginLogs.map((log) => (
                    <tr key={log.id} className="border-b border-ink-100 text-[12px] last:border-0">
                      <td className="whitespace-nowrap px-4 py-2 text-ink-500">{fmtTime(log.created_at)}</td>
                      <td className="px-4 py-2 text-ink-900">{log.user_name ? `${log.user_name}（${log.identifier}）` : log.identifier}</td>
                      <td className="px-4 py-2 text-ink-500">{ROLE_LABEL[log.role] || '—'}</td>
                      <td className="whitespace-nowrap px-4 py-2 font-mono text-[11.5px] text-ink-500">{log.ip}</td>
                      <td className="hidden px-4 py-2 text-[11.5px] text-ink-400 lg:table-cell">{shortAgent(log.user_agent)}</td>
                      <td className="px-4 py-2">
                        {Number(log.success) === 1 ? <Badge tone="default">成功</Badge> : <Badge tone="dark">失败</Badge>}
                        {log.reason ? <span className="ml-2 text-[11px] text-ink-400">{log.reason}</span> : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="card">
          {loading ? (
            <Loading />
          ) : auditLogs.length === 0 ? (
            <Empty icon={ScrollText} title="暂无操作日志" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-ink-100 bg-ink-50/60 text-[11px] text-ink-500">
                    <th className="px-4 py-2 font-medium">时间</th>
                    <th className="px-4 py-2 font-medium">操作人</th>
                    <th className="px-4 py-2 font-medium">动作</th>
                    <th className="hidden px-4 py-2 font-medium sm:table-cell">对象</th>
                    <th className="px-4 py-2 font-medium">详情</th>
                  </tr>
                </thead>
                <tbody>
                  {auditLogs.map((log) => (
                    <tr key={log.id} className="border-b border-ink-100 text-[12px] last:border-0">
                      <td className="whitespace-nowrap px-4 py-2 text-ink-500">{fmtTime(log.created_at)}</td>
                      <td className="px-4 py-2 text-ink-900">{log.actor_name || `#${log.actor_id || '—'}`}</td>
                      <td className="px-4 py-2">
                        <span className="rounded bg-ink-100 px-1.5 py-0.5 font-mono text-[11px] text-ink-700">{log.action}</span>
                      </td>
                      <td className="hidden px-4 py-2 text-[11.5px] text-ink-500 sm:table-cell">
                        {log.target_type ? `${log.target_type}#${log.target_id ?? ''}` : '—'}
                      </td>
                      <td className="max-w-[380px] truncate px-4 py-2 text-[11.5px] text-ink-400" title={log.detail || ''}>
                        {log.detail || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
