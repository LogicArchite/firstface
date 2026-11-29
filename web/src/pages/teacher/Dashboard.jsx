import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ClipboardList, Clock, FileCheck2, Users } from 'lucide-react';
import { api, fmtTime } from '../../lib/api.js';
import { BarChart,Donut } from '../../components/charts.jsx';
import { Badge, Button, Empty, Loading, PageHeader, StatusBadge, cn, toast } from '../../components/ui.jsx';
import { useAuth } from '../../lib/auth.jsx';

const STATUS_LABEL = { submitted: '已提交', viewed: '已阅', returned: '已打回', graded: '已批改' };

function Stat({ label, value, sub, icon: Icon, to }) {
  const inner = (
    <div className="card p-4 transition hover:border-ink-300">
      <div className="flex items-center justify-between">
        <p className="text-[12px] text-ink-500">{label}</p>
        {Icon ? <Icon size={15} className="text-ink-300" /> : null}
      </div>
      <p className="tabular mt-2 text-[26px] font-semibold leading-none tracking-tight text-ink-900">{value}</p>
      {sub ? <p className="mt-1.5 text-[11px] text-ink-400">{sub}</p> : null}
    </div>
  );
  return to ? <Link to={to}>{inner}</Link> : inner;
}

export default function TeacherDashboard() {
  const { user } = useAuth();
  const [stats, setStats] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([api('/teacher/stats'), api('/teacher/tasks')])
      .then(([s, t]) => {
        setStats(s);
        setTasks(t.tasks || []);
      })
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <Loading />;

  const pendingTasks = tasks.filter((t) => Number(t.pending_count) > 0);
  const daily = (stats?.daily || []).map((d) => ({ label: d.date.slice(5), value: d.count }));
  const donut = (stats?.statusDist || []).map((s) => ({ label: STATUS_LABEL[s.code] || s.code, value: s.count }));

  return (
    <div>
      <PageHeader
        title={`${user.name}，今天有 ${stats?.pendingReview || 0} 份作业待批阅`}
        description="发起收集任务 → 学生扫码提交 → 查阅、批改、打回或展示"
        actions={
          <>
            <Link to="/teacher/tasks">
              <Button variant="outline">全部任务</Button>
            </Link>
            <Link to="/teacher/tasks?new=1">
              <Button>
                <ClipboardList size={15} /> 发起收集
              </Button>
            </Link>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="我的课程" value={stats?.courses ?? 0} sub={`${stats?.students ?? 0} 名学生`} icon={Users} />
        <Stat label="进行中任务" value={stats?.openTasks ?? 0} sub={`共 ${stats?.tasks ?? 0} 个任务`} icon={Clock} to="/teacher/tasks" />
        <Stat label="待批阅" value={stats?.pendingReview ?? 0} sub="已阅与已提交，尚未给出结论" icon={FileCheck2} />
        <Stat label="累计提交" value={stats?.submissions ?? 0} sub={`优秀展示 ${stats?.featured ?? 0} 份`} icon={FileCheck2} />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <section className="card p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-[14px] font-semibold text-ink-900">近 14 天提交量</h2>
              <p className="mt-0.5 text-[11px] text-ink-400">所有课程合计</p>
            </div>
            <Badge tone="outline">实时</Badge>
          </div>
          <BarChart data={daily} height={150} valueLabel=" 份" />
        </section>

        <section className="card p-5">
          <h2 className="mb-4 text-[14px] font-semibold text-ink-900">提交状态分布</h2>
          {stats?.submissions ? (
            <Donut segments={donut} centerLabel="总提交" />
          ) : (
            <Empty title="还没有提交" description="任务发布后学生提交会显示在这里" className="py-8" />
          )}
        </section>
      </div>

      <section className="mt-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[15px] font-semibold text-ink-900">待处理</h2>
          <Link to="/teacher/tasks" className="inline-flex items-center gap-1 text-[12px] text-ink-500 hover:text-ink-900">
            查看全部 <ArrowRight size={13} />
          </Link>
        </div>
        {pendingTasks.length === 0 ? (
          <div className="card">
            <Empty icon={FileCheck2} title="没有待批阅的作业" description="新的提交会出现在这里" />
          </div>
        ) : (
          <div className="space-y-2">
            {pendingTasks.slice(0, 6).map((task) => (
              <Link key={task.id} to={`/teacher/tasks/${task.id}`} className="card flex items-center gap-3 px-4 py-3 transition hover:border-ink-900">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-[13.5px] font-medium text-ink-900">{task.title}</p>
                    <Badge tone="dark">{task.pending_count} 待批阅</Badge>
                  </div>
                  <p className="mt-1 text-[11.5px] text-ink-400">
                    {task.course_name}
                    {task.class_name ? ` · ${task.class_name}` : ''} · 截止 {task.deadline ? fmtTime(task.deadline) : '不限'}
                  </p>
                </div>
                <span className="tabular text-[12px] text-ink-500">
                  {task.submitted_count} 份已交
                </span>
                <ArrowRight size={14} className="text-ink-300" />
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
