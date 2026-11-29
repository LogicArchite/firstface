import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Award, Clock, FileText } from 'lucide-react';
import { api, fmtTime, humanSize, timeLeft } from '../../lib/api.js';
import { Avatar, Badge, Empty, Loading, PageHeader, StatusBadge, cn, toast } from '../../components/ui.jsx';

export default function StudentCourseDetail() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api(`/student/courses/${id}`)
      .then(setData)
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return <Loading />;
  if (!data) return null;
  const { course, tasks, teachers, featured } = data;

  return (
    <div>
      <PageHeader
        back={
          <Link to="/student" className="mb-2 inline-flex items-center gap-1 text-[12px] text-ink-400 hover:text-ink-900">
            <ArrowLeft size={13} /> 返回课程列表
          </Link>
        }
        title={course.name}
        description={`${course.code} · ${course.subject || '课程'} · ${course.term || '本学期'}`}
        actions={
          <div className="flex items-center gap-2">
            {teachers.map((t) => (
              <span key={t.id} className="inline-flex items-center gap-1.5 rounded-full border border-ink-200 bg-white py-1 pl-1 pr-3">
                <Avatar name={t.name} size={22} dark />
                <span className="text-[12px] text-ink-700">{t.name}</span>
              </span>
            ))}
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <div>
          <h2 className="mb-3 text-[15px] font-semibold text-ink-900">作业任务</h2>
          {tasks.length === 0 ? (
            <div className="card">
              <Empty icon={FileText} title="老师还没有发起任务" description="任务发布后会在这里出现，并发送站内通知" />
            </div>
          ) : (
            <div className="space-y-3">
              {tasks.map((task) => {
                const left = timeLeft(task.deadline);
                return (
                  <Link
                    key={task.id}
                    to={`/student/tasks/${task.id}`}
                    className="group card block p-4 transition hover:border-ink-900 hover:shadow-card"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="truncate text-[14.5px] font-medium text-ink-900">{task.title}</h3>
                          <StatusBadge code={task.display.code} label={task.display.label} />
                          {task.is_featured ? <Badge tone="dark">优秀展示</Badge> : null}
                        </div>
                        {task.description ? (
                          <p className="mt-1.5 line-clamp-2 text-[12.5px] leading-6 text-ink-500">{task.description}</p>
                        ) : null}
                        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-ink-400">
                          <span className={cn('inline-flex items-center gap-1', left.urgent && !task.submission_status && 'text-ink-900')}>
                            <Clock size={12} /> {task.deadline ? `截止 ${fmtTime(task.deadline)}` : '不限截止时间'}
                          </span>
                          {task.class_name ? <span>面向：{task.class_name}</span> : null}
                          {task.note_required ? <span>备注必填</span> : null}
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span
                          className={cn(
                            'text-[11.5px]',
                            task.display.code === 'none' ? 'text-ink-900' : 'text-ink-400',
                          )}
                        >
                          {task.display.code === 'none' ? left.text : task.current_version ? `v${task.current_version}` : ''}
                        </span>
                        <ArrowRight size={14} className="text-ink-300 transition group-hover:text-ink-900" />
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>

        <aside>
          <h2 className="mb-3 flex items-center gap-1.5 text-[15px] font-semibold text-ink-900">
            <Award size={15} /> 优秀作业展示
          </h2>
          <div className="card overflow-hidden">
            {featured.length === 0 ? (
              <Empty icon={Award} title="暂无展示" description="老师设为优秀的作业会展示在这里" className="py-10" />
            ) : (
              <ul className="divide-y divide-ink-100">
                {featured.map((item) => (
                  <li key={item.id} className="px-4 py-3">
                    <p className="text-[12.5px] font-medium text-ink-900">{item.task_title}</p>
                    <p className="mt-0.5 text-[11.5px] text-ink-500">
                      {item.student_no} · {item.name}
                    </p>
                    {item.comment ? <p className="mt-1 line-clamp-2 text-[11.5px] leading-5 text-ink-500">{item.comment}</p> : null}
                    {item.files?.length ? (
                      <p className="mt-1 text-[11px] text-ink-400">
                        {item.files.length} 个附件 · {humanSize(item.files.reduce((s, f) => s + Number(f.size), 0))}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
