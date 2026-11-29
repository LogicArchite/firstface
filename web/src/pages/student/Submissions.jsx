import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileStack, History } from 'lucide-react';
import { api, fmtTime } from '../../lib/api.js';
import { Badge, Empty, Loading, PageHeader, StatusBadge, Tabs, cn, toast } from '../../components/ui.jsx';

const FILTERS = [
  { value: 'all', label: '全部' },
  { value: 'submitted', label: '已提交' },
  { value: 'viewed', label: '已阅' },
  { value: 'returned', label: '已打回' },
  { value: 'graded', label: '已批改' },
];

export default function StudentSubmissions() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('all');
  const [expanded, setExpanded] = useState(null);

  useEffect(() => {
    api('/student/submissions')
      .then((data) => setRows(data.submissions || []))
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(() => (tab === 'all' ? rows : rows.filter((r) => r.status === tab)), [rows, tab]);
  const counts = useMemo(
    () => ({
      all: rows.length,
      submitted: rows.filter((r) => r.status === 'submitted').length,
      viewed: rows.filter((r) => r.status === 'viewed').length,
      returned: rows.filter((r) => r.status === 'returned').length,
      graded: rows.filter((r) => r.status === 'graded').length,
    }),
    [rows],
  );

  if (loading) return <Loading />;

  return (
    <div>
      <PageHeader title="我的提交" description="所有历史版本都会保留；被打回的作业需要重新提交" />

      <div className="mb-4">
        <Tabs tabs={FILTERS.map((f) => ({ ...f, count: counts[f.value] }))} value={tab} onChange={setTab} />
      </div>

      {filtered.length === 0 ? (
        <div className="card">
          <Empty icon={FileStack} title="还没有提交记录" description="进入课程 → 打开任务 → 上传文件即可提交" />
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((row) => (
            <div key={row.id} className="card overflow-hidden">
              <div className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link to={`/student/tasks/${row.task_id}`} className="truncate text-[13.5px] font-medium text-ink-900 hover:underline">
                      {row.task_title}
                    </Link>
                    <StatusBadge code={row.display.code} label={row.display.label} />
                    {row.is_featured ? <Badge tone="dark">优秀展示</Badge> : null}
                    {row.is_late ? <Badge tone="outline">逾期</Badge> : null}
                  </div>
                  <p className="mt-1 text-[11.5px] text-ink-400">
                    {row.course_name} · 提交于 {fmtTime(row.submitted_at)} · {row.fileCount} 个附件 · v{row.current_version}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  {row.status === 'graded' && row.grade ? (
                    <span className="tabular rounded-md border border-ink-200 px-2 py-1 text-[12px] font-medium text-ink-900">{row.grade} 分</span>
                  ) : null}
                  <button
                    onClick={() => setExpanded(expanded === row.id ? null : row.id)}
                    className="inline-flex items-center gap-1 text-[11.5px] text-ink-500 hover:text-ink-900"
                  >
                    <History size={12} /> {row.versions.length} 个版本
                  </button>
                  <Link to={`/student/tasks/${row.task_id}`} className="text-[11.5px] text-ink-500 hover:text-ink-900">
                    查看详情
                  </Link>
                </div>
              </div>
              {expanded === row.id ? (
                <div className="border-t border-ink-100 bg-ink-50/60 px-4 py-3">
                  <ul className="space-y-1.5">
                    {row.versions.map((v) => (
                      <li key={v.version_no} className={cn('flex items-center gap-3 text-[12px]', v.version_no === row.current_version ? 'text-ink-900' : 'text-ink-500')}>
                        <span className="w-8 font-medium">v{v.version_no}</span>
                        <span className="w-32 shrink-0 text-[11px] text-ink-400">{fmtTime(v.created_at)}</span>
                        <span className="min-w-0 flex-1 truncate">{v.note || '—'}</span>
                        {v.is_late ? <Badge tone="outline">逾期</Badge> : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
