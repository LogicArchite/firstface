import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowRight, BookOpen, FileCheck2, ScrollText, Users } from 'lucide-react';
import { api, fmtTime } from '../../lib/api.js';
import { BarChart, Donut, HBar } from '../../components/charts.jsx';
import { Badge, Button, Loading, PageHeader, cn, toast } from '../../components/ui.jsx';

const STATUS_LABEL = { submitted: '已提交', viewed: '已阅', returned: '已打回', graded: '已批改' };

function Kpi({ label, value, sub, to }) {
  const body = (
    <div className="card p-4 transition hover:border-ink-300">
      <p className="text-[12px] text-ink-500">{label}</p>
      <p className="tabular mt-2 text-[26px] font-semibold leading-none tracking-tight text-ink-900">{value}</p>
      {sub ? <p className="mt-1.5 text-[11px] text-ink-400">{sub}</p> : null}
    </div>
  );
  return to ? <Link to={to}>{body}</Link> : body;
}

export default function AdminDashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [days, setDays] = useState(14);

  useEffect(() => {
    setLoading(true);
    api(`/admin/overview?days=${days}`)
      .then(setData)
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  }, [days]);

  if (loading && !data) return <Loading />;
  if (!data) return null;

  const daily = data.daily.map((d) => ({ label: d.date.slice(5), value: d.submissions }));
  const userDaily = data.daily.map((d) => ({ label: d.date.slice(5), value: d.users }));
  const donut = data.statusDist.map((s) => ({ label: STATUS_LABEL[s.code] || s.code, value: s.count }));

  return (
    <div>
      <PageHeader
        title="数据看板"
        description="用户、课程、任务与提交的整体情况"
        actions={
          <div className="flex gap-1 rounded-lg bg-ink-100 p-1">
            {[7, 14, 30].map((d) => (
              <button
                key={d}
                onClick={() => setDays(d)}
                className={cn(
                  'rounded-md px-3 py-1.5 text-[12.5px] font-medium transition',
                  days === d ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-500 hover:text-ink-800',
                )}
              >
                {d} 天
              </button>
            ))}
          </div>
        }
      />

      {data.counts.pending > 0 ? (
        <Link to="/admin/users?status=pending" className="mb-4 flex items-center gap-3 rounded-lg border border-ink-900 bg-white px-4 py-3">
          <AlertCircle size={16} className="text-ink-900" />
          <p className="text-[13px] text-ink-900">
            有 <span className="font-semibold">{data.counts.pending}</span> 个账号等待审核，审核通过后才能登录
          </p>
          <span className="ml-auto inline-flex items-center gap-1 text-[12px] font-medium text-ink-700">
            去审核 <ArrowRight size={13} />
          </span>
        </Link>
      ) : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="学生" value={data.counts.students} sub={`老师 ${data.counts.teachers} · 管理员 ${data.counts.admins}`} to="/admin/users?role=student" />
        <Kpi label="课程" value={data.courses.total} sub={`归档 ${data.courses.archived}`} to="/admin/courses" />
        <Kpi label="任务" value={data.tasks.total} sub={`进行中 ${data.tasks.open}`} />
        <Kpi label="提交" value={data.submissions.total} sub={`按时率 ${data.submissions.onTimeRate}%`} />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <section className="card p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-[14px] font-semibold text-ink-900">每日提交量</h2>
              <p className="mt-0.5 text-[11px] text-ink-400">最近 {data.days} 天</p>
            </div>
            <Badge tone="outline">活跃用户 {data.activeUsers}</Badge>
          </div>
          <BarChart data={daily} height={160} valueLabel=" 份" />
          <div className="mt-5 border-t border-ink-100 pt-4">
            <p className="mb-2 text-[12px] font-medium text-ink-700">每日新增用户</p>
            <BarChart data={userDaily} height={70} valueLabel=" 人" />
          </div>
        </section>

        <section className="space-y-5">
          <div className="card p-5">
            <h2 className="mb-4 text-[14px] font-semibold text-ink-900">提交状态分布</h2>
            {data.submissions.total ? <Donut segments={donut} centerLabel="总提交" /> : <p className="py-6 text-center text-[12px] text-ink-400">暂无提交</p>}
          </div>
          <div className="card space-y-3 p-5">
            <h2 className="text-[14px] font-semibold text-ink-900">完成度</h2>
            <HBar label="已批改" value={data.submissions.graded} total={data.submissions.total} />
            <HBar label="已打回" value={data.submissions.returned} total={data.submissions.total} />
            <HBar label="优秀展示" value={data.submissions.featured} total={data.submissions.total} />
            <HBar label="按时提交" value={Math.round((data.submissions.onTimeRate / 100) * data.submissions.total)} total={data.submissions.total} />
          </div>
        </section>
      </div>

      <section className="mt-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[15px] font-semibold text-ink-900">最近登录</h2>
          <Link to="/admin/logs" className="inline-flex items-center gap-1 text-[12px] text-ink-500 hover:text-ink-900">
            全部日志 <ArrowRight size={13} />
          </Link>
        </div>
        <div className="card overflow-hidden">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-ink-100 bg-ink-50/60 text-[11px] text-ink-500">
                <th className="px-4 py-2 font-medium">账号</th>
                <th className="px-4 py-2 font-medium">身份</th>
                <th className="hidden px-4 py-2 font-medium sm:table-cell">IP</th>
                <th className="px-4 py-2 font-medium">结果</th>
                <th className="hidden px-4 py-2 font-medium sm:table-cell">时间</th>
              </tr>
            </thead>
            <tbody>
              {data.recentLogins.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-[12px] text-ink-400">
                    还没有登录记录（用账号密码登录后会记录在这里）
                  </td>
                </tr>
              ) : null}
              {data.recentLogins.map((log) => (
                <tr key={log.id} className="border-b border-ink-100 text-[12.5px] last:border-0">
                  <td className="px-4 py-2">
                    <span className="text-ink-900">{log.user_name || log.identifier}</span>
                  </td>
                  <td className="px-4 py-2 text-ink-500">{log.role ? { admin: '管理员', teacher: '老师', student: '学生' }[log.role] : '—'}</td>
                  <td className="hidden px-4 py-2 font-mono text-[11.5px] text-ink-500 sm:table-cell">{log.ip}</td>
                  <td className="px-4 py-2">
                    {Number(log.success) === 1 ? <Badge tone="default">成功</Badge> : <Badge tone="dark">失败</Badge>}
                    {log.reason ? <span className="ml-2 text-[11px] text-ink-400">{log.reason}</span> : null}
                  </td>
                  <td className="hidden px-4 py-2 text-[11.5px] text-ink-400 sm:table-cell">{fmtTime(log.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
